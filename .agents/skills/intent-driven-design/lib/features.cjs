'use strict';
// ── 功能（feature）：人的主要抽象層。一句話：誰、做什麼、為了什麼。AI 把它落成資料、頁面、規則 ──
const roleName = id => id === 'system' ? '系統' : ((byId(J.roles, id) || {}).name || id);
// 誰定的、去問誰：角色 id，或 pm＝產品經理（不是系統的使用者，不在 roles 裡）
const whoName = w => w === 'pm' ? '產品經理' : roleName(w);
// 拍板的人（roles 標 decides）：權限、數值、業務邏輯最後由他定
const DECIDER = J.roles.filter(r => r.decides);
const featureText = st => roleName(st.role) + st.text;
const featurePages = st => (st.pages || []).map(pageById).filter(Boolean);
// 後端有哪幾條功能的區段（# 系統架構・功能 <id>）
const BACK_FEATS = new Set(Object.entries(NOWS.files).filter(([f]) => f.startsWith(CODE.back + '/')).flatMap(([, t]) => regionsOf(t).regions.filter(r => r.kind === '功能').flatMap(r => r.ids)));
// 功能做到哪（2026-10-15 使用者定）：不是每條功能都有頁
//   有人按的功能看它的頁，取最差的那一頁：有一頁尚無頁面就是尚無頁面，否則有一頁只有頁面就是只有頁面。只用到互動元件的（例：側邊的 AI 助理面板）看那個元件
//   系統自己做的功能（role 是 system，或沒有頁）沒有人按，程式只會在後端：後端找不到它的區段就是尚無後端；它的頁只是看結果的地方，照樣要接好
const isSysFeature = st => st.role === 'system' || !featurePages(st).length;
const featureStage = st => { const all = featurePages(st), main = all.filter(p => p.kind !== 'widget'), ps = main.length ? main : all, ks = ps.map(pageStage);
  if (isSysFeature(st) && !BACK_FEATS.has(st.id)) return 'noback';
  const k = ks.includes('todo') ? 'todo' : ks.includes('ui') ? 'ui' : 'done';
  return k === 'done' && featureBtnGaps(st).length ? 'btn' : k; };
// 頁接好後端不等於功能做好：這條功能自己的按鈕要在畫面上、它打的端點要在，不然是「按鈕還沒做」（2026-10-21 走一遍：報價單詳細一接好，成交、沒成交全變待驗收）
const featureBtnGaps = st => { if (!API_ON) return []; const out = []; featurePages(st).forEach(p => (p.actions || []).forEach(a => { if (typeof a !== 'object' || a.feature !== st.id) return;
  if ((a.api || []).some(fn => !ENDPOINTS[fn])) out.push(`按鈕「${a.label}」（${p.name}）打的端點還沒有`); else if (APP && !labelOnScreen(p, a.label)) out.push(`畫面上還沒有按鈕「${a.label}」（${p.name}）`); })); return out; };
