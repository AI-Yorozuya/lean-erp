# 工程 pattern・格式 spec v0（2026-07-23）

> **Track B（術/橫向）** ＝母機 CORE-3 承重牆的 pattern 庫。與 `_格式.md`（Track A/domain 法/垂直）平輩、正交。
> 正本：反向萃取與正規化框架_v1 §4.2/§4.4/§4.5（ai-yorozuya 設計文件）。
> **工程紅線（框架 §1 紅線5）**：domain 永不進母機、**pattern 才進母機**。這軌換垂直不改，才 baked-into 母機。

## 什麼才算 pattern（三條同時成立，框架 §4.4）

1. **enforce 一個語意不變量**（餘額不 drift／關帳凍結／歷史不被上游改壞／不撞號…）——不是風格偏好，是「永遠為真」的原則。
2. **換 domain 不用改**（domain-agnostic）——同一配方，錢包/請假帳/堂數都套得上。
3. **≥2 次真實萃取長成一模一樣**——从兩台真 ERP（top × ns）獨立長出同形，才算 earn（founding 5 已 earn；**曾有 2 支未達門檻被誤升，2026-08-11 退回**——判準要真的逐條過，不能因為「看起來很基本」就放行）。

**踢出 Track B（＝工程規則/Constraint hygiene，品質護欄非 invariant-enforcement）**：N+1 lint／secrets 不進 code／API 前綴一致／兩層 BFF 拓撲。這些是 CI 護欄，不是 pattern。

## 一支 pattern 長這樣（每節都短，這是定義不是教材）

```
# 工程 pattern・{名稱}

**信心**：{🟢 CANONICAL（founding，≥2 次萃取同形）｜🟡 CANDIDATE（1 次或重疊，待第 2 次升格）}
**不變量類別**：{錢帳｜唯一身分｜數量容量｜生命週期一致｜原子冪等}（＝框架 §2.2 N 登記簿五類）
**一句話**：{它保證什麼永遠為真}

## enforce 的不變量（WHAT-must-be-true）
{一句「永遠為真」的原則}

## 觸發形狀（match key——binding 靠這推導，框架 §4.5）
{domain 包宣告的不變量長什麼形狀時，綁這支 pattern。如 `{balance = Σ entries}`}

## HOW-to-enforce（配方，domain-agnostic）
{最小工程配方：釘在資料層哪裡、用什麼機制}

## domain-agnostic 證明（≥2 個不同垂直套同一配方）
{同配方在 A 垂直、B 垂直、C 垂直各自的投影}

## 萃取來源（≥2，可稽核）
{top-erp/xxx ＋ ns-erp/xxx——兩處獨立同形＝已 earn。標明各自 file/module}

## 綁定的 domain 包（本體圖的 binding 邊）
{哪些 Track A 包宣告的不變量綁這支｜🟢 confirmed／🟡 inferred}
```

## 紀律（框架 §4.5 兩軌接縫）

1. **法宣告、術 enforce**：domain 包只宣告不變量（`{Invariant}` 句型），pattern 提供 HOW；**binding 靠形狀比對『推導』**、畫在 `_本體地圖` 當可追溯的邊，**不 inline 進 domain 包**（守法的純淨）。
2. **機制擁有權永遠在 Track B**：domain 包最多放 optional 🟡 hint 點名候選 pattern 來 bootstrap，機制不搬回 base。
3. **≥2 次才升 canonical**：candidate（🟡）等第 2 次真實萃取長成同形才升 🟢（對稱於 Track A 其他→主幹的升格門檻，框架 §4.7）。
4. **pattern matcher 現階段不存在**（jarvis parked，框架 §8）：binding 邊目前全靠人手/形狀直覺標 🟡；「binding 可推導」是設計主張、未經引擎驗證。

## Track B 現況（框架 §4.4/§4.8）

- **founding 5（🟢 CANONICAL）**：event-sourced-ledger・period-lock-guard・snapshot・serial-advisory-lock・audit-log-write——兩 ERP 獨立長成同形＝已 earn 的 canonical 種子，各一支 spec 在本夾。
- ⚠️ **2026-08-11 退回 candidate**：`manager-dual-method`・`assert-invariant`——經 top-erp 盲測驗證該系統零命中，只在 ns-erp 出現過一次，未達 ≥2 次門檻（框架 §4.4）。
- **candidate queue（🟡，待第 2 次萃取升格）**：draft→commit・singleton-config+cache・sourcing-FK-chain・select-for-update-recalc・workflow-mixin/polymorphic-lookup・named-coupling-constant。存 `candidates/`（2026-07-26 起建：`select-for-update-recalc` 首支落檔——booking dogfood 首萃；其餘仍待 earn 才落檔）。
