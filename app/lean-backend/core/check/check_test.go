package check

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"entgo.io/ent/dialect/sql/schema"
)

// 每條檢查都故意放一個錯的寫法，確認抓得到，而且訊息有寫怎麼修。
var planted = map[string]struct {
	source string
	want   string
}{
	"apps/shop/api.go": {`package shop
import (
	"github.com/danielgtaylor/huma/v2"
)
func routes(api huma.API) {
	huma.Get(api, "/a", func() {})
}`, "具名函式"},
	"apps/shop/service.go": {`package shop
func g(q interface{ ExecContext(a, b any) }) { q.ExecContext(nil, "DELETE FROM x") }
func (s *Service) h() {
	s.Ent.Thing.Query()
	s.DB.WithTx(ctx, func(tx *sql.Tx) error {
		s.Ent.Thing.Create()
		report(ctx, s.DB.Q())
		return s.DB.WithTx(ctx, func(tx *sql.Tx) error { return nil })
	})
}`,
		"SQL 只准寫在 sql.go|不准用平常那個 ent client|不准用 db.Q()|不能再開一個 WithTx"},
	"apps/shop/cache.go": {`package shop
type Limiter struct {
	failures map[string]int
	wake     *chan struct{}
}
func (l *Limiter) Hit(ip string) { l.failures[ip]++ }
type FilterParams struct{ Tags map[string]string }`, "Limiter 不准放 map 欄位|Limiter 不准放 channel 欄位"},
	"apps/shop/sql.go": {`package shop
func bad(q interface{ QueryContext(a, b any) }, name string) {
	q.QueryContext(nil, "SELECT * FROM x WHERE name = '"+name+"'")
}`, "SQL 要是寫死的字串"},
	"db/model/item.go": {`package model
func (Item) Fields() []ent.Field { return []ent.Field{field.Float("price")} }
func (Item) Edges() []ent.Edge { return []ent.Edge{edge.To("parts", Part.Type)} }`,
		"不准用浮點數欄位|沒寫刪除規則"},
	"db/model/item_hook.go": {`package model
func hook(m interface{ Client() any }) { m.Client() }`, "Hook 只准讀寫這一列自己的欄位"},
}

func TestSourceCatchesPlantedMistakes(t *testing.T) {
	root := t.TempDir()
	for name, file := range planted {
		path := filepath.Join(root, name)
		os.MkdirAll(filepath.Dir(path), 0o755)
		os.WriteFile(path, []byte(file.source), 0o644)
	}
	problems, err := Source(root)
	if err != nil {
		t.Fatal(err)
	}
	for name, file := range planted {
		for _, want := range strings.Split(file.want, "|") {
			found := false
			for _, p := range problems {
				found = found || (strings.HasSuffix(p.File, name) && strings.Contains(p.Msg, want))
			}
			if !found {
				t.Errorf("%s 裡放的錯沒被抓到：%s", name, want)
			}
		}
	}
	for _, p := range problems {
		if strings.Contains(p.Msg, "FilterParams") {
			t.Errorf("沒有方法的 struct 是每個請求自己的，放 map 不該被擋：%s", p)
		}
		if !strings.Contains(p.Msg, "：") {
			t.Errorf("訊息要寫怎麼修：%s", p)
		}
	}
}

func TestOutsideTheTransactionIsFine(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "apps/shop/service.go")
	os.MkdirAll(filepath.Dir(path), 0o755)
	os.WriteFile(path, []byte(`package shop
func (s *Service) list() {
	s.Ent.Thing.Query()
	report(ctx, s.DB.Q())
	s.DB.WithTx(ctx, func(tx *sql.Tx) error {
		client := store.InTx(tx)
		return save(ctx, client, tx)
	})
}`), 0o644)
	problems, err := Source(root)
	if err != nil || len(problems) != 0 {
		t.Errorf("交易外面用平常的 client、交易裡用拿到的 tx，都是對的寫法，不該被擋：%v %v", problems, err)
	}
}

func TestSourcePassesTheProject(t *testing.T) {
	problems, err := Source("../..")
	if err != nil {
		t.Fatal(err)
	}
	for _, p := range problems {
		t.Errorf("專案自己應該全過：%s", p)
	}
}

func TestTables(t *testing.T) {
	tables := []*schema.Table{
		{Name: "good", Columns: []*schema.Column{{Name: "create_time"}, {Name: "update_time"}, {Name: "status", Enums: []string{"ON_SALE"}}}},
		{Name: "bad", Columns: []*schema.Column{{Name: "status", Enums: []string{"on_sale"}}}},
	}
	problems := Tables(tables)
	if len(problems) != 2 {
		t.Fatalf("要抓到 bad 表的兩個問題（選項小寫、沒有時間欄位），得到 %v", problems)
	}
	for _, p := range problems {
		if !strings.Contains(p.File, "bad") {
			t.Errorf("只有 bad 表有問題：%s", p)
		}
	}
}

func TestMigrations(t *testing.T) {
	dir := t.TempDir()
	os.WriteFile(filepath.Join(dir, "1_add.sql"), []byte(`ALTER TABLE a ADD COLUMN b int;`), 0o644)
	os.WriteFile(filepath.Join(dir, "2_drop.sql"), []byte(`ALTER TABLE a DROP COLUMN b;`), 0o644)
	os.WriteFile(filepath.Join(dir, "3_drop_ok.sql"), []byte("-- 刪除原因：欄位搬到別張表了\nDROP TABLE old;"), 0o644)
	problems, err := Migrations(dir)
	if err != nil {
		t.Fatal(err)
	}
	if len(problems) != 1 || !strings.HasSuffix(problems[0].File, "2_drop.sql") {
		t.Errorf("只有沒寫原因的刪除要被抓到，得到 %v", problems)
	}
}

func TestCoverage(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "apps/shop/sql.go")
	os.MkdirAll(filepath.Dir(path), 0o755)
	os.WriteFile(path, []byte("package shop\n\nfunc tested() {\n\t_ = 1\n}\n\nfunc untested() {\n\t_ = 2\n}\n"), 0o644)
	profile := filepath.Join(root, "cover.out")
	os.WriteFile(profile, []byte("mode: set\nlean-backend/apps/shop/sql.go:3.15,5.2 1 1\nlean-backend/apps/shop/sql.go:7.17,9.2 1 0\n"), 0o644)
	problems, err := Coverage(root, profile)
	if err != nil {
		t.Fatal(err)
	}
	if len(problems) != 1 || !strings.Contains(problems[0].Msg, "untested") {
		t.Errorf("只有沒被測試跑到的函式要被抓到，得到 %v", problems)
	}
}
