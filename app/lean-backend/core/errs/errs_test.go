package errs

import (
	"context"
	"fmt"
	"testing"

	"github.com/danielgtaylor/huma/v2"
	"github.com/jackc/pgx/v5/pgconn"
)

func TestEveryStatusHasDetailAndCode(t *testing.T) {
	Install()
	cases := []struct {
		status int
		code   string
	}{
		{400, "INVALID_INPUT"},
		{422, "INVALID_INPUT"},
		{413, "BODY_TOO_LARGE"},
		{415, "UNSUPPORTED_MEDIA_TYPE"},
		{406, "NOT_ACCEPTABLE"},
		{500, "SERVER_ERROR"},
	}
	for _, c := range cases {
		e, ok := huma.NewError(c.status, "huma 的英文訊息").(*Error)
		if !ok || e.Code != c.code || e.Detail == "" {
			t.Errorf("%d 要有 detail 和 code %s：%+v", c.status, c.code, e)
		}
	}
	for _, status := range []int{413, 415, 500} {
		if e := huma.NewError(status, "huma 的英文訊息").(*Error); e.Detail == "huma 的英文訊息" {
			t.Errorf("%d 的 detail 要是給人看的中文，不是 huma 的訊息：%q", status, e.Detail)
		}
	}
}

func TestForeignKeyErrorDoesNotDependOnMessageLanguage(t *testing.T) {
	// 訊息故意不是英文：資料庫的語系不是英文時，Postgres 給的就是翻譯過的訊息。
	translated := &pgconn.PgError{Code: "23503", Message: "資料表「categories」的更新或刪除違反外鍵約束"}
	if e := fromDB(translated, true); e == nil || e.Code != "DELETE_BLOCKED" {
		t.Errorf("DELETE 請求被外鍵擋下來是「刪除被擋」，不用看訊息寫什麼：%+v", e)
	}
	english := &pgconn.PgError{Code: "23503", Message: `update or delete on table "categories" violates foreign key constraint`}
	if e := fromDB(english, false); e == nil || e.Code != "DELETE_BLOCKED" {
		t.Errorf("不是 DELETE 請求但訊息寫了 delete（例如 PUT 裡面刪了東西），也是「刪除被擋」：%+v", e)
	}
	// Postgres 18 起，刪除規則是 RESTRICT 的外鍵擋下刪除，錯誤碼是 23001。
	restrict := &pgconn.PgError{Code: "23001", Message: "違反外鍵約束的 RESTRICT 設定"}
	if e := fromDB(restrict, false); e == nil || e.Code != "DELETE_BLOCKED" {
		t.Errorf("錯誤碼 23001 是「刪除被擋」：%+v", e)
	}
	insert := &pgconn.PgError{Code: "23503", Message: `insert or update on table "products" violates foreign key constraint`}
	if e := fromDB(insert, false); e == nil || e.Code != "INVALID_REFERENCE" {
		t.Errorf("新寫的資料指到不存在的東西是「指到的資料不存在」：%+v", e)
	}
}

func TestTimeoutIsNotAServerError(t *testing.T) {
	Install()
	e, ok := huma.NewError(500, "unexpected error occurred", fmt.Errorf("查詢被取消：%w", context.DeadlineExceeded)).(*Error)
	if !ok || e.Status != 504 || e.Code != "TIMEOUT" {
		t.Errorf("請求跑超過時間上限要回 504 TIMEOUT，前端才知道可以再試：%+v", e)
	}
}

func TestClientDisconnectIsNotAServerError(t *testing.T) {
	Install()
	e, ok := huma.NewError(500, "unexpected error occurred", fmt.Errorf("查詢被取消：%w", context.Canceled)).(*Error)
	if !ok || e.Status != 499 || e.Code != "CLIENT_CLOSED" {
		t.Errorf("對方中途斷線要記成 499 CLIENT_CLOSED，不能算成伺服器出錯：%+v", e)
	}
}
