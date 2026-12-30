# lean-backend — AI 助理指引

給沒看過這個框架的 AI：照這份寫就對。不確定就照 `apps/staff` 的樣子。

改完一定要跑（在 `app/lean-backend/`，Postgres 要開著：在專案最上層 `docker compose -f infra/docker/docker-compose.yml up -d postgres`）：

```bash
go build ./... && go vet ./... && go test -race -coverprofile=out/cover.out ./... && DEBUG=1 go run . check --cover out/cover.out
```

`check` 沒過時，訊息會寫怎麼修，照它修到過。不准用改掉或關掉檢查的方式讓它過。

`check` 會跑 golangci-lint（規則在 `.golangci.yml`）和 govulncheck（查用到的套件有沒有已知漏洞，要連得上網路），要先裝：`brew install golangci-lint govulncheck`。

## 資料夾

```
main.go          設定、一個 app 寫一行
go.mod、go.sum   依賴清單
.env.example     全部的設定和說明；本機的 .env 照它寫
apps/<名字>/     schema.go、service.go、api.go、all_test.go；有直接寫 SQL 的加 sql.go
                 app 有自己的指令時加 command.go：收參數、問輸入，再呼叫 service
core/            框架：apps 和 main.go import 它，它不認識任何 app
  app/           App（一個 app 交給框架的東西）、讀設定
  cli/           子指令
  web/           HTTP 入口、登入檢查（誰能打哪支端點）；每個請求都經過的 middleware 在 middleware.go，掛的順序在 web.go 的 New
  auth/          JWT 登入：簽和驗 token、cookie、refresh token 換新、密碼雜湊
  errs/          錯誤格式
  page/          分頁
  dbx/           連線池、交易、直接寫 SQL
  migration/     產生、套用 migration
  check/         規則的檢查
  testkit/       測試：每支測試一個資料庫、打 API 的 client
  entx/          model 共用的 Hook
  logx/          log、遮蔽密碼和 token
  ratelimit/     限流：某個 key 一段時間內最多幾次，計數放記憶體
  intent/        core 講定的事
    rule.md      規則，每條標怎麼擋（【檢查】的由 check 跑）
db/              資料庫的東西
  model/         資料表（ent schema）；Hook 寫在 <名字>_hook.go
  gen/           ent 產生的程式碼，不手改
  migrations/    SQL 檔和指紋，由 makemigrations 產生
  store/         拿 ent client 的唯一入口；refresh token 存哪裡（core/auth 的 Store）和會登入的人有哪幾種
out/             跑出來的東西（測試的涵蓋率檔、編好的執行檔），不進版控
```

image 怎麼包在 repo 的 `infra/docker/backend.Dockerfile`。正式環境怎麼跑在 `infra/docker/docker-compose.prod.yml`，怎麼部署在 `infra/DEPLOY.md`。

## 子指令

在 `app/lean-backend/` 跑 `go run . <指令>`。本機先 `export DEBUG=1`，Postgres 要開著。

| 指令 | 做什麼 |
|---|---|
| `serve` | 起 HTTP 伺服器；收到停止訊號會等手上的請求做完 |
| `makemigrations [名字]` | 比對 model 和現有的 migration，差異寫成新的 SQL 檔 |
| `makemigrations --empty <名字>` | 產生空的 SQL 檔讓人手寫（開擴充功能、搬資料） |
| `makemigrations --hash` | 手寫完之後更新指紋 |
| `migrate` | 套用還沒套過的 migration |
| `seed` | 照 `main.go` 掛 app 的順序建假資料；只在 `DEBUG=1` 能跑 |
| `createadmin [--username 帳號] [--display-name 名稱]` | 建一個管理員帳號；帳號沒給會問，密碼用問的、不會顯示。正式環境的第一個帳號用它建 |
| `reset --confirm <專案名>` | 清空資料庫，重新 migrate 和 seed；只在 `DEBUG=1` 能跑 |
| `e2e-reset` | 清空 E2E 那一套的資料庫、重新 seed；要 `DEBUG=1`、`LEAN_E2E=1`、資料庫名字是 `_e2e` 結尾，三個都對才跑 |
| `check [--cover 檔]` | 跑全部的規則檢查；擋什麼、訊息怎麼寫在 `core/check/check.go` 和 `.golangci.yml` |
| app 自己的指令 | 會改資料的預設只看不寫，加 `--apply` 才寫；寫法見下面「app 自己的指令」 |

