# lean-stack — AI 助理指引

> 這份是所有 AI（Claude Code、Codex…）共讀的正本。`CLAUDE.md` 只是引用這份。

商業系統的基礎骨架：**登入、背景任務、部署**（Django-Ninja + Vue3）。生意的資料與頁面不在這裡，由使用者拿意圖收斂的產出一頁一頁做出來。

## 動工前先讀

1. `intents/` —— 有東西就先看：意圖清單、頁面清單、原型是這個系統的判斷來源。**每次動工先看全貌。**
2. 空的就代表還在意圖站：先做意圖收斂（`converge-intent` skill），不要先寫 code。
3. 三樣都在了：下一步是起草系統總覽（`system-overview` skill）。**不自動起草**，告訴人下一步是這個，等人開口。有系統總覽之後，它就是實作的依據。

**規則**：新需求不要直接改 code。還沒有系統總覽時，先問它長在頁面清單的哪一頁、哪種資料，清單改了再切一塊實作；有了系統總覽，照下面「照系統總覽實作」。

## 紅線

- **零真實資料**。這是公開 repo，資料一律 seed 假資料；`.env` 永不進版控。
- **門預設是關的**：新的 ninja `Router` 一律在 router 層掛 `auth=django_auth`；公開端點各自用 `auth=None` 明講（見 `apps/accounts/apis.py`）。
- 骨架的三樣（登入、背景任務、部署）改動要有測試守著。

## 維運：只用 `./ops`

部署、看狀態、備份、還原**一律用 `./ops`**，不要自己拼 ssh + docker、不要直接跑 terraform。坑都寫在 `./ops` 裡了；說明在 `infra/DEPLOY.md`。

| 指令 | 誰跑 |
|---|---|
| `./ops launch`、`./ops domain <網域>`、`./ops deploy`、`./ops status`、`./ops backup` | 你可以直接跑 |
| `./ops apply`、`./ops restore` | **只有人能跑** |

- **exit code 10 ＝ 停下來等人**。把 `./ops` 印出的那段話原樣轉告使用者，然後停。**不准繞過**：不要改跑 `terraform apply`、不要自己 ssh 進去做同一件事、不要用 `script`／`expect` 之類假裝有終端機。
- `./ops launch`、`./ops domain` 會等機器開機、等 DNS，最久約 10 分鐘：放背景跑或把 timeout 拉長。等不到它會說「再跑一次」，照做就好——每一步都能重跑。
- 改完 code 要上線：先 `git push`，再 `./ops deploy`（伺服器只拿得到 GitHub 上的版本）。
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

依賴版本漂移、套件改版造成的錯誤，直接修（升降版本、改 code），跑測試過了再 deploy。

## 照系統總覽實作

`intents/系統總覽.json` 是正本，人看的是產生器出的 `intents/系統總覽.html`。它是人跟你的約定：程式依它實作，每次實作都對照一次。**方向只有一個：總覽先改，程式後改。**

- **實作某種資料之前先確認**：用 `system-overview` skill 的實作前確認模式。請人打開系統總覽的「待確認」頁，回答「實作這種資料之前要決定」那一段（難回頭的推測和還沒定的數值），把回答複製貼回來；你照回覆寫回總覽，改到頁面或欄位的先改原型那一頁請人看一眼，再動手。好回頭的推測、技術決定、通用的事不擋實作，先照推的做。難回頭的業務推測沒確認的不進程式：人選「先不決定」的那一塊這次就不做；別的東西卡在它上面、避不開時，明白告訴人這一題得現在答，不要自己照推的做下去。
- **做完請人看畫面**：用做完確認模式，把這種資料上其餘推的項目逐項列出來，請人對著做出來的頁面說對或不對；對的標確認，不對的先改總覽再改程式。這種資料上的每條原則補上同名測試，並在總覽的驗收寫上它守哪條原則。看過之後在總覽把這種資料標成已實作。
- **新需求**：先用改版模式落進 json（新的資料？新的頁？撞到哪條原則？），新的頁先在原型上長出來給人看，人同意，跑產生器，再改程式。這一版 `releases` 的 `changes` 就是實作範圍。
- **實作中發現總覽寫錯或漏了**：停下來，先走改版，再照著做。程式是對的也一樣，不准只改程式。
- **修 bug**（總覽沒錯，是程式沒照做）：直接修程式，總覽不動。
- **新的一種資料、一頁、一個角色、一個狀態，一定先進總覽**，總覽上沒有的不進程式。
- **名字照總覽的 id**：資料 id＝model 名（`quote` → `Quote`）、欄位 id＝欄位名。頁和規格的 id 寫在對應程式檔開頭的註解裡（例：`// 客戶列表（系統總覽・頁面 customer_list）`），搜得到。
- **每條原則、每條驗收都有一個同名測試守著**：原則 `rule_sent_locked` → `test_rule_sent_locked`；驗收的 id 直接當測試函式名（`test_create_ok`）。
- 改了 json 就重出頁：`node .agents/skills/system-overview/build.cjs intents/`；json 和 html 一起 commit。

## 實作

- 先出實作計畫給人看，再動手；一次一個小增量，做完能跑再繼續。
- 重要的規則至少要有一種保護方式：測試、資料庫限制、權限檢查或操作紀錄。
- 驗收三件都過：這個功能自己的驗收、既有規則的保護仍然成立、照主流程把畫面從頭走一遍。

## 慣例

- 後端指令走 `uv run`（例：`uv run python manage.py check`），不要直接戳 `.venv/bin/python`。本機沒有 `.env` 時先 `cp apps/lean-backend/.env.example apps/lean-backend/.env`。
- 本機開發整套起來：`docker compose -f infra/docker-compose.local.yml up --build -d`；後端測試：`docker compose -f infra/docker-compose.local.yml run --rm backend uv run python manage.py test`。
- 新功能：`apps/<feature>/apis.py` 建 ninja `Router` → 到 `core/api.py` 加一行掛上去。
- 前端新頁：`src/views/` 加 `.vue` → `src/router/index.js` 加一筆 → 需要的話再上側欄 `AppShell.vue`。
- 儲存後回哪一頁：詳細頁按儲存，存好回列表頁；有例外的那一頁記在系統總覽的流程裡。
- Commit：`type(scope): subject`，scope 用 `backend` / `admin` / `intents` / `infra`。

## 目錄

```
intents/           知識層：意圖清單、頁面清單、原型（先有這個，程式才長）
apps/lean-backend  Django-Ninja；core/ 設定與 API 註冊，apps/ 各功能（accounts、progress、health）
apps/lean-admin    Vue3 + shadcn-vue 後台（登入頁、首頁、背景任務頁）
infra/             部署：terraform、compose、ops 的伺服器端 script
ops                維運唯一入口
.agents/skills/    skills 正本（.claude/skills 指向這裡）
```
