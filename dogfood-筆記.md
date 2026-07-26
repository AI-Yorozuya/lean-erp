# dogfood 筆記（作者自跑的卡點清單）

## 2026-07-26　預約劇本第一輪（店外模式，clone 到 ~/Desktop/lean-stack-dogfood）

### 卡點 1：backend port 連撞兩次，START.md 的範例不夠用
- 現況：作者開發機上 `8000` 被 yorozuya-django 佔、`8001` 被 ns-django 佔，START.md 的
  防呆只給「用 8001 覆寫」一個例子 → 照做會再撞一次。這次實際落在 `8002`。
- 建議：START.md port 防呆改成「往上找第一個沒人在用的」，並提醒 admin/web 也可能撞
  （這次 5176 已被別的 vite 佔住，5174/5175 剛好空著）。

### 卡點 2：compose `name: lean-stack` 釘死 → 同機兩份 checkout 無法並存
- 現況：`infra/docker-compose.local.yml` 釘 `name: lean-stack`（為了不讓 pg volume 漂移）。
  dogfood clone 出第二份 checkout 後，`up` 直接**接管**了原本那份的 container 與
  `lean-stack_lean-stack-pg-data` volume（這次原 checkout `~/Workspace/_project/lean-stack`
  已被刪，只剩 orphan container，所以沒炸到人；但若原 checkout 還活著就是互相踩）。
- additionally：`postgres` 的 `5434:5432` 是硬寫死的，**沒有 env 覆寫**，所以「換一個
  project name 開乾淨的一份」這條路也走不通（第二份 postgres 會撞 5434）。
- 建議：postgres/redis 的 host port 也走 `${LEAN_PG_PORT:-5434}`；並在 START.md 或 coach
  店外模式節補一句「同機已有一份在跑時怎麼開第二份」。

### 卡點 3（已就地修）：玩家檔漏後台術語，玩家第一句就問「為啥有劇本兩字」
- 現況：SKILL 的 PROGRESS/INTENT 模板第一行寫死 `劇本：{劇本}｜開局：{輕裝/正式}`，
  還有「把關 gates」「領養種子」——全是內部分類詞。玩家（＝我）看到 INTENT.md 第一行
  就停下來問「為啥有劇本兩字」，**開店企劃書的第一印象直接破功**。
- 已修：SKILL.md 兩個模板 + booking.md PROGRESS 模板改生活語言（「這是什麼系統」「安全網」
  「改壞了退得回去」），並在模板上方加「玩家檔零術語」警語。
- 延伸建議：零 meta 那條規則目前只管**講出來的話**，該擴到**寫進玩家檔的字**——
  其他 scenario（landing/erp）的模板也要掃一次同類詞。

### 卡點 4：店外模式下玩家「打不開」INTENT.md
- 現況：教練請玩家「打開 INTENT.md 改一處」，玩家回「打不開」——repo 在 Desktop 子資料夾，
  markdown 連結在桌面版點了也不一定開；劇本沒教這步該怎麼辦。
- 應對（這次做法）：教練直接 `open -a TextEdit <檔>` 幫他開，並補一句「不想打字就跟我說改哪句」。
- 建議：0.2 節補一行「請玩家改 INTENT 前，先幫他把檔案打開（open -a TextEdit），
  不要只給路徑」。

### 卡點 5：玩家選「三種狀態都可以改」時，劇本沒有分支
- 現況：booking.md 追問「哪一種之後不能反悔」＝為了抓終態寫鐵則；玩家實際選了
  **「三種都可以改」**（我自己就這樣選），劇本沒寫這條路怎麼走。
- 這次判斷：終態鐵則不成立，但「已取消 → 改回已預約」會與**不重疊鐵律**打架
  （格子已放回去、可能被別人約走）→ 定為「改回 booked/pending 時重跑不重疊檢查，撞了擋下」。
- 建議：把這條寫進 booking.md 的 Q流程 追問下面當預設分支（全可改 ⇒ 復活時重驗不重疊）。

### 卡點 6（🔴 結構問題・要改劇本骨架）：0.2「請玩家打開 INTENT 改一處」＝把作業丟回玩家
- 玩家原話：「而且你這方法不好吧 你應該要跟我互動讓我 review 你的計劃 把我當主管
  不是又叫我去讀文件?」
- 診斷：0.2 現在的收尾動作是**產文件 → 請他讀 → 請他改一處**。設計意圖（「它不能是我寫的版本」）
  對，但**介面選錯了**：對業主來說「打開 md 檔、找一句、改字、存檔」是作業，不是決策。
  他要的是**在對話裡當主管 review**——我報計畫、他挑毛病、他拍板，文件我自己維護。
