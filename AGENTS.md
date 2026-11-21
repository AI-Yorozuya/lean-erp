# lean-stack — AI 助理指引

> 這份是所有 AI（Claude Code、Codex…）共讀的正本。`CLAUDE.md` 只是引用這份。

商業系統的基礎骨架：**登入、員工、會員、背景任務、部署**（Django-Ninja + Vue3，後台 + 前台）。業務的資料與頁面不在這裡，照意圖驅動設計一條功能一條功能做出來。

## 這條路：意圖驅動設計

人當產品經理，其他角色交給你：你戴七頂帽子，系統分析師、前端工程師、專案經理、後端工程師、測試工程師、維運工程師、資安工程師。做法全在 `intent-driven-design` skill（`.agents/skills/intent-driven-design/`，產生器 `build.cjs` 也在那裡），照路上三段走：

| 路段 | 人說 | 你做 | 留下 |
|---|---|---|---|
| 想法 → 功能 | 「我要做一個〔…〕」 | 問出意圖三樣（誰來使用、想解決的痛點、想要的結果），推論出功能，列功能步驟和清單給人確認 | `intents/意圖功能.md` |
| 功能 → 系統架構 → MVP | 「現在做到哪？」「這裡不對」；答你的問題：「照你的」「先做」「對」「不對：…」 | 每條功能展開成資料、頁面、動作、權限、規格；拿不定主意的問人；一次做一條，寫程式和同名測試 | 系統架構、程式、同名測試 |
| MVP → 定版本 | 「定版本」「上線」 | 照結構寫 E2E、跑給人看一次，過上線關卡，打版本號 | 人看過的 E2E、版本 |

skill 的檔照兩個軸分：**三段路是順序**，一段一檔，講每一步戴哪一頂帽子、交出什麼：`設計.md`（想法、新功能、決定、回饋都先落 `intents/意圖功能.md` 待釐清，確認了寫進 `intents/系統架構.json`、出頁）、`開發.md`（照系統架構一次做一條功能）、`驗收與上線.md`（照結構寫 E2E、人看每支跑一次、之後自動跑、定版本、上線）。**七頂帽子是做法**，一個職位一檔在 `職位/`：管哪幾步、管哪個資料夾、怎麼做才合格。動 json 照 `系統架構欄位.md`。新的一件事先收進系統架構再做，小修直接改。

動工前先看下面那段總覽（產生器每次出頁寫的；寫「還沒有系統架構」就是還沒開始），再看人說了哪句（正本在 skill 的 `SKILL.md`，抄在這裡是因為這份每次都載入）：

| 人說 | 你做 | 讀 |
|---|---|---|
| **現在做到哪？**（上次那條做到哪、為什麼這樣定、加這個會撞到什麼） | 出頁、一句話答數字、打開網頁的總覽指回那一點；某一條就 `--feature N`。功能確認了、系統架構還沒建：只答這句，問「要我現在建嗎？」，人說要才建 | `職位/專案經理.md`「問狀況」 |
| **我要做一個〔…〕**（一套、一條，隨口講的也算）；先聊了一段、要定下來時打 `/to-arch` | 接、問出意圖給人確認、推論出功能給人確認。新的一套：問一句要不要接著建系統架構，人說好才寫進系統架構、出頁（只動 `intents/`，不改程式）；已經有系統架構的，加一條直接寫進去。再問要不要現在做，做就一條一條 | `設計.md`；做時 `開發.md` |
| **建立系統架構**，或打 `/to-arch`（意圖和功能確認過；之後每次有東西變了；跟上一列是同一支指令，它看現在有什麼還沒收，從那裡接） | 照確認過的功能長出模組、資料、畫面，出頁；每收一次記一筆決策紀錄（新加的、改的、拿掉的） | `設計.md` 第 3 步 |
| **這裡不對**（用了覺得不對、bug） | 先判程式沒照做還是系統架構寫錯，再改 | `職位/測試工程師.md`「判是哪一種」，再 `設計.md` 或 `開發.md` |
| **定版本**，或打 `/to-version` | 停下來不再加功能；照上一版之後的決策紀錄分出動到的和沒動到的：動到的改測試或加測試，沒動到的全部重跑。驗收頁列的每一支 E2E 都寫好、你先跑到過，一支一支在瀏覽器跑給人看，人說對就 `--seen`；請人自己把改到的畫面用一遍，不順就講；全部看過、全部通過才 `./ops release` 打版本號。第一次定版本就是 MVP。沒有伺服器也能 | `驗收與上線.md` |
| **上線** | `git push`、`./ops deploy` 部署那一版；第一次先 `./ops launch` | `職位/維運工程師.md` |
| 要改產生器 `build.cjs`、問網頁某一頁 | | `網頁規格.md` |

