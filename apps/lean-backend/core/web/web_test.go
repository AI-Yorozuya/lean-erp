package web

import (
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/jackc/pgx/v5/pgconn"

	"lean-backend/core/app"
	"lean-backend/core/errs"
)

type pingOutput struct {
	Body struct {
		Who string `json:"who"`
	}
}

type whoKey struct{}

func ping(ctx context.Context, _ *struct{}) (*pingOutput, error) {
	out := &pingOutput{}
	out.Body.Who, _ = ctx.Value(whoKey{}).(string)
	return out, nil
}

// headerAuth 是測試用的登入方式：帶 X-Who 就算登入。
func headerAuth(ctx huma.Context) (context.Context, error) {
	who := ctx.Header("X-Who")
	if who == "" {
		return nil, errs.Unauthorized("請先登入", "NOT_AUTHENTICATED")
	}
	return context.WithValue(ctx.Context(), whoKey{}, who), nil
}

func serve(t *testing.T, routes func(api huma.API), method, path string, headers ...string) (int, string) {
	t.Helper()
	handler := New(Options{Title: "test", Apps: []app.App{{Name: "t", Routes: routes}}})
	req := httptest.NewRequest(method, path, nil)
	for i := 0; i+1 < len(headers); i += 2 {
		req.Header.Set(headers[i], headers[i+1])
	}
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	return rec.Code, rec.Body.String()
}

func routes(api huma.API) {
	huma.Get(api, "/open", ping, Public)
	staff := Group(api, "/staff", headerAuth)
	huma.Get(staff, "/ping", ping)
}

func TestAuth(t *testing.T) {
	if code, body := serve(t, routes, "GET", "/api/v1/open"); code != 200 {
		t.Errorf("公開的端點要打得到：%d %s", code, body)
	}
	code, body := serve(t, routes, "GET", "/api/v1/staff/ping")
	if code != 401 || !strings.Contains(body, `"code":"NOT_AUTHENTICATED"`) {
		t.Errorf("沒登入要回 401 和 code：%d %s", code, body)
	}
	code, body = serve(t, routes, "GET", "/api/v1/staff/ping", "X-Who", "amy")
	if code != 200 || !strings.Contains(body, `"who":"amy"`) {
		t.Errorf("登入後 handler 要拿得到是誰：%d %s", code, body)
	}
}

func TestErrorsAreProblemDetails(t *testing.T) {
	down := func(context.Context) error { return errors.New("connection refused") }
	handler := New(Options{Title: "test", Ping: down, Apps: []app.App{{Name: "t", Routes: routes}}})
	cases := []struct {
		path, why string
		status    int
		title     string
	}{
		{"/api/v1/nope", "找不到網址（不經過 huma）", 404, "Not Found"},
		{"/api/v1/staff/ping", "沒登入（登入檢查寫的）", 401, "Unauthorized"},
		{"/api/v1/health/ready", "handler 回的錯（huma 寫的）", 503, "Service Unavailable"},
	}
	for _, c := range cases {
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, httptest.NewRequest("GET", c.path, nil))
		if ct := rec.Header().Get("Content-Type"); ct != "application/problem+json" {
			t.Errorf("%s：錯誤回應的 Content-Type 要是 application/problem+json（RFC 9457），現在是 %q", c.why, ct)
		}
		var got map[string]any
		if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
			t.Fatalf("%s：回應不是 JSON：%s", c.why, rec.Body.String())
		}
		if rec.Code != c.status || got["status"] != float64(c.status) || got["title"] != c.title || got["detail"] == "" || got["code"] == "" {
			t.Errorf("%s：要有 RFC 9457 的 title、status，和我們的 detail、code：%d %s", c.why, rec.Code, rec.Body.String())
		}
	}
}

func TestErrorFormat(t *testing.T) {
	code, body := serve(t, routes, "GET", "/api/v1/nope")
	if code != 404 || !strings.Contains(body, `"detail"`) || !strings.Contains(body, `"code":"NOT_FOUND"`) {
		t.Errorf("找不到的網址也要回 detail 和 code：%d %s", code, body)
	}
	code, body = serve(t, routes, "POST", "/api/v1/open")
	if code != http.StatusMethodNotAllowed || !strings.Contains(body, `"detail"`) {
		t.Errorf("方法不對也要回 detail：%d %s", code, body)
	}
	if code, _ := serve(t, routes, "GET", "/api/v1/docs"); code != 404 {
		t.Errorf("沒開 Debug 時 API 文件要關著：%d", code)
	}
}

