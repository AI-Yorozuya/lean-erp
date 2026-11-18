'use strict';
// ── 功能（feature）：人的主要抽象層。一句話：誰、做什麼、為了什麼。AI 把它落成資料、頁面、規則 ──
const roleName = id => id === 'system' ? '系統' : ((byId(J.roles, id) || {}).name || id);
// 誰定的、去問誰：角色 id，或 pm＝產品經理（不是系統的使用者，不在 roles 裡）
const whoName = w => w === 'pm' ? '產品經理' : roleName(w);
// 最後決定的人（roles 標 decides）：權限、數值、業務邏輯最後由他定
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
// 頁接好後端不等於功能做好：這條功能自己的按鈕要在畫面上、它打的端點要在，不然是「按鈕還沒做」（2026-10-21 走一遍：報價單詳細一接好，成交、沒成交全算做好了）
const featureBtnGaps = st => { if (!API_ON) return []; const out = []; featurePages(st).forEach(p => (p.actions || []).forEach(a => { if (typeof a !== 'object' || a.feature !== st.id) return;
  if ((a.api || []).some(fn => !epOf(fn))) out.push(`按鈕「${a.label}」（${p.name}）打的端點還沒有`); else if (APP && !labelOnScreen(p, a.label)) out.push(`畫面上還沒有按鈕「${a.label}」（${p.name}）`); })); return out; };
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
// 資料的哪一種（variant，2026-10-24 使用者：訂單裡門片跟其他品項要拆夠好）：一種資料底下的種類各有自己的編輯框和算法（品項的鋁料零件、Q料、玻璃、服務），一種一條功能；
//   variant 寫那種資料某個選項欄位的選項 id，表上的資料欄寫成「品項・鋁料/零件」，才分得出四條「新增、查看、修改、刪除」
const variantOf = st => { if (!st.variant) return null; for (const f of featureData(st).fields || []) { const o = (Array.isArray(f && f.options) ? f.options : []).find(o => o && o.id === st.variant); if (o) return o.text || o.id; } return null; };
const fdName = st => featureData(st).name + (variantOf(st) ? `・${variantOf(st)}` : '');
// 功能的順序：照系統總覽，資料照輕重排；同一種資料裡照 json 寫的順序（編號是配的，見底下）。isActFeature 只拿來分種類（建立 vs 動作），不排序
// 有建立鈕的（turns 沒有 from）就是建立那條，它順便轉的狀態不算
const ST = J.features.map((st, i) => ({ st, i })).sort((a, b) => (DATA_ORDER.indexOf(featureData(a.st)) - DATA_ORDER.indexOf(featureData(b.st))) || (a.i - b.i)).map(x => x.st);
// ── 編號（2026-10-25 使用者：要配號）：功能、資料、頁、模組、詞各自一組，存在 json 的 no（詞存在 term_no），配了就不變，刪掉的不回收（no_used 記每一組用過最大的號）。
//   還沒有號碼的照現在的順序配下一號，所以第一次配號跟以前照順序算的編號一樣；新配的出頁時寫回 json（web/write.cjs），只加號碼、其他一字不動
const NO_KIND = { features: '功能', data: '資料', pages: '頁', modules: '模組', terms: '詞' };
const NO_USED = J.no_used && typeof J.no_used === 'object' ? { ...J.no_used } : {}, NEW_NO = { features: new Map(), data: new Map(), pages: new Map(), modules: new Map(), terms: new Map() };
const noCheck = (kind, pairs) => { const seen = new Map(); pairs.forEach(([key, no]) => { if (no == null) return;
  if (!Number.isInteger(no) || no < 1) { console.error(`${NO_KIND[kind]}「${key}」的編號 ${JSON.stringify(no)} 要是正整數`); process.exit(1); }
  if (seen.has(no)) { console.error(`${NO_KIND[kind]}編號重複：「${seen.get(no)}」和「${key}」都是 ${no}。配了號就不改：重複的那個拿掉號碼，出頁時配下一號`); process.exit(1); } seen.set(no, key); }); };
const giveNo = (kind, xs) => { noCheck(kind, xs.map(x => [x.id, x.no])); let next = Math.max(NO_USED[kind] || 0, 0, ...xs.map(x => x.no || 0));
  xs.forEach(x => { if (x.no == null) { x.no = ++next; NEW_NO[kind].set(x.id, x.no); } }); NO_USED[kind] = next; };
