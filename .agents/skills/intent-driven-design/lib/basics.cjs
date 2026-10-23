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
const MODS = J.modules || [];
const modOf = d => { if (!d) return null; if (d.module) return byId(MODS, d.module); const p = (d.refs || []).find(r => r.part); return p ? modOf(dataById(p.to)) : null; };
const modIdx = d => { const m = modOf(d); return m ? MODS.indexOf(m) : -1; };
const ownerName = m => m.owner ? (m.owner === 'pm' ? '產品經理' : roleName(m.owner)) : '';
// 這一塊誰負責，給人讀的：通用的一塊（帳號、基本設定）由產品經理管；核心、支援的還寫 pm 就是還沒定
const ownerSay = m => m.owner && m.owner !== 'pm' ? ownerName(m) : m.kind === 'generic' ? '產品經理' : '還沒定';
const MAIN = J.data.filter(d => !parentOf(d)).sort((a, b) => (modIdx(a) - modIdx(b)) || (CLS_ORD[DCLASS[a.id]] - CLS_ORD[DCLASS[b.id]]));          // 主要資料：側欄一種一項；從屬的（報價單品項）收在母資料底下
const DATA_ORDER = MAIN.flatMap(d => [d, ...J.data.filter(x => parentOf(x) === d)]);
const PAGES = J.pages.filter(p => p.kind !== 'widget');

const sub = (m, k) => `<h3 id="${k}-${m.id}">${esc(m.name)}</h3>`;