- 建議改法（v0.1 骨架）：
  1. 0.2 結束時**不派閱讀作業**。改成「口頭計畫 review」：教練用 5–7 個 bullet 把計畫講完
     （他的語言），一句「哪裡不對，你改我」。
  2. 需要他拍板的用 **AskUserQuestion 選項**問（他點選＝親手決策，等價於「親手改」，
     摩擦低一個數量級）。
  3. INTENT.md 降級成**紀錄**（教練寫、寫完摘要給他看），不是玩家的填空作業；
     「他親手改過才算過」的驗收改成「他至少推翻/修正過計畫裡的一點」（這次他推翻了兩點：
     「劇本」用詞、以及這條方法本身）。
  4. 同一條也適用 landing/erp 的意圖訪談段落。

### 卡點 7：coach 店外模式沒說 dogfood 的 `.dogfood` 要自己建
- 現況：作者的起手指令是 `git clone … && touch .dogfood && claude`（人工 touch）。
  SKILL 的 dogfood 節只說「repo 根存在 .dogfood 就生效」，沒說店外模式下誰建。
- 影響：小。記著就好。

### 卡點 8：booking.md 沒有 0.5「心智圖模板」，SKILL 卻指名要用
- 現況：coach SKILL 0.5 說「照該劇本檔的心智圖模板（來源＝packs/_本體地圖.md）」，
  但 `scenarios/booking.md` 裡沒有任何 mermaid 模板，`_本體地圖.md` 那張是**包的地圖**
  （Track A/B 全景），不是玩家的店的地圖——形狀不通用。
- 這次做法：自己畫（前場／後場／系統自己算的 三層 + 紅色鐵則節點 + park 區），存 `心智圖.md`。
  這張圖玩家一看就懂，建議直接收進 booking.md 當模板。

### 卡點 9（順手修完的真實工程坑，留給包回填）
1. **`Member.email` 必填 unique 卡住預約建檔**：預約客人不註冊、沒 email。
   已改 `null=True, blank=True`（NULL 不受 unique 管，空字串會撞），鐵則改述成
   「**有填 email 的人**一 email 一會員」。→ 回填 `packs/主幹/客戶.md`：客戶包要標明
   「email 是選填、手機才是預約型生意的認人鍵」。
2. **首筆預約沒有列可鎖**：`select_for_update()` 在空集合上等於沒鎖 → 改用
   `pg_advisory_xact_lock(hash(resource, start))`。candidate pattern 原文已提到
   「首筆無競爭列可鎖時鎖父實體或 advisory lock」，但**預約包的實作段沒點名**——
   建議把 advisory key 的算法寫進 `packs/patterns/candidates/select-for-update-recalc.md` 的配方。
   實測：5 個併發搶同一格 → 1 成功 4 擋下。
3. **`資源清單` 的 DISTINCT 陷阱**：`values_list('resource').distinct()` 撞上 Meta.ordering
   會把排序欄位一起 DISTINCT → 同一位顧問吐 10 次。要先 `.order_by()` 清排序。
   （這是 Django 通用坑，值得進工程 pattern 的「查詢地雷」清單。）
4. **狀態機「全部可改」的代價要明講**：老闆選「三種都可以改」時，`已取消 → 已預約`
   必須重驗不重疊（格子可能被別人約走）——鐵則優先於反悔。已寫進 intents/預約管理.md。

### 卡點 10：選單留著電商三兄弟，玩家第二句就問「後台為啥還是有商品」
- 現況：預約劇本蓋完後，`AppShell` 的 nav 還是種子的「銷售管理：會員/商品/訂單」＋背景任務。
  對做預約的店，商品/訂單是**別人家的東西**——玩家一眼就看到不屬於他的功能。
- 已修：nav 只留「預約」「客人」（Member 改稱客人，含列表標題/搜尋/空狀態文案）；
  商品/訂單/背景任務的 route 與頁面都留著，隨時掛回來。
- 🔴 建議進劇本：每個 scenario 的母機生成最後一步都要有「**收掉不屬於這間店的選單與前台**」
  這一拍（landing 也一樣：前台換掉後，後台不該還擺著電商）。這是「像自己的系統」的關鍵一哩，
  現在完全沒寫在劇本裡。
- 附帶未解：DB 裡還有前一份 checkout 留下的示範資料（10 筆商品、2 筆 ERP 客戶）——
  選單收掉後看不到，但 `客人` 頁還是會列出那兩筆。要不要清＝問玩家（不自己刪資料）。
