"""
lean_assistant —— 商業系統的智能助理共用件 (不綁哪個框架、哪個專案的業務)。

正本在 lean-stack `apps/lean-backend/lean_assistant/`;別的專案整份複製過去 (`python -m lean_assistant.sync <目的地>`),
不在複製的那份上改 —— 測試會比對 MANIFEST.json,改了沒回正本就紅燈。

| 檔 | 做什麼 |
|---|---|
| kb.py | 讀產生器出的知識庫 (知識.jsonl),照角色過濾、BM25、詞彙與對照連帶撈 |
| spec.py | 讀系統架構 (資料、詞彙、頁) |
| catalog.py | 使用者的講法 → 清單上的哪一個;沒把握就列候選問使用者 |
| llm.py | OpenAI 相容的 chat completions (地端 vLLM、雲端都一樣) |
| think.py | 寫結論那一步先想;思考預算用完接收尾句 |
| loop.py | 一次提問的工具循環 (ToolLoop,業務由專案覆寫掛勾) |
| guard.py | 一題裡叫工具的保險絲 (重複、列舉、同原因重犯、次數) |
| grounding.py | 說的話要有根據 (數字、頁名、欄位值) |
| text.py | 回答清理 (漏出來的工具呼叫、Markdown、網址、簡轉繁…)、工具結果給模型看的樣子 |
| errors.py | ToolError / AskUser / ArgError:工具丟的錯,迴圈照種類決定給模型還是給使用者 |
| evaluate.py | 評測:照題目用指定角色問、判分、pass^k |

不放這裡的:專案自己的工具和統計、權限 (誰是哪個角色)、提示詞的業務內容、評測題。
"""