## 設定

從環境變數讀。全部的設定和每一個的說明在 `.env.example`；`check` 會比對，程式讀的每個環境變數都要列在那裡，那裡也不能留沒有程式在讀的。

- `DEBUG=1` 是本機開發：沒設的用本機的預設值、開 API 文件（`/api/v1/docs`）、不擋跨站請求、log 印成文字（正式環境是 JSON）。沒開 `DEBUG` 時，缺必要的設定、或填的是本機開發的預設值，會列出來、拒絕啟動。
- 本機要放秘密或改預設值：把 `.env.example` 複製成 `.env`（不進版控）。在 `app/lean-backend/` 跑 `go run` 和用 docker compose 起後端，讀的都是這一份；已經設好的環境變數不會被 `.env` 蓋掉。`go test` 不讀 `.env`。
- `SITE_ADDRESS` 填了網域，登入的 cookie 就只走 https；沒填（本機、還沒綁網域）照樣登得進去。
- 正式環境的值在主機的 `/data/secrets/.env.prod`（範例是 `infra/.env.prod.example`），由 `infra/ops launch` 在主機上產生；`DEBUG`、`DATABASE_URL`、`ADDR`、`CLIENT_IP_HEADER` 由 `infra/docker/docker-compose.prod.yml` 寫死。
- 加一個設定：在 `main.go` 用 `env.Required`（正式環境一定要設）、`env.Optional`、`env.Int`、`env.Bool`（只收 1、0）、`env.List` 讀，在 `.env.example` 加一行和說明；`env.Required` 的還要在 `infra/.env.prod.example` 加一行（或在正式環境的 compose 寫死）。少了 `check` 會講缺哪一個。
- 秘密不寫進程式的預設值、compose、Dockerfile 和任何進版控的檔：本機寫 `.env`，正式環境寫主機的 `.env.prod`。

## 新增一個 app

1. 資料表寫在 `db/model/<名字>.go`，跑 `go generate ./db/model`。
2. `go run . makemigrations <名字>`，看過產生的 SQL，`go run . migrate`。
3. 在 `apps/<名字>/` 寫 `schema.go`、`service.go`、`api.go`、`all_test.go`。
4. 在 `main.go` 的 `Apps` 加一行。框架不會自己去找 app。

## 每一層放什麼

| 檔 | 放什麼 | 不准 |
|---|---|---|
| `db/model/<名字>.go` | ent schema，上面一行 `// 資料：名字` | 浮點數欄位；外鍵沒寫刪除規則；欄位沒寫 `.Comment("中文名")` |
| `db/model/<名字>_hook.go` | Hook | 用到別的 model、拿資料庫連線 |
| `schema.go` | 輸入輸出的 struct；`toXxxOut(e) XxxOut` 轉換函式 | import `context`、查資料庫、計算 |
| `service.go` | `Service` 的方法：檢查、計算、寫資料、交易 | import huma 和 `net/http` |
| `sql.go` | 直接寫的 SQL，一句一個函式 | 把字串拼進 SQL |
| `api.go` | 路由表、handler | import `gen`、匿名函式當 handler、自己組錯誤回應 |

