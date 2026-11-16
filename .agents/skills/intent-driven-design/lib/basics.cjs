'use strict';
// ── 小工具 ──────────────────────────────────────────────
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const cell = v => typeof v === 'object' && v !== null ? v : { text: v, mark: 'src' };
const byId = (arr, id) => arr.find(x => x.id === id);

const LANE = { system: { name: '系統', c: '#059669', bg: '#ecfdf5' } };
const roleColor = i => ['#2563eb', '#c2410c', '#7c3aed', '#0d9488', '#db2777', '#b45309', '#4f46e5', '#65a30d', '#475569'][i % 9];
const roleBg = i => ['#eff6ff', '#fff7ed', '#f5f3ff', '#f0fdfa', '#fdf2f8', '#fffbeb', '#eef2ff', '#f7fee7', '#f8fafc'][i % 9];
J.roles.forEach((r, i) => { LANE[r.id] = { name: r.name, c: roleColor(i), bg: roleBg(i) }; });
const pageById = id => byId(J.pages, id);
const dataById = id => byId(J.data, id);
// 某種資料的某個狀態 id，在畫面上叫什麼（找不到就照原樣）
const stateName = (did, id) => { const x = dataById(did), o = x && (x.states || []).find(o => o.id === id); return o ? o.text : id || ''; };
const dataRoles = d => d.roles || J.roles.map(r => r.id);
const parentOf = d => { const r = (d.refs || []).find(r => r.part); return r ? dataById(r.to) : null; };
const CLS_ORD = { main: 0, pick: 1, made: 2, part: 3 };
// 模組：資料照模組排，功能、頁面、權限跟著資料的順序，所以都照模組連在一起
// 模組照意圖長的樹排（系統架構 v3 第六節）：從意圖長出的那幾枝照 modules 的順序在前，員工管理（mod_staff）接著，「系統」那一枝（通用、沒有意圖）排最後
const MODS = (J.modules || []).map((m, i) => ({ m, i, k: !m || m.id === 'mod_staff' ? 1 : m.kind === 'generic' && !(m.intents || []).length ? 2 : 0 })).sort((a, b) => (a.k - b.k) || (a.i - b.i)).map(x => x.m);
const modOf = d => { if (!d) return null; if (d.module) return byId(MODS, d.module); const p = (d.refs || []).find(r => r.part); return p ? modOf(dataById(p.to)) : null; };
const modIdx = d => { const m = modOf(d); return m ? MODS.indexOf(m) : MODS.length; };   // 不屬於哪一塊的（系統層）排最後
// 模組不記負責人（2026-10-23 使用者：「大系統也沒意義」）：跟 AI 說話的只有產品經理，AI 有事一律問他；公司裡誰定哪一塊的規則，是他自己去問的事。網頁上的「問誰」照那一題的 ask，沒寫就是最後決定的人
const MAIN = J.data.filter(d => !parentOf(d)).sort((a, b) => (modIdx(a) - modIdx(b)) || (CLS_ORD[DCLASS[a.id]] - CLS_ORD[DCLASS[b.id]]));          // 主要資料：側欄一種一項；從屬的（報價單品項）收在母資料底下
const DATA_ORDER = MAIN.flatMap(d => [d, ...J.data.filter(x => parentOf(x) === d)]);
const PAGES = J.pages.filter(p => p.kind !== 'widget');

const sub = (m, k) => `<h3 id="${k}-${m.id}">${esc(m.name)}</h3>`;
