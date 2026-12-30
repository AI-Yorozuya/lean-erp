# 部署

一台主機跑全部：Postgres、後端、Caddy（後台的檔案、把 `/api` 轉給後端、自動 HTTPS）。維運只用 `infra/ops`（在 repo 最上層跑），不要照網路教學自己拼 ssh + docker 指令。

```
infra/ops launch            第一次上線（可重跑，從斷點接）            AI 可跑
infra/ops domain <網域>     綁網域、開 HTTPS                           AI 可跑
infra/ops release [--name 版本名] 定版本：過了關卡就打版本號 vN（不用機器）   AI 可跑
infra/ops deploy            上線：再過一次關卡，部署定版本的那一版          AI 可跑
infra/ops deploy --force 原因     跳過上線關卡（原因寫進版本）           人親手跑
infra/ops set <名稱> <值>   改一項不是機密的設定，再 deploy 才生效      AI 可跑
infra/ops createadmin       建一個管理員帳號（會問帳號和密碼）          人親手跑
infra/ops status            看正式環境狀態                             AI 可跑
infra/ops backup            立刻備份                                   AI 可跑
infra/ops restore [時間點]  不帶參數＝列出備份；帶時間點＝覆蓋正式 DB   人親手跑
```

開主機、改防火牆用 terraform，`apply` 由人親手跑。`restore`、`--force` 會要你打專案名確認；Claude Code 跑到「人親手跑」的會停下來請你自己跑，Codex 由 `.codex/rules/` 直接禁止。
這擋的是 AI **誤操作**；AI 和你用的是同一份憑證，不是隔離。

| 誰 | 管什麼 |
|---|---|
| `infra/terraform/<雲>/` | 主機、網路、防火牆、資料碟、固定 IP；把主機位址和 SSH 私鑰的路徑寫進 `infra/.ops/` |
| `infra/host-setup.sh` | 把剛開好的 Ubuntu 準備好：swap、資料碟掛在 `/data`、開防火牆、裝 docker |
| 主機的 `/data/secrets/.env.prod` | 正式環境的設定和秘密，由 `infra/ops launch` 在主機上產生 |
| `infra/docker/docker-compose.prod.yml` | 三個容器怎麼跑 |
| `infra/ops` | 維運入口，只靠 SSH，哪一家雲都一樣 |

## 網址怎麼分

後台、後端同一個網域，登入的 cookie 同一份，不用管 CORS：

| 網址 | 是什麼 | 程式 |
|---|---|---|
| `/` | 後台：員工用的系統 | `app/lean-admin` |
| `/api/` | 後端 | `app/lean-backend` |

正式環境由 Caddy 分（`infra/docker/Caddyfile`，後台在 Caddy 的 image 裡 build，見 `infra/docker/caddy.Dockerfile`）；本機由後台的 vite 分（`app/lean-admin/vite.config.js`：`/api` 轉後端），後台在 <http://localhost:5173/>。

## 第一次準備（一次性）

