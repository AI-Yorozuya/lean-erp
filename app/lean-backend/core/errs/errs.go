// Package errs 是 API 唯一的錯誤格式，照 RFC 9457（Problem Details）：
//
//	Content-Type: application/problem+json
//	{"title": "Not Found", "status": 404, "detail": "找不到這個商品", "code": "NOT_FOUND"}
//
// title、status 是 RFC 9457 的欄位；沒有 type，照 RFC 就是 about:blank，所以 title 是狀態碼的英文名字。
// detail 是給人看的話，code 是給程式判斷的字（RFC 9457 允許的擴充欄位）。
//
// service 碰到錯一律回這裡的函式（BadRequest、NotFound…）。
// huma 自己擋下的（送來的格式不對）和資料庫擋下的（刪除被擋、違反約束、重複）
// 也會轉成同一個格式，app 不用自己接。
package errs

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strings"

	"github.com/danielgtaylor/huma/v2"
	"github.com/jackc/pgx/v5/pgconn"
)

// Error 是回給前端的錯誤。Errors 只有送來的格式不對時才有，列出哪個欄位錯了。
type Error struct {
	Status int          `json:"status"`
	Detail string       `json:"detail"`
	Code   string       `json:"code,omitempty"`
	Errors []FieldError `json:"errors,omitempty"`
}

// FieldError 是格式錯誤裡的一個欄位。
type FieldError struct {
	Location string `json:"location"`
	Message  string `json:"message"`
}

func (e *Error) Error() string  { return e.Detail }
func (e *Error) GetStatus() int { return e.Status }

// ContentType 讓 huma 回這個錯誤時用 application/problem+json。
func (e *Error) ContentType(ct string) string {
	if ct == "application/json" {
		return ContentType
	}
	return ct
}

// ContentType 是錯誤回應的 Content-Type。不經過 huma 寫錯誤的地方（找不到網址、panic）也要用它。
const ContentType = "application/problem+json"

// MarshalJSON 補上 title：照 status 算，status 改了 title 也跟著對。
func (e *Error) MarshalJSON() ([]byte, error) {
	type fields Error // 沒有方法的同一個 struct，不然會一直呼叫回這裡
	return json.Marshal(struct {
		Title string `json:"title"`
		*fields
	}{title(e.Status), (*fields)(e)})
}

func title(status int) string {
	if status == statusClientClosed {
		return "Client Closed Request"
	}
	return http.StatusText(status)
}

func newError(status int, detail string, code []string) *Error {
	e := &Error{Status: status, Detail: detail}
	if len(code) > 0 {
		e.Code = code[0]
	}
	return e
}

// BadRequest 400：資料不對、不能這樣做。
func BadRequest(detail string, code ...string) *Error { return newError(400, detail, code) }

// Unauthorized 401：沒登入、帳密不對。
func Unauthorized(detail string, code ...string) *Error { return newError(401, detail, code) }

// Forbidden 403：登入了但沒權限。
func Forbidden(detail string, code ...string) *Error { return newError(403, detail, code) }

// NotFound 404：找不到這筆資料。
func NotFound(detail string, code ...string) *Error { return newError(404, detail, code) }

// Conflict 409：跟現有的資料打架（重複、數量不夠、狀態已經變了）。
func Conflict(detail string, code ...string) *Error { return newError(409, detail, code) }

// TooManyRequests 429：太頻繁。
func TooManyRequests(detail string, code ...string) *Error { return newError(429, detail, code) }

// ServiceUnavailable 503：要用的外部服務還沒設定或暫時連不上。
func ServiceUnavailable(detail string, code ...string) *Error { return newError(503, detail, code) }

// Internal 500：沒預期的錯。只給核心用（接住 panic、handler 回了不認得的錯）；service 不回這個。
func Internal() *Error { return newError(500, "伺服器出錯了", []string{"SERVER_ERROR"}) }

// FromDB 把 Postgres 擋下的錯轉成友善的錯誤；不是這幾種就回 nil。
func FromDB(err error) *Error {
	return fromDB(err, false)
}

