'use strict';
// ── E2E：驗收頁「要寫 E2E 的地方」（系統架構 v3 第十二節）──
//   照結構列，不靠 AI 挑，一個地方一支：每件意圖一支（從頭走到想要的結果）、每種有狀態的資料一支（流程的每一步都走一次，同一個狀態有兩條路進來兩條都走；那一列照 turns、auto 一條轉換寫一段）、
//   每個看得到哪幾筆有限制的頁一支（換角色各看一次）。
//   E2E 是程式，放在專案最上層的 e2e/（code.e2e；一支可能從前台走到後台，跨好幾個網站），檔名照這一列：e2e_intent_<第幾件>、e2e_flow_<資料 id>、e2e_scope_<頁 id>，加 .spec.js。
//   人看它跑一次、說對，AI 跑 --seen <名字> --by <誰> 把那支檔的內容指紋記進 驗收紀錄.json 的 e2e；之後檔改了，就是「改過，還沒看」。
//   驗收頁、--gate、--impact 都用這一份。
const INTENTS = ((J.system || {}).intents || []).map((it, i) => ({ ...it, n: i + 1 }));
const modsOfIntent = n => MODS.filter(m => (m.intents || []).includes(n));
const FLOW_DATA = DATA_ORDER.filter(d => statesOf(d).length);
// 看得到哪幾筆（頁的 scope）：寫了、又不是「全部」，就是有限制
const scopeLimited = (p, rid) => { const v = String(((p && p.scope) || {})[rid] || '').trim(); return v && !/^(全部|所有)$/.test(v) ? v : ''; };
const chainText = d => statesOf(d).map(o => typeof o === 'object' ? o.text : o).join(' → ');
// 流程那一支要走的每一步（系統架構 v3 第十二節：不只每個狀態都到過，同一個狀態有兩條路進來兩條都走）：一條轉換一段「從 →（按鈕）到」，
//   按鈕的 turns 和系統步驟 auto 都算；一條轉換都沒寫的（狀態只寫了 by），退回列狀態
const flowWays = d => { const nameOf = id => { const o = statesOf(d).find(x => (typeof x === 'object' ? x.id : x) === id); return o ? (typeof o === 'object' ? o.text : o) : id; };
  const ways = [...J.pages.flatMap(p => (p.actions || []).filter(a => a && typeof a === 'object').flatMap(a => (a.turns || []).filter(t => (t.data || p.data) === d.id).map(t => `${t.from ? nameOf(t.from) : '新的'} →（${a.label || ''}）${nameOf(t.to)}`))),
    ...(d.auto || []).map(t => `${t.from ? nameOf(t.from) : '新的'} →（系統：${t.when || t.label || ''}）${nameOf(t.to)}`)];
  return ways.length ? [...new Set(ways)].sort((a, b) => b.startsWith('新的') - a.startsWith('新的')).join('；') : chainText(d); };
const E2E_DIR = CODE.e2e.replace(/\/+$/, '');
const E2E_REC = REC.e2e && typeof REC.e2e === 'object' && !Array.isArray(REC.e2e) ? REC.e2e : {};
const e2eHash = text => crypto.createHash('sha256').update(text).digest('hex');
const E2E_STATE = { none: '還沒寫', unseen: '寫了，還沒看', seen: '看過', changed: '改過，還沒看' };
const E2E = [
  ...INTENTS.map(it => ({ name: `e2e_intent_${it.n}`, kind: '意圖', it, m: modsOfIntent(it.n)[0] || null, what: `${roleName(it.who)}｜${it.job || ''}：從頭走到想要的結果「${it.output || ''}」` })),
  ...FLOW_DATA.map(d => ({ name: `e2e_flow_${d.id}`, kind: '流程', d, m: modOf(d), what: `${d.name}：${flowWays(d)}` })),
  ...J.pages.map(p => ({ p, lim: J.roles.filter(r => scopeLimited(p, r.id)) })).filter(x => x.lim.length).map(({ p, lim }) => ({ name: `e2e_scope_${p.id}`, kind: '權限', p, m: modOf(dataById(p.data)), what: `${p.name}：${lim.map(r => `${r.name}${scopeLimited(p, r.id)}`).join('；')}` }))]
  .map(x => { const file = `${E2E_DIR}/${x.name}.spec.js`, abs = ROOT ? path.join(ROOT, file) : null, text = abs && fs.existsSync(abs) ? fs.readFileSync(abs) : null, hash = text ? e2eHash(text) : null, rec = E2E_REC[x.name] || null;
    return { ...x, file, hash, rec, state: !text ? 'none' : !rec ? 'unseen' : rec.hash === hash ? 'seen' : 'changed' }; });