- **`api.go` 開頭是一張路由表**，一行一支端點，handler 是具名函式。用網址 grep 就找得到程式。handler 只做三件事：收參數、呼叫 service、回結果。
- **service 的參數用具名的 struct**（`CreateParams`、`UpdateParams`），不要一長串位置參數。
- **`toXxxOut` 只做欄位對應。** 要算的東西在 service 算好；要用到關聯的資料，service 查的時候先 `WithXxx()` 載入，沒載入會直接 panic。
- **拿 ent client 一律從 `db/store`**：平常用 `store.Client(db)` 建好的那一個，交易裡用 `store.InTx(tx)`。
- **資料夾名字**：Go 套件用單數（`model`、`store`）；裝很多個同類東西的用複數，只有 `apps/` 和 `db/migrations/`。

## 登入檢查：誰能打哪支端點

每支端點都要登記在一種登入底下，或明講公開。兩個都沒有，程式啟動時就會拒絕。

```go
func (h *handlers) routes(api huma.API) {
	// 公開：員工用它登入，登入前就要打得到。
	huma.Post(api, "/staff/auth/login", h.login, web.Public)

	boss := web.Group(api, "", Require(h.svc, h.tokens, Boss))
	huma.Get(boss, "/staff", h.list)
}
```

`staff.Require(people, tokens, 角色…)`：要登入，而且是這幾個角色；不寫角色就是登入了都能用；管理員每一種都過。角色和在職每個請求都問資料庫，所以離職、換角色當下就生效。別的 app 在 `main.go` 把它建好傳進去（見 `apps/outbox`）。

**GET 的端點不准改資料。** 核心會擋下別的網站發起的寫入請求（POST、PUT、PATCH、DELETE，回 403 `CROSS_ORIGIN`），GET 一律放行；用的是 Go 標準庫的 `http.CrossOriginProtection`，不用 CSRF token，前端什麼都不用帶。`DEBUG=1` 時不擋。

每個回應核心都會加安全標頭（`nosniff`、不准被 iframe 嵌入），在 `core/web/middleware.go` 的 `securityHeaders`。HSTS 交給前面的代理，後端不加。

一種登入就是一個 `web.Auth` 函式（看這個請求是誰）。認不得人回 `errs.Unauthorized`；回別種錯代表檢查自己出錯了（例如資料庫連不上），核心會記 log、回 500。員工用 `staff.Require`；別的登入方式（API key），寫一個新的 Auth，路由登記在它的 `web.Group` 底下。公開端點上面寫一行 `// 公開：` 說明為什麼。

## 登入

登入的機制在 `core/auth`，員工的登入在 `apps/staff`。規則和時間在 `core/intent/rule.md` 的三段「JWT 登入」。

- 每一種會登入的人是一個種類（`auth.Kind`），定在 `db/store/refresh_tokens.go`，現在只有 `store.Staff`。app 裡寫成 `const Kind = store.Staff`。
- 種類寫進 token 的 `aud`、cookie 的名字（`staff_access`、`staff_refresh`）、端點的路徑（`/staff/auth/...`）：多一種人時，同一個瀏覽器兩種都登入也不會互相蓋掉。
- access token 是 JWT，有效 10 分鐘，驗的時候不查資料庫；refresh token 是一串隨機的字，資料庫只存它的雜湊，用一次換一張。兩個都放 HttpOnly cookie，不放在回應的內容裡。
- app 只管查是誰：員工用帳號密碼（`auth.HashPassword`、`auth.CheckPassword`）。查到了呼叫 `tokens.Login(ctx, Kind, id)` 拿 cookie；換 token、登出是 `tokens.Refresh`、`tokens.Logout`。端點裡拿登入的人用 `auth.ID(ctx, Kind)`。
- 端點：`POST /staff/auth/login`、`/staff/auth/refresh`、`/staff/auth/logout`、`GET /staff/auth/me`。
- 加一種會登入的人：model 加那張表，`refresh_tokens` 加一欄外鍵（`OnDelete` CASCADE）、兩欄外鍵剛好填一個（CHECK），`db/store/refresh_tokens.go` 加種類常數和 switch 的一段。
- 登入太多次回 429：login 的 handler 查帳號密碼之前呼叫 `tokens.CheckLogin(ctx, Kind, 帳號)`，對了之後呼叫 `tokens.ClearLogin(ctx, Kind, 帳號)`（`TOO_MANY_LOGIN_ATTEMPTS`）。只擋某個 IP，不分 IP 把整個帳號鎖住的不做：那樣攻擊者故意猜錯就能把本人鎖在外面。次數和時間在 `core/auth/attempts.go`，規則在 `core/intent/rule.md` 的「限流」。
- 加「停用帳號」「改密碼」這類要把人踢掉的功能時，在同一個交易裡刪掉那個人全部的 refresh token（見 `apps/staff` 的 `SetActive`）。
- 後台前端碰到 401 會先打 `/staff/auth/refresh` 再重試一次（`app/lean-admin/src/api/index.js`）。