giveNo('features', ST); giveNo('data', [...MAIN, ...DATA_ORDER.filter(d => !MAIN.includes(d)), ...J.data.filter(d => !DATA_ORDER.includes(d))]); giveNo('modules', MODS);   // 資料頁表上的（不是從屬的）先配，表上是連號
{ const ps = [...DATA_ORDER, null].flatMap(d => J.pages.filter(p => (dataById(p.data) || null) === d)); giveNo('pages', [...ps, ...J.pages.filter(p => !ps.includes(p))]); }
ST.forEach(st => { st.n = st.no; });
// 動作：功能落在頁上的按鈕（會改已存資料的：儲存、刪除、成交、匯出…）。按鈕沒寫 feature 的，算在用到那一頁的每條功能（跟 scopeOf 同一個規則）
// 其中帶 turns 或 makes 的，是資料生命週期上的一步，也是一項推論（種類「動作」）（2026-10-23 使用者定：功能展開成資料、頁面、動作、權限）
const ownActs = st => featurePages(st).flatMap(p => (p.actions || []).filter(a => typeof a === 'object' && (!a.feature || a.feature === st.id)).map(a => ({ p, a })));
// 每條功能是頁上的一顆按鈕；系統自己做的、只是看的（列表的「查詢」、報表的「查看」）沒有按鈕
const isLook = st => /^(查看|查詢)$/.test(String(st.name || '').trim());
const needsAct = st => !isSysFeature(st) && !isLook(st);
const NO_ACT = ST.filter(st => needsAct(st) && !ownActs(st).length);
if (NO_ACT.length) LATE_NOTES.push(`提醒：${NO_ACT.length} 條功能還沒有動作（每條功能是頁上的一顆按鈕：在它的頁寫 actions、標 feature；只是看的，功能名寫「查看」）：${NO_ACT.map(st => `功能 ${st.n}〈${st.name ? `${fdName(st)}：${st.name}` : featureText(st)}〉`).join('、')}`);
// ── 切功能的檢查（2026-10-23 使用者定：照 Larman 的 EBP、Cockburn 的使用者目標層級——一個角色、一次做完、一個結果；職位/系統分析師.md「功能」）。都是提醒，不擋出頁 ──
const fnName_ = st => `功能 ${st.n}〈${st.name ? `${fdName(st)}：${st.name}` : featureText(st)}〉`;
const CRUD_VERB = new Set(['新增', '查看', '修改', '刪除']), DOC_VERB = /匯出|列印|下載|分享|產圖|截圖/;
// 產生文件的按鈕：去掉匯出、列印剩下的是哪一份文件（「匯出銷貨單」→ 銷貨單；只寫「匯出」「列印」的是這種資料自己那一份）
const docOf = l => DOC_VERB.test(l) && !/清除|重設|取消|撤銷/.test(l) ? l.replace(/匯出|列印|下載|分享|產圖|截圖|PDF|Excel|\s/g, '') : null;
// 工作台頁：一頁上的按鈕屬於三種以上資料的功能（批次任務頁、訂單詳細），按鈕長在這裡不算掛錯資料
const HOST_PAGE = new Set(J.pages.filter(p => new Set((p.actions || []).filter(a => typeof a === 'object' && a.feature).map(a => byId(J.features, a.feature)).filter(Boolean).map(st => featureData(st).id)).size >= 3).map(p => p.id));
// 一條功能裡帶 turns 的按鈕照「是不是同一個動作」分組：互為撤銷（轉換剛好相反）、同一個決定的幾種結果（同一種資料從同一個狀態出發）、同一個轉換、同一個名字，算同一組
const turnGroups = st => { const xs = ownActs(st).map(({ p, a }) => ({ a, ts: (a.turns || []).filter(t => t.from).map(t => ({ d: t.data || p.data, f: t.from, t: t.to })) })).filter(x => x.ts.length);
  const g = xs.map((_, i) => i), root = i => g[i] === i ? i : (g[i] = root(g[i])), join = (i, j) => { g[root(i)] = root(j); };
  const same = (x, y) => x.a.label === y.a.label || x.ts.some(u => y.ts.some(v => u.d === v.d && (u.f === v.f || (u.f === v.t && u.t === v.f) || (u.f === v.f && u.t === v.t))));
  xs.forEach((x, i) => xs.forEach((y, j) => { if (i < j && same(x, y)) join(i, j); }));
  const out = {}; xs.forEach((x, i) => { (out[root(i)] = out[root(i)] || []).push(x.a.label); }); return Object.values(out).map(ls => [...new Set(ls)]); };
