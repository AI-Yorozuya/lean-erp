# lean-stack — 商業系統的基礎骨架

一個小生意系統起手就該有、但跟你的生意無關的東西，先做好放在這裡：**登入、背景任務、部署**。你的資料與頁面從這裡長出來。

這個 repo 同時是一份教材。它自己照著「意圖驅動設計」做：先把判斷寫成文件（`intents/`），程式再照著文件長出來。你現在看到的順序，就是我們主張的順序。

## 第一次來？

先看 [START.md](START.md) 把環境裝起來（一次性，約半小時）。已經有 Claude Code＋Docker 的人跳過。

## 這裡有什麼

```
intents/            知識層：意圖收斂做出來的意圖清單、頁面清單、原型放這裡（先有這個）
apps/lean-backend   Django-Ninja 後端：登入（accounts）、背景任務（progress）、存活檢查（health）
apps/lean-admin     Vue3 + shadcn-vue 後台：登入頁、首頁、背景任務頁
infra/              本機 docker compose、正式環境 compose + Caddy、Terraform
```

**骨架裡有的**

- 登入：session 認證，每個動作都記得到誰在操作；預設帳號 `dev / dev1234`（只在本機 DEBUG 灌）
- 背景任務：前端按按鈕 → 後端派工 → worker 背景跑 → 前端輪詢看進度，一張 Job 表就懂
- 部署：本機一個指令全起；正式環境 Caddy 自動 HTTPS；Terraform 開機器

**骨架裡沒有的**：任何生意的資料與頁面。客戶、商品、報價單這些，是你拿意圖收斂做出來的清單，一頁一頁做出來的。想看做好的樣子，看 [lean-erp](https://github.com/AI-Yorozuya/lean-erp)（課程的報價系統）。

## 紅線

- **這個 repo 零真實資料**。所有資料都是 seed 出來的假資料，`.env` 永不進 repo。
- 它是種子，不是成品——**跑得起來，但不會剛好是你家的樣子**。要改成你家的，需要的不是這份 code，是收斂與設計的方法。

---

由 [AI 萬事屋](https://aiyorozuya.com) 維護。
