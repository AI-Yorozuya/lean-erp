'use strict';
// ── 驗收：一條功能只有驗收、待驗收；人決定這一版先不給人用的，寫先不上（hold）──
//   已驗收＝驗收紀錄裡有它，而且它用到的東西跟驗收那時一樣；驗收之後有改，就變回待驗收（驗收頁籤寫改了什麼）。
//   頁還沒接好後端的功能（尚無頁面、只有頁面）不算待驗收、不能記成已驗收，要上線就標先不上；功能顯示它卡在哪一種
const CASES = J.cases || [];
// 規則要不要同名測試：業務邏輯、權限一定要；工程做法能測的寫測試，只有案例的某一步驗它也算（2026-10-22 稽核：--pass 跟文件對不上）
const caseVerified = id => CASES.some(c => (c.steps || []).some(s => (s.verifies || []).includes(id)));
const needsTest = p => ruleKind(p) !== '作業規範' && !(ruleKind(p) === '工程做法' && caseVerified(p.id));   // 作業規範是人照著做的，系統不管，沒有同名測試
// 每件意圖想要的結果：標了 intent 的那幾則案例從頭走到想要的結果（2026-10-22：想要的結果是系統存在的理由，每件都要有一則端到端的驗收）
const OUTPUT_CASES = ((J.system || {}).intents || []).map((x, i) => ({ x, n: i + 1, cs: CASES.filter(c => c.intent === i + 1) }));
// 案例編號（使用者 2026-10-13 定）：每則案例 t1、t2…；預期結果一改就加一，人看得出案例換了一版
const revOf = c => c.rev || 1, tOf = c => 't' + revOf(c);
const casesOf = st => CASES.filter(c => c.feature === st.id);
const today = () => new Date().toLocaleDateString('sv-SE');
const CHK = { ok: '已驗收', no: '待驗收', hold: '先不上', ui: STAGE.ui, btn: STAGE.btn, todo: STAGE.todo, noback: STAGE.noback };
// 案例改了也算：人上次走的是舊劇本。多了一則、或預期結果改了，就要再走
const caseDiff = (st, rec) => !rec || !rec.cases ? [] : [...casesOf(st).flatMap(c => { const old = rec.cases[c.id], now = caseSig(c); const tr = `（t${(rec.revs || {})[c.id] || 1} → ${tOf(c)}）`; if (!old) return [{ c, s: `多了驗收案例〈${c.title}〉` }];
  if (rec.head && rec.head[c.id] !== undefined && rec.head[c.id] !== caseHead(c)) return [{ c, s: `驗收案例〈${c.title}〉的先準備或去哪一頁改了` }];
  if (!Array.isArray(old) || old.length !== now.length) return [{ c, s: `驗收案例〈${c.title}〉${Array.isArray(old) && now.length < old.length ? '少了' : '多了'}一步${tr}` }];
  const full = rec.full && rec.full[c.id], nowF = caseFull(c);
  return now.map((sig, i) => sig !== old[i] ? { c, i, s: `驗收案例〈${c.title}〉第 ${i + 1} 步的應該看到改了${tr}` } : full && full[i] !== nowF[i] ? { c, i, s: `驗收案例〈${c.title}〉第 ${i + 1} 步的做什麼或驗什麼改了` } : null).filter(Boolean); }),
  ...Object.keys(rec.cases).filter(id => !casesOf(st).some(c => c.id === id)).map(id => ({ c: null, s: `少了驗收案例 ${id}` }))];
const chkOf = st => { if (st._chk) return st._chk; const rec = REC[st.id], built = featureBuilt(st), since = rec ? [...diffParts(rec.parts, NOWP.S[st.id]), ...caseDiff(st, rec).map(x => x.s)] : [];
  const k = built && rec && !since.length ? 'ok' : 'no';
  return (st._chk = { k, show: st.hold ? 'hold' : built ? k : featureStage(st), built, date: rec ? rec.date : null, since: k === 'no' ? since : [] }); };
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
