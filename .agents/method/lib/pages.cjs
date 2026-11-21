'use strict';
const actsOf = p => (p.actions || []).map(a => typeof a === 'object' ? a : { label: a });
const pageFiles = p => APP ? (APP.files[p.id] || []) : [];
// 一頁的路由：哪個檔、在它那個前端的路由表裡的網址（對話框照打開它的頁）
const pageRoute = (p, seen = new Set()) => { if (!APP || seen.has(p.id)) return null; seen.add(p.id); for (const f of pageFiles(p)) if (APP.routes[f]) return { file: f, path: APP.routes[f] }; for (const u of (p.used_by || [])) { const q = pageById(u), r = q && pageRoute(q, seen); if (r) return r; } return null; };
// 網址：前端的網址前綴（後台 /admin）加路由
const pagePath = p => { const r = pageRoute(p); return r ? ((frontOf(r.file) || {}).base || '') + r.path : null; };
// 主要那個前端（後台）的檔寫相對它的 src；其他前端（前台）寫整條路徑，分得出是哪一個
const shortFile = f => frontOf(f) === CODE.fronts[0] ? frontRel(f) : f;
