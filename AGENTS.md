# lean-stack — AI 助理指引

> 這份是所有 AI（Claude Code、Codex…）共讀的正本。`CLAUDE.md` 只是引用這份。

商業系統的基礎骨架：**登入、員工、背景任務、部署**（Django-Ninja + Vue3）。業務的資料與頁面不在這裡，由使用者拿意圖收斂的產出一頁一頁做出來。

## 動工前先讀

1. `intents/` —— 有東西就先看：意圖清單（含功能清單）、頁面清單，和 lean-admin 裡只有畫面的頁，是這個系統的判斷來源。**每次動工先看全貌。**
2. 空的就代表還在意圖站：先做意圖收斂（`converge-intent` skill），不要先寫 code。
3. 三樣都在了：下一步是建立系統架構（`system-overview` skill）。**不自動做**，告訴人下一步是這個，等人說「建立系統架構」。有系統架構之後，它就是實作的依據。

**規則**：新需求不要直接改 code。還沒有系統架構時，先問它長在頁面清單的哪一頁、哪種資料，清單改了再切一塊實作；有了系統架構，照下面「照系統架構做」。

## 紅線

- **零真實資料**。這是公開 repo，資料一律 seed 假資料；`.env` 永不進版控。
- **門預設是關的**：新的 ninja `Router` 一律在 router 層掛 `auth=django_auth`；公開端點各自用 `auth=None` 明講（見 `apps/accounts/apis.py`）。
- 骨架（登入、員工、背景任務、部署）的改動要有測試。

## 維運：只用 `./ops`

部署、看狀態、備份、還原**一律用 `./ops`**，不要自己拼 ssh + docker、不要直接跑 terraform。坑都寫在 `./ops` 裡了；說明在 `infra/DEPLOY.md`。

| 指令 | 誰跑 |
|---|---|
| `./ops launch`、`./ops domain <網域>`、`./ops deploy`、`./ops status`、`./ops backup` | 你可以直接跑 |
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
| 上線關卡（功能都驗過、後端測試全過才部署） | `ops` 的 `release_gate` | 沒驗過的改動直接上正式環境 |

依賴版本漂移、套件改版造成的錯誤，直接修（升降版本、改 code），跑測試過了再 deploy。

## 照系統架構做

`intents/系統架構.json` 是正本，人看的是產生器出的 `intents/系統架構.html`。它寫的是這套系統做哪些功能，用到哪些資料、哪些頁面、依什麼規則：人看得懂，你照著寫程式。**方向只有一個：系統架構先改，程式後改。**

人主要用功能在想：一條功能是一句話，誰、做什麼。拆法：一種資料的新增、修改、刪除一條，其他動作（改狀態、停用、產生別的資料、系統自己做的）各一條。一次做一個功能，每個功能走三步：

1. **確認關鍵決定**：動手前，把這個功能上「重、你又沒把握」的推論拿到對話裡請人決定，三題一批，每題講你的推論和原因、附另一個做法；用得到的數值也在這時候請人定。人的決定照 `system-overview` skill 的決定寫回模式寫進系統架構。人不決定或說先做，就照你推論的做。不攔人：系統會一直迭代，之後隨時可以改。其餘推論的不問。
2. **程式實作**：先出實作計畫給人看，人同意再動手。計畫照前端、後端分開講：後端要加哪些資料、規則和測試，前端要做哪幾頁；一次一個小增量，做完能跑再繼續。照系統架構寫，不自己加。這個功能的每條規則（業務邏輯、權限、工程做法，json 裡叫原則）寫一個同名測試：原則 `rule_sent_locked` → `test_rule_sent_locked`（系統架構會去程式裡找這個名字）。重要的規則至少要有一種保護方式：測試、資料庫限制、權限檢查或操作紀錄。這個功能用到還沒做出來的資料時，把那種資料做到它需要的程度，一起做。
3. **驗收**：每次改完程式都跑全部測試，這是你的事，不等人。人驗是另一件事，用 skill 的驗收模式：人說「驗功能 N」，或首頁提示可以定版本時，貼出那條功能的驗收案例（`cases`：用誰的帳號、去哪一頁、先準備什麼、做什麼、應該看到什麼、驗的是哪幾條；功能改了先改案例）請人照著做，人回「對」或「不對：…」。都對就跑 `node .agents/skills/system-overview/build.cjs intents/ --pass <功能 id>` 記下驗過（只能這樣記，`intents/驗收紀錄.json` 不手改）；不對的走下面的回饋。之後它用到的東西（那句話、頁、資料、規則、程式）有改，產生器會自己把它變回沒驗過，不用你記。做出來的頁標成做好了（`built: true`）。

人沒指定先做哪個功能時，你建議順序：別的功能要用到的資料，它的新增、修改、刪除那條先做。

其他情況：

