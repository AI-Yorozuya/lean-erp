'use strict';
// --perms：權限的對照表（給 AI 讀：誰能打哪支端點、進哪一頁、看到側欄哪一項，程式和系統架構各寫什麼）
if (OPT.perms) { const rn = id => ((J.roles || []).find(r => r.id === id) || {}).name || id, nm = rs => rs.map(rn).join('、') || '沒有人';
  console.log('# 權限對照（管理員什麼都能做，不列）'); ['後端', '路由', '側欄'].forEach(k => { const rs = PERM_ROWS.filter(r => r.k === k); if (!rs.length) return; console.log(`\n## ${k}`); rs.forEach(r => console.log(`- ${r.at}：${nm(r.have)}${r.have.join() === r.need.join() ? '' : `（系統架構寫 ${nm(r.need)}）`}｜${r.by.join('、')}`)); });
  const un = Object.values(ENDPOINTS).flat().filter(e => !PERM_ROWS.some(r => r.k === '後端' && r.at.endsWith(' ' + e.fn)) && e.region); if (un.length) { console.log('\n## 沒對到頁或按鈕的端點'); un.forEach(e => console.log(`- ${shortCode(e.f)} 第 ${e.line} 行 ${e.fn}（${e.method} ${e.path}）`)); }
  process.exit(0); }
