# 工程 pattern・assert-invariant

**信心**：🟢 CANONICAL（founding 7；top × ns 同形）
**不變量類別**：錢帳（＋原子冪等）
**一句話**：手動不變式當場擋——存檔前斷言關鍵等式成立，不成立就 raise 並印出算式。

## enforce 的不變量（WHAT-must-be-true）
關鍵一致性等式（總額＝明細加總、已收≤應收、借貸平衡）在寫入前必成立；desync 當場擋下，不讓壞資料落地。

## 觸發形狀（match key——binding 靠這推導）
domain 包宣告「明細行驅動金額、不手打總額」「總計＝Σ(數量×單價)」類等式 → 綁本 pattern。

## HOW-to-enforce（配方，domain-agnostic）
- 在 `save()`/service 寫入前呼叫 `assert_*_consistent()`，檢查等式。
- 不成立時 raise 並**印出算式與兩邊實際值**（`desync: total=X vs Σitems=Y`）——除錯即時見因。
- 與 DB constraint 互補：assert 給即時可讀訊息、constraint 給最終兜底。

## domain-agnostic 證明（≥2 個不同垂直套同一配方）
- **銷售**：`assert 總計 == Σ(qty×price)`（報價單/訂單）。
- **財務**：`assert 借方 == 貸方`／`assert 已收 <= 應收`。
- **庫存**：`assert 帳面 == 期初 + 進 − 出`。

## 萃取來源（≥2，可稽核）
top-erp `assert_amounts_consistent`（desync 印算式）＋ ns-erp 同形手動不變式斷言——兩處同形。

## 綁定的 domain 包（本體圖的 binding 邊）
- `報價單`／`訂單`（明細行驅動金額）｜🟢 confirmed
- `收費`（已收≤應收、部分收留餘額）｜🟢 confirmed
- `商品目錄`（雙單位換算一致）｜🟡 inferred