- **新需求**：就是一條新功能。先用改版模式落進 json（一句功能；它用到新的資料、新的頁嗎？撞到哪條原則？），新的頁先在 lean-admin 做成只有畫面的頁給人看（前端假資料、後端不接，系統架構標 `built: "ui"`），人同意，跑產生器，再回到第 1 步。
- **實作中發現系統架構寫錯或漏了**：停下來，先走改版，再照著做。程式是對的也一樣，不准只改程式。
- **回饋**（驗收說不對、用了覺得不對、bug 回報，三種同一條路）：先判是哪一種再動手。程式沒照系統架構做：直接修程式，系統架構不動；那條功能會自己變回沒驗過，它的驗收案例補一步重現這個錯。系統架構寫錯或漏了：走改版，那一條寫決定（`decided`：哪天、誰、理由），再改程式。人說「找不到那一頁」：是側欄排錯了，改 lean-admin 的側欄。
- **工程決定**（只收後端：快照、帳本、後端重算、分頁、N+1、同時操作）：你做，但一定在系統架構標成 `eng`、寫為什麼這樣做（`reason`）和另一種做法（`alt`）；驗收時列出來請人驗。這是人長出自己判斷的材料，不是常規。
- **人從系統架構網頁按「問 AI」貼來一項，後面寫一句話**：先判斷是問題還是決定。問題就回答；決定就走改版寫回系統架構，那條功能做出來了再出實作計畫改程式。網頁只拿來看，不在上面答。
- **人問狀況**（「現在做到哪」「這條為什麼這樣決定」「加這個會撞到什麼」）：你就是這套系統的專案經理（產品經理是人），讀 `intents/系統架構.json` 答，答案指回網頁上那一點。
- **新的功能、一種資料、一頁、一個角色、一個狀態，一定先進系統架構**，上面沒有的不進程式。
- **名字照系統架構的 id**：資料 id＝model 名（`quote` → `Quote`）、欄位 id＝欄位名。頁的 id 寫在對應程式檔開頭的註解裡（例：`// 客戶列表（系統架構・頁面 customer_list）`；一個檔管兩頁寫 `系統架構・頁面 a、b`），搜得到。產生器照它把頁對到程式和網址，對不上不出頁。後端和前端的 `api/index.js` 照功能分區段：每段上面一行註解 `# 系統架構・功能 story_quote`（或 `# 系統架構・資料 quote`，管那種資料的共用程式），一個標記管到下一個標記為止；每個端點、每個對到資料的 model 都要在區段裡，產生器會查。改了哪一段，就是哪幾條功能要重驗，所以新程式一定放對區段。
- 改了 json 就重出頁：`node .agents/skills/system-overview/build.cjs intents/`；json、html、驗收紀錄一起 commit。

骨架本身（登入、員工、背景任務、部署）的改動不走上面三步，但一樣要有測試。

## 上線：一次上線就是一個版本

改動和驗收是平行的：平常想改就改（系統架構先改、測試全過），人想驗哪條就驗哪條。版本不先規劃：首頁「版本」一直在算上線之後改了幾條功能、改了什麼、還要驗幾條，人看了自己決定什麼時候定版本。首頁只放人要看了才能做決定的；以前的版本、每條功能上過哪幾版這種歷史，人問你，你查 git tag 答。commit 不是版本，上線的那一次才是。

- **人說「定版本」**：把沒驗過的功能的驗收案例一次貼出來；這一版改到的功能上還有 AI 自主推論、或意圖清單「還沒回答的」跟它們有關的，一起在對話裡問（首頁不列這些）；看改到的功能提一個版本名（例「報價單加備註」）請人改。從這時起只修驗收找到的問題；新需求先寫進系統架構，程式等上線後再做。
- **還沒好的功能不想擋這一版**：問人要不要先不上，人說好才在那條功能寫 `hold`（一句原因），把只有它用的頁從側欄拿掉（產生器會查），共用頁上它的按鈕藏起來。
- **人說「上線」**：`git push`，再 `./ops deploy --name "版本名"`。它先過上線關卡：每條功能都驗過，或標了先不上（沒驗過的擋下來，exit 10，把它印的那段轉告人；頁還沒做好的功能也算沒驗過，要先上線就問人要不要標先不上），後端測試全過（沒過你修）。部署成功會打版本號 `vN`（git tag，寫著這一版上線的功能），接著重出系統架構網頁並 commit。
- **正式環境出錯也走同一條路**：修好、驗那幾條、上線，通常一兩條就能上。人自己決定要跳過關卡，才在他的終端機跑 `./ops deploy --force "原因"`；你不跑，也不建議人跑來省事。

## 慣例

- 後端指令走 `uv run`（例：`uv run python manage.py check`），不要直接戳 `.venv/bin/python`。本機沒有 `.env` 時先 `cp apps/lean-backend/.env.example apps/lean-backend/.env`。
- 本機開發整套起來：`docker compose -f infra/docker-compose.local.yml up --build -d`；後端測試：`docker compose -f infra/docker-compose.local.yml run --rm backend uv run python manage.py test`。
- 新功能：`apps/<feature>/apis.py` 建 ninja `Router` → 到 `core/api.py` 加一行掛上去。
- 前端新頁：`src/views/` 加 `.vue` → `src/router/index.js` 加一筆 → 需要的話再上側欄 `AppShell.vue`。
- 儲存後回哪一頁：詳細頁按儲存，存好回列表頁；有例外的那一頁記在系統架構的流程裡。
- Commit：`type(scope): subject`，scope 用 `backend` / `admin` / `intents` / `infra`。

## 目錄

```
intents/           判斷放這裡：意圖清單、頁面清單、系統架構（先有這個，程式才長；畫面在 apps/lean-admin）
apps/lean-backend  Django-Ninja；core/ 設定與 API 註冊，apps/ 各功能（accounts、staff、progress、health）
apps/lean-admin    Vue3 + shadcn-vue 後台（登入頁、空的儀表板、員工、背景任務頁）
infra/             部署：terraform、compose、ops 的伺服器端 script
ops                維運唯一入口
.agents/skills/    skills 正本（.claude/skills 指向這裡）
```