// 一件意圖的路：標了 intent 的那幾則案例走到的功能（案例掛的那條，加每一步驗到的按鈕、規則所屬的功能；先不上的不算）
const featureOfId = id => { const st = byId(J.features, id); if (st) return st; const r = byId(J.principles || [], id); if (r && r.feature) return byId(J.features, r.feature) || null;
  for (const p of J.pages) for (const a of (p.actions || [])) if (a && typeof a === 'object' && a.id === id && a.feature) return byId(J.features, a.feature) || null; return null; };
const intentPath = n => [...new Set(CASES.filter(c => c.intent === n).flatMap(c => [byId(J.features, c.feature), ...(c.steps || []).flatMap(s => (s.verifies || []).map(featureOfId))]).filter(st => st && !st.hold))];
// 一件意圖做到哪（人看的單位是意圖，不另外記人看過畫面沒有）：那件意圖的 E2E 接後端之前就寫，照功能步驟和路上那幾條功能的案例；看它寫了沒、人看過沒，和路上的功能動工了沒、接好後端幾條
const intentProgress = n => { const fs_ = intentPath(n), x = E2E.find(e => e.name === `e2e_intent_${n}`); if (!fs_.length || !x) return '';
  const done = fs_.filter(st => chkOf(st).built).length, all = done === fs_.length, back = all ? '都接好後端' : `接好後端 ${done}／${fs_.length} 條`;
  if (x.state === 'seen') return all ? 'E2E 看過' : `E2E 看過，${back}`;
  if (x.state === 'none') return fs_.some(st => !['todo', 'noback'].includes(featureStage(st))) ? `${back}，E2E 還沒寫` : '還沒做';
  if (x.state === 'changed') return all ? 'E2E 改過，還沒看' : `E2E 改過，還沒看，${back}`;
  return all ? '都接好後端，等人看 E2E 跑' : `E2E 寫了，${back}`; };
// 後端先接了、那件意圖的 E2E 還沒寫：應該看到什麼會變成照程式跑出來的抄。提醒，不擋
INTENTS.forEach(it => { const x = E2E.find(e => e.name === `e2e_intent_${it.n}`), built = intentPath(it.n).filter(st => chkOf(st).built);
  if (x && x.state === 'none' && built.length) LATE_NOTES.push(`提醒：意圖 ${it.n} 路上已經有 ${built.length} 條功能接了後端，${x.file} 還沒寫：應該看到什麼，照路上那幾條功能的案例先寫成 E2E，再接後端`); });
const e2eByName = q => { const k = String(q || '').trim().replace(/^.*\//, '').replace(/\.spec\.js$/, ''); return E2E.find(x => x.name === k) || null; };
const e2eLine = x => `${x.name}（${x.kind}｜${x.what}）`;
// 驗收頁沒有這一列的 E2E 檔、驗收紀錄裡對不到的：提醒，不擋（意圖刪了、資料改名了，舊的那支要一起改名或刪）
if (ROOT && fs.existsSync(path.join(ROOT, E2E_DIR))) fs.readdirSync(path.join(ROOT, E2E_DIR)).filter(f => /^e2e_.*\.spec\.js$/.test(f) && !e2eByName(f)).forEach(f => LATE_NOTES.push(`提醒：${E2E_DIR}/${f} 對不到驗收頁任何一個地方：照那一列的名字改名，或刪掉`));
Object.keys(E2E_REC).filter(k => !e2eByName(k)).forEach(k => LATE_NOTES.push(`提醒：驗收紀錄.json 的 e2e 裡的 ${k} 已經不是驗收頁的一個地方，可以刪掉那一筆`));
