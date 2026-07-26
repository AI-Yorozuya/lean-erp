# 工程 pattern・event-sourced-ledger

**信心**：🟢 CANONICAL（founding 7；兩 ERP + 三處同形＝最強 domain-agnostic 證據）
**不變量類別**：錢帳
**一句話**：餘額永遠＝Σ 分錄，永不獨立存一個會 drift 的 balance 欄位。

## enforce 的不變量（WHAT-must-be-true）
`balance == Σ(entries)` 恆真。餘額是**推導**的、不是**存**的；要校正就另開一筆 ADJUSTMENT 分錄，**永不覆寫歷史**。

## 觸發形狀（match key——binding 靠這推導）
domain 包宣告「某餘額＝一堆異動的加總、不另存欄位避免 drift」→ 形狀＝`{balance = Σ entries}` → 綁本 pattern。

## HOW-to-enforce（配方，domain-agnostic）
- 只存 append-only 的分錄表（entry：amount 帶正負號、time、reason、ref）。
- 餘額用 `aggregate(Sum('amount'))` 即時算，或存快照+校驗但以分錄為真相。
- 校正＝新開 `ADJUSTMENT` 分錄，**不 update 舊分錄、不刪**（歷史不可變）。

## domain-agnostic 證明（≥2 個不同垂直套同一配方）
同一 ledger 配方三處獨立同形：
- **財務**（錢包/儲值餘額）＝ Σ 儲值 − Σ 扣款。
- **HR**（請假帳）＝ Σ 給假 − Σ 請假。
- **美業**（堂數會員）＝ Σ 購買堂數 − Σ 扣堂。
三個垂直共用一個母機 baked-in 機制——別各長一套。

## 萃取來源（≥2，可稽核）
ns-erp/`Wallet`（錢包分錄）＋ ns-erp/`LeaveLedger`（請假帳分錄）＋ top-erp/`Payment`（收付分錄）——**三處獨立同形**＝已 earn 的 canonical。

## 綁定的 domain 包（本體圖的 binding 邊）
- `收費`（應收＝待收總和、不另存欄位避免 drift）｜🟢 confirmed
- `錢包儲值`｜🟢 confirmed
- `請假帳本`｜🟢 confirmed
- `堂數會員`（堂數餘額＝購買−扣堂）｜🟢 confirmed