## 限流、訪客的 IP

- 訪客的 IP 用 `web.ClientIP(ctx)`，不要自己讀 `RemoteAddr` 或 `X-Forwarded-For`：前面有代理時讀 `CLIENT_IP_HEADER` 設的標頭，取最右邊那個（代理加的），沒設就用連線的來源。
- 要限次數（公開的端點、會花錢的端點）用 `ratelimit.New(次數, 時間)` 建一個，放在 Service 的欄位，在 main.go 建好傳進去；key 自己組（例如 IP、帳號）。每次都算：`Allow(ctx, key)` 回 false 就回 `errs.TooManyRequests`。只算失敗：先 `Allow`，成功了 `Reset(ctx, key)`。
- 計數放記憶體：重啟會歸零，後端開好幾個時各算各的，所以只用在一小時以內的上限。要算一天、算錢的，存資料庫。

## 寄件匣

往外送的（寄信、通知）一律走 `apps/outbox` 的 `Service.Send`：先在寄件匣記一筆，再跑 `Deliver` 真的送，送不成把原因記在那一筆。`OUTBOX_ONLY=1`（本機預設、E2E、測試環境）只記不送，`GET /outbox` 看得到；正式環境真的送，這支端點不掛。

```go
err := s.Outbox.Send(ctx, outbox.SendParams{
	System: "email", To: to, Subject: "請假核准了", Body: body,
	Deliver: func(ctx context.Context) error { return s.Mail.Send(ctx, to, body) },
})
```

交易裡不送：先存好、提交了再送，不然交易退回了信卻收不回來。

## 錯誤

回應照 RFC 9457（Problem Details），Content-Type 是 `application/problem+json`：`{"title": "Not Found", "status": 404, "detail": "給人看的話", "code": "給程式判斷的字"}`。`title`、`status` 框架自己填；app 只決定 `detail` 和 `code`。

- service 回 `errs.BadRequest`（400）、`errs.Unauthorized`（401）、`errs.Forbidden`（403）、`errs.NotFound`（404）、`errs.Conflict`（409）、`errs.TooManyRequests`（429）。
- 送來的格式不對：框架自己回 400、`INVALID_INPUT`，`errors` 列出哪個欄位錯。欄位的規則寫在輸入 struct 的 tag（`minLength`、`minimum`、`enum`）。
- 資料庫擋下的錯，service 原樣往上丟就好，框架會轉：刪除被外鍵擋 → 400 `DELETE_BLOCKED`（DELETE 的請求碰到外鍵的錯都算這個）；指到不存在的資料 → 400 `INVALID_REFERENCE`；違反 CHECK → 400 `CONSTRAINT_VIOLATED:<約束名>`；重複 → 409 `DUPLICATE:<約束名>`。
- 找不到資料要自己轉：`if gen.IsNotFound(err) { return nil, errs.NotFound("找不到這個員工") }`。
- 一個請求最多跑 30 秒（`web.RequestTimeout`）：到了時間 ctx 會被取消，還在跑的查詢跟著停，回 504 `TIMEOUT`。所以查資料、打外部服務都要把 handler 拿到的 ctx 傳下去，不要自己用 `context.Background()`。對方中途斷線時 ctx 也會被取消：請求的 log 記成 499 `CLIENT_CLOSED`，不算伺服器出錯。

