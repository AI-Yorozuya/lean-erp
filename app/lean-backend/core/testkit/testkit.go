// Package testkit 是測試用的：每支測試有自己的資料庫，跑完丟掉；打 API 的測試有一個小 client。
package testkit

import (
	"bytes"
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"testing"

	"github.com/peterldowns/pgtestdb"

	"lean-backend/core/dbx"
	"lean-backend/core/migration"
)

// DB 回傳一個全新的資料庫給這支測試用（pgtestdb），測試結束就丟掉；測試失敗時留著，可以連進去看。
// 資料庫是從套好 migration 的範本複製的：migration 檔沒變就不用重套，檔一變就從空的資料庫全部重套一次。
// TEST_DATABASE_URL（預設本機 docker compose 的 Postgres）只用來連上去開新的資料庫，網址裡那個資料庫不會被動到。
func DB(t testing.TB, migrations fs.FS) *dbx.DB {
	t.Helper()
	server, err := url.Parse(serverURL())
	if err != nil {
		t.Fatalf("TEST_DATABASE_URL 不是網址：%v", err)
	}
	password, _ := server.User.Password()
	created := pgtestdb.Custom(t, pgtestdb.Config{
		DriverName: "pgx",
		Host:       server.Hostname(),
		Port:       server.Port(),
		User:       server.User.Username(),
		Password:   password,
		Database:   strings.TrimPrefix(server.Path, "/"),
		Options:    server.RawQuery,
	}, migrator{migrations})
	db := dbx.Open(created.URL(), 5)
	t.Cleanup(func() { _ = db.Pool().Close() }) // 連線要先關，pgtestdb 才丟得掉這個資料庫
	return db
}

// serverURL 是測試連 Postgres 用的網址。
func serverURL() string {
	if raw := os.Getenv("TEST_DATABASE_URL"); raw != "" {
		return raw
	}
	return "postgres://postgres:postgres@localhost:5434/postgres?sslmode=disable"
}

// migrator 告訴 pgtestdb 範本資料庫怎麼建：套用全部的 migration。
type migrator struct {
	files fs.FS
}

// Hash 是 migration 檔內容的指紋：一樣就沿用上次建好的範本。
func (m migrator) Hash() (string, error) {
	hash := sha256.New()
	err := fs.WalkDir(m.files, ".", func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		body, err := fs.ReadFile(m.files, path)
		fmt.Fprintf(hash, "%s %d\n", path, len(body))
		hash.Write(body)
		return err
	})
	return hex.EncodeToString(hash.Sum(nil)), err
}

func (m migrator) Migrate(ctx context.Context, db *sql.DB, _ pgtestdb.Config) error {
	_, err := migration.Apply(ctx, db, m.files)
	return err
}

// Client 是打 API 的測試用的：會記住 cookie，送和收都是 JSON。
type Client struct {
	t      testing.TB
	server *httptest.Server
	http   *http.Client
}

// NewClient 把 handler 跑起來。測試結束自動關掉。
func NewClient(t testing.TB, handler http.Handler) *Client {
	t.Helper()
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)
	jar, _ := cookiejar.New(nil)
	return &Client{t: t, server: server, http: &http.Client{Jar: jar}}
}

// SetCookie 塞一個 cookie，給「假裝登入」的輔助函式用。
func (c *Client) SetCookie(cookie *http.Cookie) {
	req, _ := http.NewRequest(http.MethodGet, c.server.URL, nil)
	c.http.Jar.SetCookies(req.URL, []*http.Cookie{cookie})
}

// Do 送一個請求。body 不是 nil 就轉成 JSON 送；回傳狀態碼和回應內容。
// out 不是 nil 就把回應的 JSON 讀進去。
func (c *Client) Do(method, path string, body, out any) (status int, raw string) {
	c.t.Helper()
	var reader io.Reader
	if body != nil {
		encoded, err := json.Marshal(body)
		if err != nil {
			c.t.Fatalf("轉 JSON 失敗：%v", err)
		}
		reader = bytes.NewReader(encoded)
	}
	req, err := http.NewRequest(method, c.server.URL+path, reader)
	if err != nil {
		c.t.Fatalf("組請求失敗：%v", err)
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := c.http.Do(req)
	if err != nil {
		c.t.Fatalf("%s %s 失敗：%v", method, path, err)
	}
	defer resp.Body.Close()
	data, _ := io.ReadAll(resp.Body)
	if out != nil && len(data) > 0 {
		if err := json.Unmarshal(data, out); err != nil {
			c.t.Fatalf("%s %s 回的不是預期的 JSON：%v\n%s", method, path, err, data)
		}
	}
	return resp.StatusCode, string(data)
}
