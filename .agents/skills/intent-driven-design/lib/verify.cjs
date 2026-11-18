'use strict';
// ── 功能做到哪：一條功能只看程式做到哪（尚無頁面、只有頁面、按鈕還沒做、尚無後端、接好後端）；人決定這一版先不給人用的，寫先不上（hold）──
//   驗收不在功能上標：驗收看驗收頁那幾支 E2E，人看每支跑一次（lib/e2e.cjs、驗收與上線.md）。
//   舊專案用 --pass 記在 驗收紀錄.json 的功能紀錄還讀得到（--pass 自己比案例有沒有被改到「過了」），不再顯示成已驗收、待驗收，關卡也不看
const CASES = J.cases || [];
// 規則要不要同名測試：業務邏輯、權限、工程做法每條一個（系統架構 v3 第十二節：AI 的後端測試照寫照跑）。
//   以前工程做法只要案例有一步驗它就不要求測試，那時人會照案例走；驗收改看 E2E 之後沒有人走案例，這個例外拿掉（2026-11-18）
const needsTest = p => ruleKind(p) !== '作業規範';   // 作業規範是人照著做的，系統不管，沒有同名測試
// 每件意圖想要的結果：標了 intent 的那幾則案例從頭走到想要的結果（2026-10-22：想要的結果是系統存在的理由，每件都要有一則從頭走到想要的結果的例子，給功能對話框、知識庫用；驗收看 e2e_intent_<第幾件>）
const OUTPUT_CASES = ((J.system || {}).intents || []).map((x, i) => ({ x, n: i + 1, cs: CASES.filter(c => c.intent === i + 1) }));
// 案例編號（使用者 2026-10-13 定）：每則案例 t1、t2…；預期結果一改就加一，人看得出案例換了一版
const revOf = c => c.rev || 1, tOf = c => 't' + revOf(c);
const casesOf = st => CASES.filter(c => c.feature === st.id);
const today = () => new Date().toLocaleDateString('sv-SE');
const CHK = { done: STAGE.done, hold: '先不上', ui: STAGE.ui, btn: STAGE.btn, todo: STAGE.todo, noback: STAGE.noback };
const chkOf = st => { if (st._chk) return st._chk; const built = featureBuilt(st);
  return (st._chk = { show: st.hold ? 'hold' : built ? 'done' : featureStage(st), built }); };
// 上線之後改了什麼：跟上一版 tag 那時候比；還沒上線過，全部都是新功能
const sinceLive = st => !BASEP ? ['新功能'] : diffParts(BASEP.S[st.id], NOWP.S[st.id]);
// 案例的預期結果是人決定過的事：要改它，系統架構裡它驗的那幾條（功能、規則、按鈕）一定要先有改動。
//   不然就是把壞掉的東西改案例改到「過了」。--pass 時記下每則案例的預期結果，下次 --pass 拿來比
const seeSig = s => hsh(String(s || '').replace(/[\s，,。.、；;：:（）()「」〈〉]/g, ''));
const caseSig = c => (c.steps || []).map(s => seeSig(s.see));
// 整則案例的指紋（2026-10-21：只比應該看到，換掉做什麼、先準備、驗什麼都看不出來）
const caseHead = c => hsh(seeSig(c.given) + '|' + (c.page || ''));
const caseFull = c => (c.steps || []).map(s => hsh(seeSig(s.do) + '|' + seeSig(s.see) + '|' + (s.verifies || []).slice().sort().join(',')));
// 每一項（規則、按鈕、欄位；沒寫驗什麼的步驟算這條功能本身）由哪幾步的應該看到在驗：跟位置、案例 id 無關。--pass 記下來，下次比
const targetsOf = st => { const t = {}; casesOf(st).forEach(c => (c.steps || []).forEach(s => ((s.verifies || []).length ? s.verifies : [st.id]).forEach(id => { (t[id] = t[id] || []).push(seeSig(s.see)); }))); Object.values(t).forEach(a => a.sort()); return t; };
// 驗功能本身的步驟：只看功能那句話和它自己的頁，不看整條功能用到的全部（2026-10-22 稽核：同資料任一欄位改一個字就放行）
const SELF_PART = /^(功能|頁)(:|$)/;
// 人決定過的（src、dec）只有人開口才變：改了它卻沒有比上次驗收更新的決定（decided.date），不算「系統架構改了」
const decidedSince = (x, since) => { if (!x || (x.mark && !['src', 'dec'].includes(x.mark))) return true; const d = x.decided && x.decided.date; return !!(d && since && String(d) >= String(since)); };
const mapChanged = (old, now, st, id, since) => { if (byId(J.principles, id) && !decidedSince(byId(J.principles, id), since)) return false;
  const keys = id === st.id ? Object.keys({ ...old, ...now }).filter(k => SELF_PART.test(k)) : byId(J.principles, id) ? ['規則:' + id] : /^\w+\.\w+$/.test(id) ? ['欄位:' + id]
    : (() => { const pg = J.pages.find(p => (p.actions || []).some(a => typeof a === 'object' && a.id === id)); return pg ? ['頁:' + pg.id] : []; })();
  return keys.some(k => (old[k] || [])[0] !== (now[k] || [])[0]); };
// 驗某一項的那幾步，應該看到改了、少了、整則刪了，那一項在系統架構裡卻沒變：擋。插一步、換案例 id、照新規則改案例都不擋
const bentSteps = (st, rec) => { if (!rec || !rec.targets) return []; const now = targetsOf(st), P0 = rec.parts || {}, P1 = NOWP.S[st.id] || {};
  const changed = new Set([...new Set([...Object.keys(rec.targets), ...Object.keys(now)])].filter(id => mapChanged(P0, P1, st, id, rec.date)));
  const owners = {}; Object.entries(rec.targets).forEach(([id, sigs]) => sigs.forEach(x => (owners[x] = owners[x] || new Set()).add(id)));
  const minus = (a, b) => { const left = [...b]; return a.filter(x => { const i = left.indexOf(x); if (i >= 0) { left.splice(i, 1); return false; } return true; }); };
  return Object.entries(rec.targets).filter(([id]) => !changed.has(id)).filter(([id, old]) => minus(old, now[id] || []).some(x => ![...(owners[x] || [])].some(o => changed.has(o)))).map(([id]) => ({ id })); };
// 案例的預期結果跟上次驗收時不一樣（多一步、少一步、應該看到改了），編號就要比那時大；沒加就不出頁
{ const bad = []; CASES.forEach(c => { const st = byId(J.features, c.feature), rec = st && REC[st.id]; if (!rec || !rec.cases || !rec.cases[c.id]) return;
    const old = rec.cases[c.id], now = caseSig(c), was = (rec.revs || {})[c.id] || 1; if (c.rev !== undefined && !(Number.isInteger(c.rev) && c.rev >= 1)) return bad.push(`案例 ${c.id} 的 rev 要是 1 以上的整數`);
    if (JSON.stringify(old) !== JSON.stringify(now) && revOf(c) <= was) bad.push(`案例〈${c.title}〉（${c.id}）的預期結果跟 t${was} 驗收時不一樣，rev 要改成 ${was + 1}`); });
  if (bad.length) dataProblems(bad); }