func TestCrossSiteWritesAreRejected(t *testing.T) {
	post := func(api huma.API) { huma.Post(api, "/write", ping, Public) }
	send := func(options Options, method string, headers ...string) (int, string) {
		options.Title, options.Apps = "test", []app.App{{Name: "t", Routes: post}}
		req := httptest.NewRequest(method, "http://shop.example.com/api/v1/write", nil)
		for i := 0; i+1 < len(headers); i += 2 {
			req.Header.Set(headers[i], headers[i+1])
		}
		rec := httptest.NewRecorder()
		New(options).ServeHTTP(rec, req)
		return rec.Code, rec.Body.String()
	}

	code, body := send(Options{}, "POST", "Sec-Fetch-Site", "cross-site", "Origin", "https://evil.example.com")
	if code != 403 || !strings.Contains(body, `"code":"CROSS_ORIGIN"`) {
		t.Errorf("別的網站發起的寫入要回 403 和 code：%d %s", code, body)
	}
	if code, _ := send(Options{}, "POST", "Origin", "https://evil.example.com"); code != 403 {
		t.Errorf("舊瀏覽器沒帶 Sec-Fetch-Site，Origin 跟自己不一樣也要擋：%d", code)
	}
	if code, _ := send(Options{}, "POST", "Sec-Fetch-Site", "same-origin", "Origin", "http://shop.example.com"); code != 200 {
		t.Errorf("自己的頁面發的要放行：%d", code)
	}
	if code, _ := send(Options{}, "POST"); code != 200 {
		t.Errorf("不是瀏覽器發的（curl、別的伺服器）沒有這兩個標頭，要放行：%d", code)
	}
	trusted := Options{CORSOrigins: []string{"https://admin.example.com"}}
	if code, _ := send(trusted, "POST", "Sec-Fetch-Site", "cross-site", "Origin", "https://admin.example.com"); code != 200 {
		t.Errorf("設定裡允許的前端網址要放行：%d", code)
	}
	if code, _ := send(trusted, "POST", "Sec-Fetch-Site", "cross-site", "Origin", "https://evil.example.com"); code != 403 {
		t.Errorf("不在設定裡的網址還是要擋：%d", code)
	}
	if code, _ := send(Options{Debug: true}, "POST", "Sec-Fetch-Site", "cross-site", "Origin", "http://localhost:5173"); code != 200 {
		t.Errorf("本機開發（Debug）不限來源：%d", code)
	}
}

func TestExternalPostsSkipCrossSiteCheck(t *testing.T) {
	routes := func(api huma.API) {
		huma.Post(api, "/back", ping, Public)
		huma.Post(api, "/write", ping, Public)
	}
	handler := New(Options{Title: "test", Apps: []app.App{{Name: "t", Routes: routes, ExternalPosts: []string{"POST /api/v1/back"}}}})
	send := func(path string) int {
		req := httptest.NewRequest("POST", "http://shop.example.com"+path, nil)
		req.Header.Set("Sec-Fetch-Site", "cross-site")
		req.Header.Set("Origin", "https://pay.example.com")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		return rec.Code
	}
	if code := send("/api/v1/back"); code != 200 {
		t.Errorf("app 登記在 ExternalPosts 的路徑，別的網站送過來要放行：%d", code)
	}
	if code := send("/api/v1/write"); code != 403 {
		t.Errorf("沒登記的路徑照樣擋：%d", code)
	}
}

func TestBadTrustedOriginRefusesToStart(t *testing.T) {
	defer func() {
		message, _ := recover().(string)
		if !strings.Contains(message, "CORS_ALLOWED_ORIGINS") || !strings.Contains(message, "admin.example.com/path") {
			t.Errorf("允許的前端網址寫錯要讓程式起不來，訊息要寫怎麼修：%q", message)
		}
	}()
	New(Options{Title: "test", CORSOrigins: []string{"https://admin.example.com/path"}})
}