const CUT = { role: [], many: [], name: [], dup: [], same: [], twin: [], where: [], create: [], drop: [], bg: [], view: [], helper: [], calc: [] };
// 按鈕誰能按：自己寫的 roles，沒寫就是那一頁的，再沒寫就是那種資料的（跟 scan-perms 同一個規則）；管理員是系統帳號，不算
const actRoles = (p, a) => (a.roles || p.roles || dataRoles(dataById(p.data) || {})).filter(r => r !== 'admin');
// 建立的鈕（turns 沒有 from）和儲存、刪除這類增刪改的鈕；它們順便轉的狀態（改了就回到草稿）不算動作
// 一顆按鈕做的事：轉哪些狀態、記哪些資料（判兩顆按鈕是不是同一個動作）
const actKeys = (p, a) => [...(a.turns || []).map(t => `${t.data || p.data}|${t.from || ''}>${t.to}`), ...(a.makes || []).map(m => '#' + m)];   // 有一個轉換或記的資料一樣，就是同一個動作
const isCrudAct = a => (a.turns || []).some(t => !t.from) || /^(新增|建立|儲存|確認|更新|刪除|修改|編輯|取消)/.test(a.label || '');
// 同一種資料從同一個狀態到同一個狀態，哪幾條功能的按鈕在做（只算功能自己那種資料的轉換）
const TURN_BY = {}; ST.forEach(st => { const d = featureData(st); ownActs(st).forEach(({ p, a }) => (a.turns || []).filter(t => t.from && (t.data || p.data) === d.id).forEach(t => { const k = `${d.id}|${t.from}|${t.to}`; (TURN_BY[k] = TURN_BY[k] || new Set()).add(st); })); });
// 同一種資料上兩條功能同名：先算，底下幾個檢查要避開已經報過的
const fdKey = st => `${featureData(st).id}|${st.variant || ''}|${st.name}`;   // 種類不同（variant）的同名不算同名
const byKey = {}; ST.filter(st => st.name).forEach(st => { const k = fdKey(st); (byKey[k] = byKey[k] || []).push(st); });
ST.forEach(st => { if (isSysFeature(st)) return; const gs = turnGroups(st), parts = String(st.name || '').split('、').map(x => x.trim()).filter(Boolean), isCrud = parts.length > 0 && parts.every(x => CRUD_VERB.has(x)), other = [...new Map(parts.filter(x => !CRUD_VERB.has(x)).map(x => [DOC_VERB.test(x) && !docOf(x) ? '文件' : x, x])).values()];
  const docs = [...new Set(ownActs(st).map(({ a }) => docOf(a.label || '')).filter(x => x !== null).map(x => x || featureData(st).name))];
  // 一個角色：功能的 role 是做這件事的人；一顆按鈕他按不到，就是別的角色在做，是另一條功能（送出是業務的，審核是財務的）。增刪改那條的新增、刪除鈕給別的角色按（營運在後台建聯賽）是權限，不另起
  if (st.role !== 'system') { const notMine = ownActs(st).filter(({ p, a }) => { const rs = actRoles(p, a); if (!rs.length || rs.includes(st.role) || (isCrud && isCrudAct(a))) return false;
      const k = actKeys(p, a); return !(k.length && ownActs(st).some(o => o.a !== a && actRoles(o.p, o.a).includes(st.role) && actKeys(o.p, o.a).some(x => k.includes(x)))); });   // 同一個動作在另一頁給另一種人按（工務在站上掃、業助在產線管理點）：是權限，不是另一條
    if (notMine.length) CUT.role.push(`${fnName_(st)}是${roleName(st.role)}做的，${notMine.map(({ p, a }) => `〈${p.name}〉「${a.label}」是${actRoles(p, a).map(roleName).join('、')}在按`).join('、')}`); }
  // 一個結果：帶 turns 的按鈕分成兩組以上，是幾個動作塞在一條；名字串了兩個不是增刪改的動詞，按鈕卻只有一組（撤銷、決定），是名字沒照一條一個動詞
  if (gs.length > 1) CUT.many.push(`${fnName_(st)}（${gs.map(l => l.map(x => `「${x}」`).join('')).join('、')}）`);
  else if (other.length > 1 && gs.length !== 1) CUT.many.push(`${fnName_(st)}（名字串了${other.map(x => `「${x}」`).join('')}）`);
  else if (other.length > 1) CUT.name.push(`${fnName_(st)}（名字串了${other.map(x => `「${x}」`).join('')}）`);
  // 增刪改那條帶了產生文件、改狀態、記別的資料的按鈕：存一張單和做一個動作是兩件事（一條功能印幾份文件不管：同一個人同一個時間點印的一套是一條，產生器看不出時間點）
  if (docs.length && isCrud) CUT.many.push(`${fnName_(st)}（增刪改帶了產生文件的按鈕${ownActs(st).filter(({ a }) => docOf(a.label || '') !== null).map(({ a }) => `「${a.label}」`).join('')}）`);
  else if (isCrud) { const acts = ownActs(st).filter(({ a }) => !isCrudAct(a) && ((a.turns || []).some(t => t.from) || (a.makes || []).length)); if (acts.length) CUT.many.push(`${fnName_(st)}（增刪改帶了動作的按鈕${acts.map(({ a }) => `「${a.label}」`).join('')}）`); }
  // 建立、開立、開單就是新增：同一種資料已經有增刪改那條，併進去、多一顆按鈕（跟智能助理講的、匯入的，都是另一個管道）
  if (/^(建立|開立|開單|新建)$|^匯入/.test(st.name || '')) { const crud = ST.find(o => o !== st && featureData(o) === featureData(st) && String(o.name || '').split('、').includes('新增')); if (crud) CUT.create.push(`${fnName_(st)}就是新增${/^匯入/.test(st.name) ? '的另一個管道' : ''}：併進${fnName_(crud)}，多一顆按鈕`); }
  // 查看只是看，不帶會改資料的按鈕
  if (isLook(st) && ownActs(st).length) CUT.view.push(`${fnName_(st)}（${ownActs(st).map(({ a }) => `「${a.label}」`).join('')}）`);
  // 掛在哪種資料：結果那一種。帳戶的明細不掛功能（掛到帳戶）；帶 turns 的按鈕沒有一顆轉到功能自己的資料（那種資料上已經有功能做同一個轉換，就是它的整批、另一個管道）；單純的按鈕長在不相干的資料的頁上
  const d = featureData(st), fam = new Set([d.id, ...(parentOf(d) ? [parentOf(d).id] : []), ...J.data.filter(x => parentOf(x) === d).map(x => x.id)]);
  if (ACCT_OF[d.id]) CUT.where.push(`${fnName_(st)}掛在明細上，結果是${dataById(ACCT_OF[d.id]).name}的餘額變了：掛到${dataById(ACCT_OF[d.id]).name}`);
  else { const tds = [...new Set(ownActs(st).flatMap(({ p, a }) => (a.turns || []).map(t => t.data || p.data)))], ext = [...new Set(ownActs(st).filter(({ a }) => !(a.turns || []).length && !(a.makes || []).length && a.opens == null).map(({ p }) => p).filter(p => p.data && !fam.has(p.data) && !HOST_PAGE.has(p.id)).map(p => p.data))];
    const home = ownActs(st).some(({ p, a }) => fam.has(p.data) || (a.makes || []).some(x => fam.has(x)));
    if (tds.length && !tds.some(x => fam.has(x)) && !home) { const already = [...new Set(ownActs(st).flatMap(({ p, a }) => (a.turns || []).filter(t => t.from).flatMap(t => [...(TURN_BY[`${t.data || p.data}|${t.from}|${t.to}`] || [])])).filter(o => o !== st))];
      CUT.where.push(`${fnName_(st)}的按鈕轉的是${tds.map(x => (dataById(x) || {}).name || x).join('、')}，不是${d.name}：${already.length ? `${already.map(fnName_).join('、')}已經在做同一個轉換，是它的整批、另一個管道，併進去` : '掛到結果那種資料'}`); }
    else if (ext.length && !isCrud) CUT.where.push(`${fnName_(st)}的按鈕長在${ext.map(x => (dataById(x) || {}).name || x).join('、')}的頁上：一種資料的事一條，掛到那種資料`); } });
