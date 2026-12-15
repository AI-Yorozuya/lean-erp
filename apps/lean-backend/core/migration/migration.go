// Package migration 是 makemigrations、migrate、reset 背後的事。
//
// 產生用 ent 的官方流程（atlas 比對 model 和現有的檔），檔是 goose 的格式：
// db/migrations/<時間>_<名字>.sql，加一個 atlas.sum 記每個檔的指紋。套用用 goose。
package migration

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"time"

	atlas "ariga.io/atlas/sql/migrate"
	"ariga.io/atlas/sql/sqltool"
	"entgo.io/ent/dialect"
	entsql "entgo.io/ent/dialect/sql"
	"entgo.io/ent/dialect/sql/schema"
	"github.com/pressly/goose/v3"
	"github.com/pressly/goose/v3/lock"
)

// ErrNoChanges 是 model 跟現有 migration 一樣，沒有東西要產生。
var ErrNoChanges = errors.New("沒有變動")

// Make 把 migrations 資料夾在 dev 資料庫重放一次，跟 model 比對，差異寫成一個新的 SQL 檔。
// dev 是專門拿來比對的空資料庫，比完會被清空。
func Make(ctx context.Context, dev *sql.DB, dir, name string, tables []*schema.Table) error {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	gooseDir, err := sqltool.NewGooseDir(dir)
	if err != nil {
		return err
	}
	m, err := schema.NewMigrate(entsql.OpenDB(dialect.Postgres, dev),
		schema.WithDir(gooseDir),
		schema.WithMigrationMode(schema.ModeReplay),
		schema.WithDialect(dialect.Postgres),
		schema.WithFormatter(sqltool.GooseFormatter),
		schema.WithDropColumn(true),
		schema.WithDropIndex(true),
		schema.WithErrNoPlan(true),
	)
	if err != nil {
		return err
	}
	err = m.NamedDiff(ctx, name, tables...)
	if errors.Is(err, atlas.ErrNoPlan) {
		return ErrNoChanges
	}
	return err
}

// Pending 回答「model 改了但還沒產生 migration 嗎」：在暫存的副本上比對，不動原本的資料夾。
func Pending(ctx context.Context, dev *sql.DB, dir string, tables []*schema.Table) (bool, error) {
	tmp, err := os.MkdirTemp("", "lean-migrations-")
	if err != nil {
		return false, err
	}
	defer os.RemoveAll(tmp)
	if _, err := os.Stat(dir); err == nil {
		if err := os.CopyFS(tmp, os.DirFS(dir)); err != nil {
			return false, err
		}
	}
	err = Make(ctx, dev, tmp, "check", tables)
	if errors.Is(err, ErrNoChanges) {
		return false, nil
	}
	return err == nil, err
}

// MakeEmpty 產生一個空的 migration 檔讓人手寫 SQL（開擴充功能、搬資料）。回傳檔案路徑。
// 寫完 SQL 要跑一次 Rehash（makemigrations --hash）更新指紋。
func MakeEmpty(dir, name string) (string, error) {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", err
	}
	file := filepath.Join(dir, time.Now().UTC().Format("20060102150405")+"_"+name+".sql")
	if err := os.WriteFile(file, []byte("-- +goose Up\n-- 手寫的 migration："+name+"\n"), 0o644); err != nil {
		return "", err
	}
	return file, Rehash(dir)
}

// Rehash 照資料夾現在的內容重寫 atlas.sum。
func Rehash(dir string) error {
	localDir, err := atlas.NewLocalDir(dir)
	if err != nil {
		return err
	}
	sum, err := localDir.Checksum()
	if err != nil {
		return err
	}
	return atlas.WriteSumFile(localDir, sum)
}

// Apply 套用還沒套過的 migration（goose）：照檔名順序，每個檔一個 transaction，
// 檔裡寫了 -- +goose NO TRANSACTION 的不包。回傳這次套用的檔名。
// 好幾個程式同時跑時，goose 用 advisory lock 排隊。
func Apply(ctx context.Context, db *sql.DB, files fs.FS) ([]string, error) {
	if err := validate(files); err != nil {
		return nil, err
	}
	locker, err := lock.NewPostgresSessionLocker()
	if err != nil {
		return nil, err
	}
	provider, err := goose.NewProvider(goose.DialectPostgres, db, files, goose.WithSessionLocker(locker))
	if errors.Is(err, goose.ErrNoMigrations) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	results, err := provider.Up(ctx)
	var partial *goose.PartialError
	if errors.As(err, &partial) {
		results = partial.Applied
	}
	applied := make([]string, len(results))
	for i, result := range results {
		applied[i] = path.Base(result.Source.Path)
	}
	return applied, err
}

// Reset 把資料庫清空（刪掉 public schema 再建回來）。呼叫的人要自己先確認不是正式環境。
func Reset(ctx context.Context, db *sql.DB) error {
	_, err := db.ExecContext(ctx, "DROP SCHEMA public CASCADE; CREATE SCHEMA public")
	return err
}

// validate 檢查 migration 檔跟 atlas.sum 的指紋對得上。
func validate(files fs.FS) error {
	entries, err := fs.ReadDir(files, ".")
	if err != nil {
		return err
	}
	check := atlas.OpenMemDir(fmt.Sprintf("lean-check-%d", time.Now().UnixNano()))
	defer check.Close()
	found := false
	for _, e := range entries {
		isSQL := path.Ext(e.Name()) == ".sql"
		if e.IsDir() || (!isSQL && e.Name() != atlas.HashFileName) {
			continue
		}
		body, err := fs.ReadFile(files, e.Name())
		if err != nil {
			return err
		}
		if err := check.WriteFile(e.Name(), body); err != nil {
			return err
		}
		found = found || isSQL
	}
	if !found {
		return nil
	}
	if err := atlas.Validate(check); err != nil {
		return fmt.Errorf("migration 檔跟 atlas.sum 對不上（檔被手改過，或兩邊各自產生了 migration）：手寫的檔改完跑 makemigrations --hash；其他情況把檔改回原樣重新產生：%w", err)
	}
	return nil
}