沒列的話都算第二句（「老闆想每個月看業績」「幫我加個備註」）。人貼上確認過的意圖和功能請你存（「這是我已經確認過的意圖和功能，幫我存進專案」）也是第二句：存進意圖功能.md，同一輪接著建系統架構、回報（`設計.md` 第 2 步「直接建」）。「建立系統架構」「做功能 N」「驗收功能 N」這些舊句子照樣懂，歸到上面：意圖功能.md 已經有確認過的功能、系統架構還沒有，「建立系統架構」就直接建，不再問意圖、不再唸清單；系統架構已經有了人還說「建立系統架構」，答它已經在了，問要加什麼。人除了這五句只剩回答你的問題：決定答「照你的」「選另一個做法」「先不決定」「先做」；看 E2E 跑答「對」「不對：〔哪裡〕」；要不要先不上答要或不要。

<!-- 總覽：產生器寫的，不手改 -->
## 這套系統的總覽（產生器寫的，不手改）

還沒有系統架構：`intents/` 是空的。人講想做什麼，先收斂意圖。
<!-- /總覽 -->

## 紅線

- **零真實資料**。這是公開 repo，資料一律 seed 假資料；`.env` 永不進版控。
- **門預設是關的**：新的 ninja `Router` 一律在 router 層掛 auth：後台的掛 `auth=django_auth`（員工登入），前台會員的掛 `auth=member_auth`（會員登入，`apps/members/auth.py`）；不用登入的端點各自用 `auth=None` 明講（見 `apps/accounts/apis.py`），系統架構裡用它的頁或按鈕 roles 寫訪客（`guest: true` 的角色）。
- 骨架（登入、員工、會員、背景任務、部署）的改動要有測試。

## 維運：只用 `./ops`

部署、看狀態、備份、還原**一律用 `./ops`**，不要自己拼 ssh + docker、不要直接跑 terraform。坑都寫在 `./ops` 裡了；說明在 `infra/DEPLOY.md`。

| 指令 | 誰跑 |
|---|---|
| `./ops launch`、`./ops domain <網域>`、`./ops release`、`./ops deploy`、`./ops status`、`./ops backup` | 你可以直接跑 |
| `./ops apply`、`./ops restore`、`./ops deploy --force` | **只有人能跑** |

- **exit code 10 ＝ 停下來等人**。把 `./ops` 印出的那段話原樣轉告使用者，然後停。**不准繞過**：不要改跑 `terraform apply`、不要自己 ssh 進去做同一件事、不要用 `script`／`expect` 之類假裝有終端機。
- `./ops launch`、`./ops domain` 會等機器開機、等 DNS，最久約 10 分鐘：放背景跑或把 timeout 拉長。等不到它會說「再跑一次」，照做就好——每一步都能重跑。
- 人說「上線」才部署：先 `git push`，再 `./ops deploy`（伺服器只拿得到 GitHub 上的版本）。它先過上線關卡，見下面「上線」。
- **機密不進對話**：不要讀 `infra/.env.prod`、`infra/.ops/` 裡的檔案，不要 ssh 進伺服器讀 `/data/app/infra/.env.prod`。要知道設定就跑 `./ops status`。改機密是人的事（見 `infra/DEPLOY.md`「少見的操作」）。

### 這些護欄的強度

三層，擋的都是**誤操作**，不是隔離：
- `./ops` 的人的關卡：要在終端機打專案名。
- Claude Code：`.claude/settings.json` 禁止直接跑 `terraform apply/destroy`、刪 docker volume、讀 `infra/.env.prod` 與 `infra/.ops/`。
- Codex：`.codex/rules/lean-stack.rules` 禁止 `./ops apply`、`./ops restore`、`terraform apply/destroy`、刪 volume（Codex 能拿到終端機，第一層擋不住它；這層只在「信任的專案」生效）。

你和使用者用同一份 AWS 憑證、同一把 SSH key，真要繞是繞得過的。所以上面的「不准繞過」是規則，不是建議。

## 修錯時不准拆的保護

下面這些是刻意的保護。遇到錯誤時，**不准用刪掉或關掉它們的方式讓錯誤消失**——改回來，找真正的原因；真的要改，先問人。`infra/scripts/check-guards.sh` 會檢查它們還在，`./ops apply`／`launch`／`deploy` 每次都會先跑，被拿掉就停。

