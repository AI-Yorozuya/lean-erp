# lean-erp — 商業系統的基礎骨架

一個商業系統起手就該有、但跟你的業務邏輯無關的東西，先做好放在這裡：**登入、員工、部署**。業務的資料與頁面從這裡長出來。

這個 repo 同時是一份教材。平常照你習慣的方式跟 AI 聊、請它做；講定的事收進 `intent/` 的 md 檔，要記的只有三句話：討論完說「把剛剛講定的收進 intent.md」，要做、要改說「照 intent.md 做這一條」，做完說「照 intent.md 一條一條跑給我看」。想看整份打 `/to-arch`，AI 把這些檔畫成網頁。

第一次來，先照最下面的[開始前：環境設定](#開始前環境設定)把環境裝起來（一次性，約半小時）。已經有 Claude Code、Docker、Node.js、GitHub 帳號的人，直接看那一段的「把系統跑起來」。

## 這裡有什麼

```
app/
  lean-backend/     Go 後端：登入和員工（staff）、寄件匣（outbox）、公司資料、客戶、品項、報價單、訂單、生產進度、銷貨單、應收帳款和收款；框架在 core/，資料表在 db/
  lean-admin/       Vue3 + shadcn-vue 後台
intent/             講定的事放這裡：intent.md、feature.md、rule.md（你講定的）、frontend.md、backend.md（程式照做出來的系統寫的）
reference/          還沒講定的設計和研究，先看 ERP總覽.md
e2e/                E2E（Playwright）：跑在自己一個資料庫的另一套，不動你本機的資料
lint/               lint 的規則和設定
infra/
  docker/           本機、E2E、正式環境的 docker compose，Dockerfile，Caddyfile
  terraform/        正式環境的主機、網路、資料碟，一家雲一個資料夾（aws、oracle）
  host-setup.sh     把剛開好的主機準備好（infra/ops launch 會跑）
  ops               正式環境的維運入口
  DEPLOY.md         怎麼部署
```

**骨架裡有的**

- 登入：JWT 放在 HttpOnly cookie，10 分鐘換一張，每個請求都記得到是誰；預設帳號 `admin / admin1234`（管理員，只在本機 DEBUG 灌）
- 員工：老闆維護員工名單和角色（老闆、業務；開新系統時照它的角色改），每個員工一個登入帳號，走了就離職、不刪，當下就進不來；管理員不在員工名單裡
- 寄件匣：往外送的信都記一筆；本機和測試環境只記不送
- 部署：本機一個指令全起；正式環境 Caddy 自動 HTTPS；AWS 或 Oracle Cloud 一台主機，Terraform 管主機和網路

**業務做到哪**：做好的是客戶、品項、報價單、訂單、銷貨單、公司資料；講定了還沒做的看 `intent/feature.md`。另一個從同一個骨架做出來的例子，切到分支 `course/final`（課程的跟進報價系統）。

## 紅線

- **這個 repo 零真實資料**。所有資料都是 seed 出來的假資料，`.env` 永不進 repo。
- 它是種子，不是成品——**跑得起來，但不會剛好是你家的樣子**。要改成你家的，需要的不是這份 code，是跟 AI 把你要解決的事聊清楚：打開 Claude Code，講你想做什麼。

## 開始前：環境設定

這段是一次性的設定，裝完就不用再碰。

### 你不必懂的事

docker、git、npm 這些是 **Claude 的工作，不是你的**。這頁只要求你「照著做得到」，不要求你「懂為什麼」——願意先不求甚解，是這條路上最省時間的態度。

### 四件事

#### 1. Claude Code

需要 Claude 付費訂閱。（想用 Codex 也可以：專案規則寫在 `AGENTS.md`，兩邊讀同一份。）安裝方式看官方文件（會變，以官方為準）：<https://docs.claude.com/en/docs/claude-code>

**確認裝好了**：終端機打

```bash
claude --version
```

有版本號就成功。

#### 2. Docker Desktop

<https://www.docker.com/products/docker-desktop/> 下載安裝，開啟它，等到鯨魚圖示不再轉。

**確認裝好了**：

```bash
docker compose version
```

有版本號就成功。

> 卡住最常見的原因：裝好了但沒**打開** Docker Desktop。它要在背景跑著。

#### 3. Node.js

<https://nodejs.org/> 下載 LTS 版安裝。把 `intent/` 的檔畫成網頁的那支程式用它跑；講意圖、把講定的收進檔案只要 Claude Code 和它，Docker 到做功能、把系統跑起來才用得到。

**確認裝好了**：

```bash
node --version
```

有版本號就成功。

#### 4. GitHub 帳號

<https://github.com/signup>。這一步只是為了把程式碼拿下來、之後存得回去。

**確認可以用**：

```bash
git --version
```

### 把系統跑起來

```bash
git clone https://github.com/AI-Yorozuya/lean-erp.git
cd lean-erp
git config core.hooksPath .githooks
docker compose -f infra/docker/docker-compose.yml up --build -d
```

後端、資料庫、前端一次全起。第一次會下載一堆東西，慢是正常的。等一兩分鐘：

```bash
curl -s localhost:8000/api/v1/health/ready
```

看到 `"status":"ok"` 就是成功了。瀏覽器開 <http://localhost:5173/> 是後台，用 `admin / admin1234`（管理員）或 `boss / boss1234`（老闆）登入。這些帳號只在本機開發自動建立，正式環境不會有。

### 過關檢查

五個都打勾就可以開始了：

- [ ] `claude --version` 有版本號
- [ ] `docker compose version` 有版本號
- [ ] `node --version` 有版本號
- [ ] `curl localhost:8000/api/v1/health/ready` 看到 `"status":"ok"`
- [ ] 瀏覽器打得開後台，`admin / admin1234` 登得進去

### 卡住怎麼辦

**先問 Claude**——把終端機上的錯誤訊息整段貼給它，講你剛做了什麼。這不只是解法，也是這門課要練的第一個反射：**覺得雜，先問 Claude**。

還是過不了就帶著錯誤訊息來門診。**這關卡住不是你的問題**，環境問題本來就該有人接。

---

由 [AI 萬事屋](https://aiyorozuya.com) 維護。
