package dbx_test

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"testing/fstest"

	"lean-backend/core/dbx"
	"lean-backend/core/testkit"
)

var ctx = context.Background()

type numberRow struct {
	N int `db:"n"`
}

func TestSelectReturnsEmptySliceWhenNoRows(t *testing.T) {
	db := testkit.DB(t, fstest.MapFS{})

	rows, err := dbx.Select[numberRow](ctx, db.Q(), `SELECT 1 AS n WHERE false`)
	if err != nil {
		t.Fatal(err)
	}
	if encoded, _ := json.Marshal(rows); string(encoded) != "[]" {
		t.Errorf("查不到資料要回空陣列，前端才不會拿到 null：%s", encoded)
	}

	rows, err = dbx.Select[numberRow](ctx, db.Q(), `SELECT 7 AS n`)
	if err != nil || len(rows) != 1 || rows[0].N != 7 {
		t.Errorf("有資料要照欄位名字放進 struct：%+v %v", rows, err)
	}
}

func TestWithTxCommitsOrRollsBack(t *testing.T) {
	db := testkit.DB(t, fstest.MapFS{})
	if _, err := db.Q().ExecContext(ctx, `CREATE TABLE notes (body text)`); err != nil {
		t.Fatal(err)
	}
	count := func() (n int) {
		if err := db.Pool().QueryRowContext(ctx, `SELECT COUNT(*) FROM notes`).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	insert := func(tx *sql.Tx) error {
		_, err := tx.ExecContext(ctx, `INSERT INTO notes VALUES ('x')`)
		return err
	}

	failed := errors.New("後面的步驟失敗了")
	err := db.WithTx(ctx, func(tx *sql.Tx) error {
		if err := insert(tx); err != nil {
			return err
		}
		return failed
	})
	if !errors.Is(err, failed) || count() != 0 {
		t.Errorf("fn 回錯要 rollback，錯要原樣回來：err=%v 筆數=%d", err, count())
	}

	func() {
		defer func() { _ = recover() }()
		_ = db.WithTx(ctx, func(tx *sql.Tx) error {
			_ = insert(tx)
			panic("炸了")
		})
	}()
	if count() != 0 {
		t.Errorf("fn panic 要 rollback：筆數=%d", count())
	}

	seenOutside := -1
	err = db.WithTx(ctx, func(tx *sql.Tx) error {
		if err := insert(tx); err != nil {
			return err
		}
		seenOutside = count() // count 走的是連線池，不在這個交易裡
		return nil
	})
	if err != nil || count() != 1 {
		t.Errorf("fn 沒回錯要 commit：err=%v 筆數=%d", err, count())
	}
	if seenOutside != 0 {
		t.Errorf("交易還沒 commit，別的連線不能看到裡面寫的資料：看到 %d 筆", seenOutside)
	}
}

func TestSelectRejectsMismatchedColumns(t *testing.T) {
	db := testkit.DB(t, fstest.MapFS{})

	_, err := dbx.Select[numberRow](ctx, db.Q(), `SELECT 1 AS n, 'x' AS name`)
	if err == nil {
		t.Error("查回來的欄位比 struct 多，要回錯，不能悄悄丟掉")
	}
	_, err = dbx.Select[numberRow](ctx, db.Q(), `SELECT 1 AS total`)
	if err == nil || !strings.Contains(err.Error(), "total") {
		t.Errorf("欄位名字對不上要回錯，並說是哪一個：%v", err)
	}
}

func TestSelectReadsSumsOverTwoBillion(t *testing.T) {
	db := testkit.DB(t, fstest.MapFS{})
	if _, err := db.Q().ExecContext(ctx, `CREATE TABLE items (price int, stock int)`); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Q().ExecContext(ctx, `INSERT INTO items VALUES (3000, 1000000), (100, 2)`); err != nil {
		t.Fatal(err)
	}

	rows, err := dbx.Select[numberRow](ctx, db.Q(), `SELECT SUM(price::bigint * stock)::bigint AS n FROM items`)
	if err != nil || len(rows) != 1 || rows[0].N != 3_000_000_200 {
		t.Errorf("加總超過 32 位元整數（約 21 億）也要讀得出來：%+v %v", rows, err)
	}
}
