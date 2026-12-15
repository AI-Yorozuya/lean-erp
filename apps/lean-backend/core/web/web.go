// Package web 組出 HTTP 的入口：chi 路由、huma（驗證和 OpenAPI）、登入檢查，再掛上每個 app 的端點。
//
// 端點預設要登入：每支端點都要掛在某一種登入（web.Group）底下，
// 不用登入的要加 web.Public 明講；兩個都沒有的端點，程式啟動時就會拒絕。
package web

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/adapters/humachi"
	"github.com/go-chi/chi/v5"

	"lean-backend/core/app"
	"lean-backend/core/errs"
	"lean-backend/core/logx"
)

// Prefix 是所有 API 的路徑開頭。
const Prefix = "/api/v1"

// Auth 是一種登入檢查：看這個請求是誰。
// 認得就把「是誰」放進 context 回傳；認不得就回 errs.Unauthorized。
// 回別種錯代表檢查本身出錯了（例如資料庫連不上）：核心會記下來、回 500，不會當成沒登入。
type Auth func(ctx huma.Context) (context.Context, error)

const (
	metaAuth   = "lean.auth"
	metaPublic = "lean.public"
)

// Group 回傳一組路由：登記在它底下的端點都要先過 auth。
// 例如 staff := web.Group(api, "", tokens.Require(staff.Kind))。
func Group(api huma.API, prefix string, auth Auth) huma.API {
	group := huma.NewGroup(api, prefix)
	group.UseSimpleModifier(func(op *huma.Operation) {
		if op.Metadata == nil {
			op.Metadata = map[string]any{}
		}
		op.Metadata[metaAuth] = auth
	})
	return group
}

// Public 標記一支端點不用登入，例如 huma.Post(api, "/staff/auth/login", login, web.Public)。
func Public(op *huma.Operation) {
	if op.Metadata == nil {
		op.Metadata = map[string]any{}
	}
	op.Metadata[metaPublic] = true
}

// Options 是 New 要的東西。
type Options struct {
	Title       string
	Debug       bool                            // 開 API 文件（/api/v1/docs）、CORS 和跨站檢查不限來源
	CORSOrigins []string                        // 正式環境允許的前端網址：可以跨網域打，寫入的請求也放行。空的就不開跨網域
	Ping        func(ctx context.Context) error // 資料庫連不連得上；/health/ready 會問它
	// ClientIPHeader 是前面的代理放訪客 IP 的標頭（例如 X-Forwarded-For、CF-Connecting-IP）。
	// 空的就用連線的來源。見 ClientIP。
	ClientIPHeader string
	Apps           []app.App
}

type healthOutput struct {
	Body struct {
		Status string `json:"status"`
	}
}

// New 回傳整個程式的 http.Handler。
func New(o Options) http.Handler {
	errs.Install()

	r := chi.NewRouter()
	r.Use(logx.Requests, recoverer, securityHeaders, clientIP(o.ClientIPHeader))
	if o.Debug || len(o.CORSOrigins) > 0 {
		r.Use(corsHandler(o))
	}
	if !o.Debug {
		var external []string
		for _, a := range o.Apps {
			external = append(external, a.ExternalPosts...)
		}
		r.Use(crossOriginProtection(o.CORSOrigins, external))
	}
	r.Use(deadline(RequestTimeout))
	r.NotFound(func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, errs.NotFound("找不到這個網址", "NOT_FOUND"))
	})
	r.MethodNotAllowed(func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, &errs.Error{Status: http.StatusMethodNotAllowed, Detail: "這個網址不收這種方法", Code: "METHOD_NOT_ALLOWED"})
	})

	config := huma.DefaultConfig(o.Title, "1.0.0")
	config.CreateHooks = nil // 不在回應裡加 $schema 欄位
	config.Servers = []*huma.Server{{URL: Prefix}}
	if !o.Debug {
		config.DocsPath, config.OpenAPIPath, config.SchemasPath = "", "", ""
	}

	r.Route(Prefix, func(sub chi.Router) {
		api := humachi.New(sub, config)
		api.UseMiddleware(authMiddleware)

		// 公開：部署平台和負載平衡器不會登入。
		huma.Get(api, "/health/live", live, Public)
		huma.Get(api, "/health/ready", readiness(o.Ping).handle, Public)

		for _, a := range o.Apps {
			if a.Routes != nil {
				a.Routes(api)
			}
		}
		mustAllHaveAuth(api)
	})
	return r
}

// live 是存活檢查：回 200 代表程式還能回應。不問資料庫：它是給部署平台判斷「卡死了要重啟」用的，
// 資料庫斷了重啟後端也修不好，問了只會讓所有後端一起被重啟。
func live(context.Context, *struct{}) (*healthOutput, error) {
	return okOutput(), nil
}

// readyTimeout 是就緒檢查最多等資料庫多久。
const readyTimeout = 2 * time.Second

// readiness 是就緒檢查用的「資料庫連不連得上」；沒給就不問資料庫。
type readiness func(ctx context.Context) error

// handle 是就緒檢查：回 200 代表可以接請求（資料庫連得上）；連不上回 503，負載平衡器就先不把請求送過來。
func (ping readiness) handle(ctx context.Context, _ *struct{}) (*healthOutput, error) {
	if ping != nil {
		limited, cancel := context.WithTimeout(ctx, readyTimeout)
		defer cancel()
		if err := ping(limited); err != nil {
			slog.ErrorContext(ctx, "就緒檢查：資料庫連不上", "error", err)
			return nil, &errs.Error{Status: http.StatusServiceUnavailable, Detail: "資料庫連不上", Code: "DATABASE_DOWN"}
		}
	}
	return okOutput(), nil
}

func okOutput() *healthOutput {
	out := &healthOutput{}
	out.Body.Status = "ok"
	return out
}

// mustAllHaveAuth 在啟動時檢查：每支端點不是公開就是有登入檢查，都沒有就不啟動。
func mustAllHaveAuth(api huma.API) {
	for path, item := range api.OpenAPI().Paths {
		for _, op := range []*huma.Operation{item.Get, item.Post, item.Put, item.Patch, item.Delete, item.Head, item.Options, item.Trace} {
			if op == nil {
				continue
			}
			_, public := op.Metadata[metaPublic]
			_, checked := op.Metadata[metaAuth]
			if !public && !checked {
				panic(fmt.Sprintf("%s %s 沒說誰能打：把它登記在 web.Group(api, 前綴, 登入方式) 底下，或加 web.Public 明講不用登入", op.Method, path))
			}
		}
	}
}

// writeJSON 把錯誤照統一的格式寫出去。只給這個套件裡不經過 huma 的地方用（找不到網址、panic、跨站請求）。
func writeJSON(w http.ResponseWriter, e *errs.Error) {
	w.Header().Set("Content-Type", errs.ContentType)
	w.WriteHeader(e.Status)
	_ = json.NewEncoder(w).Encode(e)
}