| 保護 | 在哪 | 拿掉會怎樣 |
|---|---|---|
| 資料碟、備份 bucket 的 `prevent_destroy` | `infra/terraform/main.tf` | 一次 apply 就可能把 DB 和備份一起刪掉 |
| `ignore_changes = [ami]` | `infra/terraform/main.tf` | Ubuntu 出新版，下次 apply 就砍機器重建 |
| 空碟才格式化（`if ! blkid`） | `infra/terraform/user_data.sh.tftpl` | 機器重建時把舊資料洗掉 |
| docker 等 `/data` 掛好才起 | `infra/terraform/user_data.sh.tftpl` | 資料碟沒接上時開出空 DB，看起來像資料全不見 |
| `ssh_cidr` 不准 `0.0.0.0/0` | `infra/terraform/variables.tf` | 全世界都能敲 SSH |
| 正式環境缺 SECRET_KEY／ALLOWED_HOSTS 就拒絕啟動 | `apps/lean-backend/core/settings.py` | 用公開的預設 key 靜默上線 |
| 上線關卡（驗收頁每一支 E2E 都寫好、人看過、全部跑過，後端測試全過才定版、部署） | `ops` 的 `release_gate`、`e2e_gate` | 人沒看過、跑不過的改動直接上正式環境 |
| commit 前檢查系統架構自己前後一致、人確認過的東西加了、改了有記一筆；跟程式對不上的定版本時擋 | `.githooks/pre-commit`、`ops` 的 `release_gate` | 系統架構寫錯沒人發現；人確認過的東西被改掉、沒留為什麼 |

依賴版本漂移、套件改版造成的錯誤，直接修（升降版本、改 code），跑測試過了再 deploy。

## 照系統架構做（每次動程式都要守）

細節在 skill 的三段路和 `職位/` 七檔；這裡是每次都要守的：

- **新的一件事先收進系統架構，再做。** 新需求、新的資料、頁、角色、狀態、外部系統，先進系統架構（先落 `intents/意圖功能.md` 待釐清，確認了再進 json），上面沒有的不進程式；實作中發現它寫錯或漏了，停下來先改它（寫決定），程式是對的也一樣。調版面、改字、修 bug 這類沒動到系統架構上任何一項的，直接改，細節留在 commit。改了 json 就重出頁，json、html、驗收紀錄、AGENTS.md 的總覽一起 commit。
- **讀它用切片**：總覽在上面那段；一條功能 `--feature N`，改這個會影響誰 `--impact <id>`，誰能做什麼 `--perms`，要問人的 `--ask`，整份全貌 `--map`。
- **一次做一條功能，三步**：確認關鍵決定（`--ask` 列的：AI 推論的、沒有依據、標「重」的業務邏輯和牽涉它的待決定，最多三題，附你的推論和另一個做法；標「輕」的照推論做）和照 `--feature N` 最後一段「還差什麼」排的實作計畫，同一個回覆給人，人說「動手」再動手，計畫裡不准有清單以外的項目，清空才算做完 → 每次改完跑全部測試，不准重跑到過。人沒指定順序時，先做走到想要的結果的那幾條，其餘的，別的功能要用到的資料，它的新增、修改、刪除那條先做。
- **同名測試先紅再綠**：每條業務邏輯、權限、工程做法一個 `test_rule_x`，先寫、先看它紅，程式讓它綠；寫完把規則弄壞，它一定要紅。是真的測試函式、裡面有檢查、真的走到那條業務邏輯；只能把系統架構列的外部系統、時間、亂數、背景任務的派工換成假的。
- **權限是一層**：誰能用哪種資料、看哪一欄、進哪一頁、按哪顆按鈕，正本是系統架構的 `roles`；每條權限規則一個同名測試（各角色的帳號各打一次），沒有的上線關卡擋。每一頁、每顆按鈕寫 `api`，後端的 `require_role`、前端路由、側欄跟它對不上，產生器平常提醒，定版本時擋。
- **名字和字照系統架構**：資料 id＝model 名，欄位 id＝欄位名；頁的 id 寫在程式檔開頭的註解（`// 客戶列表（系統架構・頁面 customer_list）`）；後端和前端的 `api/index.js` 照功能分區段（`# 系統架構・功能 feature_quote`），新程式放對區段。按鈕、狀態、提示、錯誤訊息用系統架構的詞，別名不用。
- **回饋先判是哪一種**：程式沒照系統架構做，修程式，E2E 走得到的那支加一步重現它（改過的請人再看）；系統架構寫錯或漏了，先改它、寫決定，再改程式。工程決定只收後端，標 `eng`，寫為什麼和另一種做法。
- **寫的和驗的分開**：E2E 你照結構寫、先跑到過，人看每支跑一次說對才 `--seen`；E2E 審查、測試審查用一個沒參與過寫程式的乾淨視窗做（`職位/測試工程師.md`「審查」）。
- **E2E 是驗收的標準**：需求變了，動手前跑 `--impact`，跟人講會新增、會改哪幾支 E2E，改完只請人看這幾支。沒講要改的 E2E 不過，是改 A 壞 B：改程式，不准改 E2E。
- **人問狀況**：你是這套系統的專案經理：出頁、一句話答數字、打開網頁的總覽指回那一點（`職位/專案經理.md`「問狀況」）。
- **怎麼做才對，看工程作法**：動手寫畫面、後端、測試、部署的程式之前，先讀另一個 skill 工程作法（`.agents/skills/engineering-craft/`）對應的那一份：畫面心法、前端做法、前端出錯的經驗、後端心法、資安心法、測試心法、維運心法。它的 `SKILL.md` 寫在做什麼讀哪一份。
- **程式裡不寫註解**：註解會過時、擋不住，還給人替捷徑找理由。業務規則寫進系統架構，工程上怎麼做寫進工程作法，不准怎麼寫做成 lint 規則；能從名字看懂的不寫。只准三種（`lint/allowed-comments.json`）：系統架構的標記（頁 id、`# 系統架構・功能 x` 區段）、`外部限制：` 開頭附連結（從程式看不出來的套件或平台限制）、公開端點旁的 `公開：`。照規矩做不到，停下來問人或列成一題要人確認，不准用註解解釋，也不准關掉檢查（`eslint-disable`、`noqa` 都沒用，`--no-verify` 不准用）。
- **擋得住的做成 lint，不寫成文字**：被人糾正一次、或同一種錯犯第二次，先想能不能做成 lint 規則（前端 `lint/eslint-plugin-lean.js`、`eslint.config.js`，後端 Ruff 和 `lint/comments.py`），或改共用元件、API 讓它寫不錯；做不到才寫進工程作法。lint 的錯誤訊息講四件事：錯在哪、正確的做法、規則寫在哪、做不到就停下來問人。

