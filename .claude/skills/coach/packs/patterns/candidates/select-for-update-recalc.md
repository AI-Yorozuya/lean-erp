# 工程 pattern・select-for-update-recalc

**信心**：🟡 CANDIDATE（1 次真實萃取：site/booking 官網顧問預約真出貨；待第 2 次獨立同形升格 🟢）
**不變量類別**：數量容量
**一句話**：併發下「先查再寫」的判斷不失效——同資源的競爭寫入者排隊過檢查，資源不被雙佔。

## enforce 的不變量（WHAT-must-be-true）

同一資源同一區間的互斥條件永遠成立（如：同 resource 時段不重疊、報名不超額）。
兩個併發請求不可能同時通過同一個「還沒被占」的檢查。

## 觸發形狀（match key——binding 靠這推導）

domain 包宣告「不重疊／不超收／不雙佔」且實作必然是 check-then-act（先查空、再寫入）→ 綁本 pattern。
如 `{同 resource 時段無交集}`、`{報名數 ≤ 名額}`。

## HOW-to-enforce（配方，domain-agnostic）

- `transaction.atomic` 內先 `select_for_update()` 鎖住競爭列（同 resource 的既有列），把併發寫入者序列化。
- **鎖內重算互斥條件**（時段交集／剩餘容量），通過才寫入；不通過擋下並回明確錯誤訊息。
- 反例（這支 pattern 存在的理由）：裸 `filter(...).exists()` 檢查沒有鎖＝TOCTOU 縫——兩個請求同時看到「空」而雙寫。
- 首筆無競爭列可鎖時，鎖父實體或 advisory lock 兜底——實證配方：`pg_advisory_xact_lock(hash(resource, slot_start))`（同 key 序列化、交易結束自動釋鎖；智能萬事屋實測 5 併發搶同格 → 1 成功 4 擋）。

## domain-agnostic 證明（≥2 個不同垂直套同一配方）

- **預約**：同師傅/床位時段不重疊（🟢 已實證——site/booking）。
- **課程/活動報名**：報名數不超過名額（同形，待實證）。
- **租借**：同設備租期不重疊（同形，待實證）。

## 萃取來源（1 次——candidate 的原因）

site `apps/booking`（官網顧問預約，2026-07 真出貨）：`select_for_update` 鎖同 resource 的 Booking 後檢查時段交集＝booking dogfood 精修坑②。第 2 個獨立垂直長出同形才升 🟢（框架 §4.7 升格門檻，對稱 Track A）。
2026-07-26 智能萬事屋（lean-stack booking）照本配方實作＋併發實測通過＝**使用驗證**（照配方做≠獨立萃取，升格仍待第 2 次獨立同形）。

## 綁定的 domain 包（本體圖的 binding 邊）

- `預約`（{同 resource 時段不重疊}）｜🟢 confirmed（真出貨）
