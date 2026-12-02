# lean_assistant

商業系統的智能助理共用件，不綁哪個框架、哪個專案的業務。怎麼做才對（名稱比對、保險絲、防編造、評測）在工程作法〈智能助理心法〉（`engineering-craft`，另外安裝的 skill，不在這個 repo）；這份只寫介面。

## 正本和複製

正本在 lean-stack 的 `apps/lean-backend/lean_assistant/`。別的專案整份複製過去，不在複製的那份上改：測試會比對 `MANIFEST.json`，改了沒回正本就紅燈。

```
uv run python -m lean_assistant.sync manifest        正本改完重寫 MANIFEST.json（在 lean-stack 裡跑）
uv run python -m lean_assistant.sync <目的地資料夾>    整份複製過去（先重寫 MANIFEST.json）
uv run python -m lean_assistant.sync check [資料夾]    檔案跟 MANIFEST.json 對不對得上（測試也跑這個）
```

複製會先把目的地整個刪掉，所以只接受本來就是複製品（有 `MANIFEST.json`）或名字叫 `lean_assistant` 的資料夾。

不放這裡的：專案自己的工具和統計、權限（誰是哪個角色）、提示詞的業務內容、評測題。

## 每個檔做什麼

| 檔 | 做什麼 |
|---|---|
| `kb.py` | 讀專案準備的知識庫（`知識庫/知識.jsonl`），照角色過濾、BM25、詞彙與對照連帶撈 |
| `spec.py` | 讀專案準備的 `知識架構.json`（資料、詞彙、頁） |
| `catalog.py` | 使用者的講法 → 清單上的哪一個；沒把握就列候選問使用者 |
| `llm.py` | OpenAI 相容的 chat completions（地端 vLLM、雲端都一樣） |
| `think.py` | 寫結論那一步先想；思考預算用完接收尾句 |
| `loop.py` | 一次提問的工具循環（`ToolLoop`，業務由專案覆寫掛勾） |
| `guard.py` | 一題裡叫工具的保險絲（重複、列舉、同原因重犯、次數） |
| `grounding.py` | 說的話要有根據（數字、頁名、欄位值） |
| `charts.py` | 統計結果配圖、算好要講的結論 |
| `text.py` | 回答清理（漏出來的工具呼叫、Markdown、網址、簡轉繁…）、工具結果給模型看的樣子 |
| `errors.py` | `ToolError`／`AskUser`／`ArgError`：工具丟的錯，迴圈照種類決定給模型還是給使用者 |
| `evaluate.py` | 評測：照題目用指定角色問、判分、pass^k |
| `sync.py` | 複製到別的專案、比對 `MANIFEST.json` |

## ToolLoop 的掛勾

`ToolLoop` 管流程：什麼時候一定要叫工具、什麼時候逼它回答、回空白怎麼辦、沒根據退回一次、叫工具的保險絲。業務的事由專案繼承後覆寫這幾個：

| 掛勾 | 做什麼 |
|---|---|
| `step(convo, tools, think, **kw)` | 叫模型（專案自己的 chat；要開思考就用 `think.answer_step`） |
| `openai_tools(names)` | 工具名稱 → OpenAI tools 宣告 |
| `execute(name, args)` | 執行一支查詢或待辦工具，回給模型看的 dict；要使用者挑的回 `{'ask', 'choices'}` |
| `prepare_args(name, args)` | 執行前補參數（問句講了期間、模型沒帶） |
| `misuse(name, args)` | 問題跟查法明顯對不上時回一句指路的話（擋下不執行） |
| `decorate(name, args, result)` | 結果送回模型前加註（例：問的是系統沒有的資料） |
| `check(text, evidence, results)` | 回答裡沒根據的東西（`grounding.ungrounded` 等）；回清單 |
| `finish(text)` | 送出前最後一手（稱呼） |
| `prepare_write`／`preview_write` | 寫入工具：不執行，先出預覽給使用者按確認 |
| `remember(name, args, result, text)` | 查到的存進對話記憶 |

## 回給前端的格式

```
{'type': 'answer', 'answer': str, 'choices'?: [...], 'charts'?: [...], 'usage': {...}}
{'type': 'confirm_required', 'tool': str, 'args': {...}, 'preview': {...}, 'usage': {...}}
```

## 圖的格式

前端 AiChart、匯出 PDF 照這個畫：

```
{'type': 'kpi', 'title', 'subtitle', 'items': [{'name', 'value', 'unit', 'prev', 'delta', 'delta_pct', 'partial', 'note'?}]}
{'type': 'bar', 'orient': 'h' | 'v', 'title', 'subtitle', 'categories', 'series': [{'name', 'unit', 'data'}], 'highlight'?: [索引...], 'total', 'count'}
{'type': 'line' | 'pie' | 'split', 'title', 'subtitle', 'categories', 'series', 'total', 'count'}
```

## 評測題目檔

專案的管理指令（`assistant_eval`）只管找人、接自己的助理。題目檔是 JSON 陣列，放 repo 外（標準答案是真實數字）：

```json
[{"id": "usage_3m", "role": "ops",
  "turns": ["最近三個月LD框用量", "哪個月最多"],
  "checks": [
    {"must_include": ["369", ["86.8", "86.8 米"]], "must_not_say": ["手冊沒"]},
    {"must_include": ["9月"], "must_not_say": ["單買.{0,10}9月最多"]}
  ]}]
```

- `checks` 每一輪一個。
- `must_include`：每一項都要出現；一項是陣列，就是其中一個出現就好。比對前拿掉千分位逗號和空白。
- `must_not_say`：正規表示式，任何一個對到就不過（原文和拿掉空白的版本都比，「9 月」「9月」都抓得到）。
- `expect`：沒有自動判分的題目（後台加進評測集的），結果標 `needs_judge`，給人或 Claude 對照判。
