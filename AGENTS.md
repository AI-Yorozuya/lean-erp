# lean-erp — AI 助理指引

> 這份是所有 AI（Claude Code、Codex…）共讀的正本。`CLAUDE.md` 只是引用這份。

商業系統的基礎骨架：**登入、員工、部署**（Go + Vue3 後台）。業務的資料與頁面是人跟你聊出來、你做出來的；做好的有公司資料、客戶、品項、報價單、訂單、生產進度、銷貨單、應收帳款、收款單、對帳單和關帳。

## 講定的事收在五個檔

平常人照常跟你聊、請你改程式，你照常做。講定的事不留在對話裡，收在 `intent/` 的五個 md 檔，人和你都直接讀。開工前先讀有的那幾個。

| 檔 | 內容 | 誰寫 |
|---|---|---|
| `intent.md` | 意圖：誰來使用、想解決的痛點、想要的結果，和這件意圖要做的事 | 人說對，你收 |
| `feature.md` | 功能，照模組分段 | 人說對，你收 |
| `rule.md` | 流程、計算、權限 | 人說對，你收 |
| `frontend.md` | 畫面、路由 | 程式照 `app/` 寫，不手改 |
| `backend.md` | 資料、API | 程式照 `app/` 寫，不手改 |

人會講的三句話：

| 人說 | 你做 |
|---|---|
| 「把剛剛講定的收進 intent.md」 | 把他說對的那幾句寫進檔案，用他的字，沒講定的不寫。寫完跑 `node .agents/arch/arch.cjs --check`，它說哪一行要改就照改到過。第一次只有 `intent.md` 一個檔；功能多了他說要拆，才把功能搬到 `feature.md`、規則寫進 `rule.md` |
| 「照 intent.md 做『登記出貨』這一條」 | 先讀那一條和 `rule.md` 掛在它底下的規則，只做那一條；檔上沒寫的不自己加，要加先問他 |
| 「照 intent.md 一條一條跑給我看」 | 照 `.agents/skills/run-through/SKILL.md` 做 |

人打 `/to-arch`：把五個檔畫成網頁 `intent/知識架構.html`，做法在 `.agents/skills/to-arch/SKILL.md`。它不問問題、不改這五個檔。

五個檔的寫法（寫錯時 `arch.cjs` 會講哪一行怎麼改；寫好的例子在 `.agents/arch/範例/電商/`）：

- 第一行 `# 標題`。一組一行 `## 名字`，一條一行 `- 名字：說明`。
- `intent.md`：一件意圖一個 `## 名字`；它要做的事列在 `### 要做的事` 底下，一條一個功能的名字。
- `feature.md`：一個模組一個 `## 名字`，底下一條一個功能。功能的名字整個檔只出現一次，別的檔靠名字找它。
- `rule.md`：`## 流程`、`## 計算`、`## 權限` 三組；規則寫在 `### 功能或模組的名字` 底下，一條一句。

## 專案現況

### 怎麼跑

