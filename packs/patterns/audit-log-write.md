# 工程 pattern・audit-log-write

**信心**：🟢 CANONICAL（founding 5；top × ns 同形）
**不變量類別**：原子冪等（＋生命週期一致）
**一句話**：重要異動留一條不可變軌跡——寫在交易提交後、只增不改。

## enforce 的不變量（WHAT-must-be-true）
每筆重要異動（金流/狀態/權限/價格）都留下 append-only 的軌跡；軌跡與被稽核的交易**原子一致**（交易 rollback 就不留假軌跡）。

## 觸發形狀（match key——binding 靠這推導）
domain 包宣告「重要異動留不可變軌跡／誰改了什麼要查得到」→ 綁本 pattern。

## HOW-to-enforce（配方，domain-agnostic）
- 統一入口 `AuditService.log(actor, action, entity, extra)`，不散落各處手寫 insert。
- 用 `transaction.on_commit(...)` 掛在交易成功後才寫——rollback 不留軌跡。
- 目標表 append-only（只 insert，無 update/delete）；actor 存 name 快照（配 `snapshot`）。

## domain-agnostic 證明（≥2 個不同垂直套同一配方）
- **財務**：沖銷/改價留軌跡。
- **銷售**：訂單狀態變更留軌跡。
- **HR**：核假/調薪留軌跡。

## 萃取來源（≥2，可稽核）
top-erp/`AuditService`（`.log + on_commit`）＋ ns-erp 同形審計層——兩處同形＝已 earn。

## 綁定的 domain 包（本體圖的 binding 邊——雙棲最乾淨示範，框架 §4.8）
- `稽核log`（主幹包宣告「重要異動留不可變軌跡」，本 pattern enforce）｜🟢 confirmed
- `訂單`／`收費`（狀態/金流異動 emit → 稽核log 訂閱）｜🟢 confirmed
