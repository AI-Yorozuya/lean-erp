// Package logx 是 log：一律走 slog，密碼和 token 換成星號，每個請求有一個 request id。
package logx

import (
	"context"
	"crypto/rand"
	"io"
	"log/slog"
	"net/http"
	"os"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"
)

var sensitive = []string{"password", "passwd", "secret", "token", "api_key", "apikey", "authorization", "cookie", "sessionid"}

var pattern = regexp.MustCompile(`(?i)(["']?(?:` + strings.Join(sensitive, "|") + `)["']?\s*[:=]\s*)(["']?)([^"'\s,&}]+)`)

// Mask 把文字裡「password=xxx」「"token": "xxx"」這類的值換成 ***。
func Mask(text string) string {
	return pattern.ReplaceAllString(text, "${1}${2}***")
}

// Setup 把預設的 slog 換成會遮蔽的。main.go 讀完設定後呼叫一次。
// debug 是本機開發：一筆印成一行文字。正式環境一筆印成一行 JSON，給收 log 的工具讀。
func Setup(debug bool) {
	slog.SetDefault(slog.New(newHandler(os.Stderr, debug)))
}

func newHandler(w io.Writer, debug bool) slog.Handler {
	options := &slog.HandlerOptions{ReplaceAttr: maskAttr}
	if debug {
		return requestIDHandler{slog.NewTextHandler(w, options)}
	}
	return requestIDHandler{slog.NewJSONHandler(w, options)}
}

// maskAttr 是 slog 的 ReplaceAttr：每個欄位印出去之前都會經過它，訊息也算一個（名字是 msg）。
// 名字像密碼的（或放在名字像密碼的群組裡）整個換掉，文字裡夾帶的也換掉。數字、布林、時間原樣留著。
func maskAttr(groups []string, a slog.Attr) slog.Attr {
	if isSensitive(a.Key) || slices.ContainsFunc(groups, isSensitive) {
		return slog.String(a.Key, "***")
	}
	switch a.Value.Kind() {
	case slog.KindString, slog.KindAny: // KindAny 是 error、struct 這類，轉成文字再遮
		return slog.String(a.Key, Mask(a.Value.String()))
	}
	return a
}

func isSensitive(name string) bool {
	name = strings.ToLower(name)
	return slices.ContainsFunc(sensitive, func(word string) bool { return strings.Contains(name, word) })
}

// requestIDHandler 在 ctx 是某個請求的時候，替那一筆 log 加上 request_id。
type requestIDHandler struct {
	slog.Handler
}

func (h requestIDHandler) Handle(ctx context.Context, r slog.Record) error {
	if id := RequestID(ctx); id != "" {
		r.AddAttrs(slog.String("request_id", id))
	}
	return h.Handler.Handle(ctx, r)
}

func (h requestIDHandler) WithAttrs(attrs []slog.Attr) slog.Handler {
	return requestIDHandler{h.Handler.WithAttrs(attrs)}
}

func (h requestIDHandler) WithGroup(name string) slog.Handler {
	return requestIDHandler{h.Handler.WithGroup(name)}
}

// RequestIDHeader 是帶 request id 的標頭：請求帶了就沿用，回應一定會帶。
const RequestIDHeader = "X-Request-ID"

type requestIDKey struct{}

// RequestID 是這個請求的 id；ctx 不是某個請求的就回空字串。
func RequestID(ctx context.Context) string {
	id, _ := ctx.Value(requestIDKey{}).(string)
	return id
}

var validRequestID = regexp.MustCompile(`^[A-Za-z0-9._-]{1,64}$`)

// Requests 是 chi 的 middleware：給每個請求一個 request id，記一筆（方法、路徑、狀態碼、花多久，加上 AddRequestAttrs 補的訪客 IP、登入的是誰）。
// 只記路徑，不記 query string 和內容。
// 處理請求的程式用 slog.InfoContext(ctx, ...) 這類帶 ctx 的函式，log 就會帶同一個 request_id。
func Requests(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		id := r.Header.Get(RequestIDHeader) // 前面的代理給過 id 就沿用；格式不對的不收，免得亂寫進 log
		if !validRequestID.MatchString(id) {
			id = rand.Text()
		}
		extra := &requestAttrs{}
		ctx := context.WithValue(r.Context(), requestIDKey{}, id)
		ctx = context.WithValue(ctx, requestAttrsKey{}, extra)
		w.Header().Set(RequestIDHeader, id)

		rec := &statusRecorder{ResponseWriter: w, status: http.StatusOK}
		next.ServeHTTP(rec, r.WithContext(ctx))
		attrs := []slog.Attr{slog.String("method", r.Method), slog.String("path", r.URL.Path), slog.Int("status", rec.status),
			slog.Int64("ms", time.Since(start).Milliseconds())}
		slog.LogAttrs(ctx, slog.LevelInfo, "請求", append(attrs, extra.get()...)...)
	})
}

type requestAttrsKey struct{}

// requestAttrs 是裡面那幾層補上來、要記在這個請求那一筆 log 的欄位。
// 加鎖：handler 自己開的 goroutine 也可能呼叫 AddRequestAttrs。
type requestAttrs struct {
	mu    sync.Mutex
	attrs []slog.Attr
}

func (a *requestAttrs) get() []slog.Attr {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.attrs
}

// AddRequestAttrs 把欄位加到這個請求最後那一筆「請求」log。Requests 在最外層，
// 裡面才知道的事（訪客 IP、登入的是誰）靠這個補上去。ctx 不是某個請求的就什麼都不做。
func AddRequestAttrs(ctx context.Context, attrs ...slog.Attr) {
	a, _ := ctx.Value(requestAttrsKey{}).(*requestAttrs)
	if a == nil {
		return
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	a.attrs = append(a.attrs, attrs...)
}

type statusRecorder struct {
	http.ResponseWriter
	status int
}

func (r *statusRecorder) WriteHeader(status int) {
	r.status = status
	r.ResponseWriter.WriteHeader(status)
}

func (r *statusRecorder) Unwrap() http.ResponseWriter { return r.ResponseWriter }