// 同名的功能：同一種資料上兩條同名，多半是同一件事分給兩個角色，誰能按是權限；都叫查看的，是兩份報表，一份報表自己是一種資料
Object.values(byKey).filter(xs => xs.length > 1).forEach(xs => CUT.dup.push(`${xs.map(st => `功能 ${st.n}`).join('、')}都叫〈${fdName(xs[0])}：${xs[0].name}〉${xs[0].name === '查看' ? '（兩份報表：一份報表自己是一種資料，銷售分析：查看）' : xs[0].name === '查詢' ? '（一種資料一條查詢：好幾個列表頁、好幾種人在找，都掛在同一條，誰看得到哪幾筆是權限）' : ''}`));
// 同一個轉換兩條功能都在做：一張和整批、手動和匯入、在哪一頁按，都是同一條
Object.entries(TURN_BY).filter(([, s]) => s.size > 1).forEach(([k, s]) => { const xs = [...s]; if (new Set(xs.map(st => st.name)).size === 1) return;   // 同名的已經報過
  const [did, f, t] = k.split('|'); CUT.twin.push(`${xs.map(st => `功能 ${st.n}`).join('、')}都把${dataById(did).name}從${stateName(did, f)}轉到${stateName(did, t)}`); });
// 一模一樣的幾條：同一種資料、同一組頁，按鈕一樣（都沒有也算）或重複兩顆不是增刪改的按鈕，多半是同一件事的種類不同（業務邏輯）；系統自己做的也比（三支同步切幾條）
const sig = st => (st.pages || []).slice().sort().join(','), labs = st => ownActs(st).map(({ a }) => a.label), actLabs = st => ownActs(st).filter(({ a }) => !isCrudAct(a)).map(({ a }) => a.label);
const seen = new Set(); ST.filter(st => !isLook(st)).forEach((st, i, all) => { if (seen.has(st)) return;
  const twins = all.filter(o => o !== st && !seen.has(o) && featureData(o) === featureData(st) && (o.variant || '') === (st.variant || '') && (byKey[fdKey(st)] || []).indexOf(o) < 0 && ((sig(o) === sig(st) && labs(o).join() === labs(st).join()) || actLabs(o).filter(l => actLabs(st).includes(l)).length >= 2));
  if (twins.length) { [st, ...twins].forEach(x => seen.add(x)); CUT.same.push([st, ...twins].map(fnName_).join('、')); } });
