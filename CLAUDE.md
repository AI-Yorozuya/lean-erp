# lean-stack — AI 助理指引

商業系統的基礎骨架：**登入、背景任務、部署**（Django-Ninja + Vue3）。生意的資料與頁面不在這裡，由使用者拿意圖收斂的產出一頁一頁蓋上去。

## 動工前先讀

**不知道該幹嘛就打 `/next`**——它會判斷專案走到哪一站（意圖→架構→規格→施工），帶你走下一步。

1. `intents/` —— 有東西就先看：意圖清單、頁面清單、原型是這個系統的判斷來源。**每次動工先看全貌。**
2. 空的就代表還在意圖站：先做意圖收斂（`/converge-intent`），不要先寫 code。

**規則**：新需求不要直接改 code——先問它長在頁面清單的哪一頁、哪種資料；清單改了再切一塊施工。

## 紅線

- **零真實資料**。這是公開 repo，資料一律 seed 假資料；`.env` 永不進版控。
- **門預設是關的**：新的 ninja `Router` 一律在 router 層掛 `auth=django_auth`；公開端點各自用 `auth=None` 明講（見 `apps/accounts/apis.py`）。
- 骨架的三樣（登入、背景任務、部署）改動要有測試守著。

## 慣例

- 後端指令走 `uv run`（例：`uv run python manage.py check`），不要直接戳 `.venv/bin/python`。
- 新功能：`apps/<feature>/apis.py` 建 ninja `Router` → 到 `core/api.py` 加一行掛上去。
- 前端新頁：`src/views/` 加 `.vue` → `src/router/index.js` 加一筆 → 需要的話再上側欄 `AppShell.vue`。
- Commit：`type(scope): subject`，scope 用 `backend` / `admin` / `intents` / `infra`。

## 目錄

```
intents/           知識層：意圖清單、頁面清單、原型（先有這個，程式才長）
apps/lean-backend  Django-Ninja；core/ 設定與 API 註冊，apps/ 各功能（accounts、progress、health）
apps/lean-admin    Vue3 + shadcn-vue 後台（登入頁、首頁、背景任務頁）
infra/             部署
```