## log、存活檢查

- 程式自己的訊息也走 `slog`：serve 開始聽、收到停止訊號、啟動失敗（缺設定、金鑰不合格），正式環境才每一行都是 JSON。只有指令印給終端機前的人看的結果（migrate 套用了哪些、check 找到的問題）用 `fmt` 印到 stdout。
- 用 `slog`。處理請求的程式用帶 ctx 的那一組（`slog.InfoContext(ctx, ...)`、`slog.ErrorContext(ctx, ...)`），那一筆 log 才會帶這個請求的 `request_id`。
- 每個回應的標頭都有 `X-Request-ID`，跟 log 裡的 `request_id` 是同一個；前面的代理給過就沿用。
- 每個請求那一筆「請求」log 有 `ip`（`web.ClientIP`）；過了 `tokens.Require`、登入成功、換 token 成功的，還有 `user_kind`、`user_id`。自己寫的 `web.Auth`（例如 API key）認出人之後呼叫 `logx.AddRequestAttrs` 補上是誰。
- 密碼、token、cookie 會自動換成星號；不要為了除錯把整個請求的內容印出來。
- `GET /api/v1/health/live`（存活檢查）：程式能回應就回 200，不問資料庫。部署平台拿它判斷「卡死了要重啟」：資料庫斷了重啟後端也沒用，所以不能問。
- `GET /api/v1/health/ready`（就緒檢查）：資料庫連得上回 200，連不上回 503 `DATABASE_DOWN`。負載平衡器拿它判斷「先別送請求過來」；後台的連線狀態、`infra/ops` 的健康檢查也看它。

## 分頁

列表的輸入 struct 嵌入 `page.Params`（`page`、`page_size`、`search`），要多的條件就加欄位。service 用 `page.Paginate(ctx, query, params, toXxxOut)`，回 `count`、`page`、`page_size`、`total_pages`、`results`。`page_size` 預設 20、最多 100，超過夾回 100；`page` 超過最後一頁就回最後一頁。條件會變的查詢用 ent 寫。交給 `Paginate` 的查詢一定要先 `.Order(...)`，而且排序的欄位不能有重複的值（不確定就最後再加一個 `id`）：沒排序時 Postgres 每一頁的順序不固定，同一筆會在兩頁都出現、有的會漏掉。

## 交易、改資料

- **交易只有一種寫法**：`db.WithTx(ctx, func(tx *sql.Tx) error { ... })`。回錯或 panic 都會 rollback。
- **`WithTx` 裡只用拿到的 `tx`**：ent 用 `store.InTx(tx)`，直接寫的 SQL 把 `tx` 傳進去。不能再開 `WithTx`，也不能用平常那個 client（`s.Ent`）和 `db.Q()`：它們走另一條連線，不在這個交易裡。`check` 會擋直接寫在 `WithTx` 裡的；`WithTx` 裡呼叫的函式要把 `tx`（或 `store.InTx(tx)` 拿到的 client）當參數傳進去。
- **要鎖住一列再改**：在交易裡 `store.InTx(tx).Staff.Query().Where(...).ForUpdate().Only(ctx)`。
- **扣減數量用條件式更新**：`UPDATE ... SET stock = stock + $1 WHERE id = $2 AND stock + $1 >= 0`（`$1` 是負的就是減），影響 0 列回 409。
- **只能走一條路改的欄位（庫存、餘額），編輯用的輸入 struct 不放它**：送了會被當成格式不對（400）。員工的在職也是這樣：只能走離職、復職，見 `apps/staff` 的 `UpdateInput`。
- **動到別張表、寄信、排背景任務，一律寫在 service 裡**，讀 service 就知道一件事會動到什麼。
- **Hook 只做三件事**：整理自己的欄位（去空白、轉大寫）、自動產生自己的欄位、推算自己的欄位。
- **一定要成立的規則交給資料庫約束**（CHECK、UNIQUE），寫在 model 的 `Annotations()` 和欄位的 `.Unique()`。
- **沒有 signal，也不要自己做事件系統。**
- **apps/ 不自己拿變數來記共用的狀態。** 每個請求同時在跑，共用的變數同時改會壞，鎖又容易忘。`check` 會擋三種寫法：套件層級的變數（`var x = ...`）、import `sync`、Service 這類有方法的 struct 裡放 map 或 channel。要放記憶體的（計數、快取）用現成的套件，鎖它自己會處理；重啟後還要在的存資料庫；不會變的值用 `const`；固定的對照表寫成用 `switch` 的函式。

