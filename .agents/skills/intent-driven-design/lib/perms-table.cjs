'use strict';
// ── 規則不另外一頁（2026-10-13 使用者定）：它是功能的規格，看功能對話框的業務邏輯、權限、工程做法；照資料看在資料的對話框 ──

// ── 權限：一種資料一段，每個角色一欄。一段裡先看（每一頁一列：查看列表、查看詳細，同頁型兩頁才帶頁名，看得到哪幾筆寫在勾底下），再對這種資料做的動作（照新增、修改、刪除排）。
//   動作不寫在哪一頁：刪除鈕擺在列表上只是畫面的位置，權限管的是誰能刪報價單（2026-10-24 使用者：本末倒置）。同一個動作在兩頁、能按的人一樣併一列；對話框裡的按鈕算進它那種資料 ──
const permRows = [];
const PERM_PAGES = PAGES.flatMap(p => [p, ...J.pages.filter(w => w.kind === 'widget' && (w.used_by || [])[0] === p.id && actsOf(w).length)]);
const viewRolesOf = p => { const host = p.kind === 'widget' ? pageById((p.used_by || [])[0]) : null; return p.roles || (host && host.roles) || dataRoles(dataById(p.data)); };
DATA_ORDER.forEach(d => { const ps = PERM_PAGES.filter(p => p.data === d.id), acts = [];
  ps.filter(p => p.kind !== 'widget').forEach(p => permRows.push({ d, p, label: viewLabel(p, ps.filter(q => q.kind !== 'widget')), roles: viewRolesOf(p), scope: p.scope || {} }));
  ps.flatMap(p => actsOf(p).map((a, i) => ({ p, a, i }))).sort((x, y) => (crudRank(x.a) - crudRank(y.a)) || (ps.indexOf(x.p) - ps.indexOf(y.p)) || (x.i - y.i)).forEach(({ p, a }) => {
    const roles = a.roles || viewRolesOf(p), k = [...roles].sort().join(','); if (acts.some(y => y.label === a.label && [...y.roles].sort().join(',') === k)) return;
    // 能做什麼不加引號：查看列表跟按鈕名同一個寫法（2026-10-25 使用者問為何有的有引號）
    const row = { d, p, label: a.label, act: true, roles }; acts.push(row); permRows.push(row); }); });