1. **GitHub**：在 lean-erp 頁面按「Use this template」建你自己的 repo（做生意的 code 建議選 private），clone 下來。
2. **網域**：放在 Cloudflare（在 Cloudflare 買；或已有網域、`.tw` 這類 Cloudflare 不賣的，到原網域商把 NS 改成 Cloudflare 給的那兩筆）。
3. **工具**：git、[terraform](https://developer.hashicorp.com/terraform/install)、Docker、Claude Code 或 Codex。Windows 請用 WSL。用 Codex 的話，第一次打開專案時選「信任這個專案」，`.codex/rules/` 才會生效。
4. **SSH 金鑰**：沒有就跑 `ssh-keygen -t ed25519`。
5. **選一家雲**，照下面其中一段開主機。

## 開主機：Oracle Cloud

A1（ARM）2 OCPU、12GB 和合計 200GB 的硬碟在免費額度內；隨用隨付的帳號超過額度會扣款，先設預算通知。

1. 設好 `~/.oci/config`（Console → 頭像 → My profile → API keys → Add API key）。有好幾個 Oracle 帳號就分成幾個 profile。
2. 開主機：Ubuntu 24.04、`VM.Standard.A1.Flex` 2 OCPU、12GB、開機碟 50GB，網段 10.0.0.0/16、公開子網路 10.0.0.0/24，要有公開 IP，放你的 SSH 公鑰。常常顯示 Out of capacity：一直重試，搶到為止。
3. 在 `infra/terraform/oracle/` 把 `terraform.tfvars.example` 複製成 `terraform.tfvars`、`imports.tf.example` 複製成 `imports.tf`，照裡面的說明填。`oci_profile` 決定動到哪一個帳號，看清楚。
4. 刪掉主機的臨時 IP（`<IP>` 換成主機現在的公開 IP，`<profile>` 換成 `oci_profile` 填的那個）。Oracle 不讓一台主機同時接臨時和固定 IP，不刪的話下一步會失敗；刪掉到下一步做完之間，主機連不上：

   ```bash
   oci --profile <profile> network public-ip delete --public-ip-id "$(oci --profile <profile> network public-ip get --public-ip-address <IP> --query data.id --raw-output)"
   ```

5. 收進 terraform、開資料碟和固定 IP：

   ```bash
   terraform -chdir=infra/terraform/oracle init
   ```

   ```bash
   terraform -chdir=infra/terraform/oracle apply
   ```

   要做的應該只有：收進 4 個資源、改名字、防火牆加 80 和 443、開資料碟和固定 IP。看到要刪掉或重建什麼就停下來。

## 開主機：AWS

1. 開帳號 → root 開 MFA → 建一個日常用的 IAM user（附 `AdministratorAccess` 與 `SignInLocalDevelopmentAccess`）→ Billing → Budgets 設預算警示。新帳號偶爾要等驗證幾小時。
2. 裝 [AWS CLI](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html)（2.32 以上），`aws login`（瀏覽器登入，短期憑證，**不要建 access key**）。
3. 在 `infra/terraform/aws/` 把 `terraform.tfvars.example` 複製成 `terraform.tfvars`，填 `ssh_cidr` 和 SSH 私鑰的路徑。
4. 開主機（開始計費），先看清楚它要建什麼再確認：

   ```bash
   eval "$(aws configure export-credentials --format env)"
   ```

   ```bash
   terraform -chdir=infra/terraform/aws init
   ```

   ```bash
   terraform -chdir=infra/terraform/aws apply
   ```

預設設定（東京、t3.small）開著每月約 US$28，停機約 US$8（磁碟與固定 IP 照算；2026-10 牌價）。不用的時候到 EC2 → Stop instance；資料都在資料碟上，停機不會掉。

## 上線

跟 AI 說「上線」，或自己跑：

```bash
infra/ops launch
```

```bash
infra/ops domain erp.example.com
```

`domain` 會印出要到 Cloudflare 加的那一筆 A record（記得切灰雲 DNS only）。最後在你自己的終端機建第一個帳號：

```bash
infra/ops createadmin
```

## 日常

- **定版本**（跟 AI 說「定版本」）：`infra/ops release --name "這一版叫什麼"`。先過關卡，過了打 git tag `vN`（只認 v 加整數）：第一行是版本名，後面是 `intent/` 五個檔跟上一版比多了、改了、少了哪幾條。沒有伺服器也能定版本。
- **上線**（跟 AI 說「上線」）：`git push` → `infra/ops deploy`。先過關卡，部署有版本號的那一版；還沒定過任何版本的第一次上線，過了關卡順手定成 v1，之後的上線要先 `infra/ops release`。成功把 `online` 標到那一版。migrate 失敗會自動退回上一版，正在跑的服務不受影響。
- **關卡**（`infra/ops release`、`infra/ops deploy`、`infra/ops launch` 都先過）：測試全過。
  1. 要在 GitHub 的預設 branch 上，GitHub 上沒有你這裡沒有的 commit；`app/`、`intent/` 沒有還沒 commit 的改動。
  2. 後端測試全過（在 E2E 那一套的 docker 裡跑，約 1 分鐘；docker 要開著）。
  3. E2E 全過：在 E2E 專用的那一套（`infra/docker/docker-compose.e2e.yml`，自己一個資料庫，沒起就起）用瀏覽器把 `e2e/` 每一支跑一次（約 2 到 5 分鐘；本機要有 node）。每一支開始前只重設那一套的資料庫，你本機開發那一套的資料不動。
  這裡的程式比最新的版本號還舊（或岔開了）不會打版本號。同一個 commit 再部署一次不算新版本。
- 正式環境出錯要搶修，也走同一條：修好、`infra/ops release`、`infra/ops deploy`。真的要跳過關卡，人在自己的終端機跑 `infra/ops deploy --force "原因"`（要打專案名確認）：它在部署之前打版本號，原因寫進那一版。
- 每天台北時間 03:00 自動備份 DB 與 `.env.prod`。AWS 放 S3（保留 30 天）；Oracle Cloud 只放在主機的資料碟（保留 14 天）：擋得住誤刪資料，**資料碟壞了就救不回來**，要放真實資料之前先接上主機以外的備份。`infra/ops status` 看得到最近一次備份。
- 換了網路（對外 IP 變了）會連不上主機：把 `terraform.tfvars` 的 `ssh_cidr` 改成現在的 IP，在終端機再跑一次 `terraform apply`。
- 展示或測試用、不能真的送給客人的環境：`infra/ops set OUTBOX_ONLY 1`，再 `infra/ops deploy`，往外送的信只記進寄件匣。

## 機器可拋棄，資料不可拋棄

- DB、Caddy 憑證、`.env.prod`、程式碼都在**資料碟** `/data` 上。機器壞了可以砍掉重建，資料碟掛回來就都在；docker 的 image 在開機碟，可以丟。
- 固定 IP 重建也不變，DNS 不用改。
- 機密（`JWT_SECRET`、DB 密碼）由 `infra/ops launch` **在伺服器上產生**，只存在伺服器的 `/data/secrets/.env.prod` 與每日備份裡，不經過你的電腦、不經過 AI。
- **不要用 `terraform destroy` 省錢**：資料碟與備份 bucket 有保護，destroy 會直接失敗；硬拆就是資料全沒。

## 少見的操作

**改機密**（例如換 `JWT_SECRET`，換了大家都要重新登入）：人自己 ssh 進去改，再部署：

```bash
ssh -t -i "$(cat infra/.ops/ssh_key)" "$(cat infra/.ops/host)" 'nano /data/secrets/.env.prod'
```

```bash
infra/ops deploy
```

**收掉整套**（不再用）：
1. `infra/ops backup`，把需要的備份下載下來（AWS 在 S3 備份 bucket，Oracle Cloud 在主機的 `/data/backups/local`）。
2. 在那家雲的 `main.tf` 把 `prevent_destroy = true` 改成 `false`，AWS 的備份 bucket 加 `force_destroy = true`。
3. `terraform -chdir=infra/terraform/<雲> destroy`。**這會刪掉所有資料，無法復原。**

**換一家雲**：在 `infra/terraform/` 開一個新資料夾，開出一台只接一顆資料碟、帳號 `ubuntu` 能免密碼 `sudo` 的 Ubuntu 24.04，防火牆開 22（只給自己的 IP）、80、443，把 `ubuntu@IP` 寫進 `infra/.ops/host`、私鑰路徑寫進 `infra/.ops/ssh_key`。其他不用改。

## 本機試跑正式編排

```bash
cp infra/.env.prod.example infra/.env.prod   # 填 POSTGRES_PASSWORD、JWT_SECRET
docker compose -f infra/docker/docker-compose.prod.yml --env-file infra/.env.prod up -d --build
curl -s localhost/api/v1/health/ready        # {"status":"ok"}
```

`JWT_SECRET` 沒填、太短、或是本機開發的預設值，backend 會**拒絕啟動**並在 log 講缺什麼——這是刻意的。

## 機密與 state 紀律

- **永不 commit**：`*.tfstate*`、`.terraform/`、`*.tfvars`、`imports.tf`、`infra/.env.prod`、`infra/.ops/`、任何 `.env`。`.gitignore` 都涵蓋了，別用 `git add -f` 繞過。
- terraform 的 state 記著你建了哪些雲端資源，只在你電腦上，換電腦要跟 `infra/.ops/` 一起帶走。