func boom(context.Context, *struct{}) (*pingOutput, error) { panic("壞掉了") }

func TestPanicBecomesErrorFormat(t *testing.T) {
	code, body := serve(t, func(api huma.API) { huma.Get(api, "/boom", boom, Public) }, "GET", "/api/v1/boom")
	if code != 500 || !strings.Contains(body, `"code":"SERVER_ERROR"`) || !strings.Contains(body, `"detail"`) {
		t.Errorf("handler panic 也要回 detail 和 code：%d %q", code, body)
	}
	if strings.Contains(body, "壞掉了") {
		t.Errorf("panic 的內容不能回給前端：%q", body)
	}
}

func brokenAuth(huma.Context) (context.Context, error) {
	return nil, errors.New("查 API key 的時候資料庫連不上")
}

func TestAuthFailureIsServerErrorNotUnauthorized(t *testing.T) {
	routes := func(api huma.API) {
		huma.Get(Group(api, "/staff", brokenAuth), "/ping", ping)
	}
	code, body := serve(t, routes, "GET", "/api/v1/staff/ping")
	if code != 500 || !strings.Contains(body, `"code":"SERVER_ERROR"`) {
		t.Errorf("登入檢查自己出錯要回 500，不能說成沒登入：%d %s", code, body)
	}
	if strings.Contains(body, "資料庫連不上") {
		t.Errorf("出錯的細節不能回給前端：%s", body)
	}
}

func TestLiveDoesNotAskTheDatabase(t *testing.T) {
	asked := false
	ping := func(context.Context) error { asked = true; return errors.New("connection refused") }
	rec := httptest.NewRecorder()
	New(Options{Title: "test", Ping: ping}).ServeHTTP(rec, httptest.NewRequest("GET", "/api/v1/health/live", nil))
	if rec.Code != 200 || !strings.Contains(rec.Body.String(), `"status":"ok"`) || asked {
		t.Errorf("存活檢查不問資料庫，資料庫斷了也回 200：資料庫斷了重啟後端也沒用（%d %s，問了資料庫：%v）", rec.Code, rec.Body.String(), asked)
	}
}

func TestReadyAsksTheDatabase(t *testing.T) {
	get := func(ping func(context.Context) error) (int, string) {
		rec := httptest.NewRecorder()
		New(Options{Title: "test", Ping: ping}).ServeHTTP(rec, httptest.NewRequest("GET", "/api/v1/health/ready", nil))
		return rec.Code, rec.Body.String()
	}
	if code, body := get(nil); code != 200 || !strings.Contains(body, `"status":"ok"`) {
		t.Errorf("沒有資料庫要問時，程式活著就回 200：%d %s", code, body)
	}
	if code, body := get(func(context.Context) error { return nil }); code != 200 || !strings.Contains(body, `"status":"ok"`) {
		t.Errorf("資料庫連得上回 200：%d %s", code, body)
	}
	code, body := get(func(context.Context) error { return errors.New("connection refused 10.0.0.5") })
	if code != 503 || !strings.Contains(body, `"code":"DATABASE_DOWN"`) || strings.Contains(body, "10.0.0.5") {
		t.Errorf("資料庫連不上回 503 和 code，細節不回給前端：%d %s", code, body)
	}
}

func referenced(context.Context, *struct{}) (*struct{}, error) {
	// 訊息故意不是英文：資料庫的語系不是英文時，Postgres 給的就是翻譯過的訊息。
	return nil, &pgconn.PgError{Code: "23503", Message: "違反外鍵約束"}
}

func TestForeignKeyErrorFollowsRequestMethod(t *testing.T) {
	routes := func(api huma.API) {
		huma.Delete(api, "/things/{id}", referenced, Public)
		huma.Post(api, "/things", referenced, Public)
	}
	code, body := serve(t, routes, "DELETE", "/api/v1/things/1")
	if code != 400 || !strings.Contains(body, `"code":"DELETE_BLOCKED"`) {
		t.Errorf("DELETE 被外鍵擋下來要回 DELETE_BLOCKED，不管資料庫的訊息是哪種語言：%d %s", code, body)
	}
	code, body = serve(t, routes, "POST", "/api/v1/things")
	if code != 400 || !strings.Contains(body, `"code":"INVALID_REFERENCE"`) {
		t.Errorf("POST 被外鍵擋下來要回 INVALID_REFERENCE：%d %s", code, body)
	}
}