const featureBuilt = st => featureStage(st) === 'done';
// 卡在哪：滑過去看
const stuckPages = st => [...(isSysFeature(st) && !BACK_FEATS.has(st.id) ? ['後端找不到「系統架構・功能 ' + st.id + '」的區段'] : []), ...featurePages(st).filter(p => pageStage(p) !== 'done').map(p => `${p.name}：${STAGE[pageStage(p)]}`), ...(featureStage(st) === 'btn' ? featureBtnGaps(st) : [])].join('、');
// 功能沒有自己的狀態：它旁邊只寫 AI 要問你幾件（底下的項目各自有狀態）
// 要問你的＝AI 推論的業務邏輯裡，沒有你的話可依據的（unsure）；工程決定、數值另外算
const askQ = r => r.ans && r.state === 'ask' && r.unsure && !r.eng && !r.num && !r.defer;   // 人說過先不決定的不再問，不算要問人、不亮紅字（2026-10-22 稽核）
const featureOf = x => x && x.feature ? byId(J.features, x.feature) : null;
// 顯示的順序：先照模組、資料照輕重；同一種資料裡完全照 json 的順序（就是人確認功能清單的順序，投影片、對話都用同一組編號），不照角色、也不分建立和動作（2026-10-21 使用者定：網頁照投影片；系統自己做的功能沒有按鈕，分建立和動作會把它排錯）；編號照這個順序，給人指著講用
// 功能屬於哪種資料：自己寫了 data 就照寫的；沒寫就看它用到的第一個列表頁或詳細頁管哪種資料
// 功能屬於哪種資料（跟檢查同一個規則）；歸不到的檢查已經擋下，這裡只為了只讀的指令照樣印得出來才退到第一種資料
const featureData = st => dataById(st.data) || (() => { const ps = featurePages(st), p = ps.find(x => x.kind !== 'widget') || ps[0]; return (p && dataById(p.data)) || J.data[0]; })();
// 功能的順序（也是編號）：照系統總覽，資料照輕重排；同一種資料裡照 json 寫的順序。isActFeature 只拿來分種類（建立 vs 動作），不排序
// 有建立鈕的（turns 沒有 from）就是建立那條，它順便轉的狀態不算
const ST = J.features.map((st, i) => ({ st, i })).sort((a, b) => (DATA_ORDER.indexOf(featureData(a.st)) - DATA_ORDER.indexOf(featureData(b.st))) || (a.i - b.i)).map(x => x.st);
ST.forEach((st, i) => { st.n = i + 1; });
// 動作：功能落在頁上的按鈕（會改已存資料的：儲存、刪除、成交、匯出…）。按鈕沒寫 feature 的，算在用到那一頁的每條功能（跟 scopeOf 同一個規則）
// 其中帶 turns 或 makes 的，是資料生命週期上的一步，也是一項推論（種類「動作」）（2026-10-23 使用者定：功能展開成資料、頁面、動作、權限）
const ownActs = st => featurePages(st).flatMap(p => (p.actions || []).filter(a => typeof a === 'object' && (!a.feature || a.feature === st.id)).map(a => ({ p, a })));
// 每條功能是頁上的一顆按鈕；系統自己做的、看報表的（「查看」）沒有按鈕
const needsAct = st => !isSysFeature(st) && st.name !== '查看';
const NO_ACT = ST.filter(st => needsAct(st) && !ownActs(st).length);
if (NO_ACT.length) LATE_NOTES.push(`提醒：${NO_ACT.length} 條功能還沒有動作（每條功能是頁上的一顆按鈕：在它的頁寫 actions、標 feature；只是看的，功能名寫「查看」）：${NO_ACT.map(st => `功能 ${st.n}〈${st.name ? `${featureData(st).name}：${st.name}` : featureText(st)}〉`).join('、')}`);
// ── 切功能的檢查（2026-10-23 使用者定：照 Larman 的 EBP、Cockburn 的使用者目標層級——一個角色、一次做完、一個結果；職位/系統分析師.md「功能」）。都是提醒，不擋出頁 ──
const fnName_ = st => `功能 ${st.n}〈${st.name ? `${featureData(st).name}：${st.name}` : featureText(st)}〉`;
const CRUD_VERB = new Set(['新增', '修改', '刪除']), DOC_VERB = /匯出|列印|下載 ?PDF/;
// 產生文件的按鈕：去掉匯出、列印剩下的是哪一份文件（「匯出銷貨單」→ 銷貨單；只寫「匯出」「列印」的是這種資料自己那一份）
const docOf = l => DOC_VERB.test(l) && !/清除|重設|取消|撤銷/.test(l) ? l.replace(/匯出|列印|下載|PDF|Excel|\s/g, '') : null;
// 工作台頁：一頁上的按鈕屬於三種以上資料的功能（批次任務頁、訂單詳細），按鈕長在這裡不算掛錯資料
const HOST_PAGE = new Set(J.pages.filter(p => new Set((p.actions || []).filter(a => typeof a === 'object' && a.feature).map(a => byId(J.features, a.feature)).filter(Boolean).map(st => featureData(st).id)).size >= 3).map(p => p.id));
// 一條功能裡帶 turns 的按鈕照「是不是同一個動作」分組：互為撤銷（轉換剛好相反）、同一個決定的幾種結果（同一種資料從同一個狀態出發）、同一個轉換、同一個名字，算同一組
const turnGroups = st => { const xs = ownActs(st).map(({ p, a }) => ({ a, ts: (a.turns || []).filter(t => t.from).map(t => ({ d: t.data || p.data, f: t.from, t: t.to })) })).filter(x => x.ts.length);
  const g = xs.map((_, i) => i), root = i => g[i] === i ? i : (g[i] = root(g[i])), join = (i, j) => { g[root(i)] = root(j); };
  const same = (x, y) => x.a.label === y.a.label || x.ts.some(u => y.ts.some(v => u.d === v.d && (u.f === v.f || (u.f === v.t && u.t === v.f) || (u.f === v.f && u.t === v.t))));
  xs.forEach((x, i) => xs.forEach((y, j) => { if (i < j && same(x, y)) join(i, j); }));
  const out = {}; xs.forEach((x, i) => { (out[root(i)] = out[root(i)] || []).push(x.a.label); }); return Object.values(out).map(ls => [...new Set(ls)]); };
