# lean-stack — 商業系統的基礎骨架

一個商業系統起手就該有、但跟你的業務邏輯無關的東西，先做好放在這裡：**登入、員工、會員、背景任務、部署**。你的資料與頁面從這裡長出來。

這個 repo 同時是一份教材。平常照你習慣的方式跟 AI 聊、請它做；講定的事收進 `intents/` 的 md 檔，要記的只有三句話：討論完說「把剛剛講定的收進 intent.md」，要做、要改說「照 intent.md 做這一條」，做完說「照 intent.md 一條一條跑給我看」。想看整份打 `/to-arch`，AI 把這些檔畫成網頁。

## 第一次來？

先看 [START.md](START.md) 把環境裝起來（一次性，約半小時）。已經有 Claude Code＋Docker 的人跳過。

## 這裡有什麼

```
intents/            講定的事放這裡：intent.md、function.md、rule.md（你講定的）、frontend.md、backend.md（程式照做出來的系統寫的）
apps/lean-backend   Django-Ninja 後端：登入（accounts）、員工（staff）、背景任務（progress）、存活檢查（health）
apps/lean-backend   （續）會員帳號（members）：前台的註冊、登入、我的資料；後台的會員帳號列表、重設密碼
apps/lean-admin     Vue3 + shadcn-vue 後台（網址 /admin）：登入頁、空的儀表板、員工、會員帳號、背景任務頁
apps/lean-web       Vue3 + shadcn-vue 前台（網址 /，手機優先）：空的首頁、註冊、登入、我的資料
e2e/                E2E（Playwright）：跑在自己一個資料庫的另一套，不動你本機的資料
infra/              本機 docker compose、正式環境 compose + Caddy、Terraform
```

**骨架裡有的**

- 登入：session 認證，每個動作都記得到誰在操作；預設帳號 `admin / admin1234`（管理員，只在本機 DEBUG 灌）
- 員工：老闆維護員工名單和角色（老闆、業務；開新系統時照它的角色改），每個員工接一個登入帳號，走了就離職、不刪；管理員是 superuser，不是員工
- 會員：客人在前台用 Email 和密碼註冊、登入、看自己的資料；跟員工是兩種人，會員登入了也進不了後台。不寄信：忘記密碼由老闆在後台重設
- 背景任務：前端按按鈕 → 後端派工 → worker 背景跑 → 前端輪詢看進度，一張 Job 表就懂；要每天自動跑，在 settings 的排程表（`CELERY_BEAT_SCHEDULE`）加一筆
- 部署：本機一個指令全起；正式環境 Caddy 自動 HTTPS；Terraform 開機器

**骨架裡沒有的**：任何業務的資料與頁面。客戶、商品、報價單這些，是你跟 AI 聊出來、它做出來的。想看做好的樣子，切到分支 [`course/final`](https://github.com/AI-Yorozuya/lean-stack/tree/course/final)（課程的跟進報價系統，從這個骨架長出來的）。

## 紅線

- **這個 repo 零真實資料**。所有資料都是 seed 出來的假資料，`.env` 永不進 repo。
- 它是種子，不是成品——**跑得起來，但不會剛好是你家的樣子**。要改成你家的，需要的不是這份 code，是跟 AI 把你要解決的事聊清楚：打開 Claude Code，講你想做什麼。

---

由 [AI 萬事屋](https://aiyorozuya.com) 維護。
