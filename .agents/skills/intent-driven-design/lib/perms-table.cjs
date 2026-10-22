'use strict';
// ── 規則不另外一頁（2026-10-13 使用者定）：它是功能的規格，看功能對話框的業務邏輯、權限、工程做法；照資料看在資料的對話框 ──

// ── 權限：一個動作一列，每個角色一欄；照資料分段 ──
const permRows = [];
// 對話框裡的按鈕也列（商品對話框的儲存、刪除；客戶對話框的儲存、刪除），排在打開它的那一頁後面；沒有按鈕的對話框不另列
const PERM_PAGES = PAGES.flatMap(p => [p, ...J.pages.filter(w => w.kind === 'widget' && (w.used_by || [])[0] === p.id && actsOf(w).length)]);
for (const p of PERM_PAGES) { const d = dataById(p.data), host = p.kind === 'widget' ? pageById((p.used_by || [])[0]) : null, viewRoles = p.roles || (host && host.roles) || dataRoles(d);
  permRows.push({ d, p, label: '查看', roles: viewRoles, scope: p.scope || {} });
  for (const a of actsOf(p)) permRows.push({ d, p, label: a.label, roles: a.roles || viewRoles }); }