- 後端怎麼寫、有哪些指令、改完要跑什麼，看 `app/lean-backend/AGENTS.md`；動後端之前先讀。本機要裝 go、golangci-lint、govulncheck（`brew install go golangci-lint govulncheck`）。不用 `.env` 也跑得起來；要改預設值才複製 `.env.example`。
- 本機開發整套起來：`docker compose -f infra/docker/docker-compose.yml up --build -d`，打開 <http://localhost:5173/> 是後台（網址怎麼分見 `infra/DEPLOY.md`「網址怎麼分」）。改了後端，同一句再跑一次才會換成新的。列表要多一點示範資料：`node infra/scripts/demo-data.mjs`（只灌本機，灌過就不再灌）。後端測試：`docker compose -f infra/docker/docker-compose.yml run --build --rm backend-test`；E2E：`cd e2e && npm run e2e`（第一次先 `npm install && npx playwright install chromium`）。E2E 跑在專用的另一套（`infra/docker/docker-compose.e2e.yml`，自己一個資料庫，`npm run e2e` 自己起、跑完留著，`npm run down` 關），每一支開始前只清那一套的資料庫、重灌種子資料（`lean-backend e2e-reset`，只在 E2E 那一套跑得動）；你本機開發那一套的資料不動。
- 往外送的（LINE、寄信）一律走寄件匣：呼叫後端的 `apps/outbox` 的 `Service.Send(ctx, outbox.SendParams{…})`，真的送出去的那一段寫在 `Deliver`。本機和測試環境（`OUTBOX_ONLY=1`）只記進寄件匣、不真的送，E2E 看寄件匣；正式環境才真的送，真的送到那一段上線後自己試一次。
- 新功能：照 `app/lean-backend/AGENTS.md`「新增一個 app」（app 是後端的程式資料夾，跟 `feature.md` 的模組無關）。handler 上面寫一行 `// 功能：名字`（`feature.md` 上的名字）；`db/model` 的 struct 上面寫一行 `// 資料：名字`，欄位的中文名寫在 `.Comment("…")`。
- 前端新頁：在 `app/lean-admin` 的 `src/views/` 加 `.vue` → `src/router/index.js` 加一筆 → 需要的話再上側欄（`AppShell.vue`）。畫面檔的 `<script setup>` 底下第一行寫 `// 畫面：名字`（一個檔有幾個畫面用「、」隔開）。設計 token 在 `src/assets/theme.css`。
- lint：`sh lint/run.sh`（第一次先 `cd lint && npm install`）。改到程式的 commit，pre-commit 只查改到的檔；推上 GitHub 後 `.github/workflows/check.yml` 再跑一次全部，連同後端測試、後端的 `check` 和 E2E。
- Commit：`type(scope): subject`，scope 用 `backend` / `admin` / `intent` / `infra`。commit 前 `.githooks/pre-commit` 跑 lint（只查改到的檔）；`git config core.hooksPath` 不是 `.githooks` 就先設（`git config core.hooksPath .githooks`），不准用 `--no-verify` 繞過。改到 `app/` 的 commit，pre-commit 會照程式重寫 `intent/frontend.md`、`intent/backend.md` 一起 commit。
- E2E 放在專案最上層的 `e2e/`，檔名 `e2e_<名字>.spec.js`。定版本、上線時每一支都會再跑一次。
- 程式裡的註解只准三種：`畫面：`、`資料：`、`功能：` 開頭的名字，「外部限制：」開頭並附連結，公開端點旁的「公開：」。lint 會擋其他的；後端的框架 `core/` 和產生的程式不查。

### 目錄

| 資料夾 | 放什麼 |
|---|---|
| `intent/` | 講定的事：五個 md 檔；網頁 `知識架構.html` 是程式畫的 |
| `reference/` | 還沒講定的設計和研究（從 `ERP總覽.md` 找），講定的再收進 `intent/`；公開 repo，不放真實公司的資料 |
| `app/lean-admin` | Vue3 + shadcn-vue 後台（登入頁、空的儀表板、員工、公司資料、客戶、品項、報價單和列印、訂單、站別、生產進度和生產單列印、銷貨單和列印、應收帳款、收款單、對帳單整批列印、關帳） |
| `app/lean-backend` | Go；`core/` 框架，`apps/` 各功能（staff 登入和員工、outbox 寄件匣、company 公司資料、customer 客戶、item 品項、quote 報價單、salesorder 訂單、production 站別和生產進度、delivery 銷貨單、receivable 應收帳款、收款單、對帳單和關帳、document 單據共用的發號、品項計算和異動紀錄）和測試，`db/` 資料表和 migration |
| `e2e/` | E2E（Playwright）；跑在 `infra/docker/docker-compose.e2e.yml` 那一套（自己一個資料庫） |
| `lint/` | lint 的規則、ESLint 設定和 `run.sh` |
| `infra/` | 部署：`docker/`（compose、Dockerfile、Caddyfile）、`terraform/`（`aws`、`oracle`，一家雲一個資料夾）、`host-setup.sh`、伺服器端 script；`infra/ops` 是維運唯一入口 |
| `.agents/skills/` | `to-arch`（畫網頁）、`run-through`（一條一條跑給人看）的做法（`.claude/skills` 指向這裡） |
| `.agents/arch/` | 讀五個檔的程式（`arch.cjs`：查寫法、畫網頁、照程式重寫 `frontend.md` 和 `backend.md`）、它的測試、範例。平常不用讀：它的訊息會講怎麼改 |

## 紅線

- **零真實資料**。這是公開 repo，資料一律 seed 假資料；`.env` 永不進版控。
- **門預設是關的**：每支端點都登記在 `web.Group(api, "", staff.Require(…, 角色))` 底下；不用登入的各自用 `web.Public` 明講，上面寫一行 `// 公開：原因`（見 `apps/staff/api.go`）。兩個都沒有，後端拒絕啟動。
- 骨架（登入、員工、部署）的改動要有測試。
- **人看過的 E2E 是驗收的標準**：沒講要改的 E2E 不過，是改 A 壞 B：改程式，不改 E2E。

