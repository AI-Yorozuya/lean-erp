# lean-stack backend

教學 sandbox 後端：Django 6 + django-ninja + PostgreSQL，用 uv 管理依賴。

詳見專案根目錄的 `README.md`。

## 智能助理共用件 `lean_assistant/`

給 AI 知識助理用的、不綁業務的那一半：讀知識庫（`intents/知識庫/知識.jsonl`，用它的專案自己準備，lean-stack 不產生這個檔）、名稱比對（沒把握就問使用者）、
叫 OpenAI 相容的模型、一次提問的工具循環（`ToolLoop`，業務由專案覆寫掛勾）、防重複查詢、防編造、回答清理、評測。
每個檔做什麼寫在 `lean_assistant/__init__.py`。

別的專案用：整份複製過去，不在複製的那份上改（測試比對 `MANIFEST.json`，改了沒回正本就紅燈）。

```bash
uv run python -m lean_assistant.sync manifest                 # 正本改完
uv run python -m lean_assistant.sync <專案的後端>/lean_assistant      # 複製過去
uv run python -m unittest lean_assistant.tests
```