// 狀態用下拉、拖拉改的：有第二個角色或系統接手的資料（狀態是接力的記號），好幾個狀態沒有一顆按鈕轉到它（只寫了 by），它的功能又沒有一顆帶 turns 的按鈕——改狀態是一個動作，每個階段一條功能、一顆按鈕；只有一個人在動的（待辦）是個人標記，不看
{ const turned = new Set(J.pages.flatMap(p => (p.actions || []).flatMap(a => typeof a === 'object' ? (a.turns || []).map(t => `${t.data || p.data}|${t.to}`) : []))); J.data.forEach(d => (d.auto || []).forEach(x => turned.add(`${d.id}|${x.to}`)));
  J.data.forEach(d => { const f = (d.fields || []).find(x => x && x.state && Array.isArray(x.options)); if (!f) return; const dropped = f.options.filter(o => !o.off && !turned.has(`${d.id}|${o.id}`)); if (dropped.length < 2) return;
    const fs = ST.filter(st => !isSysFeature(st) && !isLook(st) && featureData(st) === d && ownActs(st).length && !ownActs(st).some(({ a }) => (a.turns || []).some(t => t.from)));
    const parties = new Set([...ST.filter(st => featureData(st) === d).map(st => st.role), ...((d.auto || []).length ? ['system'] : [])]);
    if (fs.length && parties.size > 1) CUT.drop.push(`〈${d.name}〉的${dropped.map(o => `「${o.text}」`).join('')}沒有按鈕轉到它，${fs.map(fnName_).join('、')}的按鈕也沒有 turns`); }); }
// 背景跑的機制（批次任務、排程）不是功能：每個批次真正做的事是它自己那條功能的按鈕
const isBgData = d => /批次任務|背景任務|排程任務/.test((d && d.name) || '');   // 背景機制的資料：不是功能，它的列表也不用查詢
ST.forEach(st => { const d = featureData(st); if (isBgData(d)) CUT.bg.push(`${fnName_(st)}（${d.name}）`); });
// 不帶算法、不改資料的按鈕（預覽、篩選、排序）不是動作；試算、反推這種有自己的算法、算完寫進資料的，是一條功能（2026-10-24 使用者：報價單可以試算折讓，一般 SA 都算一條），掛在增刪改那條就提醒拉出來
J.pages.forEach(p => (p.actions || []).forEach(a => { if (typeof a !== 'object' || (a.turns || []).length || (a.makes || []).length) return; const l = a.label || '', st = a.feature && byId(J.features, a.feature);
  if (/預覽|篩選|排序/.test(l)) CUT.helper.push(`〈${p.name}〉「${l}」`);
  else if (/試算|反推/.test(l) && st && !/試算|反推/.test(st.name || '')) CUT.calc.push(`〈${p.name}〉「${l}」掛在${fnName_(st)}`); }));
[['role', '不是同一個角色在按（一條功能一個角色：那顆按鈕是別的角色的事，另一條功能；只是他也能按，寫在按鈕的 roles，功能的 role 是做這件事的人）'], ['many', '一條功能塞了幾個動作（一條功能一個結果；撤銷、同一個決定的幾種結果、一張和整批不算）'], ['name', '一條一個動詞（名字寫動作；撤銷、退回、另一個結果是按鈕，不進名字：離職，不寫離職、復職；審核，不寫核准、退回）'], ['dup', '同名的功能（同一件事併成一條，誰能按寫在權限；真的不同就把差別寫進名字）'], ['same', '這幾條多半是同一件事（同一組頁、同樣的按鈕；種類不同、只差幾個欄位寫成業務邏輯，種類各有自己的編輯框和算法就寫 variant 各一條；誰能按寫在權限）'], ['twin', '同一個轉換兩條功能都在做（一張和整批、手動和匯入、在哪一頁按都是同一條：併成一條，多一顆按鈕）'], ['where', '功能沒掛在它的結果那種資料上'], ['create', '建立就是新增'], ['drop', '狀態用下拉、拖拉改的（改狀態是一個動作：每個階段一條功能、一顆按鈕寫 turns，不然誰改的、什麼時候改的都不在系統架構裡）'], ['bg', '背景機制不是功能（怎麼跑是工程做法；每個批次真正做的事是它自己那條功能的按鈕：報價單：結帳的「批次結帳」）'], ['view', '「查看」帶了會改資料的按鈕（查看只是看；那顆按鈕是別的功能的）'], ['helper', '不存資料的按鈕不寫進 actions（預覽、篩選、排序）'], ['calc', '試算有自己的算法、算完寫進資料，自己一條功能（報價單：試算折讓），算法是它的業務邏輯']]
  .forEach(([k, t]) => { if (CUT[k].length) LATE_NOTES.push(`提醒：${t}：${CUT[k].join('；')}（見 職位/系統分析師.md「功能」）`); });
// 對話框沒有自己的看得到：誰能打開，看打開它的頁和按鈕。對話框寫的 roles 只當裡面按鈕預設誰能按；比打開它的頁多出來的角色打不開，用不到
J.pages.filter(w => w.kind === 'widget' && (w.roles || []).length).forEach(w => { const hosts = (w.used_by || []).map(pageById).filter(Boolean); if (!hosts.length) return;
  const can = new Set(hosts.flatMap(h => h.roles || dataRoles(dataById(h.data)))), extra = w.roles.filter(r => !can.has(r));
  if (extra.length) LATE_NOTES.push(`提醒：對話框〈${w.name}〉的 roles 多了${extra.map(roleName).join('、')}：打開它的${hosts.map(h => `〈${h.name}〉`).join('、')}他們看不到，打不開；拿掉，或改那一頁的 roles`); });
