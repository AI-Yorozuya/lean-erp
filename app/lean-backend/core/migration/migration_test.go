package migration_test

import (
	"context"
	"strings"
	"testing"
	"testing/fstest"

	atlas "ariga.io/atlas/sql/migrate"

	"lean-backend/core/migration"
	"lean-backend/core/testkit"
)

var ctx = context.Background()

// folder 組出一個 migration 資料夾：給的 SQL 檔，加上對得上的 atlas.sum。
func folder(t *testing.T, files map[string]string) fstest.MapFS {
	t.Helper()
	dir := atlas.OpenMemDir(t.Name())
	t.Cleanup(func() { _ = dir.Close() })
	out := fstest.MapFS{}
	for name, body := range files {
		if err := dir.WriteFile(name, []byte(body)); err != nil {
			t.Fatal(err)
		}
		out[name] = &fstest.MapFile{Data: []byte(body)}
	}
	sum, err := dir.Checksum()
	if err != nil {
		t.Fatal(err)
	}
	text, err := sum.MarshalText()
	if err != nil {
		t.Fatal(err)
	}
	out[atlas.HashFileName] = &fstest.MapFile{Data: text}
	return out
}

const (
	createNotes = "-- +goose Up\nCREATE TABLE notes (id int PRIMARY KEY, body text);\n"
	createTags  = "-- +goose Up\nCREATE TABLE tags (id int PRIMARY KEY);\n"
)

func TestApplyRunsEachFileOnce(t *testing.T) {
	db := testkit.DB(t, fstest.MapFS{})
	files := folder(t, map[string]string{"20260101000000_notes.sql": createNotes, "20260102000000_tags.sql": createTags})

	applied, err := migration.Apply(ctx, db.Pool(), files)
	if err != nil || strings.Join(applied, ",") != "20260101000000_notes.sql,20260102000000_tags.sql" {
		t.Fatalf("第一次要照檔名順序全部套用：%v %v", applied, err)
	}
	applied, err = migration.Apply(ctx, db.Pool(), files)
	if err != nil || len(applied) != 0 {
		t.Errorf("套過的不能再套一次：%v %v", applied, err)
	}
}

func TestApplyRefusesHandEditedFile(t *testing.T) {
	db := testkit.DB(t, fstest.MapFS{})
	files := folder(t, map[string]string{"20260101000000_notes.sql": createNotes})
	files["20260101000000_notes.sql"] = &fstest.MapFile{Data: []byte(createNotes + "DROP TABLE notes;\n")}

	_, err := migration.Apply(ctx, db.Pool(), files)
	if err == nil || !strings.Contains(err.Error(), "makemigrations --hash") {
		t.Errorf("檔被手改過、指紋對不上，要拒絕套用，訊息要寫怎麼修：%v", err)
	}
}

func TestApplyStopsAtBrokenFileAndKeepsEarlierOnes(t *testing.T) {
	db := testkit.DB(t, fstest.MapFS{})
	files := folder(t, map[string]string{
		"20260101000000_notes.sql":  createNotes,
		"20260102000000_broken.sql": "-- +goose Up\nCREATE TABLE tags (id int PRIMARY KEY);\nSELECT * FROM no_such_table;\n",
	})

	applied, err := migration.Apply(ctx, db.Pool(), files)
	if err == nil || strings.Join(applied, ",") != "20260101000000_notes.sql" {
		t.Errorf("壞掉的檔要回錯，前面套成功的要回報：%v %v", applied, err)
	}
	var tags *string
	if err := db.Pool().QueryRowContext(ctx, `SELECT to_regclass('tags')::text`).Scan(&tags); err != nil || tags != nil {
		t.Errorf("壞掉的那個檔要整個退回，不能留一半：tags=%v err=%v", tags, err)
	}
}

func TestNoTransactionFileCanBuildIndexConcurrently(t *testing.T) {
	db := testkit.DB(t, fstest.MapFS{})
	index := "CREATE INDEX CONCURRENTLY notes_body ON notes (body);\n"

	inTx := folder(t, map[string]string{"20260101000000_notes.sql": createNotes, "20260102000000_index.sql": "-- +goose Up\n" + index})
	if _, err := migration.Apply(ctx, db.Pool(), inTx); err == nil {
		t.Error("CREATE INDEX CONCURRENTLY 不能在交易裡跑，沒標 NO TRANSACTION 應該要失敗")
	}
	marked := folder(t, map[string]string{"20260101000000_notes.sql": createNotes, "20260102000000_index.sql": "-- +goose NO TRANSACTION\n-- +goose Up\n" + index})
	if applied, err := migration.Apply(ctx, db.Pool(), marked); err != nil || len(applied) != 1 {
		t.Errorf("標了 -- +goose NO TRANSACTION 的檔不包交易，要套得上：%v %v", applied, err)
	}
}

func TestOlderFileAddedLaterIsRefused(t *testing.T) {
	db := testkit.DB(t, fstest.MapFS{})
	if _, err := migration.Apply(ctx, db.Pool(), folder(t, map[string]string{"20260102000000_tags.sql": createTags})); err != nil {
		t.Fatal(err)
	}
	both := folder(t, map[string]string{"20260101000000_notes.sql": createNotes, "20260102000000_tags.sql": createTags})
	if _, err := migration.Apply(ctx, db.Pool(), both); err == nil {
		t.Error("後來才冒出一個時間比較早的檔（兩個人各自產生、合併進來），要拒絕，不能悄悄插隊套用")
	}
}
