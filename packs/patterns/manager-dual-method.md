# 工程 pattern・manager-dual-method

**信心**：🟡 CANDIDATE（**2026-08-11 由 founding 退回**）

> ⚠️ **更正**：原標 🟢 CANONICAL 並宣稱「top × ns 同形」。經 top-erp 盲測萃取 + 直接 grep 複驗：
> **該系統零命中**（零 `assert_*` 函式、零 `with_related`/`with_details`）。本 pattern 實際
> **只在 ns-erp 出現過一次**，未達 `≥2 次真實萃取長成同形` 門檻（[_格式_pattern](_格式_pattern.md) 判準 ③）。
>
> 另需重判**判準 ①**（是否 enforce 一個語意不變量）：本 pattern 更像**品質護欄**，
> 可能根本不該進 Track B，而屬 Constraint hygiene。待第 2 次真實萃取時一併裁決。
> 證據：`jarvis/runs/top-erp/2026-08-11-01/backfill.md` B1。
**不變量類別**：（查詢形狀一致——founding 中最接近「工程契約」的一支；仍守「≥2 次同形」門檻，非 Constraint hygiene，因它 enforce「讀取路徑不炸」而非只是 lint）
**一句話**：Manager 提供成對的取數方法，查詢不炸 N+1——列表用一個、詳情用另一個。

## enforce 的不變量（WHAT-must-be-true）
跨關聯讀取永遠走預載入路徑，不在迴圈裡逐筆打 DB。`列表查詢 → select_related／詳情查詢 → prefetch_related` 是唯一入口。

## 觸發形狀（match key——binding 靠這推導）
domain 包有「一對多往來（客戶→多單據）」或列表頁需連帶欄位 → 綁本 pattern（讀取路徑護欄）。

## HOW-to-enforce（配方，domain-agnostic）
- Manager 上定成對方法：`with_related()`（`select_related` 打平 FK）／`with_details()`（`prefetch_related` 拉多對多/反向）。
- 所有 view/service 一律經這兩個入口取 queryset，不裸 `.objects.all()` 後在模板迴圈踩 N+1。

## domain-agnostic 證明（≥2 個不同垂直套同一配方）
- **銷售**：訂單列表 `with_related`（客戶+報價）／訂單詳情 `with_details`（明細）。
- **HR**：員工列表 `with_related`（部門）／員工詳情 `with_details`（考勤/請假）。
- **CRM**：客戶列表／客戶詳情（往來單據）。

## 萃取來源（≥2，可稽核）
top-erp Manager `with_related`/`with_details` 成對方法 ＋ ns-erp 同形 Manager 取數層——兩處同形。

## 綁定的 domain 包（本體圖的 binding 邊）
- `客戶`（一對多往來，列表/詳情）｜🟢 confirmed
- `訂單`／`報價單`（明細預載）｜🟢 confirmed
- 幾乎所有有反向關聯的包｜🟡 inferred（横向適用）