const stOf = q => { q = String(q).trim(); return byId(J.features, q) || ST.find(st => String(st.n) === q.replace(/^功能\s*/, '')) || null; };

// 頁是你照資料定的，沒標 mark 產生器當人講的，所以頁一定要標：人講過（意圖想要的結果、或做出來人說對）"src"，你定的 "ai" 加 reason；不是哪條功能做的那種資料一樣（2026-10-24 報價單詳細沒標、網頁印成人決定的）
{ const list = xs => xs.slice(0, 6).map(x => `〈${x.name}〉`).join('、') + (xs.length > 6 ? `…等 ${xs.length} 個` : '');
  const pg = J.pages.filter(p => !p.mark); if (pg.length) LATE_NOTES.push(`提醒：${pg.length} 頁沒標 mark（${list(pg)}）：頁是你照資料定的，沒標就當人講的；人講過這一頁（意圖想要的結果、或做出來人說對）寫 "src"，你定的寫 "ai" 和 reason`);
  const made = new Set(ST.map(st => featureData(st).id)), dt = J.data.filter(d => !d.mark && !made.has(d.id)); if (dt.length) LATE_NOTES.push(`提醒：${dt.length} 種資料沒標 mark、也不是哪條功能做的那一種（${list(dt)}）：人講過寫 "src"，你加的寫 "ai" 和 reason`); }

// 頁、資料說自己是什麼：功能對話框、項目對話框、詞彙表、複製問 AI 都用這兩句，不寫只重複名字的「要有這一頁」（2026-10-24 使用者退）
const pageWhat = p => { const dn = (dataById(p.data) || {}).name || '';
  if (p.kind === 'widget') { const from = (p.used_by || []).map(u => (pageById(u) || {}).name || u); return from.length ? `從${from.join('、')}打開的對話框` : '對話框'; }
  return p.kind === 'list' ? `全部的${dn}，一列一筆` : p.kind === 'detail' ? `一筆${dn}` : p.kind === 'report' ? `${dn}的報表` : dn; };
const pageSay = p => { const btns = (p.actions || []).filter(a => typeof a === 'object' && a.label).map(a => `「${a.label}」`); return `〈${p.name}〉${pageWhat(p)}${btns.length ? `，按鈕${btns.join('')}` : ''}`; };
// 沒寫生命週期的：欄位有哪些，加誰引用它（從屬的寫從屬於誰）。不寫主要、被選來用的這種分類詞，那是站在別種資料看的（2026-10-24 客戶自己的功能裡寫「被選來用的資料」）
const dataWhat = d => { if (d.life) return d.life; const fs_ = (d.fields || []).map(cell).filter(f => f.text), by = [...(d.refs || []).filter(r => r.part && r.text).map(r => r.text), ...J.data.flatMap(x => (x.refs || []).filter(r => r.to === d.id && !r.part && r.text).map(r => r.text))];
  return `欄位：${fs_.slice(0, 6).map(f => f.text).join('、')}${fs_.length > 6 ? '…' : ''}${by.length ? `；${by.slice(0, 3).join('；')}` : ''}`; };
const dataSay = d => `〈${d.name}〉${dataWhat(d)}`;

// 單純的按鈕（沒有 turns、makes、opens）按了會怎樣：儲存、刪除、修改、文件、匯入、新增照動詞說；都不是的說不出來，出頁時提醒補 turns、makes 或 opens（2026-10-24 使用者退只寫「按「刪除」」的列）
const PLAIN_ACT = [[/^(儲存|存檔|確定)$|^確認(編輯|修改|新增|儲存)?$/, d => `存這筆${d}`], [/刪除|刪掉|移除/, d => `刪掉這筆${d}`], [/^(修改|編輯)$|^更新/, d => `改這筆${d}`], [DOC_VERB, () => '產生文件'], [/^匯入/, d => `匯入一批${d}`], [/^(套用|帶入)/, d => `把算出來的填進這筆${d}`], [/^(新增|建立|開立|開單|新建|註冊|下單)/, d => `新增一筆${d}`], [/^(重傳|重寄|重送|補傳|補寄|補送)/, () => '再送一次通知（走寄件匣）'], [/通知/, () => '送一則通知（走寄件匣）']];   // 通知：系統往外送的那條功能上補送的鈕（2026-11-16 試跑「重傳通知」四種寫法都套不上）
const plainActSay = (p, a) => { const dn = (dataById(p.data) || {}).name || ''; const hit = PLAIN_ACT.find(([re]) => re.test(a.label)); return hit ? hit[1](dn) : null; };
const actSay = (p, a) => { const op = a.opens ? `開〈${(pageById(a.opens) || {}).name || a.opens}〉` : '', plain = !((a.turns || []).length || (a.makes || []).length || (a.changes || []).length);
  return `在〈${p.name}〉按「${a.label}」：${op || (plain ? (plainActSay(p, a) || '按了會怎樣沒寫（turns、makes、opens）') : '')}`; };   // 一句寫完整：在哪一頁按哪顆、按了會怎樣（2026-10-24 使用者）
{ const unknown = J.pages.flatMap(p => (p.actions || []).filter(a => typeof a === 'object' && a.label && !a.opens && !((a.turns || []).length || (a.makes || []).length || (a.changes || []).length) && !plainActSay(p, a)).map(a => `〈${p.name}〉「${a.label}」`));
  if (unknown.length) LATE_NOTES.push(`提醒：${unknown.length} 顆按鈕沒寫按了會怎樣（${unknown.slice(0, 6).join('、')}${unknown.length > 6 ? `…等 ${unknown.length} 顆` : ''}）：轉狀態寫 turns、產生資料寫 makes、改到或刪掉別種資料寫 changes、開對話框寫 opens；儲存、刪除、修改、匯出、匯入、新增、通知這幾個字產生器自己看得懂`); }

