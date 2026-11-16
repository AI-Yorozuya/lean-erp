# 部署

維運只用 `./ops`（在 repo 根目錄）。不要照網路教學自己拼 ssh + docker 指令——坑都已經寫在 `./ops` 裡。

```
./ops launch            第一次上線（可重跑，從斷點接）           AI 可跑
./ops apply             改雲端：plan → 打專案名確認 → apply        人親手跑
./ops domain <網域>     綁網域、開 HTTPS                          AI 可跑
./ops release [--name 版本名] 定版本：過了關卡就打版本號 vN（不用機器）   AI 可跑
./ops deploy            上線：再過一次關卡，部署定版本的那一版         AI 可跑
./ops deploy --force 原因     跳過上線關卡（原因寫進版本）          人親手跑
./ops status            看正式環境狀態                            AI 可跑
./ops backup            立刻備份                                  AI 可跑
./ops restore [時間點]  不帶參數＝列出備份；帶時間點＝覆蓋正式 DB  人親手跑
```

「人親手跑」的指令會要你打專案名確認；Claude Code 跑到這裡會停下來請你自己跑，Codex 則由 `.codex/rules/` 直接禁止。
這擋的是 AI **誤操作**；AI 和你用的是同一份憑證，不是隔離。

---

## 網址怎麼分

前台、後台、後端同一個網域，登入的 cookie 同一份，不用管 CORS：

| 網址 | 是什麼 | 程式 |
|---|---|---|
| `/` | 前台：客人用的網站（會員註冊、登入、我的資料） | `apps/lean-web` |
| `/admin/` | 後台：員工用的系統（`/admin` 自動補斜線） | `apps/lean-admin`（vite 的 `base` 是 `/admin/`） |
| `/api/` | 後端 | `apps/lean-backend` |

正式環境由 Caddy 分（`infra/caddy/Caddyfile`，前台、後台在 Caddy 的 image 裡 build，見 `infra/caddy/Dockerfile`）；本機由前台的 vite 分（`apps/lean-web/vite.config.js`：`/api` 轉後端、`/admin` 轉後台的 vite），所以本機只開一個網址 <http://localhost:5173>，後台在 <http://localhost:5173/admin/>。
會員和員工的登入在後端分開記（`apps/members/auth.py`）：同一個網址，會員登入了也進不了後台。

## 第一次準備（一次性）

1. **AWS 帳號**：開帳號 → root 開 MFA → 建一個日常用的 IAM user（附 `AdministratorAccess` 與 `SignInLocalDevelopmentAccess`）→ Billing → Budgets 設預算警示。
   新帳號偶爾要等驗證幾小時，提早做。