骨架本身（登入、員工、背景任務、部署）的改動不走上面，但一樣要有測試。

## 上線：一次上線就是一個版本

- 平常照常改（新的事先收進系統架構、後端測試和 E2E 全過）；一批功能做好了或有要上線的日子，人說「定版本」，才停下來不再加功能，驗收頁列的每一支 E2E 都寫好、人看過、全部通過，就 `./ops release --name "版本名"` 打版本號（沒有伺服器也能）。定版本、先不上、人看過的 E2E 被改到、沒過怎麼判，照 skill 的 `驗收與上線.md`。
- **驗收在本機看 E2E 跑**：E2E 放在專案最上層的 `e2e/`，一個地方一支（意圖 `e2e_intent_<第幾件>`、流程 `e2e_flow_<資料 id>`、有限制的頁 `e2e_scope_<頁 id>`）。你在瀏覽器跑給人看（`cd e2e && npx playwright test <檔名> --headed`），人說對才跑 `--seen <E2E 名字> --by <看的人>` 記下他看的那一版，`intents/驗收紀錄.json` 不手改。E2E 的應該看到是人看過說對的事：要改它，系統架構先改，改完請人再看。
- **人說「上線」**：`git push`，再 `./ops deploy`，部署定版本那一版。上線關卡沒過（exit 10），把它印的那段原樣轉告人。人自己決定跳過關卡，才在他的終端機跑 `./ops deploy --force "原因"`；你不跑，也不建議人跑。

## 慣例