// 頁的名字照表取（2026-11-16 試跑：同一個對話框三次三個名字）：名字＝資料＋用途＋種類，照 id 的結尾比（職位/前端工程師.md「資料定頁」那張表）
{ const want = p => { const dn = (dataById(p.data) || {}).name, id = String(p.id || ''), nm = String(p.name || ''); if (!dn) return null;
    if (/_list$/.test(id)) return `${dn}列表`;
    if (/_picker$/.test(id)) return `${dn}選擇對話框`;
    if (/_detail$/.test(id)) return p.kind === 'widget' ? `${dn}編輯對話框` : `${dn}詳細`;
    if (/_dialog$/.test(id)) return nm.startsWith(dn) && nm.endsWith('對話框') && nm.length > dn.length + 3 ? nm : `${dn}〈按鈕名〉對話框`;
    return null; };
  const bad = J.pages.map(p => ({ p, w: want(p) })).filter(({ p, w }) => w && w !== p.name);
  if (bad.length) LATE_NOTES.push(`提醒：${bad.length} 個頁的名字沒照表取（${bad.slice(0, 6).map(({ p, w }) => `${p.id}「${p.name}」該叫「${w}」`).join('、')}${bad.length > 6 ? `…等 ${bad.length} 個` : ''}）：名字＝資料＋用途＋種類，照 職位/前端工程師.md「資料定頁」那張表`); }

// 給人讀的「這條功能的資料」：功能那句話「誰｜資料：動作」的名詞，和這個動作寫進去的資料（2026-10-24 使用者問審核為何列門片、品項，報價單為何列客戶）。
// 跟 scopeOf 分開：scopeOf 是指紋、--impact 的範圍，故意寬（轉了訂單，訂單底下的東西改了也算改到）。這裡只列：
//   它的資料；按鈕轉的、產生的；新增、修改一起編的從屬資料（別條功能產生的不算）；「查看」讀出來給人看的那幾頁的資料。
//   選來用的（報價單選一家客戶、品項選一個商品）不列：那是它的引用欄位，欄位表裡有；列了，權限頁籤就把客戶的權限也帶進來
const relSay = (a, b) => (((b.refs || []).find(r => r.to === a.id && r.text)) || ((a.refs || []).find(r => r.to === b.id && r.text)) || {}).text || '';
const featureUses = st => { const main = featureData(st), m = new Map(), add = (d, why) => { if (!d) return; if (!m.has(d)) m.set(d, []); if (why && !m.get(d).includes(why)) m.get(d).push(why); };
  add(main, null); const acts = ownActs(st);
  acts.forEach(({ p, a }) => { (a.turns || []).forEach(t => { const d = dataById(t.data || p.data); if (d && d !== main) add(d, `按「${a.label}」跟著轉：${t.from ? stateName(d.id, t.from) : '（新的）'}→${stateName(d.id, t.to)}`); });
    (a.makes || []).forEach(x => add(dataById(x), `按「${a.label}」時記一筆`));
    (a.changes || []).forEach(c => { const d = dataById(c.data); if (d && d !== main) add(d, `按「${a.label}」時${c.text}`); }); });
  if (/新增|修改/.test(st.name || '')) { const madeElse = new Set(J.pages.flatMap(p => (p.actions || []).filter(a => typeof a === 'object' && a.feature !== st.id).flatMap(a => a.makes || [])));
    J.data.filter(d => parentOf(d) === main && !madeElse.has(d.id)).forEach(d => add(d, relSay(main, d))); }
  if (isLook(st)) featurePages(st).filter(p => p.kind !== 'widget').forEach(p => { const d = dataById(p.data); if (d && !m.has(d)) add(d, relSay(main, d) || `在〈${p.name}〉看`); });
  return m; };
const featureUsesData = st => { const u = featureUses(st), main = featureData(st); return [main, ...DATA_ORDER.filter(d => d !== main && u.has(d))]; };   // 主要那一種排第一