func TestEveryResponseCarriesRequestID(t *testing.T) {
	for _, path := range []string{"/api/v1/open", "/api/v1/nope", "/api/v1/staff/ping"} {
		rec := httptest.NewRecorder()
		New(Options{Title: "test", Apps: []app.App{{Name: "t", Routes: routes}}}).ServeHTTP(rec, httptest.NewRequest("GET", path, nil))
		if rec.Header().Get("X-Request-ID") == "" {
			t.Errorf("%s（%d）的回應沒帶 X-Request-ID：出事時對不到 log", path, rec.Code)
		}
	}
}

func TestEveryResponseCarriesSecurityHeaders(t *testing.T) {
	want := map[string]string{
		"X-Content-Type-Options":  "nosniff",
		"X-Frame-Options":         "DENY",
		"Content-Security-Policy": "frame-ancestors 'none'",
	}
	handler := New(Options{Title: "test", Apps: []app.App{{Name: "t", Routes: routes}}})
	for _, c := range []struct{ method, path string }{
		{"GET", "/api/v1/open"},       // 成功
		{"GET", "/api/v1/nope"},       // 404
		{"GET", "/api/v1/staff/ping"}, // 401
		{"POST", "/api/v1/write"},     // 被擋的跨站寫入
	} {
		req := httptest.NewRequest(c.method, "http://shop.example.com"+c.path, nil)
		req.Header.Set("Sec-Fetch-Site", "cross-site")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		for k, v := range want {
			if got := rec.Header().Get(k); got != v {
				t.Errorf("%s %s（%d）的 %s 是 %q，要是 %q：在 web.go 的 New 把 securityHeaders 掛在最外面幾層", c.method, c.path, rec.Code, k, got, v)
			}
		}
	}
}

func TestRouteWithoutAuthRefusesToStart(t *testing.T) {
	registers := map[string]func(api huma.API){
		"GET":  func(api huma.API) { huma.Get(api, "/forgot", ping) },
		"HEAD": func(api huma.API) { huma.Head(api, "/forgot", ping) },
	}
	for method, register := range registers {
		func() {
			defer func() {
				message, _ := recover().(string)
				if !strings.Contains(message, method+" /forgot") || !strings.Contains(message, "web.Public") {
					t.Errorf("沒說誰能打的 %s 端點要讓程式起不來，訊息要寫怎麼修：%q", method, message)
				}
			}()
			serve(t, register, method, "/api/v1/forgot")
		}()
	}
}

func TestCORSIsClosedUnlessOriginsAreListed(t *testing.T) {
	// 回傳「允許哪個來源」「允不允許帶 cookie」這兩個回應標頭。
	ask := func(options Options, method, origin string) (string, string) {
		options.Title, options.Apps = "test", []app.App{{Name: "t", Routes: routes}}
		req := httptest.NewRequest(method, "http://shop.example.com/api/v1/open", nil)
		req.Header.Set("Origin", origin)
		if method == "OPTIONS" {
			req.Header.Set("Access-Control-Request-Method", "GET")
		}
		rec := httptest.NewRecorder()
		New(options).ServeHTTP(rec, req)
		return rec.Header().Get("Access-Control-Allow-Origin"), rec.Header().Get("Access-Control-Allow-Credentials")
	}

	for _, method := range []string{"GET", "OPTIONS"} {
		if origin, credentials := ask(Options{}, method, "https://evil.example.com"); origin != "" || credentials != "" {
			t.Errorf("正式環境沒設允許的前端網址，%s 不能放行任何來源：Allow-Origin=%q Allow-Credentials=%q", method, origin, credentials)
		}
	}
	listed := Options{CORSOrigins: []string{"https://admin.example.com"}}
	if origin, credentials := ask(listed, "GET", "https://admin.example.com"); origin != "https://admin.example.com" || credentials != "true" {
		t.Errorf("設定裡允許的前端網址要放行、能帶 cookie：Allow-Origin=%q Allow-Credentials=%q", origin, credentials)
	}
	if origin, _ := ask(listed, "GET", "https://evil.example.com"); origin != "" {
		t.Errorf("不在設定裡的網址不能放行：Allow-Origin=%q", origin)
	}
	if origin, _ := ask(Options{Debug: true}, "GET", "http://localhost:5173"); origin != "http://localhost:5173" {
		t.Errorf("本機開發（Debug）不限來源：Allow-Origin=%q", origin)
	}
}