## 直接寫 SQL

一般的增刪改查用 ent。報表和聚合直接寫 SQL（底下的訂單、商品只是舉例，這個專案沒有）：

- 寫在 `sql.go`，一句一個函式，收 `dbx.Querier`（`db.Q()` 或交易裡的 `tx`）。
- SQL 是寫死的字串，參數用 `$1`、`$2` 帶。
- 查詢用 `dbx.Select[T]`：結果照欄位名字對到 T 裡標了 `db:"..."` 的欄位（掃描用 sqlx），查回來的欄位在 T 裡找不到會回錯；查不到資料回空陣列。
- 每個函式都要有測試跑到。報表的測試用手算得出答案的資料驗數字：語法對、跑得動，不代表數字對。
- 兩個整數欄位相乘、加總會超過 32 位元整數（約 21 億）：先把其中一個轉成 `bigint` 再乘，結果也轉成 `bigint`。

```go
// apps/order/schema.go：一列的樣子，db 的名字對 SQL 的欄位名
type CategorySalesOut struct {
	CategoryName string `json:"category_name" db:"category_name"`
	OrderCount   int    `json:"order_count" db:"order_count"`
	Amount       int    `json:"amount" db:"amount" doc:"單位是元"`
}

// apps/order/sql.go
func salesByCategory(ctx context.Context, q dbx.Querier, from, to time.Time) ([]CategorySalesOut, error) {
	return dbx.Select[CategorySalesOut](ctx, q, `
		SELECT c.name AS category_name,
		       COUNT(DISTINCT i.order_id)::int AS order_count,
		       COALESCE(SUM(i.price::bigint * i.quantity), 0)::bigint AS amount
		FROM categories c
		LEFT JOIN order_items i ON i.category_id = c.id AND i.create_time >= $1 AND i.create_time < $2
		GROUP BY c.id, c.name
		ORDER BY c.name`, from, to)
}

// apps/order/service.go
func (s *Service) SalesReport(ctx context.Context, p SalesReportParams) ([]CategorySalesOut, error) {
	return salesByCategory(ctx, s.DB.Q(), p.From, p.To)
}
```

## model：從 Django 對過來

| Django | ent |
|---|---|
| `null=True` | `.Optional().Nillable()` |
| `max_length=200` | `.MaxRuneLen(200)` |
| `unique=True` | `.Unique()` |
| `default=...` | `.Default(...)` |
| `choices`（TextChoices） | `field.Enum("status").Values("ON_SALE", "OFF_SALE")`，值全大寫 |
| `TextField` | `field.Text(...)` |
| 金額 | `field.Int(...)`，單位是元 |
| `TimeStampedModel` | `Mixin()` 回傳 `mixin.Time{}`（ent 內建的，在 `entgo.io/ent/schema/mixin`）；欄位叫 `create_time`、`update_time` |
| `ForeignKey(Category, on_delete=PROTECT)` | 兩邊都要寫，見下面 |
| `CheckConstraint` | `Annotations()` 裡的 `entsql.Annotation{Checks: ...}` |
| `save()` 整理欄位 | `<名字>_hook.go` 的 Hook，例如 `entx.Trim("name")` |

外鍵要寫兩邊。刪除規則寫在**被參照的那一邊**，而且一定要寫（`Restrict`、`Cascade`、`SetNull`）：

