package cli

import (
	"context"
	"testing"
	"testing/fstest"

	"lean-backend/core/testkit"
)

func TestE2EResetNeedsAllThreeDoors(t *testing.T) {
	if err := allowE2EReset(Project{Debug: true, E2E: true}, "lean_erp_e2e"); err != nil {
		t.Errorf("三道門都過要能清：%v", err)
	}
	for why, refused := range map[string]error{
		"正式環境":             allowE2EReset(Project{Debug: false, E2E: true}, "lean_erp_e2e"),
		"本機開發那一套":          allowE2EReset(Project{Debug: true, E2E: false}, "lean_erp_e2e"),
		"資料庫名字不是 _e2e 結尾的": allowE2EReset(Project{Debug: true, E2E: true}, "lean_erp"),
	} {
		if refused == nil {
			t.Errorf("%s要拒絕，不能清", why)
		}
	}
}

func TestTruncateAllKeepsTablesAndMigrations(t *testing.T) {
	ctx := context.Background()
	db := testkit.DB(t, fstest.MapFS{}).Pool()
	for _, query := range []string{
		"CREATE TABLE goose_db_version (id int)", "INSERT INTO goose_db_version VALUES (1)",
		`CREATE TABLE people (id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY, name text)`,
		`CREATE TABLE pets (owner int REFERENCES people (id))`,
		"INSERT INTO people (name) VALUES ('小美'), ('小陳')", "INSERT INTO pets VALUES (1)",
		"TRUNCATE pets", "INSERT INTO pets VALUES (2)",
	} {
		if _, err := db.ExecContext(ctx, query); err != nil {
			t.Fatal(err)
		}
	}
	if err := truncateAll(ctx, db); err != nil {
		t.Fatal(err)
	}
	var people, pets, versions, next int
	if err := db.QueryRowContext(ctx, "SELECT (SELECT count(*) FROM people), (SELECT count(*) FROM pets), (SELECT count(*) FROM goose_db_version)").Scan(&people, &pets, &versions); err != nil {
		t.Fatal(err)
	}
	if people != 0 || pets != 0 || versions != 1 {
		t.Errorf("資料要清空、套過的 migration 紀錄要留著：people %d、pets %d、migration %d", people, pets, versions)
	}
	if err := db.QueryRowContext(ctx, "INSERT INTO people (name) VALUES ('王老闆') RETURNING id").Scan(&next); err != nil || next != 1 {
		t.Errorf("id 要從 1 重新開始：%d %v", next, err)
	}
}