type limitOutput struct {
	Body struct {
		Seconds float64 `json:"seconds"`
	}
}

func timeLeft(ctx context.Context, _ *struct{}) (*limitOutput, error) {
	out := &limitOutput{}
	if at, ok := ctx.Deadline(); ok {
		out.Body.Seconds = time.Until(at).Seconds()
	}
	return out, nil
}

func tooSlow(ctx context.Context, _ *struct{}) (*pingOutput, error) {
	return nil, fmt.Errorf("查詢被取消：%w", context.DeadlineExceeded)
}

func TestEveryRequestHasATimeLimit(t *testing.T) {
	routes := func(api huma.API) {
		huma.Get(api, "/left", timeLeft, Public)
		huma.Get(api, "/slow", tooSlow, Public)
	}
	if code, body := serve(t, routes, "GET", "/api/v1/left"); code != 200 || !strings.Contains(body, `"seconds":29.`) {
		t.Errorf("handler 的 ctx 要有時間上限（%v）：%d %s", RequestTimeout, code, body)
	}
	code, body := serve(t, routes, "GET", "/api/v1/slow")
	if code != http.StatusGatewayTimeout || !strings.Contains(body, `"code":"TIMEOUT"`) {
		t.Errorf("跑超過時間上限要回 504 和 code：%d %s", code, body)
	}

	// 到了時間 ctx 真的會被取消：等 ctx 的 handler 馬上回來，不會卡住。
	waited := make(chan error, 1)
	handler := deadline(10 * time.Millisecond)(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
		select {
		case <-r.Context().Done():
			waited <- r.Context().Err()
		case <-time.After(2 * time.Second):
			waited <- nil
		}
	}))
	handler.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest("GET", "/", nil))
	if err := <-waited; !errors.Is(err, context.DeadlineExceeded) {
		t.Errorf("到了時間上限 ctx 要被取消：%v", err)
	}
}

func TestClientIP(t *testing.T) {
	cases := []struct {
		name, header, remote string
		values               []string
		want                 string
	}{
		{"沒設標頭：用連線的來源", "", "192.0.2.9:5555", []string{"203.0.113.1"}, "192.0.2.9"},
		{"設了標頭：用標頭裡的", "X-Forwarded-For", "10.0.0.2:5555", []string{"203.0.113.1"}, "203.0.113.1"},
		{"好幾個 IP：取最右邊代理加的，左邊訪客自己寫的不信", "X-Forwarded-For", "10.0.0.2:5555", []string{"1.1.1.1, 203.0.113.1"}, "203.0.113.1"},
		{"標頭出現好幾次：看最後一個", "X-Forwarded-For", "10.0.0.2:5555", []string{"1.1.1.1", "203.0.113.1"}, "203.0.113.1"},
		{"最右邊讀不出來：往左找", "X-Forwarded-For", "10.0.0.2:5555", []string{"203.0.113.1, garbage"}, "203.0.113.1"},
		{"設了標頭但沒帶：退回連線的來源", "CF-Connecting-IP", "10.0.0.2:5555", nil, "10.0.0.2"},
		{"IPv6", "CF-Connecting-IP", "10.0.0.2:5555", []string{"2001:db8::1"}, "2001:db8::1"},
		{"IPv4 包在 IPv6 裡：轉回 IPv4", "", "[::ffff:192.0.2.9]:5555", nil, "192.0.2.9"},
	}
	for _, c := range cases {
		var got string
		h := clientIP(c.header)(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) { got = ClientIP(r.Context()) }))
		req := httptest.NewRequest("GET", "/", nil)
		req.RemoteAddr = c.remote
		for _, v := range c.values {
			req.Header.Add(cmp.Or(c.header, "X-Forwarded-For"), v)
		}
		h.ServeHTTP(httptest.NewRecorder(), req)
		if got != c.want {
			t.Errorf("%s：拿到 %q，要是 %q", c.name, got, c.want)
		}
	}
}
