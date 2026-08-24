# 能力包・稽核log

**層**：主幹（通過「幾乎每個生意都需要」測試——每個 archetype 都要留「誰、什麼時候、動了什麼」的軌跡；git-mv 升主幹，框架 §4.3）
**信心**：🟢 **CONFIRMED**（萃自 top-erp × ns-erp 兩台真出貨的 AuditService/AuditLog，兩處同形）
**tag**：#通用 #共用脊椎 #抗腐
**一句話**：把重要異動（誰改了單、誰關了帳、誰改了價）留一條改不掉的軌跡——出事回得了頭、對得起帳。
**給誰**：**共用脊椎**——報價成交（改價/改單）、服務往來（扣堂/沖帳）、進銷存（庫存異動）、收費（沖銷）全掛它記軌跡。抗腐關聯圖的天然載體（框架 §4.3：每 archetype 都需要）。

## 核心欄位（右尺寸——只留 vital few）
- actor 快照：`actor_id` ＋ **`actor_name` 快照**（存當下的人名字串，人員改名/離職也讀得懂——歷史不被上游改壞）
- action：**enum**（`create`／`update`／`delete`／`status_change`／`price_change`／`void`／`login`…），不是自由文字，才查得動
- 目標實體（雙 nullable FK，見業務規則）：`entity_type` ＋ `entity_id`（軟引用，不硬 FK 到每張表）
- extra：**JSON**（這次動作的差異/上下文，如 `{"from": "draft", "to": "sent"}`／改價前後）——schema-less 才容得下各包各自的細節
- 發生時間：`created_at`（建立即定，不可改）

## 狀態
無生命週期——**append-only（只增不改不刪）**。一筆軌跡寫下就是歷史，不回頭編輯（這是它的價值）。

## 業務規則（法——ontology 值錢在這）
- **不可變（append-only）**：稽核 log 只新增、永不 update/delete。改得掉的軌跡＝沒有軌跡。
- **actor 存快照不存活引用**：存當下人名字串，不靠 FK join 即時人員表——人員改名/停用，舊軌跡仍讀得懂（歷史不被上游改壞）。
- **雙 entity nullable FK（軟引用）**：`entity_type`＋`entity_id` 軟指向任意來源單據（訂單/收費/客戶…），**兩者皆可空**（系統級事件如登入無單據目標）；用 type+id 而非對每張表硬 FK，才不用改一堆表。
- **重要異動才寫、寫在交易提交後**：不是每次 read 都記；金流/狀態/權限這類重要異動才落一筆，且 `on_commit` 後寫（交易 rollback 就不留假軌跡）。

## 關聯（組合靠這——＝本體圖的邊，機讀規範）
- 軟引用任意來源單據：`entity_type`＋`entity_id` → {訂單／收費／客戶／…}｜**軟引用（無 DB 級 FK）**｜皆可空
- actor：`actor_id` → 員工帳號（平台 RBAC 提供，out-of-scope 包）｜快照存 name、不硬 join
- 被引用：無（它是終端 sink，不被別包引用；別包 emit 事件它訂閱記錄）

## 右尺寸 Django 形（母機生成目標）
```python
class AuditLog(models.Model):
    actor_id = models.IntegerField(null=True, blank=True)         # 誰（系統事件可空）
    actor_name = models.CharField(max_length=100, blank=True)     # 快照：當下人名，不靠活 FK
    action = models.CharField(max_length=32)                      # enum: create/update/delete/status_change/price_change/void/login…
    entity_type = models.CharField(max_length=50, blank=True)     # 軟引用目標（雙 nullable）
    entity_id = models.IntegerField(null=True, blank=True)
    extra = models.JSONField(default=dict, blank=True)            # 差異/上下文
    created_at = models.DateTimeField(auto_now_add=True)          # 不可改
    class Meta:
        indexes = [models.Index(fields=['entity_type', 'entity_id'])]
    # 寫入走 AuditService.log(...) + transaction.on_commit（見 pattern: audit-log-write）
```

## 雙棲：法宣告 ← 術 enforce（框架 §4.1/§4.5/§4.8）
稽核log 是**兩軌雙棲最乾淨的示範**：
- **domain 軌（法，本包）**：宣告「重要異動留不可變軌跡」這條不變量、定義 actor 快照/action enum/雙 entity 的 domain 形狀。
- **工程軌（術，pattern）**：由 `patterns/audit-log-write` enforce（`AuditService.log + on_commit`、append-only 保證）。機制擁有權在 Track B，本包只宣告 WHAT-must-be-true，不 inline HOW。
- 本體圖邊：`稽核log ↔ audit-log-write`（雙棲關係，框架 §4.8）。

## 萃取來源（可稽核）
top-erp/`AuditService`＋`AuditLog` ＋ ns-erp 同形審計層——**兩台同形＝已 earn 的 canonical**。**剝除**：各自的細粒度 action 分類、跨租戶隔離欄、報表聚合視圖——那是大系統的稽核需求，微型 v1 留 actor+action+entity+extra 四要素骨。

## 升級鉤（回訪＝付費線，v1 先不做）
- 稽核報表/篩選 UI・異常告警（誰半夜改價）・不可否認簽章（hash chain）・保留期政策・匯出稽核軌跡（法遵）。
