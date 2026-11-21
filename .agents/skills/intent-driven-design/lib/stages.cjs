'use strict';
// ── 頁做到哪（總覽、畫面頁、--feature 用）：全是從程式算的，不另寫 ──
// 誰驗的：AI 驗的＝原則在程式裡有同名測試（rule_x → test_rule_x）；人驗的＝人看過那支 E2E 跑一次（--seen，lib/e2e.cjs）
const guardOf = p => TEST_NAMES && TEST_NAMES.has(`test_${p.id}`) ? `test_${p.id}` : null;
// 頁、按鈕寫了 api 的系統，才檢查接到後端（見「權限一層」）
const API_ON = (J.pages || []).some(p => p.api);
const API_USED = new Set((J.pages || []).flatMap(p => [...(p.api || []), ...(p.actions || []).flatMap(a => typeof a === 'object' ? a.api || [] : [])]));
// 畫面上有沒有這顆按鈕：頁的檔、它 import 的自己的元件（不含共用的元件庫）裡找得到按鈕的名字
const labelOnScreen = (p, label) => { const seen = new Set(), todo = [...pageFiles(p)]; while (todo.length) { const f = todo.shift(); if (seen.has(f) || NOWS.files[f] === undefined) continue; seen.add(f); if (String(NOWS.files[f]).replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1').includes(label)) return true;
  importsOf(f, NOWS.files[f], NOWS.files).forEach(c => { if (!isSharedFE(c)) todo.push(c); }); } return false; };
// 一頁做到哪，從程式算（2026-10-15 使用者定，拿掉手標的 built）：
//   尚無頁面＝前端找不到開頭寫了「系統架構・頁面 <id>」的檔；只有頁面＝有檔，但它和它引入的自己的檔都沒用到前端的 api 檔（code.api），資料是寫死的；接好後端＝有用到
//   （對話框、分頁元件：打開它的頁有用到也算，見 linked）
//   只看有沒有接，不看接得對不對：對不對是驗收的事
const isApiFile = f => frontApi(f);
const usesApi = (() => { const memo = {}, F = NOWS.files;
  const go = (f, seen) => { if (memo[f] !== undefined) return memo[f]; if (seen.has(f)) return false; seen.add(f);
    const outs = importsOf(f, F[f] || '', F); return (memo[f] = outs.some(isApiFile) || outs.some(c => inFront(c) && !isSharedFE(c) && go(c, seen))); };
  return f => go(f, new Set()); })();
// 對話框、分頁元件常常自己不叫後端：資料從打開它的頁傳進來、存也是那一頁存。所以往上找引入它的檔，到有網址的頁為止，有一個用到 api 就算接好
const IMPORTERS = (() => { const m = {}, F = NOWS.files; Object.keys(F).filter(f => inFront(f) && !isSharedFE(f) && !isApiFile(f)).forEach(f => importsOf(f, F[f], F).forEach(c => { (m[c] = m[c] || []).push(f); })); return m; })();
const ROUTED = new Set(APP ? Object.keys(APP.routes) : []);
const linked = (f, seen = new Set()) => { if (seen.has(f)) return false; seen.add(f); if (usesApi(f)) return true; if (ROUTED.has(f)) return false; return (IMPORTERS[f] || []).some(g => linked(g, seen)); };
const pageStage = p => { if (p._stage) return p._stage; const fs_ = APP ? (APP.files[p.id] || []) : []; return (p._stage = !fs_.length ? 'todo' : fs_.some(f => linked(f)) ? 'done' : 'ui'); };
// 頁的 api 寫了後端沒有的名字：頁已經接好後端還這樣，就是寫錯名字，權限等於沒比（2026-10-22 稽核）；按鈕的列在那條功能的「還差什麼」
//   只看頁自己讀的 api：按鈕打的端點還沒有，是那條功能還沒做（按鈕還沒做），不是寫錯（2026-10-22 冷氣維修行：頁接好了、取消和收款還沒做）
{ const bad = PERM_MISSING.filter(x => (J.pages || []).some(p => pageStage(p) === 'done' && (p.api || []).includes(x.fn)));
  CODE_DRIFT.push(...bad.map(x => `${x.by.join('、')}的 api 寫 ${x.fn}，後端找不到這支端點：照程式的函式名改，權限才比得到`)); }
// 只讀的模式（--map、--feature…）：跟程式對不上的列在最前面，照樣往下印
if (READONLY && CODE_DRIFT.length) console.log(`⚠ 跟程式對不上 ${CODE_DRIFT.length} 處（平常不擋，收版本時要對齊）：\n  ${CODE_DRIFT.join('\n  ')}\n`);
const STAGE = { todo: '尚無頁面', ui: '只有頁面', btn: '按鈕還沒做', done: '接好後端', noback: '尚無後端' };
// 一種資料做出來了沒：它的列表頁、詳細頁都接好後端了（互動元件可以晚點做）
// 兩個標籤沒寫的，當成「沒把握」「重」：寧可排到前面讓人看到
// 有沒有人的話可依據看 basis，不靠 AI 自己標；它只決定 AI 要不要先問，不是狀態
const isUnsure = x => !hasBasis(x), isHeavy = x => x.weight !== '輕', isDeferTag = x => !!x.defer;
