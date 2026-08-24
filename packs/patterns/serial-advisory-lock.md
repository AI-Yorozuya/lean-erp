# 工程 pattern・serial-advisory-lock

**信心**：🟢 CANONICAL（founding 5；top × ns 同形）
**不變量類別**：唯一身分
**一句話**：跨 worker 併發產流水號不撞號——同一序列同一時刻只有一個人在拿號。

## enforce 的不變量（WHAT-must-be-true）
單號/序號全域唯一且連續。`serial` 在併發下不重複、不跳號。

## 觸發形狀（match key——binding 靠這推導）
domain 包宣告「自動流水號（Q20260723-001）／單號唯一」→ 綁本 pattern。

## HOW-to-enforce（配方，domain-agnostic）
- `transaction.atomic` 內先取 `pg_advisory_xact_lock(序列 key)`，序列化同序列的取號者。
- 鎖內算 `max(serial)+1`（或讀序列表 +1），寫入後隨交易提交自動釋鎖。
- DB 層再加 `unique` 兜底（雙保險）。

## domain-agnostic 證明（≥2 個不同垂直套同一配方）
- **銷售**：報價單/訂單單號 Q/O-yyyymmdd-nnn。
- **財務**：收據/傳票序號。
- **進銷存**：出貨單/進貨單號。

## 萃取來源（≥2，可稽核）
top-erp 單號產生（`pg_advisory_xact_lock` + max+1）＋ ns-erp 同形序列鎖——兩處同形。

## 綁定的 domain 包（本體圖的 binding 邊）
- `報價單`（serial unique）｜🟢 confirmed
- `訂單`（serial unique）｜🟢 confirmed
- `收費`（收據序號，升級鉤）｜🟡 inferred
