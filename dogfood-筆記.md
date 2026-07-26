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