// 頁的 scope 是權限表勾底下的一句：看得到哪幾筆，寫短。怎麼算「自己的」、哪些狀態只能看、能不能改，是權限規則的事（2026-10-24 使用者：「自己的（業務或建立者是自己）；同組織同事的要…」太長）
{ const long = J.pages.flatMap(p => Object.entries(p.scope || {}).filter(([, v]) => String(v).length > 20 || /[（(]/.test(v)).map(([k, v]) => `〈${p.name}〉${roleName(k)}「${v}」`));
  if (long.length) LATE_NOTES.push(`提醒：${long.length} 個頁的 scope 太長或帶括號（${long.slice(0, 4).join('、')}${long.length > 4 ? `…等 ${long.length} 個` : ''}）：scope 是權限表勾底下的一句，只寫看得到哪幾筆、20 字內、不加括號；怎麼算自己的、哪些狀態只能看，寫進那種資料的權限規則`); }

// 按鈕照新增、修改、刪除排（2026-10-24 使用者：動作應該照 CRUD 排）：看按鈕名，名字分不出的看它是不是從新的開始；其他按鈕排最後、照原本的順序
const crudRank = a => { const l = String(a.label || '');
  if (/^(新增|建立|開立|開單|新建)|(建立|新增)$/.test(l)) return 0; if (/^(儲存|存檔|確定|確認|修改|編輯|更新)/.test(l)) return 1; if (/刪除|刪掉|移除/.test(l)) return 2;
  return (a.turns || []).some(t => !t.from) ? 0 : 3; };

// 權限表「能做什麼」的看：照頁型寫查看列表、查看詳細、查看報表，不寫頁名（2026-10-24 使用者：查看列表跟查看詳細不同）；同一種資料有兩個同頁型的頁才帶頁名分開
const VIEW_OF = { list: '查看列表', detail: '查看詳細', report: '查看報表' };
const viewLabel = (p, sibs) => { const base = VIEW_OF[p.kind] || '查看'; return sibs.filter(q => q !== p && q.kind === p.kind).length ?   // sibs 由呼叫的人給：側欄權限頁給同一種資料的頁，功能對話框給這條功能的頁
    `${base}〈${p.name}〉` : base; };

// 增查改刪：增刪改那條名字有「查看」（打開單獨一筆），列表另一條「查詢」（搜尋、篩選、分頁、看得到哪幾筆）；報表的「查看」自己一條（2026-10-24 使用者定）
// 權限表的看照這個分：查詢列它的列表頁，增刪改那條列它的詳細頁，報表的查看列它的報表頁；其他功能不列看
const viewKindsOf = st => { const n = String(st.name || '').trim(); return n === '查詢' ? ['list', 'report', 'detail'] :   // 查詢用到的詳細頁也算：只看不維護的人（員工看公告）從列表點進去看一筆
     n === '查看' ? ['report', 'detail'] : n.split('、').includes('查看') ? ['detail'] : []; };
{ const looked = new Set(ST.filter(st => viewKindsOf(st).includes('list')).flatMap(st => st.pages || [])), miss = J.pages.filter(p => p.kind === 'list' && !looked.has(p.id) && !isBgData(dataById(p.data)));
  if (miss.length) LATE_NOTES.push(`提醒：${miss.length} 個列表頁沒有「查詢」功能用到它（${miss.slice(0, 6).map(p => `〈${p.name}〉`).join('、')}${miss.length > 6 ? `…等 ${miss.length} 頁` : ''}）：一種資料一條查詢（搜尋、篩選、看得到哪幾筆），列表頁掛上去，看得到哪幾筆的權限規則掛在它`);
  const noLook = ST.filter(st => { const ps = String(st.name || '').split('、').map(x => x.trim()); return ps.length > 1 && ps.every(x => CRUD_VERB.has(x)) && !ps.includes('查看'); });
  if (noLook.length) LATE_NOTES.push(`提醒：${noLook.length} 條增刪改的名字沒有「查看」（${noLook.slice(0, 6).map(fnName_).join('、')}${noLook.length > 6 ? '…' : ''}）：照新增、查看、修改、刪除寫，查看是打開單獨一筆`); }

// 規則的短名（name）：功能對話框業務邏輯、工程做法、權限規則的第一欄。名詞片語、八個字左右，同一種資料裡不重複（2026-10-24 使用者）
{ const P = J.principles || [], noName = P.filter(p => !String(p.name || '').trim()), seenN = {}, dupN = [];
  P.filter(p => p.name).forEach(p => { const k = `${p.data || ''}|${p.name}`; if (seenN[k]) dupN.push(`〈${(dataById(p.data) || {}).name || '整套系統'}〉「${p.name}」（${seenN[k]}、${p.id}）`); else seenN[k] = p.id; });
  if (noName.length) LATE_NOTES.push(`提醒：${noName.length} 條規則沒有短名（${noName.slice(0, 5).map(p => p.id).join('、')}${noName.length > 5 ? '…' : ''}）：principles 寫 name，名詞片語、八個字左右，功能對話框第一欄就是它`);
  if (dupN.length) LATE_NOTES.push(`提醒：同一種資料裡短名重複：${dupN.slice(0, 5).join('；')}`); }
