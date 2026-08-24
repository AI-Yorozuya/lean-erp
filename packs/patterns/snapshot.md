# 工程 pattern・snapshot

**信心**：🟢 CANONICAL（founding 7；top × ns 同形）
**不變量類別**：生命週期一致
**一句話**：單據建立當下把上游的值 copy 成純值存住——上游之後改了，歷史不被改壞。

## enforce 的不變量（WHAT-must-be-true）
歷史單據記錄的是**建立當下的事實**，不隨上游主資料變動。`snapshot_value` 一旦寫入即凍結；上游 FK 允許 SET_NULL 但快照值不變。

## 觸發形狀（match key——binding 靠這推導）
domain 包宣告「某欄位存的是建立當下的快照／上游改名/改價不影響舊單」→ 綁本 pattern。

## HOW-to-enforce（配方，domain-agnostic）
- 建立時把上游值 **copy 成純值欄位**（品名/單價/人名字串），不只存 FK。
- 上游 FK 用 `on_delete=SET_NULL`：上游刪了，快照純值仍讀得懂、單據不斷腿。
- 讀歷史一律讀快照欄，不即時 join 上游。

## domain-agnostic 證明（≥2 個不同垂直套同一配方）
- **銷售**：訂單明細存下單時的品名/單價（商品目錄之後改價不影響舊單）。
- **稽核**：AuditLog 存 actor_name 快照（人員改名/離職仍讀得懂）。
- **薪資**：薪資單存當期薪資結構快照（調薪不改歷史）。

## 萃取來源（≥2，可稽核）
top-erp 單據明細值快照 ＋ ns-erp 訂單/稽核的 name/price 快照欄（FK SET_NULL）——兩處同形。

## 綁定的 domain 包（本體圖的 binding 邊）
- `訂單`／`報價單`（明細品名/單價快照）｜🟢 confirmed
- `稽核log`（actor_name 快照）｜🟢 confirmed
- `商品目錄`（is_active 停售不刪、下游 SET_NULL）｜🟢 confirmed