const CUT = { many: [], dup: [], where: [], view: [], same: [], helper: [] };
ST.forEach(st => { if (isSysFeature(st)) return; const gs = turnGroups(st), parts = String(st.name || '').split('、').map(x => x.trim()).filter(Boolean), other = [...new Map(parts.filter(x => !CRUD_VERB.has(x)).map(x => [DOC_VERB.test(x) && !docOf(x) ? '文件' : x, x])).values()];
  const docs = [...new Set(ownActs(st).map(({ a }) => docOf(a.label || '')).filter(x => x !== null).map(x => x || featureData(st).name))];
  // 一條塞了幾個動作：帶 turns 的按鈕分成兩組以上；或名字串了兩個不是增刪改的動詞，卻沒有一組撤銷、決定把它們綁在一起
  if (gs.length > 1) CUT.many.push(`${fnName_(st)}（${gs.map(l => l.map(x => `「${x}」`).join('')).join('、')}）`);
  else if (other.length > 1 && gs.length !== 1) CUT.many.push(`${fnName_(st)}（名字串了${other.map(x => `「${x}」`).join('')}）`);
  // 產出好幾份不同的文件：一份產出一條（列印、匯出同一份是兩種管道，算一條）；增刪改那條帶了產生文件的按鈕：存一張單和產一份文件是兩件事
  if (docs.length > 1) CUT.many.push(`${fnName_(st)}（產出${docs.map(x => `〈${x}〉`).join('')}好幾份文件）`);
  else if (docs.length && parts.length && parts.every(x => CRUD_VERB.has(x))) CUT.many.push(`${fnName_(st)}（增刪改帶了產生文件的按鈕${ownActs(st).filter(({ a }) => docOf(a.label || '') !== null).map(({ a }) => `「${a.label}」`).join('')}）`);
  // 查看只是看，不帶會改資料的按鈕
  if (st.name === '查看' && ownActs(st).length) CUT.view.push(`${fnName_(st)}（${ownActs(st).map(({ a }) => `「${a.label}」`).join('')}）`);
  // 掛在哪種資料：結果那一種。帳戶的明細不掛功能（掛到帳戶）；帶 turns 的按鈕沒有一顆轉到功能自己的資料；單純的按鈕長在不相干的資料的頁上
  const d = featureData(st), fam = new Set([d.id, ...(parentOf(d) ? [parentOf(d).id] : []), ...J.data.filter(x => parentOf(x) === d).map(x => x.id)]);
  if (ACCT_OF[d.id]) CUT.where.push(`${fnName_(st)}掛在明細上，結果是${dataById(ACCT_OF[d.id]).name}的餘額變了：掛到${dataById(ACCT_OF[d.id]).name}`);
  else { const tds = [...new Set(ownActs(st).flatMap(({ p, a }) => (a.turns || []).map(t => t.data || p.data)))], ext = [...new Set(ownActs(st).filter(({ a }) => !(a.turns || []).length && !(a.makes || []).length && a.opens == null).map(({ p }) => p).filter(p => p.data && !fam.has(p.data) && !HOST_PAGE.has(p.id)).map(p => p.data))];
    const home = ownActs(st).some(({ p, a }) => fam.has(p.data) || (a.makes || []).some(x => fam.has(x)));
    if (tds.length && !tds.some(x => fam.has(x)) && !home) CUT.where.push(`${fnName_(st)}的按鈕轉的是${tds.map(x => (dataById(x) || {}).name || x).join('、')}，不是${d.name}：掛到結果那種資料`);
    else if (ext.length) CUT.where.push(`${fnName_(st)}的按鈕長在${ext.map(x => (dataById(x) || {}).name || x).join('、')}的頁上：一種資料的事一條，掛到那種資料`); } });
