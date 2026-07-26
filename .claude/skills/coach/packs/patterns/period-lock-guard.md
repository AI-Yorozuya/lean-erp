# 工程 pattern・period-lock-guard

**信心**：🟢 CANONICAL（founding 7；top × ns 同形）
**不變量類別**：生命週期一致
**一句話**：已關帳的期間凍結——任何寫入落在已關期間就當場擋下。

## enforce 的不變量（WHAT-must-be-true）
已關帳期間內的資料不可再變。`period.is_closed → 該期間所有寫入被拒`，關帳動作本身原子。

## 觸發形狀（match key——binding 靠這推導）
domain 包宣告「某狀態後不可回溯／已關帳凍結／CLOSED 不可改」→ 綁本 pattern。

## HOW-to-enforce（配方，domain-agnostic）
- 期間表帶 `is_closed`；寫入前過守門函式 `assert_*_writable(period)`，closed 即 raise。
- 關帳與凍結檢查在 `transaction.atomic` 內，避免半關狀態。
- 搭配 `assert-invariant`（當場擋）與 `snapshot`（凍結時固化歷史值）。

## domain-agnostic 證明（≥2 個不同垂直套同一配方）
- **財務**：會計期間關帳 → 該月分錄凍結。
- **HR**：薪資期間關帳 → 該期考勤/請假不可改。
- **零售**：盤點結算期 → 該期庫存異動凍結。

## 萃取來源（≥2，可稽核）
top-erp 會計期間關帳（`assert_*_writable` 守門）＋ ns-erp 對帳月凍結（業績月凍結在收款、不重複存）——兩處同形。

## 綁定的 domain 包（本體圖的 binding 邊）
- `會計期間`｜🟢 confirmed
- `訂單`（CLOSED 不可回溯・關帳原子交易）｜🟢 confirmed
- `收費`（對帳月結凍結，升級鉤）｜🟡 inferred
- `薪資`（薪資期間關帳）｜🟡 inferred