// fromDB 的 deleting 是「這個請求是 DELETE」。
// 外鍵擋下來有兩種：刪的那一筆還有別的紀錄在用、新寫的那一筆指到不存在的資料。
// 刪除規則是 RESTRICT 的外鍵，Postgres 18 起刪除被擋有自己的錯誤碼 23001。
// 其他情況（Postgres 17 以前，或刪除規則不是 RESTRICT）兩種的錯誤碼都是 23503，
// 只有訊息不同，而訊息會照資料庫的語系翻譯。所以先看請求是不是 DELETE，再看英文訊息。
func fromDB(err error, deleting bool) *Error {
	var pg *pgconn.PgError
	if !errors.As(err, &pg) {
		return nil
	}
	switch pg.Code {
	case "23001": // 外鍵（RESTRICT）：刪的那一筆還有別的紀錄在用
		return deleteBlocked()
	case "23503": // 外鍵
		if deleting || strings.Contains(pg.Message, "delete") {
			return deleteBlocked()
		}
		return BadRequest("指到的資料不存在", "INVALID_REFERENCE")
	case "23514": // CHECK 約束
		return BadRequest("資料不符合規則", "CONSTRAINT_VIOLATED:"+pg.ConstraintName)
	case "23505": // 唯一
		return Conflict("已經有一筆一樣的資料", "DUPLICATE:"+pg.ConstraintName)
	}
	return nil
}

func deleteBlocked() *Error {
	return BadRequest("這筆資料還有別的紀錄在用，不能刪：先處理那些紀錄再刪。", "DELETE_BLOCKED")
}

// statusCode 把狀態碼的英文名字轉成 code，例如 406 → NOT_ACCEPTABLE。
func statusCode(status int) string {
	return strings.ToUpper(strings.NewReplacer(" ", "_", "-", "_", "'", "").Replace(http.StatusText(status)))
}

// Install 把 huma 產生錯誤的方式換成上面的格式。web.New 會呼叫，app 不用管。
func Install() {
	huma.NewError = func(status int, msg string, errList ...error) huma.StatusError {
		return convert(context.Background(), false, status, msg, errList)
	}
	huma.NewErrorWithContext = func(ctx huma.Context, status int, msg string, errList ...error) huma.StatusError {
		return convert(ctx.Context(), ctx.Method() == http.MethodDelete, status, msg, errList)
	}
}

// statusClientClosed 是「對方中途斷線」。HTTP 標準沒有這個狀態碼，499 是 nginx 的慣例；
// 回應沒人收，這個數字只會出現在請求的 log 裡。
const statusClientClosed = 499

// convert 把 huma 的錯誤轉成 Error。ctx 是這個請求的（log 才帶得到 request_id），deleting 是請求是不是 DELETE。
func convert(ctx context.Context, deleting bool, status int, msg string, errList []error) *Error {
	switch {
	case status == http.StatusUnprocessableEntity || status == http.StatusBadRequest:
		e := BadRequest("送出的資料格式不對", "INVALID_INPUT")
		for _, err := range errList {
			var d huma.ErrorDetailer
			if errors.As(err, &d) {
				detail := d.ErrorDetail()
				e.Errors = append(e.Errors, FieldError{Location: detail.Location, Message: detail.Message})
			} else if err != nil {
				e.Errors = append(e.Errors, FieldError{Message: err.Error()})
			}
		}
		return e
	case status >= 500:
		for _, err := range errList {
			if e := fromDB(err, deleting); e != nil {
				return e
			}
			if errors.Is(err, context.DeadlineExceeded) { // 超過 web.RequestTimeout
				slog.ErrorContext(ctx, "請求跑太久，被取消了", "error", err)
				return newError(http.StatusGatewayTimeout, "處理太久，請再試一次", []string{"TIMEOUT"})
			}
			if errors.Is(err, context.Canceled) { // 對方中途斷線：不是伺服器的錯，回應也沒人收
				slog.InfoContext(ctx, "請求做到一半，對方斷線了", "error", err)
				return newError(statusClientClosed, "請求被取消了", []string{"CLIENT_CLOSED"})
			}
		}
		slog.ErrorContext(ctx, "伺服器出錯", "status", status, "msg", msg, "errors", errors.Join(errList...))
		e := Internal()
		e.Status = status
		return e
	case status == http.StatusRequestEntityTooLarge:
		return newError(status, "送出的內容太大", []string{"BODY_TOO_LARGE"})
	case status == http.StatusUnsupportedMediaType:
		return newError(status, "不收這種 Content-Type：用 application/json 送", []string{"UNSUPPORTED_MEDIA_TYPE"})
	default:
		return newError(status, msg, []string{statusCode(status)})
	}
}
