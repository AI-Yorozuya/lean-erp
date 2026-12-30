---
name: run-through
description: 人說「照 intent.md 一條一條跑給我看」、想知道做出來的對不對時用。講定的每一條在瀏覽器跑給他看，他說對；frontend.md、backend.md 照程式重寫。會跑程式，要開 Docker。
---

# 一條一條跑給他看

`intent.md`、`feature.md`、`rule.md` 是他講定的，程式要照它做；`frontend.md`、`backend.md` 是程式做出來的樣子。照順序做兩件事：

1. **講定的每一條，在瀏覽器跑給他看。** 照 `intent.md` 的順序，一件意圖「要做的事」一條一條來；有 `feature.md`、`rule.md` 的，連那一條的說明和掛在它底下的規則一起。每一條寫成 E2E（`e2e/e2e_<名字>.spec.js`，一件意圖一支），開著瀏覽器跑（`cd e2e && npx playwright test <檔名> --headed`），一邊講這一步在做哪一條、應該看到什麼，問他對不對。
   - 他說對：下一條。
   - 程式沒照檔上寫的做：修程式，那一條再跑一次。
   - 檔上寫的他要改：改檔上那一行，跑 `node .agents/arch/arch.cjs --check`，再照新的做、再跑一次。
   - 檔上沒有、程式多做的：指給他看，他說要就收進檔案，說不要就拿掉。
2. **`frontend.md`、`backend.md` 照程式重寫。** `node .agents/arch/arch.cjs --scan`。它說哪個畫面、哪種資料沒有名字，照訊息在程式裡補那一行，再跑一次。

做完回報：哪幾條他說對了、哪幾條改了程式、哪幾條改了檔案。

Docker 沒開：第 2 件做得完；第 1 件跑不了，講還沒跑。

他說定版本：先 commit，再跑 `infra/ops release --name "版本名"`。它把後端測試和 `e2e/` 每一支再跑一次，全過才打版本號，印這一版的五個檔跟上一版比多了、改了、少了哪幾條；把這張清單回報給他。沒過，照它印的修，修完再 commit、再跑。

他說上線：`git push`，再 `infra/ops deploy`。
