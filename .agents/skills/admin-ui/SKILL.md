---
name: admin-ui
description: Build or restyle the lean-admin back office (Vue3 + shadcn-vue + Tailwind v4) to top-admin / ns-admin quality — **any vertical**, not just ERP: booking/scheduling calendars, orders, members, print views. Invoke BEFORE writing or editing any admin list / detail / form / calendar / print view — it exists because improvising UI instead of grounding in the existing components and the top/ns reference wastes many correction rounds.
---

# Admin UI（lean-admin 後台，任何垂直）

The user already owns two production-quality admin front-ends — **top-admin** and **ns-admin** — and expects lean-admin to match them. Most UI pain comes from *improvising* instead of *copying the reference*. This skill is process first, style second.

## Rule 0 — GROUND BEFORE YOU BUILD (this is the whole point)

Before writing or restyling ANY admin view, match the 版型精華 below and the existing `components/base`. Do **not** design a layout from scratch.

版型的正本：
- **下面幾節萃好的版型精華**，和 lean-admin 現有的 `src/components/base`、`src/components/ui`。
- 這些精華來自作者的兩套上線後台 top-admin（Tailwind）、ns-admin（Element-Plus＋Pug）；手邊有那兩個 repo 的人可以打開同一種頁對照，沒有的照精華做。
- **手機版、前台（對外網站）照 `手機與前台.md`**：web 和手機分開做、手機骨架、浮動按鈕、底部抽屜、首頁輪播、觸控尺寸。

They differ in framework (Element-Plus/Pug vs shadcn/Tailwind) — copy the **structure and conventions**,
translate the implementation.

**ns/top are ERP apps, but they are the quality bar for any vertical.** For lists, detail/edit skeletons,
toolbars and print, mirror them regardless of what the business does. Where the vertical has no ERP
equivalent (a booking calendar, a floor plan, a kanban), the reference stops helping — that's what the
"Scheduling / calendar views" section below is for: it was paid for in correction rounds, use it.

Naming: list view = `XxxView.vue` is ns/top's convention, but **lean-admin uses `XxxListView.vue`** — follow lean-admin's existing names, don't rename to match ns/top.

## Stack & tokens

Vue3 `<script setup>`, reka-ui (shadcn-vue), Tailwind v4 (`@theme` in `src/assets/index.css`, no tailwind.config). Always theme through tokens: `bg-card / bg-background / bg-popover`, `text-muted-foreground`, `border / border-input`, `bg-primary text-primary-foreground`, `hover:bg-accent`. **cursor-pointer on every clickable** (the base Button cva already has it — keep it).

## Reusable components — USE THESE, don't reinvent

**FIRST: `ls src/components/ui/` and `ls src/components/`.** The `ui/` folder holds a full shadcn-vue set
(badge, button, card, dialog, input, label, **select**, switch, table). Some of it has never been used by any
page yet, so grepping the views will NOT reveal it — and you will hand-roll a native `<select>` and get told
it's ugly (cost: 3 correction rounds, dogfood 2026-07-26). **Anything in `ui/` beats anything you write.**
For a dropdown that is a *filter or a small option list*, use `ui/select` (`Select / SelectTrigger /
SelectValue / SelectContent / SelectItem`); reka-ui rejects `''` as a value, so use a sentinel like
`const ALL = 'ALL'` for "全部". For picking a *record* out of many, use the search+paginate dialogs below.

lean-admin 現有的對照（下面幾條是當初在另一份參考實作萃的，lean-admin 裡對應的元件）：表格＝`base/BaseTable.vue`（表頭表身兩張表共用 colgroup）、數字輸入＝`base/BaseInputNumber.vue`、分頁＝`base/BasePagination.vue`、表單和選取對話框＝`base/BaseFormDialog.vue`、日期＝`DatePicker.vue`。還沒有的（選客戶／商品的對話框、膠囊按鈕）照下面的精華做在 `base/`。

