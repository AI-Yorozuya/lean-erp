package testkit

import (
	"context"
	"testing"
	"testing/fstest"
)

func TestEveryTestGetsItsOwnDatabase(t *testing.T) {
	ctx := context.Background()
	first, second := DB(t, fstest.MapFS{}), DB(t, fstest.MapFS{})

	if _, err := first.Q().ExecContext(ctx, `CREATE TABLE only_in_first (id int)`); err != nil {
		t.Fatal(err)
	}
	var found *string
	if err := second.Pool().QueryRowContext(ctx, `SELECT to_regclass('only_in_first')::text`).Scan(&found); err != nil {
		t.Fatal(err)
	}
	if found != nil {
		t.Error("一支測試寫的東西，另一支測試的資料庫裡不能看到")
	}

	var firstName, secondName string
	_ = first.Pool().QueryRowContext(ctx, `SELECT current_database()`).Scan(&firstName)
	_ = second.Pool().QueryRowContext(ctx, `SELECT current_database()`).Scan(&secondName)
	if firstName == secondName || firstName == "postgres" {
		t.Errorf("每次要拿到一個新開的資料庫，不是 TEST_DATABASE_URL 連的那一個：%q %q", firstName, secondName)
	}
}