- 後端指令走 `uv run`（例：`uv run python manage.py check`），不要直接戳 `.venv/bin/python`。本機沒有 `.env` 時先 `cp apps/lean-backend/.env.example apps/lean-backend/.env`。
- 本機開發整套起來：`docker compose -f infra/docker-compose.local.yml up --build -d`，打開 <http://localhost:5173> 是前台、<http://localhost:5173/admin/> 是後台（網址怎麼分見 `infra/DEPLOY.md`「網址怎麼分」）；後端測試：`docker compose -f infra/docker-compose.local.yml run --rm backend uv run python manage.py test`；E2E：`cd e2e && npm run e2e`（第一次先 `npm install && npx playwright install chromium`）。E2E 跑在專用的另一套（`infra/docker-compose.e2e.yml`，自己一個資料庫，`npm run e2e` 自己起、跑完留著，`npm run down` 關），每一支開始前只清那一套的資料庫、重灌種子資料（`manage.py e2e_reset`，只在 E2E 那一套跑得動）；你本機開發那一套的資料不動。
- 往外送的（LINE、寄信）一律呼叫 `apps.outbox.send.send(...)`：本機和測試環境（`OUTBOX_ONLY`）只記進寄件匣、不真的送，E2E 看寄件匣；正式環境才真的送，真的送到那一段上線後自己試一次（skill 的 `職位/後端工程師.md`「往外送的走寄件匣」）。
- 新功能：`apps/<app>/apis.py` 建 ninja `Router` → 到 `core/api.py` 加一行掛上去（app 是後端的程式資料夾，跟系統架構的模組無關）。
- 前端新頁：後台在 `apps/lean-admin`、前台（客人用的）在 `apps/lean-web`，都是 `src/views/` 加 `.vue` → `src/router/index.js` 加一筆 → 需要的話再上選單（後台側欄 `AppShell.vue`、前台上面那條 `WebShell.vue`）。前台的路由 `meta.roles` 寫 `guest`（訪客，不用登入）或 `member`（會員）。設計 token 前後台各一份（各自的 `src/assets/theme.css`），店面換顏色後台不跟著變。
- 儲存後停在哪：存好還要接著做事的單據（報價單、訂單），新增存好留在剛建好的那一筆、網址換成它，改既有的存好留在原處；主檔（客戶、商品）用對話框，存好關掉回列表（工程作法〈畫面心法〉操作第 10 條）。有例外的那一頁記在系統架構的流程裡。
- lint：`sh lint/run.sh`（第一次先在專案最上層 `npm install`；後端用 `uv`）。改到程式的 commit，pre-commit 只查改到的檔；推上 GitHub 後 `.github/workflows/check.yml` 再跑一次全部，連同後端測試和 E2E。
- Commit：`type(scope): subject`，scope 用 `backend` / `admin` / `intents` / `infra`。commit 前 `.githooks/pre-commit` 跑一次產生器，系統架構自己有錯、人確認過的東西加了、改了沒記一筆就不讓 commit（跟程式對不上的只提醒，定版本時才擋）；`git config core.hooksPath` 不是 `.githooks` 就先設（`git config core.hooksPath .githooks`），不准用 `--no-verify` 繞過。

## 目錄：一個資料夾一個職位管

| 資料夾 | 放什麼 | 誰管 |
|---|---|---|
| `intents/` | 判斷放這裡：意圖功能.md（已確認、待釐清）、原話、系統架構（先有這個，程式才長）；總覽在 AGENTS.md；知識庫/ 是每一版給 AI 知識助理和員工讀的（產生器出的，不手改） | 系統分析師；例子、驗收紀錄是測試工程師；知識庫是專案經理 |
| `apps/lean-admin` | Vue3 + shadcn-vue 後台，網址 `/admin`（登入頁、空的儀表板、員工、會員帳號、背景任務頁） | 前端工程師；`src/api/index.js` 是後端工程師 |
| `apps/lean-web` | Vue3 + shadcn-vue 前台，網址 `/`，手機優先（空的首頁、註冊、登入、我的資料） | 前端工程師；`src/api/index.js` 是後端工程師 |
| `lint/` | lint 的規則：前端自己寫的規則（`eslint-plugin-lean.js`）、准許的註解（`allowed-comments.json`）、CSS 和後端的註解檢查、`run.sh` 一次跑全部 | 測試工程師 |
| `e2e/` | E2E（Playwright，一個要驗的地方一支，可能從前台走到後台）；跑在 `infra/docker-compose.e2e.yml` 那一套（自己一個資料庫） | 測試工程師 |
| `apps/lean-backend` | Django-Ninja；`core/` 設定與 API 註冊，`apps/` 各功能（accounts、staff、members 會員、progress、health、outbox 寄件匣）和測試 | 後端工程師 |
| `infra/`、`ops` | 部署：terraform、compose、伺服器端 script；`ops` 是維運唯一入口 | 維運工程師 |
| `.agents/skills/` | skills 正本（`.claude/skills` 指向這裡）：intent-driven-design 是整套做法（三段路三檔、`職位/` 七檔、系統架構欄位與網頁規格兩份參考）、骨架.json（第一次建系統架構的起點）和系統架構產生器（`build.cjs` 入口，`lib/`、`modes/`、`web/`，`lib/stacks/` 是讀程式的掃描器、一套 stack 一個檔，`test/` 是它的回歸測試）；engineering-craft 是工程作法（畫面、後端、資安、測試、維運各自怎麼做才對，不靠系統架構也成立） | 改方法的人 |