2. **GitHub 帳號**：在 lean-stack 頁面按「Use this template」建你自己的 repo（做生意的 code 建議選 private），clone 下來。
3. **Cloudflare 帳號**：網域放在 Cloudflare（在 Cloudflare 買；或已有網域、`.tw` 這類 Cloudflare 不賣的，到原網域商把 NS 改成 Cloudflare 給的那兩筆）。
4. **裝工具**：git、[AWS CLI](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html)（2.32 以上）、[terraform](https://developer.hashicorp.com/terraform/install)、Claude Code 或 Codex。Windows 請用 WSL。
   用 Codex 的話，第一次打開專案時選「信任這個專案」，repo 裡的 `.codex/rules/` 才會生效。
5. **登入**：`aws login`（瀏覽器登入，換最長 12 小時的短期憑證，**不要建 access key**）、`gh auth login` 或設定好 git 能 push。

## 上線

第一次上線前要先定版本（下面「日常」的第一點）。跟 AI 說「上線」，或自己跑：

```bash
./ops launch                  # 中途會停下來請你在終端機跑 ./ops apply 確認（開始計費）
./ops domain shop.example.com # 會印出要到 Cloudflare 加的那一筆 A record（記得切灰雲 DNS only）
```

private repo 會多一步：`./ops launch` 印出一把 deploy key，貼到 GitHub repo 的 Settings → Deploy keys（不要勾 write access）。

## 日常

- **定版本**（跟 AI 說「定版本」）：`./ops release --name "這一版叫什麼"`。先過關卡，過了打 git tag `vN`（只認 v 加整數）：第一行是版本名，後面是這一版的功能。沒有伺服器也能定版本。接著重出系統架構網頁和這一版的知識庫（`node .agents/skills/intent-driven-design/build.cjs intents/`、再加 `--wiki`），一起 commit：只差這些產生出來的檔，算同一版，不會多打一個版本號。
- **上線**（跟 AI 說「上線」）：`git push` → `./ops deploy`。部署的一定是定過版本的那一版（還沒定版本會停下來請你先 `./ops release`），它的知識庫跟著一起上去；成功把 `online` 標到那一版，系統架構網頁首頁寫「線上：vN」。migrate 失敗會自動退回上一版，正在跑的服務不受影響。
- **關卡**（`./ops release`、`./ops deploy`、`./ops launch` 都先過）：
  1. 要在伺服器部署的那個 branch 上，GitHub 上沒有你這裡沒有的 commit；`apps/`、`intents/` 沒有還沒 commit 的改動。
  2. 系統架構網頁驗收頁列的每一支 E2E 都寫好、是你看過的那一版；還沒做好的功能標了先不上；權限規則都有同名測試；沒有同名測試標著 expectedFailure；業務的端點都對到頁或按鈕（`intents/系統架構.json` 存在才檢查；沒過停下來，exit 10，請你看 E2E 跑）。
  3. 後端測試全過（在 E2E 那一套的 docker 裡跑，約 1 分鐘；docker 要開著）。
  4. E2E 全過：在 E2E 專用的那一套（`infra/docker-compose.e2e.yml`，自己一個資料庫，沒起就起）用瀏覽器把 `e2e/` 每一支跑一次（約 2 到 5 分鐘；本機要有 node）。每一支開始前只重設那一套的資料庫，你本機開發那一套的資料不動。
  這裡的程式比最新的版本號還舊（或岔開了）不會打版本號。同一個 commit 再部署一次不算新版本。
- 正式環境出錯要搶修，也走同一條：修好、改到的 E2E 請你看一次、`./ops release`、`./ops deploy`。真的要跳過關卡，人在自己的終端機跑 `./ops deploy --force "原因"`（要打專案名確認）：它在部署之前打版本號，原因寫進那一版。
- 每天台北時間 03:00 自動備份 DB 與 `.env.prod` 到 S3（保留 30 天）。`./ops status` 看得到最近一次備份。
- 換了網路（對外 IP 變了）會連不上機器：`./ops status` 會告訴你，在終端機跑 `./ops apply` 更新防火牆。

## 費用與省錢

預設設定（東京、t3.small）開著每月約 US$28，停機約 US$8（磁碟與固定 IP 照算）。
不用的時候到 AWS Console → EC2 → Stop instance；要用再 Start。資料都在資料碟上，停機不會掉。

**不要用 `terraform destroy` 省錢**：資料碟與備份 bucket 有保護，destroy 會直接失敗；硬拆就是資料全沒。

## 機器可拋棄，資料不可拋棄

- DB、Caddy 憑證、`.env.prod`、程式碼都在**資料碟** `/data` 上。機器壞了可以砍掉重建，資料碟掛回來就都在。
- 固定 IP（Elastic IP）重建也不變，DNS 不用改。
- 機密（`DJANGO_SECRET_KEY`、DB 密碼）由 `./ops launch` **在伺服器上產生**，只存在伺服器的 `/data/app/infra/.env.prod` 與每日備份裡，不經過你的電腦、不經過 AI。

## 少見的操作

**改機密**（例如換 SECRET_KEY）：人自己 ssh 進去改，再部署：

```bash
ssh -i infra/.ops/id_ed25519 ubuntu@<IP>      # IP：terraform -chdir=infra/terraform output -raw public_ip
nano /data/app/infra/.env.prod
exit
./ops deploy
```

**收掉整套**（課程結束、不再用）：
1. `./ops backup`，再從 S3 備份 bucket 把需要的檔案下載下來。
2. 在 `infra/terraform/main.tf` 把兩處 `prevent_destroy = true` 改成 `false`，備份 bucket 加 `force_destroy = true`。
3. `terraform -chdir=infra/terraform destroy`。**這會刪掉所有資料與備份，無法復原。**

## 本機試跑正式編排

```bash
cp infra/.env.prod.example infra/.env.prod   # 填 DJANGO_SECRET_KEY、POSTGRES_PASSWORD；ALLOWED_HOSTS=localhost
docker compose -f infra/docker-compose.prod.yml --env-file infra/.env.prod up -d --build
curl -s localhost/api/v1/health              # {"status": "ok"}
```

`DJANGO_SECRET_KEY` 還是 `CHANGE-ME` 開頭、或 `ALLOWED_HOSTS` 是空的，backend 會**拒絕啟動**並在 log 講缺什麼——這是刻意的。

## 機密與 state 紀律

- **永不 commit**：`*.tfstate*`、`.terraform/`、`*.tfvars`、`infra/.env.prod`、`infra/.ops/`、任何 `.env`。`.gitignore` 都涵蓋了，別用 `git add -f` 繞過。
- `infra/.ops/` 裡有連機器用的 SSH 私鑰，`infra/terraform/terraform.tfstate` 記著你建了哪些雲端資源——兩個都只在你電腦上，換電腦要一起帶走。
