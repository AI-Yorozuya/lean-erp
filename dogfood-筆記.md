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

### 卡點 3：coach 店外模式沒說 dogfood 的 `.dogfood` 要自己建
- 現況：作者的起手指令是 `git clone … && touch .dogfood && claude`（人工 touch）。
  SKILL 的 dogfood 節只說「repo 根存在 .dogfood 就生效」，沒說店外模式下誰建。
- 影響：小。記著就好。
