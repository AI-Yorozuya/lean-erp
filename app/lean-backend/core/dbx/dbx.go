// Package dbx 是資料庫：連線池、交易、直接寫 SQL。
//
// 交易只有一種寫法：db.WithTx。裡面拿到的 tx 可以交給 ent（dbx.TxDriver）、
// 直接下 SQL（dbx.Select、tx.ExecContext）。
package dbx

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"entgo.io/ent/dialect"
	entsql "entgo.io/ent/dialect/sql"
	_ "github.com/jackc/pgx/v5/stdlib" // 註冊 "pgx" 這個 database/sql 驅動
	"github.com/jmoiron/sqlx"
)

// DB 是整個程式共用的資料庫入口，main.go 開一個。
type DB struct {
	pool *sql.DB
}

// 連線不會一直留著：資料庫重開、中間的網路設備切掉閒置連線之後，舊的連線會自己換掉。
const (
	connMaxLifetime = 30 * time.Minute // 一條連線最多用多久
	connMaxIdleTime = 5 * time.Minute  // 閒著多久就關掉
)

// Open 開連線池（第一次用到才真的連）。maxConns 是同時最多幾條連線。
func Open(url string, maxConns int) *DB {
	pool, err := sql.Open("pgx", url)
	if err != nil {
		panic(err) // 只有驅動沒註冊才會錯，是程式寫錯
	}
	pool.SetMaxOpenConns(maxConns)
	pool.SetMaxIdleConns(maxConns)
	pool.SetConnMaxLifetime(connMaxLifetime)
	pool.SetConnMaxIdleTime(connMaxIdleTime)
	return &DB{pool: pool}
}

// Pool 是底下的連線池，給 migration 和 session 這種不走交易的東西用。
func (d *DB) Pool() *sql.DB { return d.pool }

// Querier 是 *sql.DB 和 *sql.Tx 都有的方法，直接寫 SQL 的函式收這個。
type Querier interface {
	QueryContext(ctx context.Context, query string, args ...any) (*sql.Rows, error)
	ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error)
}

// Q 是不開交易時下 SQL 用的。
func (d *DB) Q() Querier { return d.pool }

// Driver 是不開交易時給 ent 用的：gen.NewClient(gen.Driver(db.Driver()))。
func (d *DB) Driver() dialect.Driver {
	return entsql.OpenDB(dialect.Postgres, d.pool)
}

// WithTx 開一個交易跑 fn：fn 回錯或 panic 就 rollback，否則 commit。
//
// fn 裡只用拿到的 tx：ent 用 store.InTx(tx)，直接寫的 SQL 把 tx 傳進去。
// 平常那個 ent client 和 db.Q() 走的是另一條連線，不在這個交易裡：看不到交易裡還沒 commit 的資料，
// 交易 rollback 它寫的也不會退；再呼叫一次 WithTx 開的也是另一個獨立的交易。check 會擋這幾種寫法。
func (d *DB) WithTx(ctx context.Context, fn func(tx *sql.Tx) error) (err error) {
	tx, err := d.pool.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() {
		if p := recover(); p != nil {
			_ = tx.Rollback()
			panic(p)
		}
		if err != nil {
			_ = tx.Rollback()
			return
		}
		err = tx.Commit()
	}()
	return fn(tx)
}

// TxDriver 讓 ent 走這個交易：gen.NewClient(gen.Driver(dbx.TxDriver(tx)))。
func TxDriver(tx *sql.Tx) dialect.Driver {
	return txDriver{Conn: entsql.Conn{ExecQuerier: tx}}
}

type txDriver struct {
	entsql.Conn
}

func (d txDriver) Dialect() string { return dialect.Postgres }
func (d txDriver) Close() error    { return nil }
func (d txDriver) Tx(context.Context) (dialect.Tx, error) {
	return dialect.NopTx(d), nil
}

// Select 跑一句查詢，每一列照欄位名字放進 T（T 的欄位用 `db:"欄位名"` 標）。掃描用 sqlx。
// 不靠順序；查回來的欄位在 T 裡找不到就回錯，不會悄悄丟掉。
// 查不到資料回空的 slice（轉成 JSON 是 []），不回 nil。
func Select[T any](ctx context.Context, q Querier, query string, args ...any) ([]T, error) {
	rows, err := q.QueryContext(ctx, query, args...) //nolint:rowserrcheck // sqlx.StructScan 讀完會看 rows.Err()
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []T{}
	if err := sqlx.StructScan(rows, &out); err != nil {
		return nil, fmt.Errorf("dbx.Select：%w", err)
	}
	return out, nil
}