```go
// db/model/category.go
edge.To("products", Product.Type).Annotations(entsql.OnDelete(entsql.Restrict)),

// db/model/product.go
field.Int("category_id"),
edge.From("category", Category.Type).Ref("products").Field("category_id").Unique().Required(),
```

Postgres 不會自己幫外鍵欄位建索引：在有外鍵欄位的 model 加 `Indexes()`，回傳 `index.Fields("category_id")`。

## migration

- 檔由 `makemigrations` 產生，不手改；產生之後的檔不再動，要改資料表就產生新的。檔被手改過、指紋（`atlas.sum`）對不上，`migrate` 會拒絕。
- 檔是 goose 的格式，套用也是 goose：`-- +goose Up` 底下是套用的 SQL，`-- +goose Down` 底下是退回用的（沒有指令會跑它）。套用紀錄在 `goose_db_version` 表。
- 一個檔包在一個交易裡。不能在交易裡跑的（`CREATE INDEX CONCURRENTLY`）手寫一個檔，最上面加一行 `-- +goose NO TRANSACTION`。
- 手寫的 SQL 一句裡面有分號（函式、`DO $$ ... $$`）時，前後用 `-- +goose StatementBegin`、`-- +goose StatementEnd` 包起來。
- 比對不出來的事（開擴充功能、搬資料）：`makemigrations --empty <名字>`，寫 SQL，再 `makemigrations --hash`。搬資料的要有測試。
- 會刪表、刪欄位的檔要加一行 `-- 刪除原因：……`，再 `makemigrations --hash`。
- 新的 migration 產生後要重新編譯才套得到（檔是編進執行檔的）。

## app 自己的指令

在 `app.App` 的 `Commands` 登記，指令本身寫在 `command.go`（見 `apps/staff/command.go` 的 `createadmin`）。會改現有資料的（修資料、回填、匯入）用 `cli.DataCommand`：函式在一個交易裡跑，預設跑完 rollback、只印出會改什麼，加 `--apply` 才真的寫。

```go
// apps/product/api.go：登記
return app.App{
	Name:   "product",
	Routes: h.routes,
	Commands: []*cobra.Command{
		cli.DataCommand(svc.DB, "product-fix-prices", "把少一個零的價格補回來", svc.FixPrices),
	},
}

// apps/product/service.go：用拿到的 tx 改資料，把會改什麼印到 out
func (s *Service) FixPrices(ctx context.Context, tx *sql.Tx, out io.Writer) error {
	fixed, err := fixPrices(ctx, tx) // SQL 寫在 sql.go
	if err != nil {
		return err
	}
	fmt.Fprintf(out, "價格少一個零的商品：%d 筆\n", fixed)
	return nil
}
```

跑 `go run . product-fix-prices` 先看會改幾筆，確認了再加 `--apply`。

## 測試

```go
db := testkit.DB(t, migrations.FS)              // 這支測試自己的資料庫，跑完丟掉
svc := &Service{DB: db, Ent: store.Client(db)}
```

每支測試的資料庫是從套好 migration 的範本複製的（pgtestdb），裡面是空的，要的資料自己建。跑的是真的交易，跟正式環境一樣。測試失敗時那個資料庫會留著（名字在 `go test -v` 印的 `testdbconf` 那一行），可以連進去看，看完用 `DROP DATABASE` 刪掉。

打 API 的測試用 `testkit.NewClient(t, handler)`；要假裝是某個人登入，`client.SetCookie(tokens.CookieFor(staff.Kind, 員工id))`。寫法見 `apps/staff/all_test.go`。

## 註解

`main.go`、`apps/`、`db/model`、`db/store` 只寫這幾種，連測試也是；其他的 `lint/comments.go` 會擋：`// 資料：名字`（model 上面）、`// 功能：名字`（handler 上面）、`// 公開：原因`（公開端點上面）、`// 外部限制：原因（連結）`。`core/` 是框架，公開函式照 Go 的習慣寫說明。