參考實作的元件：
- **DataTable.vue** — list tables. 3-table technique: header / body / footer are *separate* `<table>`s sharing one `<colgroup>` + `table-fixed`; each wrapper uses `overflow-y-scroll` to **reserve the scrollbar gutter** so columns align and the scrollbar never cuts through header/footer. Custom scrollbar = `scroll-thin`.
- **CustomerSelectDialog.vue / ProductSelectDialog.vue** — pick a customer/product via **search + server-paginated table dialog**, never a giant native `<select>`. No DialogDescription filler text.
  版型精華：Dialog 內＝接合式搜尋框＋「＋新增」鈕一列 → 表格**點列即選**（不設選取鈕）→ 置中分頁（頁小，8 筆/頁）。
  開框即重置（清搜尋、回第 1 頁）；「＋新增」inline 展開最小欄位快速建立，**建完直接選定、不離框**。
  資料介面做成可注入：`fetcher({page,pageSize,search})→{items,count}`、`creator(payload)→item`——元件不綁死 API 來源，
  原型期可餵假資料、上線換真函式。
- **NumberInput.vue** — quantity stepper `[−] value [+]` (horizontal, not stacked).
- **DatePicker.vue** — day/month/year popover (reka-ui Popover). `bare` prop → borderless, fills a description cell seamlessly.
- **PillButton.vue** — shared capsule action button: `rounded-full` + `min-w-24` (≈ 5 CJK chars, so short labels are equal width) + one shared height.

## Detail / Create / Edit = ONE view, ONE skeleton (ns/top do this)

