#!/usr/bin/env node
// 系統架構產生器：讀 系統架構.json，出 系統架構.html（一頁式、自足、不載函式庫）。
// 用法：node build.cjs <json 檔或專案資料夾> [輸出 html] [--pass 功能,功能 --by 誰] [--seen E2E --by 誰] [--gate] [--notes] [--said] [--map] [--feature 功能] [--cases [功能]] [--impact id] [--perms] [--method] [--wiki] [--manual] [--split] [--selfcheck]
//   node build.cjs 專案/                → 專案/系統架構.html
//   node build.cjs 範例.json 範例.html
//   node build.cjs intents/ --seen e2e_flow_order --by 老闆   人看那支 E2E 跑過一次、說對：把那支檔現在的內容指紋記進 驗收紀錄.json 的 e2e（只能這樣寫，不手改）
//   node build.cjs intents/ --pass feature_quote   舊的：一條功能記成已驗收（舊專案、課程範例在用；關卡不再看它）
//   node build.cjs intents/ --gate               上線關卡：驗收頁每個地方都有一支 E2E、是人看過的那一版才過（./ops release、deploy 用）
//   node build.cjs intents/ --notes              這一版的版本說明：上線之後改到哪些功能（./ops deploy 打 tag 用）
//   node build.cjs intents/ --said               上一版之後存的原話（每次 commit 存一段；定版本時彙整成決策紀錄）
//   node build.cjs intents/ --map                給 AI 讀的全貌：模組、每條功能一行、每種資料一行（不出頁）
//   node build.cjs intents/ --feature 27         給 AI 讀的一條功能：寫程式要的那一塊（功能 id 或編號；不出頁）
//   node build.cjs intents/ --wiki [--tag vN]   知識庫：定版本那一版，一件事一筆（知識.jsonl，給 AI 知識助理照角色檢索；不出頁）；入口檔寫了 manuals[] 就連員工手冊一起出
//   node build.cjs intents/ --manual [--tag vN] 員工手冊：同一批知識照 manuals[] 的章節排版（intents/手冊/manuals.json 加每一章的 md；不出頁）
//   node build.cjs intents/ --split              分了模組：一塊一個檔 系統架構/<模組 id>.json（第一次從骨架起也跑）
//   node build.cjs --selfcheck   改了這支就跑：skill 的 .md 跟產生器對不對得上（不用專案資料夾）
//   node build.cjs intents/ [出到哪.html] --method   方法頁單獨出成一頁〈意圖驅動設計〉（預設 intents/意圖驅動設計.html）；網頁的側欄不放方法頁
// 正本是 json：AI 改 json、重跑；人看 html，html 不手改。
// 版面 token 照 lean-admin（shadcn neutral、Inter、圓角 6px、卡片 border＋shadow-sm、頁標題 18px semibold），
// 課程語意色只留三種標記（近黑／灰／橘）和泳道的人藍、系統綠、第二個人橘。
'use strict';
// 程式照三層分檔，照下面的順序載入、共用同一個命名空間（像網頁照順序載入好幾個 <script>；錯誤訊息指得到哪個檔哪一行）：
//   lib/    模型：讀系統架構和程式、檢查對不對得上、算做到哪、驗收、版本
//   lib/stacks/  讀程式的掃描器，一套 stack 一個檔（code.stack 選，預設 django-vue）：端點、路由、側欄、測試、model、import 怎麼認；判準和 json 不綁 stack，換 stack 只寫這一個檔（介面見 lib/stack.cjs）
//   modes/  指令：--perms、--pass、--seen、--gate、--notes、--impact、--cases、--map、--feature、--wiki 只用 lib，跑完就結束，不算網頁
//   web/    出網頁（十頁，五組：總覽｜意圖、功能｜資料、畫面｜流程、計算、權限｜其他、驗收；網頁規格.md）：style.css、client.js 是原樣的 CSS 和瀏覽器端程式
//   modes/method.cjs、web/write.cjs 出方法頁、寫網頁，lib/report.cjs 印摘要、把總覽寫進 AGENTS.md
// 改了任何一個檔就跑 node build.cjs --selfcheck；test/ 底下是回歸測試（node test/run.cjs）
const fs = require('fs'), path = require('path'), vm = require('vm');
const ORDER = [
  "lib/args.cjs",
  "lib/load.cjs",
  "modes/split.cjs",
  "lib/stack.cjs",
  "lib/scan.cjs",
  "lib/fingerprint.cjs",
  "lib/scan-perms.cjs",
  "lib/versions.cjs",
  "lib/states-of.cjs",
  "lib/checks.cjs",
  "modes/perms.cjs",
  "lib/basics.cjs",
  "lib/pages.cjs",
  "lib/stages.cjs",
  "lib/features.cjs",
  "lib/verify.cjs",
  "modes/pass.cjs",
  "lib/states.cjs",
  "lib/release.cjs",
  "lib/e2e.cjs",
  "modes/seen.cjs",
  "modes/gate.cjs",
  "lib/decisions.cjs",
  "lib/glossary.cjs",
  "lib/perms-table.cjs",
  "modes/impact.cjs",
  "modes/cases.cjs",
  "lib/map-text.cjs",
  "modes/map.cjs",
  "lib/kb/text.cjs",
  "lib/kb/audience.cjs",
  "lib/kb/changes.cjs",
  "lib/kb/records.cjs",
  "lib/kb/checks.cjs",
  "lib/kb/manual.cjs",
  "lib/kb/eval.cjs",
  "modes/wiki.cjs",
  "web/logo.cjs",
  "web/helpers.cjs",
  "web/data.cjs",
  "web/pages.cjs",
  "web/release.cjs",
  "web/decisions.cjs",
  "web/relations.cjs",
  "web/lists.cjs",
  "web/glossary.cjs",
  "web/perms-page.cjs",
  "web/inference-page.cjs",
  "web/arch.cjs",
  "web/style.cjs",
  "web/method.cjs",
  "web/shell.cjs",
  "modes/method.cjs",
  "web/write.cjs",
  "lib/report.cjs"
];
globalThis.require = require;
globalThis.__filename = __filename;
globalThis.__dirname = __dirname;
globalThis.GEN_DIR = __dirname;
globalThis.GEN_FILES = [__filename, ...ORDER.map(f => path.join(__dirname, f)), ...fs.readdirSync(path.join(__dirname, 'lib/stacks')).filter(f => f.endsWith('.cjs')).sort().map(f => path.join(__dirname, 'lib/stacks', f))];
for (const f of ORDER) { const file = path.join(__dirname, f); new vm.Script(fs.readFileSync(file, 'utf8'), { filename: file }).runInThisContext(); }
