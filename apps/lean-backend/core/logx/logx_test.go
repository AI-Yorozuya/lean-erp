package logx

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestMask(t *testing.T) {
	cases := map[string]string{
		`password=abc123`:             `password=***`,
		`{"token": "eyJhbGci"}`:       `{"token": "***"}`,
		`Authorization: Bearer xyz`:   `Authorization: ***`,
		`登入 username=amy password=p1`: `登入 username=amy password=***`,
		`沒有敏感的字 stock=5`:              `沒有敏感的字 stock=5`,
	}
	for input, want := range cases {
		if got := Mask(input); !strings.HasPrefix(got, want) {
			t.Errorf("Mask(%q) = %q，要是 %q", input, got, want)
		}
	}
}

func TestProductionLogIsJSONAndMasked(t *testing.T) {
	var out bytes.Buffer
	logger := slog.New(newHandler(&out, false))
	ctx := context.WithValue(context.Background(), requestIDKey{}, "req-1")
	logger.InfoContext(ctx, "登入 password=p1",
		"status", 200,
		"token", "abc",
		"note", "cookie=xyz",
		"error", errors.New("連線字串 password=p2"),
		slog.Group("user", "name", "amy", "secret", "s1"),
	)

	var line struct {
		Msg       string `json:"msg"`
		Status    any    `json:"status"`
		Token     string `json:"token"`
		Note      string `json:"note"`
		Error     string `json:"error"`
		RequestID string `json:"request_id"`
		User      struct{ Name, Secret string }
	}
	if err := json.Unmarshal(out.Bytes(), &line); err != nil {
		t.Fatalf("正式環境的 log 一筆要是一行 JSON：%v\n%s", err, out.String())
	}
	if line.Status != float64(200) {
		t.Errorf("數字要留著是數字，不能變成文字：%#v", line.Status)
	}
	if line.Msg != "登入 password=***" || line.Token != "***" || line.Note != "cookie=***" ||
		line.Error != "連線字串 password=***" || line.User.Secret != "***" || line.User.Name != "amy" {
		t.Errorf("密碼和 token 要換成星號，其他的留著：%s", out.String())
	}
	if line.RequestID != "req-1" {
		t.Errorf("帶請求的 ctx 記 log，要帶那個請求的 request_id：%s", out.String())
	}
}

func TestMaskingSurvivesWithAndGroups(t *testing.T) {
	var out bytes.Buffer
	ctx := context.WithValue(context.Background(), requestIDKey{}, "req-2")
	base := slog.New(newHandler(&out, false)).With("api_key", "k1")
	base.WithGroup("job").InfoContext(ctx, "同步", "count", 3)
	base.WithGroup("secret").InfoContext(ctx, "同步", "value", "v1")
	for _, leaked := range []string{"k1", "v1"} {
		if strings.Contains(out.String(), leaked) {
			t.Errorf("用 With 帶的欄位、放在名字像密碼的群組裡的欄位，都要遮蔽，%q 漏出來了：%s", leaked, out.String())
		}
	}
	if !strings.Contains(out.String(), `"count":3,"request_id":"req-2"`) {
		t.Errorf("用 With、WithGroup 做出來的 logger 也要帶 request_id：%s", out.String())
	}
}

func TestDebugLogIsText(t *testing.T) {
	var out bytes.Buffer
	slog.New(newHandler(&out, true)).Info("起來了", "password", "p1")
	if json.Valid(out.Bytes()) || !strings.Contains(out.String(), "password=***") {
		t.Errorf("本機開發的 log 是一行文字，一樣要遮蔽：%s", out.String())
	}
}

func TestRequestsGivesEveryRequestAnID(t *testing.T) {
	var out bytes.Buffer
	before := slog.Default()
	slog.SetDefault(slog.New(newHandler(&out, false)))
	t.Cleanup(func() { slog.SetDefault(before) })

	var seen string
	handler := Requests(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seen = RequestID(r.Context())
		slog.InfoContext(r.Context(), "handler 裡記的")
		w.WriteHeader(http.StatusTeapot)
	}))
	send := func(inbound string) string {
		out.Reset()
		req := httptest.NewRequest("GET", "/api/v1/x?password=p1", nil)
		if inbound != "" {
			req.Header.Set(RequestIDHeader, inbound)
		}
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		return rec.Header().Get(RequestIDHeader)
	}

	id := send("")
	if id == "" || id != seen {
		t.Fatalf("每個請求要有 request id，回應的標頭和 handler 拿到的要一樣：標頭=%q handler=%q", id, seen)
	}
	lines := strings.Split(strings.TrimSpace(out.String()), "\n")
	if len(lines) != 2 {
		t.Fatalf("handler 記一筆、請求記一筆：%s", out.String())
	}
	for _, line := range lines {
		if !strings.Contains(line, `"request_id":"`+id+`"`) {
			t.Errorf("同一個請求的每一筆 log 都要帶同一個 request_id：%s", line)
		}
	}
	if !strings.Contains(lines[1], `"status":418`) || strings.Contains(lines[1], "p1") {
		t.Errorf("請求那一筆要記狀態碼，不記 query string：%s", lines[1])
	}

	if other := send(""); other == id {
		t.Errorf("兩個請求的 request id 不能一樣：%q", other)
	}
	if got := send("proxy-abc.123"); got != "proxy-abc.123" {
		t.Errorf("前面的代理給過 request id 就沿用：%q", got)
	}
	if got := send("壞的 id\n換行"); got == "壞的 id\n換行" || got == "" {
		t.Errorf("格式不對的 request id 不收，換一個新的：%q", got)
	}
}