- **No separate `XxxEditView`.** `XxxDetailView.vue` handles view / create / edit by `route.name`. Router points all three routes at it.
- **Identical skeleton in every mode**; only the editable cells change. View shows text; edit swaps that cell to a **borderless input that fills the cell** (`h-9 w-full bg-transparent px-3 focus:bg-muted/30`), DatePicker uses `bare`. Read-only fields (客戶電話/下訂日期) stay text in both.
- Layout = framed *descriptions* cards (label cell `bg-muted/40 border-r`, value cell fills): top row `客戶 | 收貨` 2-col, then a full-width items card, then a 收款 3-col card.
- Items card: `flex-1` to fill height with a `min-h-64` floor; when the viewport is too short the **page** scrolls (root `min-h-full`, `<main>` is `overflow-auto`) — never squish the table to one row.
- Customer field in edit is shown but **disabled** (order opened → can't change customer). Don't hide it; disable it.
- **描述卡規格**：卡＝`rounded-lg border bg-card shadow-sm overflow-hidden`；卡標題列＝`border-b px-4 py-2.5
  text-sm font-semibold`；`dl grid sm:grid-cols-2`，每格 `flex`：dt＝`w-24 shrink-0 bg-muted/40 border-r px-3 py-2
  text-muted-foreground`、dd＝`flex-1`。編輯格＝無框 input（`h-9 w-full bg-transparent px-3 focus:bg-muted/30`）；
  挑選格＝整格 button 右掛 Search icon（點了開搜尋挑選 dialog）。
- **明細卡 3-table**：表頭／表身／總計 footer 三張表共用 colgroup（捲軸只在表身、總計釘底）；表身
  `flex-1 min-h-64`；編輯模式：數量＝NumberInput、每列尾 `w-12` 欄放刪行 X（ghost destructive icon-sm）。

## Header (detail/edit) — match ns el-page-header

`[← 回上一頁] │ 訂單 OR-000021（待付款） ⟨gap⟩ 訂單操作： [收款][編輯][作廢] … [列印訂單]`
- **Vertical divider** (`h-6 w-px bg-border`) between the back button and the title.
- **Status in （full-width parens）, same font-size & color as the order no** (inherit the h1) — NOT a colored tag/badge.
- **`訂單操作：` label** (muted) before the action buttons, offset right (`ml-10`-ish, like ns `padding-left:35px`).
- Progress actions (收款/出貨/編輯/作廢) = **PillButton** (capsule). 作廢 = destructive text. 編輯 only when `mode==='view'`.
- **列印 = rectangular** (`variant=outline`, no rounded-full), pushed `ml-auto` to the far right.
- **All header buttons the same height** — pick one size and apply everywhere (last agreed: `sm` = 32px). Distinguish groups by **shape + the divider, not height**. 回上一頁 a touch wider (`min-w-28`).
- Buttons shown from backend `available_actions`; cancel-confirm dialog for the terminal 作廢.

## List page（清單頁版型精華——整包照做，別逐塊即興；2026-08-22 dogfood 逐塊補了四輪才收斂）

骨架（由外而內）：
1. 頁：`flex h-full flex-col`；`h1` 用 `text-lg font-semibold leading-none tracking-tight`。
2. **大卡**：`mt-5 flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border bg-card shadow-sm`——
   tabs、搜尋、表格、分頁**全部住卡裡**，不散在頁底色上。
3. **狀態 tabs**（卡頂全寬、底線式）：`border-b` 條內排 button，`-mb-px border-b-2 px-4 py-3 text-sm`；
   作用中＝`border-primary font-medium text-foreground`，其餘＝`border-transparent text-muted-foreground`。
   **計數 pill 只掛「要行動」的狀態**（待付款/在談的），作用中 pill＝`bg-primary text-primary-foreground`、
   其餘 `bg-muted`；超過 999 顯示 `999+`。狀態篩選用 tabs，不用 Select。
4. 內容區 `p-5`：工具列 `justify-between`——左＝**接合式搜尋框**（`Input rounded-r-none focus-visible:z-10`
   ＋ icon `Button variant=outline size=icon rounded-l-none border-l-0`，寬 w-64~72，Enter 觸發）；右＝主要動作鈕。
5. 表格＝DataTable（columns 宣告＋#row＋#actions＋#empty）。狀態欄**用文字不用 tag**：進行中＝
   `font-medium text-foreground`、終態＝`text-muted-foreground`。單號可點（`hover:underline hover:text-primary`）、
   數字 `tabular-nums`、金額右對齊。
6. 分頁 `mt-4`：置中頁碼＋右側「每頁 N 筆」。**伺服器端分頁**：換 tab／按搜尋／換頁都重撈、換條件一律回第 1 頁。
7. 空狀態分語境：搜尋無果（「找不到符合的…」）／全空（帶 CTA「按右上＋…開第一張」）／該狀態空。

Token 前提：`--background` 必須是比 `--card` 深一階的淺灰（種子兩個都純白——先查 token 再 debug「表格跟頁面糊在一起」）。


- `操作` column via DataTable `#actions` slot; icon buttons get `cursor-pointer` + a `title` tooltip, disabled with an explanatory title when an action isn't allowed.
- Sidebar nav active on sub-routes: `route.path === to || route.path.startsWith(to + '/')`.
- Entering detail/edit from the list must not flash — keep a `LoadingState`, and don't refetch when the same record is already loaded.

## Print

Teleport a `.print-doc` to `body`; `@media print { #app{display:none} .print-doc{display:block} }`. Document = company header (logo + name) → info table → items table → totals → footer. Force `print-color-adjust: exact` for shaded header cells; `<img>` logos print, background utilities may not.

## Scheduling / calendar views (dogfood 2026-07-26 — six correction rounds, read this before building one)

The booking scenario's admin view went 清單 → 一天格子 → 一週行事曆 before it was right. The rules that fell out:

- **Call it what the owner calls it.** They said 「這叫行事曆吧」 about my invented「一天的格子」. Never coin a
  name for a thing the user can already name (行事曆 / 班表 / 預約表 / 公休).
- **Axis choice encodes how the trade thinks.** For scheduling: **time = Y (continuous), date = X (discrete
  ticks), one week per screen**. The *resource* (顧問/師傅/床位) is **not an axis** — it is a **lane inside each
  cell**, one lane per resource, so「哪一位有空」reads at a glance. Aggregating lanes into a count（「空 2」）is
  report thinking; scheduling needs assignment thinking.
- **Draw the empty and the closed.** Weekends, lunch gaps, 公休, unstaffed slots all stay on the grid as faint
  cells. Never replace the table with an empty state — the owner reads the *whitespace* to decide.
- **No legend.** If the grid needs a legend, the colour semantics are wrong. Booked = filled chip (pending =
  strongest, confirmed = calm, arrived/no-show = muted); open = clean; closed = hatched; off = nearly invisible.
- **Steppers must share the unit of the picker beside them.** Month picker + week arrows = broken. Either
  arrows step months and a *second* control picks the week inside that month, or both are weeks.
- **Sticky = solid background.** `bg-muted/40` on a sticky header shows the rows sliding under it. Sticky
  header row, sticky first column, and their intersection each need an opaque token (`bg-muted` / `bg-card`)
  and increasing `z-index` (intersection highest).
- Cells need room: ~32px per lane, `p-1.5` per cell, `min-w-28` per day column, horizontal scroll beyond that.

## Native form controls — don't (they are unstyleable and locale-leaky)

- `<input type="date|month">` renders **"July 2026"** in the browser's locale inside an otherwise Chinese
  admin, and each engine styles it differently. Use `DatePicker.vue`, or the `MonthPicker.vue` pattern
  (reka-ui Popover + year ‹ › + 3×4 month grid + 本月 shortcut) — same visual language as the rest.
- `<select>`: the built-in arrow is glued to the right inner edge and `padding-right` doesn't reliably move it.
  Use `ui/select`.

## Measure before you "fix" spacing

When the user says something is 太靠邊 / 有距離問題, **measure both sides in the browser first**
(`getBoundingClientRect` on the icon vs the trigger) and fix the real cause. Real example: a dropdown looked
like the chevron was jammed against the border — the numbers said chevron↔border 13px but text↔chevron 46px.
The cause was a hard-coded `w-40` plus `justify-between` spreading the slack, not insufficient padding. Fixed
by letting the trigger hug its content + `pr-4` (→ 8px / 17px). Guessing cost a whole extra round.

## Anti-patterns (each cost a correction round — DON'T)

- Improvise a bespoke form layout instead of mirroring the detail skeleton.
- Verbose helper/explanatory text under fields ("小計以後端為準"…) — cut all of it.
- Mismatched button heights/sizes in one toolbar.
- `flex-1` tables that squish to nothing on short viewports — add `min-h` + let the page scroll.
- Scrollbar cutting through header/footer — reserve the gutter (3-table technique).
- Native `<select>` for customer/product — use the search+paginate dialog.
- Hand-rolling a control that already exists in `src/components/ui/` (you must `ls` it first).
- Leaving the seed's own menu items / storefront in place after building the user's vertical — the sidebar must
  contain only what *their* business does (they will ask 「後台為啥還是有商品」), and the shop name must reach
  **all four** places: front-end `STORE_NAME`, sidebar brand, both `index.html` `<title>`s, page headings.
- `flex-wrap` on a row of controls that must stay together (inputs + their action button). Wrapping is not a
  layout decision — it's what happens when you didn't make one. Give the free-text field `min-w-0 flex-1`, the
  fixed fields explicit widths with `shrink-0`, and the button `shrink-0`; then the row can't break.
- Toolbar controls whose information is already on screen (a week-range label above a grid whose column headers
  are the dates; a resource filter when every cell already shows every resource). Ask of each control:
  "is this fact already visible?"
- A confirm dialog defined *before* the dialog that spawns it (reka-ui portals stack in **template order**,
  not open order — the confirm renders UNDER the parent dialog and the user sees only a darker backdrop;
  dogfood 2026-07-27). Any dialog that must appear on top of another goes **after** it in the template.
- Repeating a resource's full name in every empty calendar lane (168 prints/week = noise). One-char initial
  in the lane + full name in the tooltip; lane order stays fixed so position itself is identity.

## 介面底線（萃自 Vercel Web Interface Guidelines，2026-08-30 過濾）

來源＝`vercel-labs/web-interface-guidelines` 的 `AGENTS.md`（155 條 MUST/SHOULD/NEVER）。
只留**這個後台真的會犯**的；React/Next 假設（hydration、re-render、虛擬列表）與我們用不到的（拖曳、樂觀更新）已剔除。
這些是**底線不是風格**——上面的版型精華管長相，這節管「會不會出事」。

### URL 是清單狀態的正本

清單頁的**狀態 tab、搜尋字、頁碼、每頁筆數全部寫進 query string**，讀狀態也從 query 讀。
現況（2026-08-30 查 `lean-stack/apps/lean-admin/src/`）：一個 `route.query` 都沒用，所以重整就跳回第一頁第一個 tab、
網址貼給同事打開看到的不是同一個畫面、上一頁回來條件全掉。換條件時用 `router.replace`（不灌爆上一頁），
換頁用 `router.push`。上一頁回來要**還原捲動位置**。

### 導航用連結，動作才用按鈕

會換頁的東西一律 `<RouterLink>`／`<a>`——使用者才按得動 Cmd＋點擊、中鍵開新分頁。
現況：`開新單`、`回上一頁`、清單的單號都是 `Button @click="router.push(...)"`，在新分頁開單子是做不到的。
`<div @click>` 導航一律不行。反過來，真正的動作（收款、作廢、送出）才用 `button`。

### 表單八條（這個後台目前一條都沒有）

1. **Enter 送出**焦點所在的輸入框；多行輸入框（textarea）用 ⌘／Ctrl＋Enter 送出。
2. **不擋打字**：自由文字先收下來，送出後才驗證。不要邊打邊擋、不要禁止貼上。
3. **允許送出不完整的表單**——讓驗證訊息浮出來，比把送出鈕反灰讓人猜哪裡錯好。
4. **錯誤訊息貼在該欄位旁邊**，送出後把焦點移到第一個錯的欄位。
5. **送出鈕在請求真的發出前保持可按**；發出後才轉成讀取中的轉圈圖示，而且**保留原本的字**（「送出」轉圈中還是寫「送出」，不要換成「處理中…」）。
6. `autocomplete` 與有意義的 `name`；`type` 與 `inputmode` 要對（電話用 `tel`、數量用 `numeric`）。
7. 值一律先去頭尾空白再送。
8. 勾選框與單選鈕**不能有死角**：文字標籤和控制項共用同一個命中區。

### 離開未存要攔

`XxxDetailView.vue` 一個檔管檢視／新增／編輯三個模式，是最容易把使用者打了一半的單子弄丟的地方。
編輯模式有改動時，`onBeforeRouteLeave` 要攔一次、關分頁用 `beforeunload` 攔一次。現況：兩個都沒有。

### 焦點要看得見，而且不能被蓋住

- 禁止 `outline: none` 而不補上看得見的替代樣式。用 `:focus-visible`（滑鼠點不亮、鍵盤走才亮）。
- **釘住的東西不能蓋住焦點框**：這個後台的 sticky 表頭、行事曆 sticky 首欄、釘底的總計列都在候選名單上。
  上面「Sticky＝實色背景」那條解決的是看得到內容，這條解決的是鍵盤走到那格時知道自己在哪。

### 觸控與手機底線

- 命中區至少 24px，手機至少 44px。看起來小的圖示鈕要**把命中區撐大**（padding 或偽元素），不是把圖示畫大。
- **手機的 `<input>` 字級至少 16px**，否則 iOS Safari 一聚焦就自動放大整頁、退出時不會縮回來。
- 對話框與抽屜加 `overscroll-behavior: contain`，捲到底不會帶著後面的頁面一起捲。

### 無障礙的三條硬底線

- **只有圖示的按鈕要有 `aria-label`**。現況：整個 `lean-admin/src/` 有 0 個 `aria-label`；我們現在只掛 `title`，
  滑鼠看得到、螢幕閱讀器多半也讀得到，但 `title` 是備胎不是正解，補上 `aria-label`。
- **狀態不能只靠顏色**。我們清單頁「狀態欄用文字不用彩色標籤」這條**本來就已經合格**，繼續守住。
- 先用原生語意標籤（`button`／`a`／`label`／`table`）再考慮 ARIA 屬性。

### 三種內容都要撐得住

現在只設計了空狀態的三種語境（搜尋無果／全空／該狀態空）。還要顧：
**內容爆長**（客戶名 40 字、備註三行）用 `truncate`／`line-clamp-*`／`break-words`（flex 子元素記得 `min-w-0`，
反模式那條已經寫過）；**錯誤狀態**（撈不到資料、後端 500）要畫，不能只留一個轉圈圖示轉到天荒地老。

### 日期與數字交給 Intl

`Intl.DateTimeFormat` / `Intl.NumberFormat` 格式化，不要自己拼字串。
這跟上面「原生 `<input type=date>` 會印出瀏覽器語系的 July 2026」是同一個病根。

### 深色模式與細節

- `<html>` 要有 `color-scheme`——不然原生捲軸、原生下拉選單在深色底上還是亮色的。
- 巢狀圓角：**子元素圓角要小於等於父元素**，兩者同心。卡片裡包卡片、卡片裡包表格時會露餡。
- `:hover` / `:active` / `:focus` 一律**提高**對比，不是換個顏色。

## Pre-ship self-review — RUN THIS BEFORE SHOWING THE USER

Do not hand the user unfinished UI to critique. Open the browser preview, screenshot, and fix anything below **yourself** first:
1. Structurally matches the top/ns reference you opened?
2. Detail vs edit: identical skeleton, only cells differ?
3. All toolbar buttons equal height; cursor-pointer everywhere; pill vs rectangular correct?
4. Tables: scrollbar gutter reserved & aligned, total pinned; min-height + page-scroll on a short viewport?
5. Header: divider, parens-status (not a tag), `訂單操作：` label, offsets right?
6. No verbose helper text; no loading flash; nav active on this sub-route?
7. Did you `ls src/components/ui/` and use what's there instead of hand-rolling? Any native `<select>` /
   `<input type=date|month>` left? Any sticky element with a translucent background?
8. Calendars/grids: time on Y and date on X, one resource lane per cell, empty & closed cells still drawn,
   no legend, steppers matching the picker's unit?
9. Every toolbar control still justified — is its information already visible elsewhere on the page?
10. Sidebar and titles reflect *this* business (no leftover seed menu items, shop name in all four places)?
11. 清單頁的 tab／搜尋／頁碼有寫進網址嗎？重整、貼給別人、上一頁回來，看到的是同一個畫面嗎？
12. 會換頁的東西是 `<RouterLink>`／`<a>` 嗎（Cmd＋點擊能開新分頁）？只有動作才用 `button`？
13. 表單：Enter 送得出去、錯誤貼在欄位旁、送出鈕轉圈時保留原字、離開未存有攔？
14. 用鍵盤 Tab 走一遍：每一格的焦點框都看得見、都沒被 sticky 的東西蓋住？
15. 只有圖示的按鈕都補了 `aria-label`？手機的輸入框字級 ≥16px、命中區 ≥44px？
16. 塞一個 40 字的客戶名進去，版面撐得住嗎？後端關掉重整一次，錯誤狀態畫了嗎？
17. Take the screenshot. Would a user who owns top/ns accept this with zero corrections? If not, fix it before sending.
