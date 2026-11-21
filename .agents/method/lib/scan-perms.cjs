'use strict';
// ── 權限一層（2026-10-21 使用者定：功能展開成資料、頁面、動作、權限、規格；權限跟資料、頁面、動作一樣是好幾條功能共用的一層）──
//   正本是系統架構的角色：資料的 roles（誰能用）、欄位的 roles（誰看得到這一欄）、頁的 roles（誰看得到）、按鈕的 roles（誰能按），沒寫的照上一層。
//   頁的 api、按鈕的 api 寫它打後端哪幾支端點（函式名；空陣列＝只在畫面，例：匯出 PDF 是瀏覽器列印）。
//   產生器拿程式裡每支端點的 require_role、前端路由的 meta.roles、側欄的 roles 跟系統架構比，對不上就不出頁：權限只改了一邊，人和 AI 都看得到
// 端點表由這套 stack 的掃描器算（lib/stacks/<code.stack>.cjs）：函式名 → [端點]、app.函式名 → [端點]（前後台各一支同名的，api 寫 app.函式名）
const EP = STACK.endpoints(NOWS.files), ENDPOINTS = EP.byName, ENDPOINTS_Q = EP.byApp;
const epOf = fn => fn.includes('.') ? ENDPOINTS_Q[fn] : ENDPOINTS[fn];
// 前端：路由的 meta.roles（每一筆對到它載入的檔）和側欄每一項的 roles（沒寫的照它那一組）
const FRONT_PERMS = (() => { if (!ROOT || !fs.existsSync(path.join(ROOT, CODE.front))) return null; const routes = ROUTES.map(r => ({ path: r.path, file: r.file, roles: r.roles, front: r.front }));
  const arr = s => [...String(s).matchAll(/['"]([^'"]+)['"]/g)].map(m => m[1]);
  const nav = STACK.nav();
  return { routes, nav }; })();
