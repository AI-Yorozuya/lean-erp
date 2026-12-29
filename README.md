# lean-erp — 商業系統的基礎骨架

一個商業系統起手就該有、但跟你的業務邏輯無關的東西，先做好放在這裡：**登入、員工、部署**。業務的資料與頁面從這裡長出來。

這個 repo 同時是一份教材。平常照你習慣的方式跟 AI 聊、請它做；講定的事收進 `intents/` 的 md 檔，要記的只有三句話：討論完說「把剛剛講定的收進 intent.md」，要做、要改說「照 intent.md 做這一條」，做完說「照 intent.md 一條一條跑給我看」。想看整份打 `/to-arch`，AI 把這些檔畫成網頁。

## 第一次來？

先看 [START.md](START.md) 把環境裝起來（一次性，約半小時）。已經有 Claude Code＋Docker 的人跳過。

## 這裡有什麼

```
intents/            講定的事放這裡：intent.md、feature.md、rule.md（你講定的）、frontend.md、backend.md（程式照做出來的系統寫的）
apps/lean-backend   Go 後端：登入和員工（staff）、寄件匣（outbox）、公司資料、客戶、品項、報價單、訂單、銷貨單；框架在 core/，資料表在 db/
apps/lean-admin     Vue3 + shadcn-vue 後台：登入頁、空的儀表板、員工、公司資料、客戶、品項、報價單和列印、訂單、銷貨單和列印
e2e/                E2E（Playwright）：跑在自己一個資料庫的另一套，不動你本機的資料
docs/               還沒講定的設計和研究，先看 ERP總覽.md
infra/              本機 docker compose、正式環境 compose + Caddy、Terraform
```

**骨架裡有的**

- 登入：JWT 放在 HttpOnly cookie，10 分鐘換一張，每個請求都記得到是誰；預設帳號 `admin / admin1234`（管理員，只在本機 DEBUG 灌）
- 員工：老闆維護員工名單和角色（老闆、業務；開新系統時照它的角色改），每個員工一個登入帳號，走了就離職、不刪，當下就進不來；管理員不在員工名單裡
- 寄件匣：往外送的信都記一筆；本機和測試環境只記不送
- 部署：本機一個指令全起；正式環境 Caddy 自動 HTTPS；Terraform 開機器

**業務做到哪**：做好的是客戶、品項、報價單、訂單、銷貨單、公司資料；講定了還沒做的看 `intents/feature.md`。另一個從同一個骨架做出來的例子，切到分支 `course/final`（課程的跟進報價系統）。

## 紅線

- **這個 repo 零真實資料**。所有資料都是 seed 出來的假資料，`.env` 永不進 repo。
- 它是種子，不是成品——**跑得起來，但不會剛好是你家的樣子**。要改成你家的，需要的不是這份 code，是跟 AI 把你要解決的事聊清楚：打開 Claude Code，講你想做什麼。

---

由 [AI 萬事屋](https://aiyorozuya.com) 維護。
