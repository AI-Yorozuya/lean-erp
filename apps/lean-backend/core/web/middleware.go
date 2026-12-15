package web

// 這個檔是每個請求都會經過的 middleware。掛的順序在 web.go 的 New 裡。

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"net/netip"
	"runtime/debug"
	"strings"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/adapters/humachi"
	"github.com/go-chi/cors"

	"lean-backend/core/errs"
	"lean-backend/core/logx"
)

// authMiddleware 照端點登記的方式放行：公開的直接過，其他的要過它那一組的登入檢查。
func authMiddleware(ctx huma.Context, next func(huma.Context)) {
	meta := ctx.Operation().Metadata
	if public, _ := meta[metaPublic].(bool); public {
		next(ctx)
		return
	}
	auth, _ := meta[metaAuth].(Auth)
	if auth == nil {
		writeError(ctx, errs.Unauthorized("請先登入", "NOT_AUTHENTICATED"))
		return
	}
	identified, err := auth(ctx)
	if err != nil {
		var e *errs.Error
		if !errors.As(err, &e) {
			slog.ErrorContext(ctx.Context(), "登入檢查出錯", "method", ctx.Method(), "path", ctx.URL().Path, "error", err)
			e = errs.Internal()
		}
		writeError(ctx, e)
		return
	}
	next(huma.WithContext(ctx, identified))
}

func writeError(ctx huma.Context, e *errs.Error) {
	_, w := humachi.Unwrap(ctx)
	writeJSON(w, e)
}

// recoverer 接住 handler 的 panic：記下來，回跟其他錯誤一樣的格式。
// 排在 logx.Requests 裡面，這個請求的 log 才記得到 500。
func recoverer(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			p := recover()
			if p == nil {
				return
			}
			if p == http.ErrAbortHandler {
				panic(p)
			}
			slog.ErrorContext(r.Context(), "handler panic", "method", r.Method, "path", r.URL.Path, "panic", fmt.Sprint(p), "stack", string(debug.Stack()))
			writeJSON(w, errs.Internal())
		}()
		next.ServeHTTP(w, r)
	})
}

// securityHeaders 在每個回應加上安全標頭，錯誤回應也有：
//   - X-Content-Type-Options: nosniff：瀏覽器照 Content-Type 處理，不自己猜成 HTML 或 script 來執行。
//   - X-Frame-Options: DENY 和 CSP 的 frame-ancestors 'none'：不准被別的網頁用 iframe 嵌進去（點擊劫持）。
//     兩個都給，舊瀏覽器只看得懂前一個。CSP 只寫這一條，不然 Debug 時 /api/v1/docs 從 CDN 載的 script 會被擋。
//
// HSTS 不在這裡加：要不要強制 https 由前面的代理（Caddy、Cloudflare）決定。
func securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Content-Security-Policy", "frame-ancestors 'none'")
		next.ServeHTTP(w, r)
	})
}

// RequestTimeout 是一個請求最多跑多久。到了時間 ctx 會被取消，還在跑的查詢跟著停，連線才還得回連線池；
// 回應是 504 TIMEOUT（errs 轉的）。要比伺服器的 WriteTimeout 短，回應才寫得出去。
const RequestTimeout = 30 * time.Second

// deadline 給每個請求的 ctx 一個時間上限。
func deadline(limit time.Duration) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			ctx, cancel := context.WithTimeout(r.Context(), limit)
			defer cancel()
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

// crossOriginProtection 擋下別的網站發起的寫入請求（CSRF）。用標準庫的 http.CrossOriginProtection：
// 看瀏覽器自己帶的 Sec-Fetch-Site 和 Origin，不用 token。GET、HEAD、OPTIONS 一律放行，
// 所以 GET 的端點不准改資料。trusted 是允許跨網域打的前端網址；external 是 app 登記的、別的網站會讓瀏覽器 POST 過來的路徑（app.App 的 ExternalPosts）。
func crossOriginProtection(trusted, external []string) func(http.Handler) http.Handler {
	protection := http.NewCrossOriginProtection()
	for _, origin := range trusted {
		if err := protection.AddTrustedOrigin(origin); err != nil {
			panic(fmt.Sprintf("CORS_ALLOWED_ORIGINS 的 %q 不是網址：要寫成 https://admin.example.com 這樣，不帶路徑（%v）", origin, err))
		}
	}
	for _, pattern := range external {
		protection.AddInsecureBypassPattern(pattern)
	}
	protection.SetDenyHandler(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, errs.Forbidden("不接受別的網站發起的請求", "CROSS_ORIGIN"))
	}))
	return protection.Handler
}

// corsHandler 讓 o.CORSOrigins 裡的前端網址可以跨網域打（Debug 時不限來源）。
// 外部限制：go-chi/cors 的清單是空的會當成全部放行，所以清單是空的時候 New 不掛它（https://github.com/go-chi/cors#usage）
func corsHandler(o Options) func(http.Handler) http.Handler {
	options := cors.Options{
		AllowedOrigins:   o.CORSOrigins,
		AllowedMethods:   []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Content-Type", "Authorization"},
		ExposedHeaders:   []string{"Content-Disposition", logx.RequestIDHeader},
		AllowCredentials: true,
	}
	if o.Debug {
		options.AllowOriginFunc = func(*http.Request, string) bool { return true }
	}
	return cors.Handler(options)
}

type clientIPKey struct{}

// ClientIP 是這個請求的訪客 IP，限流和記 log 用它。不是某個請求的 ctx 回空字串。
//
// 設了 Options.ClientIPHeader（前面有 Caddy、Cloudflare）時從那個標頭讀，沒設就用連線的來源。
// 標頭裡有好幾個 IP 時（X-Forwarded-For 會一路累加），取最右邊的：那個是最靠近我們的代理加上去的，
// 左邊的是訪客自己送來的，可以亂寫。標頭出現好幾次時看最後一個，理由一樣。
//
// 設了標頭，後端就只能讓代理連得到：不然訪客直接打後端、自己帶這個標頭，IP 就能亂填。
func ClientIP(ctx context.Context) string {
	ip, _ := ctx.Value(clientIPKey{}).(string)
	return ip
}

// clientIP 算出訪客 IP 放進 ctx。標頭沒帶或讀不出 IP 時退回連線的來源。
func clientIP(header string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			ip := ""
			if header != "" {
				ip = fromHeader(r.Header.Values(header))
			}
			if ip == "" {
				ip = fromRemoteAddr(r.RemoteAddr)
			}
			logx.AddRequestAttrs(r.Context(), slog.String("ip", ip))
			next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), clientIPKey{}, ip)))
		})
	}
}

// fromHeader 取最後一個標頭裡最右邊讀得出來的 IP。
func fromHeader(values []string) string {
	if len(values) == 0 {
		return ""
	}
	parts := strings.Split(values[len(values)-1], ",")
	for i := len(parts) - 1; i >= 0; i-- {
		if addr, err := netip.ParseAddr(strings.TrimSpace(parts[i])); err == nil {
			return addr.Unmap().String()
		}
	}
	return ""
}

func fromRemoteAddr(remote string) string {
	host, _, err := net.SplitHostPort(remote)
	if err != nil {
		host = remote
	}
	if addr, err := netip.ParseAddr(host); err == nil {
		return addr.Unmap().String()
	}
	return host
}