### 維運：只用 `infra/ops`

部署、看狀態、備份、還原**一律用 `infra/ops`**，不要自己拼 ssh + docker。坑都寫在它裡面了；說明在 `infra/DEPLOY.md`。

| 指令 | 誰跑 |
|---|---|
| `infra/ops launch`、`domain <網域>`、`release`、`deploy`、`set <名稱> <值>`、`status`、`backup` | 你可以直接跑 |
| `infra/ops restore`、`createadmin`、`deploy --force`，還有 `terraform apply` | **只有人能跑** |

- **exit code 10 ＝ 停下來等人**。把 `infra/ops` 印出的那段話原樣轉告使用者，然後停。**不准繞過**：不要自己跑 `terraform apply`、不要自己 ssh 進去做同一件事、不要用 `script`／`expect` 之類假裝有終端機。
- `infra/ops launch`、`infra/ops domain` 會等主機準備好、等 DNS，最久約 10 分鐘：放背景跑或把 timeout 拉長。等不到它會說「再跑一次」，照做就好——每一步都能重跑。
- 人說上線才部署：先 `git push`，再 `infra/ops deploy`（只部署 GitHub 上也有的版本），它先過上線關卡（測試全過）；沒過，把它印的那段原樣轉告人。人自己決定跳過關卡，才在他的終端機跑 `infra/ops deploy --force "原因"`；你不跑，也不建議人跑。
- **機密不進對話**：不要讀 `infra/.env.prod`、`infra/.ops/` 裡的檔案，不要 ssh 進伺服器讀 `/data/secrets/.env.prod`。要知道狀態就跑 `infra/ops status`。改機密是人的事（見 `infra/DEPLOY.md`「少見的操作」）。

#### 這些護欄的強度

三層，擋的都是**誤操作**，不是隔離：
- `infra/ops` 的人的關卡：要在終端機打專案名。
- Claude Code：`.claude/settings.json` 禁止直接跑 `terraform apply/destroy`、刪 docker volume、讀 `infra/.env.prod` 與 `infra/.ops/`。
- Codex：`.codex/rules/lean-erp.rules` 禁止 `infra/ops restore`、`infra/ops createadmin`、`terraform apply/destroy`、刪 volume（Codex 能拿到終端機，第一層擋不住它；這層只在「信任的專案」生效）。

你和使用者用同一份雲端憑證、同一把 SSH key，真要繞是繞得過的。所以上面的「不准繞過」是規則，不是建議。

### 修錯時不准拆的保護

下面這些是刻意的保護。遇到錯誤時，**不准用刪掉或關掉它們的方式讓錯誤消失**——改回來，找真正的原因；真的要改，先問人。`infra/scripts/check-guards.sh` 會檢查它們還在，`infra/ops launch`／`deploy` 每次都會先跑，被拿掉就停。

| 保護 | 在哪 | 拿掉會怎樣 |
|---|---|---|
| 資料碟、備份 bucket 的 `prevent_destroy`（Oracle 是每一個資源） | `infra/terraform/aws/main.tf`、`infra/terraform/oracle/main.tf` | 一次 apply 就可能把 DB 和備份一起刪掉 |
| `ignore_changes = [ami]` | `infra/terraform/aws/main.tf` | Ubuntu 出新版，下次 apply 就砍機器重建 |
| 空碟才格式化（`if ! blkid`） | `infra/host-setup.sh` | 機器重建時把舊資料洗掉 |
| docker 等 `/data` 掛好才起 | `infra/host-setup.sh` | 資料碟沒接上時開出空 DB，看起來像資料全不見 |
| `ssh_cidr` 不准 `0.0.0.0/0` | 兩家雲的 `variables.tf` | 全世界都能敲 SSH |
| 正式環境缺 `JWT_SECRET`、或用本機開發的預設值就拒絕啟動；`DEBUG` 寫死成 0 | `app/lean-backend/main.go`、`core/app/app.go`、`infra/docker/docker-compose.prod.yml` | 用公開的預設金鑰靜默上線，誰都能自己簽登入 token |
| 上線關卡：測試全過（後端測試和 E2E 全部跑一次）才定版本、部署 | `infra/ops` 的 `version_gate`、`e2e_gate` | 跑不過的改動直接上正式環境 |

依賴版本漂移、套件改版造成的錯誤，直接修（升降版本、改 code），跑測試過了再 deploy。
