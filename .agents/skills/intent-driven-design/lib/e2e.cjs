'use strict';
// ── E2E：驗收頁「要寫 E2E 的地方」（系統架構 v3 第十二節）──
//   照結構列，不靠 AI 挑，一個地方一支：每件意圖一支（從頭走到想要的結果）、每種有狀態的資料一支（走一遍它的流程）、
//   每個看得到哪幾筆有限制的頁一支（換角色各看一次）。
//   E2E 是程式，放在前端旁邊（apps/lean-admin/e2e/），檔名照這一列：e2e_intent_<第幾件>、e2e_flow_<資料 id>、e2e_scope_<頁 id>，加 .spec.js。
//   人看它跑一次、說對，AI 跑 --seen <名字> --by <誰> 把那支檔的內容指紋記進 驗收紀錄.json 的 e2e；之後檔改了，就是「改過，還沒看」。
//   驗收頁、--gate、--impact 都用這一份。
const INTENTS = ((J.system || {}).intents || []).map((it, i) => ({ ...it, n: i + 1 }));
const modsOfIntent = n => MODS.filter(m => (m.intents || []).includes(n));
const FLOW_DATA = DATA_ORDER.filter(d => statesOf(d).length);
// 看得到哪幾筆（頁的 scope）：寫了、又不是「全部」，就是有限制
const scopeLimited = (p, rid) => { const v = String(((p && p.scope) || {})[rid] || '').trim(); return v && !/^(全部|所有)$/.test(v) ? v : ''; };
const chainText = d => statesOf(d).map(o => typeof o === 'object' ? o.text : o).join(' → ');
const E2E_DIR = path.posix.join(path.posix.dirname(CODE.front), 'e2e');
const E2E_REC = REC.e2e && typeof REC.e2e === 'object' && !Array.isArray(REC.e2e) ? REC.e2e : {};
const e2eHash = text => crypto.createHash('sha256').update(text).digest('hex');
const E2E_STATE = { none: '還沒寫', unseen: '寫了，還沒看', seen: '看過', changed: '改過，還沒看' };
const E2E = [
  ...INTENTS.map(it => ({ name: `e2e_intent_${it.n}`, kind: '意圖', it, m: modsOfIntent(it.n)[0] || null, what: `${roleName(it.who)}｜${it.job || ''}：從頭走到想要的結果「${it.output || ''}」` })),
  ...FLOW_DATA.map(d => ({ name: `e2e_flow_${d.id}`, kind: '流程', d, m: modOf(d), what: `${d.name}：${chainText(d)}` })),
  ...J.pages.map(p => ({ p, lim: J.roles.filter(r => scopeLimited(p, r.id)) })).filter(x => x.lim.length).map(({ p, lim }) => ({ name: `e2e_scope_${p.id}`, kind: '權限', p, m: modOf(dataById(p.data)), what: `${p.name}：${lim.map(r => `${r.name}${scopeLimited(p, r.id)}`).join('；')}` }))]
  .map(x => { const file = `${E2E_DIR}/${x.name}.spec.js`, abs = ROOT ? path.join(ROOT, file) : null, text = abs && fs.existsSync(abs) ? fs.readFileSync(abs) : null, hash = text ? e2eHash(text) : null, rec = E2E_REC[x.name] || null;
    return { ...x, file, hash, rec, state: !text ? 'none' : !rec ? 'unseen' : rec.hash === hash ? 'seen' : 'changed' }; });
const e2eByName = q => { const k = String(q || '').trim().replace(/^.*\//, '').replace(/\.spec\.js$/, ''); return E2E.find(x => x.name === k) || null; };
const e2eLine = x => `${x.name}（${x.kind}｜${x.what}）`;
// 驗收頁沒有這一列的 E2E 檔、驗收紀錄裡對不到的：提醒，不擋（意圖刪了、資料改名了，舊的那支要一起改名或刪）
if (ROOT && fs.existsSync(path.join(ROOT, E2E_DIR))) fs.readdirSync(path.join(ROOT, E2E_DIR)).filter(f => /^e2e_.*\.spec\.js$/.test(f) && !e2eByName(f)).forEach(f => LATE_NOTES.push(`提醒：${E2E_DIR}/${f} 對不到驗收頁任何一個地方：照那一列的名字改名，或刪掉`));
Object.keys(E2E_REC).filter(k => !e2eByName(k)).forEach(k => LATE_NOTES.push(`提醒：驗收紀錄.json 的 e2e 裡的 ${k} 已經不是驗收頁的一個地方，可以刪掉那一筆`));