// 同名的功能：同一種資料上兩條同名，多半是同一件事分給兩個角色，誰能按是權限
const byKey = {}; ST.filter(st => st.name).forEach(st => { const k = `${featureData(st).id}|${st.name}`; (byKey[k] = byKey[k] || []).push(st); });
Object.values(byKey).filter(xs => xs.length > 1).forEach(xs => CUT.dup.push(`${xs.map(st => `功能 ${st.n}`).join('、')}都叫〈${featureData(xs[0]).name}：${xs[0].name}〉`));
// 一模一樣的幾條：同一種資料、同一組頁，按鈕一樣（都沒有也算）或重複兩顆以上，多半是同一件事的種類不同（業務邏輯）
const sig = st => (st.pages || []).slice().sort().join(','), labs = st => ownActs(st).map(({ a }) => a.label);
const seen = new Set(); ST.filter(st => !isSysFeature(st) && st.name !== '查看').forEach((st, i, all) => { if (seen.has(st)) return;
  const twins = all.filter(o => o !== st && !seen.has(o) && featureData(o) === featureData(st) && byKey[`${featureData(st).id}|${st.name}`].indexOf(o) < 0 && ((sig(o) === sig(st) && labs(o).join() === labs(st).join()) || labs(o).filter(l => labs(st).includes(l)).length >= 2));
  if (twins.length) { [st, ...twins].forEach(x => seen.add(x)); CUT.same.push([st, ...twins].map(fnName_).join('、')); } });
// 不存資料的按鈕（試算、預覽）不是動作
J.pages.forEach(p => (p.actions || []).forEach(a => { if (typeof a === 'object' && /試算|預覽/.test(a.label || '') && !(a.turns || []).length && !(a.makes || []).length) CUT.helper.push(`〈${p.name}〉「${a.label}」`); }));
[['many', '一條功能塞了幾個動作（一條功能一個結果；撤銷、同一個決定的幾種結果、一張和整批不算）'], ['dup', '同名的功能（同一件事併成一條，誰能按寫在權限；真的不同就把差別寫進名字）'], ['same', '這幾條多半是同一件事（同一組頁、同樣的按鈕；種類不同寫成業務邏輯，誰能按寫在權限）'], ['where', '功能沒掛在它的結果那種資料上'], ['view', '「查看」帶了會改資料的按鈕（查看只是看；那顆按鈕是別的功能的）'], ['helper', '不存資料的按鈕不寫進 actions']]
  .forEach(([k, t]) => { if (CUT[k].length) LATE_NOTES.push(`提醒：${t}：${CUT[k].join('；')}（見 職位/系統分析師.md「功能」）`); });
// 對話框沒有自己的看得到：誰能打開，看打開它的頁和按鈕。對話框寫的 roles 只當裡面按鈕預設誰能按；比打開它的頁多出來的角色打不開，用不到
J.pages.filter(w => w.kind === 'widget' && (w.roles || []).length).forEach(w => { const hosts = (w.used_by || []).map(pageById).filter(Boolean); if (!hosts.length) return;
  const can = new Set(hosts.flatMap(h => h.roles || dataRoles(dataById(h.data)))), extra = w.roles.filter(r => !can.has(r));
  if (extra.length) LATE_NOTES.push(`提醒：對話框〈${w.name}〉的 roles 多了${extra.map(roleName).join('、')}：打開它的${hosts.map(h => `〈${h.name}〉`).join('、')}他們看不到，打不開；拿掉，或改那一頁的 roles`); });
const stOf = q => { q = String(q).trim(); return byId(J.features, q) || ST.find(st => String(st.n) === q.replace(/^功能\s*/, '')) || null; };
