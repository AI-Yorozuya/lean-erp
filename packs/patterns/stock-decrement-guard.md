# 工程 pattern・stock-decrement-guard

**信心**：🟡 DRAFT（L1/L2 沿用已 canonical 的鎖手法；L3/L4 armchair，未出貨）
**不變量類別**：數量容量
**一句話**：不管幾個人同時買，賣掉的永遠不超過有的——同一條不變量，四種強度的守法。

## enforce 的不變量（WHAT-must-be-true）

**可售量永不為負。** 任何時刻，已承諾出去的數量 ≤ 實際持有的數量。

## 觸發形狀（match key）

domain 包宣告「庫存／可售量／名額／席次」且**同一份資源會被多人同時取用** → 綁本 pattern，並依競爭強度選檔。

## 檔位（同一條不變量，四種實作）

> **這是 Track B 的檔位範例。** Track A（domain 模組）的檔位是「能力多寡」，Track B 的檔位是「**同一條不變量在不同競爭強度下的實作**」——規則沒變，守法的代價變了。

| 檔 | 手法 | 適用 | 代價 |
|---|---|---|---|
| **L1** | 條件式 UPDATE：`UPDATE ... SET qty = qty - n WHERE id = ? AND qty >= n`，影響行數 0 ＝ 賣完了 | 一般電商日常流量 | 幾乎零。**多數案子到此為止** |
| **L2** | `SELECT FOR UPDATE` 或 `pg_advisory_xact_lock`（同 [serial-advisory-lock](serial-advisory-lock.md) 手法）圈住讀改寫 | 扣減需要先讀後算（多倉分配、組合商品拆件） | 鎖競爭；交易要短 |
| **L3** | **預扣＋逾時釋放**：下單當下建保留（reservation），付款成功轉實扣，逾時排程放回 | ← **台灣電商真痛點**：超商取貨是先下單後付款 | 多一張保留表＋一個排程；「逾時多久」是業務決策不是技術決策 |
| **L4** | 記憶體／Redis 預扣＋**庫存分桶**（1,000 件拆 10 桶各 100）＋非同步落庫 | 限時搶購、搶票 | 最終一致：要處理超賣補償、分桶不均、對帳。**競爭級，守備範圍外** |

**守備範圍劃在 L3**（[系統難度分級 §4](../../../1-資產/系統難度分級_v0.md)）。L4 列在這裡是為了「客戶問得出來、我們答得出來」，不是為了接。

### L3 是最常被漏掉的一檔

不是 L4。真實情境：客人選超商取貨，下單當下**沒有付錢**——

- 不扣庫存 → 十個人下同一件最後的貨，九個人取貨時撲空
- 扣了庫存 → 棄單怎麼放回？誰決定放回？放回的時候商品可能已經下架

所以 L3 不是「進階功能」，是**先下單後付款的商業模式必然帶來的一條不變量**。Medusa 的 `reservation-item` 給的正是這層。

## HOW-to-enforce（配方，domain-agnostic）

**L1（預設）**：

```sql
UPDATE stock SET qty = qty - :n WHERE sku_id = :sku AND qty >= :n;
-- rowcount == 0 → 庫存不足，交易回滾，回使用者「已售完」
```

配 DB `CHECK (qty >= 0)` 兜底（雙保險，同 serial-advisory-lock 的 unique 兜底）。

**L3（預扣）**：

1. 下單：`INSERT reservation(sku, qty, expires_at)` ＋ L1 手法扣 `available`
2. 付款成功：reservation → 實扣，刪保留
3. 排程掃 `expires_at < now()`：放回 `available`、標記保留失效（**冪等**——放回兩次會超賣）

## domain-agnostic 證明（≥2 個不同垂直）

- **電商**：SKU 可售量。
- **預約**：同一時段的席次／同一師傅的檔期（`lean-booking`）。
- **課程**：班級名額、堂數扣抵。
- **票券**：場次座位。

同一條「可售量永不為負」，換的只是名詞。

## 萃取來源

- L1／L2 手法沿用已 canonical 的鎖配方（[serial-advisory-lock](serial-advisory-lock.md)、[select-for-update-recalc](candidates/)）——同一套「圈住讀改寫＋DB 兜底」。
- L3／L4 為 armchair 設計，**尚未出貨驗證**。L3 的形狀對照 Medusa v2 `inventory` 模組的 `reservation-item`。
- 🔴 待補：lean-booking 的席次扣減若已實作，回頭比對並升級信心。

## 綁定的 domain 包（本體圖的 binding 邊）

- `庫存`（可售量）｜🟡 inferred
- `商品目錄`（SKU 層可售量）｜🟡 inferred
- `預約`（同時段席次）｜🟡 inferred
