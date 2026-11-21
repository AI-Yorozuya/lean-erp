'use strict';
J.principles = (J.principles || []).map((p, i) => ({ id: p.id || `rule_${p.module}_${i + 1}`, ...p }));
J.features = J.features || [];
// 舊版的規格（specs）、驗收（tests）不再使用：算法寫在欄位的 calc，條件和限制寫成原則，測試跟原則同名
const OLD_IDS = new Set([...(J.specs || []), ...(J.tests || [])].map(x => x.id));
if (OLD_IDS.size) console.error('提醒：specs、tests 不再使用，這次略過。算法寫進欄位的 calc，條件寫成原則。');

// 狀態只寫一處：帶 state 的選項欄位（或 id 叫 status 的）就是狀態；流程的 from／to 寫選項 id
for (const d of J.data || []) {
  const fs = (d.fields || []).filter(f => f && typeof f === 'object');
  const sf = fs.find(f => f.state) || fs.find(f => f.id === 'status' && f.options);
  d.states = sf && sf.options ? sf.options.map(o => typeof o === 'object' ? o : { text: o, id: o }) : [];
}

// 原則的種類：權限（about roles）、工程做法（mark eng；人決定過的寫 eng: true，照樣是工程做法）、其餘業務邏輯
// 作業規範（about: sop，2026-10-24 ns-erp 重整）：手冊上人照著做、系統不擋也不算的（月結順序、主管月底稽核什麼、誰負責哪一段、要去哪看）。寫不出同名測試，不算業務邏輯
const ruleKind = p => p.about === 'roles' ? '權限' : p.about === 'sop' ? '作業規範' : (p.mark === 'eng' || p.eng) ? '工程做法' : '業務邏輯';
// ── 資料輕重照動作算，不先猜 ──
// 動作＝頁上帶 turns（改狀態）、makes（產生別的資料）或 changes（改到、刪掉別種資料）的按鈕。
// 主要資料：有動作改它的狀態（不算建立、不算原地改、不算轉進轉出停用的狀態 off），或建立它的動作同時改到別的資料。
// 過程中產生的：某個動作 makes 它。被選來用的：其餘的，只有維護。從屬的（refs 有 part）跟著母資料。
const DCLASS_NAME = { main: '主要資料', made: '過程中產生的', pick: '被選來用的', part: '從屬' };
const bizActs = () => { const r = []; (J.pages || []).forEach(p => (p.actions || []).forEach(a => { if (typeof a === 'object' && ((a.turns || []).length || (a.makes || []).length || (a.changes || []).length)) r.push({ a, p }); })); return r; };
// 帳戶型的明細記在誰底下：{ 明細 id: 帳戶 id }（交易明細 → 沖銷餘額）；切功能時拿來判掛錯資料
const ACCT_OF = {};
const DCLASS = (() => { const main = new Set(), made = new Set();
  const off = (did, id) => { const d = (J.data || []).find(x => x.id === did); const o = d && (d.states || []).find(o => o.id === id); return !!(o && o.off); };
  bizActs().forEach(({ a, p }) => { const turns = (a.turns || []).map(t => ({ ...t, data: t.data || p.data })), makes = a.makes || [];
    turns.forEach(t => { if (t.from && t.from !== t.to && !off(t.data, t.from) && !off(t.data, t.to)) main.add(t.data); });
    const touched = turns.filter(t => t.from && t.from !== t.to).map(t => t.data);
    [...turns.filter(t => !t.from).map(t => t.data), ...makes].forEach(x => { if (touched.some(y => y !== x)) main.add(x); });
    makes.forEach(x => made.add(x)); });
  // 帳戶型（2026-10-23 使用者定：錢包沒道理不是主要資料）：動作記一筆明細、明細引用它、它有欄位從明細算出來（錢包的餘額＝交易明細加總），
  // 那顆動作就是在改它，跟改狀態一樣算主要資料。「從明細算出來」看欄位的 calc：寫到那種明細的名字、而且是加總（「這個錢包全部交易明細的金額加總」）
  const byId_ = id => (J.data || []).find(x => x.id === id);
  made.forEach(x => { const xd = byId_(x); if (!xd || !xd.name) return; (xd.refs || []).filter(r => !r.part).forEach(r => { const d = byId_(r.to);
    if (d && (d.fields || []).some(f => f && typeof f === 'object' && f.type === '金額' && f.calc && String(f.calc).includes(xd.name) && /加總|合計|總和/.test(f.calc))) { main.add(d.id); ACCT_OF[x] = d.id; } }); });
  const c = {}; (J.data || []).forEach(d => { c[d.id] = (d.refs || []).some(r => r.part) ? 'part' : main.has(d.id) ? 'main' : made.has(d.id) ? 'made' : 'pick'; }); return c; })();

// ── 一個東西一個名字：資料、頁、步驟、原則的 id 全站不重名，重了不出頁 ──
const LATE_NOTES = [];
// 跟程式對不上的（2026-11-21 使用者定：系統架構和程式分開管）：平常出頁、commit 只提醒，收版本時（--gate，./ops release）才擋。
//   系統架構自己前後不一致的照樣進 dup，隨時擋。這裡收的是要讀程式才知道的：區段標記、頁 id、端點、權限、同名測試、先不上的頁還在側欄
const CODE_DRIFT = [];
// 意圖功能.md 確認過、系統架構還沒建的功能（2026-11-21 使用者：功能確認完，網頁的功能頁就要列出來）：功能頁照清單列，見 intentFeatureCheck
const PENDING_FNS = [];
const PERM_ROWS = [], PERM_MISSING = [];   // 權限的對照（--perms 印出來）：每支端點、每頁的路由、側欄每一項，程式給誰、系統架構寫誰   // 檢查時發現、不擋出頁的提醒，出完頁再印
// ── 外部系統（2026-10-15 使用者定，借 C4 最上面那層）：這套系統跟外面接的東西（寄信、S3、Gemini、LINE）。
//   system.external[]：id、name、does（拿它做什麼）、features[]（哪幾條功能用到）、down（它不通時系統怎麼辦，人要決定的事）、code[]（程式裡它叫什麼：套件名或模組路徑）。
//   code 一邊拿來對程式的 import（有接沒寫→提醒），一邊是同名測試可以換成假的白名單（見下面「換成假的」）
const EXTS = ((J.system || {}).external || []);
const extsOf = st => EXTS.filter(x => (x.features || []).includes(st.id));
// 程式裡常見的對外套件：import 了、系統架構卻沒有哪筆外部系統的 code 對得上，就提醒
const KNOWN_LIBS = [['boto3', 'S3／物件儲存'], ['google.genai', 'Gemini'], ['google.generativeai', 'Gemini'], ['openai', 'OpenAI'], ['anthropic', 'Anthropic'], ['requests', '對外的 HTTP'], ['httpx', '對外的 HTTP'], ['django.core.mail', '寄信'], ['smtplib', '寄信'], ['sendgrid', '寄信'], ['linebot', 'LINE'], ['stripe', 'Stripe'], ['twilio', '簡訊'], ['weasyprint', 'PDF'], ['googleapiclient', 'Google API'], ['google.oauth2', 'Google 登入'], ['firebase_admin', 'Firebase']];
const libMatch = (mod, c) => mod === c || mod.startsWith(c + '.');
(function checkNames() {
  const seen = new Map(), dup = [], whoOk = w => w === 'pm' || (J.roles || []).some(r => r.id === w);   // 誰定的、去問誰：角色 id，或 pm
  // 只給某些角色看的欄位（成本價）：講到它的規定、詞彙一定要寫 roles（誰看得到這一條），知識庫才不會把它寫給看不到的人（2026-10-22 稽核：換個說法就漏）
  { const R_IDS = new Set((J.roles || []).map(r => r.id)), restrictedF = (J.data || []).flatMap(d => (d.fields || []).filter(f => f && typeof f === 'object' && f.text && f.roles).map(f => ({ d, f })));
    [...(J.principles || []), ...(J.terms || [])].forEach(x => { if (x.roles !== undefined) { if (!Array.isArray(x.roles) || x.roles.some(r => !R_IDS.has(r))) dup.push(`${x.id || x.text} 的 roles 要是角色 id 的陣列`); return; }
      const hit = restrictedF.filter(({ d, f }) => f.text.length >= 2 && (!x.data || x.data === d.id) && [x.text, x.means, x.reason, x.decided && x.decided.reason, x.alt && x.alt.text, x.alt && x.alt.effect].some(t => String(t || '').includes(f.text)));
      if (hit.length) dup.push(`${x.id ? '規定 ' + x.id : '詞彙「' + x.text + '」'} 講到只給 ${hit.map(({ f }) => (f.roles || []).join('、')).join('；')} 看的〈${hit.map(({ f }) => f.text).join('、')}〉：寫 roles（誰看得到這一條），知識庫照它給`); });
    // 個資、錢的欄位（電話、地址、薪資、成本…），每個能用那種資料的角色都看得到：提醒想一次要不要只給某些角色看（2026-10-22 走一遍：教練看得到所有會員的電話，沒人發現）
    { const SENSITIVE = /電話|手機|地址|身分證|生日|信箱|email|薪資|薪水|底薪|成本|進價|利潤|帳號|密碼/i;
      (J.data || []).forEach(d => { const rs = (d.roles || (J.roles || []).map(r => r.id)).filter(r => r !== 'admin' && !((J.roles || []).find(x => x.id === r) || {}).outside); if (rs.length < 2) return;
        (d.fields || []).filter(f => f && typeof f === 'object' && f.text && !f.roles && SENSITIVE.test(f.text) && !/^(帳號)$/.test(f.text) && !(J.principles || []).some(p => p.data === d.id && p.about === 'roles' && String(p.text).includes(f.text))).forEach(f => LATE_NOTES.push(`提醒：〈${d.name}〉的〈${f.text}〉${rs.map(r => ((J.roles || []).find(x => x.id === r) || {}).name || r).join('、')}都看得到：要只給某些角色看就在欄位寫 roles；大家都看得到也寫一條權限規則講清楚（寫了就不再提醒）`)); }); }
    // 從屬的資料不能比母資料開放：知識庫照母資料擋，但畫面和權限要一致
    (J.data || []).forEach(d => { const pr = (d.refs || []).find(r => r.part), par = pr && (J.data || []).find(x => x.id === pr.to); if (par && d.roles && par.roles && d.roles.some(r => r !== 'admin' && !par.roles.includes(r))) LATE_NOTES.push(`提醒：${d.name}（從屬於${par.name}）的 roles 比${par.name}多了 ${d.roles.filter(r => !par.roles.includes(r)).join('、')}：從屬的資料跟著母資料`); }); }
  // 頁的 data 要是真的資料；按鈕的 id 全站不重名（2026-10-22 稽核：原本只報成誤導的「功能程式名」、按鈕 id 重名不查）
  (J.pages || []).forEach(p => { if (p.data && !(J.data || []).some(d => d.id === p.data)) dup.push(`頁 ${p.id} 的 data 寫 ${p.data}，不是任何一種資料的 id`); });
  { const actSeen = new Map(); (J.pages || []).forEach(p => (p.actions || []).forEach(a => { if (typeof a !== 'object' || !a.id) return; if (actSeen.has(a.id)) dup.push(`按鈕 id ${a.id} 重複：〈${actSeen.get(a.id)}〉和〈${p.name}〉的「${a.label}」，一顆按鈕一個 id`); else actSeen.set(a.id, `${p.name}〉的「${a.label}`); })); }
  // 「誰」可以是系統：沒有人按、時間到了或某件事發生了才做的步驟，走系統道（lane: "system"），一定要寫 when
  if ((J.roles || []).some(r => r.id === 'system')) dup.push('角色 id 不能叫 system（保留給系統道）');
  // 狀態轉換寫在頁面的按鈕上（turns）：from／to 要在那種資料的狀態選項裡；系統自己做的寫在資料的 auto，一定要寫 when
  const stOk = (did, k) => { const d = (J.data || []).find(x => x.id === did); return !k || (d && d.states.some(o => o.id === k)); };
  (J.pages || []).forEach(p => (p.actions || []).forEach(a => { if (typeof a !== 'object') return; (a.turns || []).forEach(t => { const did = t.data || p.data; if (!(J.data || []).some(x => x.id === did)) dup.push(`頁 ${p.id} 的按鈕「${a.label}」的狀態轉換寫到 ${did}，沒有這種資料`); ['from', 'to'].forEach(k => { if (t[k] && !stOk(did, t[k])) dup.push(`頁 ${p.id} 的按鈕「${a.label}」寫的狀態 ${t[k]} 不在 ${did} 的狀態選項裡`); }); }); }));
  (J.data || []).forEach(d => (d.auto || []).forEach(a => { if (!a.when) dup.push(`資料 ${d.id} 的系統步驟「${a.label}」沒寫 when（什麼時候做）`); ['from', 'to'].forEach(k => { if (a[k] && !stOk(d.id, a[k])) dup.push(`資料 ${d.id} 的系統步驟「${a.label}」寫的狀態 ${a[k]} 不在狀態選項裡`); }); }));
  (J.data || []).forEach(d => { (d.roles || []).forEach(r => { if (!(J.roles || []).some(x => x.id === r)) dup.push(`資料 ${d.id} 的 roles 寫到的角色 ${r} 不存在`); }); if (d.kind && !['事', '對象', '項目', '人員'].includes(d.kind)) dup.push(`資料 ${d.id} 的 kind 只能是事、對象、項目、人員`); });
  (J.features || []).forEach(st => { if (st.data && !(J.data || []).some(x => x.id === st.data)) dup.push(`功能 ${st.id} 的 data 寫 ${st.data}，沒有這種資料`); });
  // variant：那種資料某個選項欄位的選項 id（品項的 category 的 hardware）；寫了對不到就擋，免得表上的資料欄少了種類、四條增刪改分不出來
  (J.features || []).forEach(st => { if (!st.variant) return; const ps = (st.pages || []).map(id => (J.pages || []).find(p => p.id === id)).filter(Boolean), pg = ps.find(p => p.kind !== 'widget') || ps[0], d = (J.data || []).find(x => x.id === (st.data || (pg && pg.data)));
    if (d && !(d.fields || []).some(f => Array.isArray(f && f.options) && f.options.some(o => o && o.id === st.variant))) dup.push(`功能 ${st.id} 的 variant 寫 ${st.variant}，${d.id} 沒有一個選項欄位有這個選項：寫它某個選項欄位的選項 id（例：品項的 category 的 hardware）`); });
  // 英文名一件事一個字：功能叫 feature_<資料>（新增、修改、刪除），動作接 _<動作>
  //   功能屬於哪種資料：寫了 data 就是它；沒寫照它用到的第一個列表頁或詳細頁（沒有就第一頁）的資料。兩樣都沒有，就歸不到任何資料（2026-10-22 稽核：原本默默歸到第一種資料）
  //   中文動詞和英文字一對一：同一個動作名（成交）整套系統用同一個字（accept），一個字也只對到一個動作名
  { const verbOf = new Map(), nameOf = new Map();
    (J.features || []).forEach(st => { const ps = (st.pages || []).map(id => (J.pages || []).find(p => p.id === id)).filter(Boolean), pg = ps.find(p => p.kind !== 'widget') || ps[0], d = st.data || (pg && pg.data);
      if (!d) return dup.push(`功能 ${st.id} 歸不到任何一種資料：寫 data（它處理哪種資料），或在 pages 寫它用到的頁`);
      const m = st.id.match(new RegExp('^feature_' + d + '((?:_[a-z]+)*)$')); if (!m) return dup.push(`功能 ${st.id} 的程式名要叫 feature_${d}（新增、修改、刪除）或 feature_${d}_<動作>`);
      // 只比「一個動作」的功能：名字裡有「、」的（新增、修改、刪除；結清、重新收款）和查看（報表各有各的名詞）不比；子資料的增刪改（feature_deliver_log_work）也不比
      const verb = m[1].split('_').filter(Boolean)[0], name = String(st.name || '').trim(); if (!verb || !name || /[、，,]/.test(name) || name === '查看' || name === '查詢') return;
      if (verbOf.has(name) && verbOf.get(name).verb !== verb) LATE_NOTES.push(`提醒：動作「${name}」英文用了兩個字：${verbOf.get(name).id} 是 ${verbOf.get(name).verb}、${st.id} 是 ${verb}。一個動作整套系統用同一個字`); else if (!verbOf.has(name)) verbOf.set(name, { verb, id: st.id });
      if (nameOf.has(verb) && nameOf.get(verb).name !== name) LATE_NOTES.push(`提醒：英文字 ${verb} 對到兩個動作：${nameOf.get(verb).id} 叫「${nameOf.get(verb).name}」、${st.id} 叫「${name}」。一個字只對到一個動作`); else if (!nameOf.has(verb)) nameOf.set(verb, { name, id: st.id }); }); }
  // 模組：照意圖長（系統架構 v3 第六節）；一種資料歸它所屬那件事的那一塊，從屬的跟著母資料
  if (J.modules) { const mids = new Set();
    J.modules.forEach((m, i) => { if (!m.id || !m.name) dup.push(`modules 第 ${i + 1} 個要有 id 和 name`); else if (mids.has(m.id)) dup.push(`模組 ${m.id} 重複`); mids.add(m.id); });
    (J.data || []).forEach(d => { const part = (d.refs || []).some(r => r.part); if (d.module && !mids.has(d.module)) dup.push(`資料 ${d.id} 的 module 寫 ${d.module}，沒有這個模組`); if (!d.module && !part) dup.push(`資料 ${d.id} 沒寫 module：分了模組，每種資料都要歸一塊（決定它業務邏輯的那群人；從屬的跟著母資料）`);
      const par = part && (J.data || []).find(x => x.id === (d.refs || []).find(r => r.part).to); if (par && d.module && par.module && d.module !== par.module) dup.push(`資料 ${d.id} 從屬於 ${par.id}，模組卻不一樣：從屬的跟著母資料；決定它業務邏輯的是另一群人，它就不是從屬，拿掉 part`); });
    J.modules.forEach(m => { if (!(J.data || []).some(d => d.module === m.id)) dup.push(`模組 ${m.id} 底下沒有資料`); });
    // 模組卡（2026-10-23，照 Bounded Context Canvas 的 Purpose、Strategic Classification）：這一塊為什麼存在、它是核心、支援還是通用的。不記負責人（owner 不再使用，寫了出頁時提醒拿掉）
    J.modules.forEach(m => { if (!m.id) return;
      if (!String(m.purpose || '').trim()) dup.push(`模組 ${m.id} 沒寫 purpose：這一塊為什麼存在、管什麼，一句`);
      if (!MOD_KINDS[m.kind]) dup.push(`模組 ${m.id} 的 kind 寫 ${m.kind === undefined ? '（沒寫）' : m.kind}：只能是 ${Object.entries(MOD_KINDS).map(([k, v]) => `${k}（${v}）`).join('、')}`);
      if (m.mark === 'ai' && !hasBasis(m) && !String(m.reason || '').trim()) dup.push(`模組 ${m.id} 是 AI 推論的，沒寫 basis 也沒寫 reason：人要看得到為什麼這樣分`); });
    // 分了模組就一個模組一個檔（只有這一種放法；跑 --split 換過去）
    if (!ARCH_PARTS.length && !OPT.split) dup.push(`分了模組，一個模組一個檔：跑 node build.cjs ${path.relative(process.cwd(), path.dirname(src)) || '.'}/ --split，把 系統架構.json 照模組拆開（拆了再合跟現在一字不差）`); }
  else { (J.data || []).forEach(d => { if (d.module) dup.push(`資料 ${d.id} 寫了 module，但沒有 modules：要分模組就把 modules 寫出來`); });
    if (ARCH_PARTS.length) dup.push(`有 系統架構/ 資料夾，但沒有 modules：沒分模組就只有 系統架構.json 一個檔`); }
  // 模組照意圖長（2026-11-16，系統架構 v3 第六節）：modules[].intents 寫從第幾件意圖長出來；寫錯擋，少寫提醒
  { const NI = ((J.system || {}).intents || []).length;
    (J.modules || []).forEach(m => { if (m.intents === undefined) return; if (!Array.isArray(m.intents) || m.intents.some(n => !Number.isInteger(n) || n < 1 || n > NI)) dup.push(`模組 ${m.id} 的 intents 寫 ${JSON.stringify(m.intents)}：寫第幾件意圖（1 到 ${NI}）的陣列`); });
    if (J.modules && NI && J.modules.some(m => m.intents)) { for (let n = 1; n <= NI; n++) if (!J.modules.some(m => (m.intents || []).includes(n))) LATE_NOTES.push(`提醒：意圖 ${n} 沒有長在任何一個模組：在它長出的那一塊的 intents 寫 ${n}`); }
    else if (J.modules && NI) LATE_NOTES.push('提醒：模組沒寫 intents：模組照意圖長，每一塊寫它從第幾件意圖長出來（職位/系統分析師.md「模組：從意圖長出來」）'); }
  // 規則放哪（2026-11-16，系統架構 v3 第七節）：field、guards、effect、fixed_at 指到的東西要存在；業務邏輯一格都沒寫的提醒。算出來的欄位寫 inputs
  { const actIds = new Set(); (J.pages || []).forEach(p => (p.actions || []).forEach(a => { if (a && a.id) actIds.add(a.id); }));
    const fieldOk = s => { const [d, f] = String(s).split('.'); const D = (J.data || []).find(x => x.id === d); return !!(D && (D.fields || []).some(x => x && x.id === f)); };
    const noPlace = [];
    (J.principles || []).forEach(p => { if (!p || !p.id) return;
      if (p.field !== undefined && !fieldOk(p.field)) dup.push(`規則 ${p.id} 的 field 寫 ${p.field}：寫 資料id.欄位id，那個欄位要存在`);
      ['guards', 'effect'].forEach(k => { if (p[k] === undefined) return; if (!Array.isArray(p[k])) dup.push(`規則 ${p.id} 的 ${k} 要是按鈕 id 的陣列`); else p[k].filter(a => !actIds.has(a)).forEach(a => dup.push(`規則 ${p.id} 的 ${k} 寫 ${a}：沒有這個 id 的按鈕（按鈕要先有 id）`)); });
      if (p.fixed_at !== undefined && !actIds.has(p.fixed_at)) dup.push(`規則 ${p.id} 的 fixed_at 寫 ${p.fixed_at}：沒有這個 id 的按鈕`);
      if (ruleKind(p) === '業務邏輯' && p.field === undefined && !(p.guards || []).length && !(p.effect || []).length && p.fixed_at === undefined) noPlace.push(p); });
    if (noPlace.length) LATE_NOTES.push(`提醒：${noPlace.length} 條業務邏輯沒寫放哪（${noPlace.slice(0, 6).map(p => p.name || p.id).join('、')}${noPlace.length > 6 ? '…' : ''}）：寫它算哪個欄位（field）、守在哪顆鈕（guards）、按了會怎樣（effect）、在哪顆鈕定下來（fixed_at），至少一格（系統架構欄位.md「規則放哪」）`);
    (J.data || []).forEach(d => (d.fields || []).forEach(f => { if (!f || f.inputs === undefined) return; if (!Array.isArray(f.inputs) || !f.inputs.length) dup.push(`${d.id}.${f.id} 的 inputs 要是 資料id.欄位id 的陣列`); else f.inputs.filter(x => !fieldOk(x)).forEach(x => dup.push(`${d.id}.${f.id} 的 inputs 寫 ${x}：沒有這個欄位`)); })); }
  ARCH_PROBLEMS.forEach(x => dup.push(x));
  if ((J.modules || []).some(m => m && m.owner !== undefined)) LATE_NOTES.push('提醒：modules 的 owner 不再使用（模組不記負責人：問誰照那一題的 ask，沒寫就問最後決定的人），拿掉');
  if (J.flows) dup.push('flows 不再使用：狀態轉換寫在頁面按鈕的 turns，系統自己做的寫在資料的 auto');
  // AI 推的每一項都要寫為什麼這樣推：人沒有原因就判斷不了對不對
  // AI 推的每一項：有根據（basis，照抄人講過的話）或寫 AI 的理由（reason），人才判斷得了
  const noWhy = c => c && typeof c === 'object' && c.mark === 'ai' && !hasBasis(c) && !String(c.reason || '').trim();
  // 工程決定（AI 定的）：只能標在原則上，四格決定紀錄（情況、我這樣做、另一種做法、為什麼）和知識點都要有
  ['features', 'data', 'pages'].forEach(k => (J[k] || []).forEach(x => { if (x.mark === 'eng') dup.push(`${x.id} 標了 eng：工程決定只能標在原則上`); (x.fields || []).forEach(f => { if (f && f.mark === 'eng') dup.push(`${x.id}.${f.id} 標了 eng：工程決定只能標在原則上`); }); }));
  (J.principles || []).forEach(p => { if (p.layer) dup.push(`原則 ${p.id} 的 layer 不再使用：工程做法只收後端`); });
  (J.principles || []).forEach(p => { if (p.mark === 'eng') { if (!String(p.reason || '').trim()) dup.push(`工程決定 ${p.id} 要寫 reason：為什麼這樣做`); if (!String(p.kp || '').trim()) dup.push(`工程決定 ${p.id} 沒寫 kp（對到哪個觀念）`); } });
  // 人決定過的（dec）要留得住來龍去脈：有 why 就檢查四格齊；沒有 why 的舊資料只靠 tag，產生器提醒
  // 你決定的要寫 decided：哪天、理由；舊的 tag、sure、why 不再使用
  const allItems = [...(J.principles || []), ...(J.features || []), ...(J.pages || []).flatMap(p => (p.actions || []).filter(a => typeof a === 'object'))];
  allItems.forEach(x => { if (x.mark === 'dec' && !(x.decided && String(x.decided.date || '').trim())) dup.push(`${x.id || x.label} 是人決定的，要寫 decided：{ date, who, reason }`); });
  [...allItems, ...(J.data || []), ...(J.data || []).flatMap(d => (d.fields || []).filter(f => f && typeof f === 'object')), ...(J.pages || [])].forEach(x => { ['tag', 'sure', 'why'].forEach(k => { if (x[k] !== undefined) dup.push(`${x.id || x.label || x.text} 的 ${k} 不再使用：根據寫 basis、AI 的理由寫 reason、人決定的寫 decided`); }); });
  (J.data || []).forEach(d => { if (noWhy(d)) dup.push(`資料 ${d.id} 標了 AI 推的，但沒寫根據（basis）或 AI 的理由（reason）`); (d.fields || []).forEach(f => { if (noWhy(f)) dup.push(`${d.id}.${f.id || f.text} 標了 AI 推的，但沒寫根據（basis）或 AI 的理由（reason）`); }); });
  (J.pages || []).forEach(p => { if (noWhy(p)) dup.push(`頁 ${p.id} 標了 AI 推的，但沒寫根據（basis）或 AI 的理由（reason）`); });
  // 兩種結構性的推論一定要有句子，人才確認得了：權限（資料不是全部角色都能用）、狀態怎麼轉（有狀態欄位）。每條原則都要有例子（什麼情況、做了什麼、結果）
  const ABOUT = ['roles', 'sop'];
  const noEx = (x, n) => { if (x.example !== undefined) dup.push(`${n} 的 example 不再使用：例子就是驗它的那一步，寫在案例的 steps（do、see、verifies）`); };
  // 按鈕的狀態轉換是推論：有 turns 的按鈕要有 id、feature（哪個功能的）、mark、例子；AI 推的要寫 tag
  (J.pages || []).forEach(p => (p.actions || []).forEach(a => { if (typeof a !== 'object' || !((a.turns || []).length || (a.makes || []).length || (a.changes || []).length)) return;
    (a.makes || []).forEach(x => { if (!(J.data || []).some(d => d.id === x)) dup.push(`頁 ${p.id} 的按鈕「${a.label}」的 makes 寫 ${x}，沒有這種資料`); });
    (a.changes || []).forEach(c => { if (!c || typeof c !== 'object' || !(J.data || []).some(d => d.id === c.data) || !String(c.text || '').trim()) dup.push(`頁 ${p.id} 的按鈕「${a.label}」的 changes 每一筆要寫 { data, text }：改到哪種資料、改了什麼（例 { data: 'quotation', text: '重帶發票抬頭、統編' }）`); });
    if (!a.id) dup.push(`頁 ${p.id} 的按鈕「${a.label}」會改狀態、產生或改到別種資料，要有 id（例 act_quote_send）`);
    if (!a.feature || !(J.features || []).some(st => st.id === a.feature)) dup.push(`頁 ${p.id} 的按鈕「${a.label}」要寫 feature（屬於哪個功能）`);
    if (noWhy(a)) dup.push(`頁 ${p.id} 的按鈕「${a.label}」標了 AI 推的，但沒寫根據（basis）或 AI 的理由（reason）`);
    noEx(a, `頁 ${p.id} 的按鈕「${a.label}」`); }));
  (J.principles || []).forEach(p => { if (p.about && !ABOUT.includes(p.about)) dup.push(`原則 ${p.id} 的 about 只能是 roles（權限）或 sop（作業規範）`); if (p.about && !p.data) dup.push(`原則 ${p.id} 標了 about 就要寫 data`);
    if (p.check) dup.push(`原則 ${p.id} 的 check 不再使用：工程做法有同名測試就夠了；畫面上看得到的，寫一步案例（verifies 指到它）`); noEx(p, `原則 ${p.id}`); });
  (J.features || []).forEach(st => noEx(st, `功能 ${st.id}`));
  { const allRoles = (J.roles || []).filter(r => r.id !== 'admin').map(r => r.id);   // 管理員是系統帳號，什麼都能做，不算在「全部角色」裡（系統架構欄位.md 權限那節；2026-10-22 乾跑）
    (J.data || []).forEach(d => { const has = k => (J.principles || []).some(p => p.about === k && p.data === d.id);
      // 權限寫在結構就夠：它的頁或按鈕寫了 roles，產生器會出「看不到」「按不了」，不用再寫一條只重述的規則（2026-10-29 ns-erp 砍掉 60 條）
      const structured = (J.pages || []).some(pg => pg.data === d.id && (pg.roles || (pg.actions || []).some(a => a && typeof a === 'object' && a.roles)));
      if (d.roles && allRoles.some(r => !d.roles.includes(r)) && !has('roles') && !structured) dup.push(`資料 ${d.id} 不是全部角色都能用，要有一條 about: "roles" 的原則講權限（或在它的頁、按鈕寫 roles）：誰看得到、誰做得到`);
    }); }
  { const codes = new Set(), items = [];
    (J.data || []).forEach(d => { codes.add(d.id); items.push([d.id, d]); (d.fields || []).forEach(f => { if (f && typeof f === 'object' && f.id) { codes.add(`${d.id}.${f.id}`); items.push([`${d.id}.${f.id}`, f]); } }); });
    (J.pages || []).forEach(p => { codes.add(p.id); items.push([p.id, p]); }); (J.principles || []).forEach(p => { codes.add(p.id); items.push([p.id, p]); });
    (J.data || []).forEach(d => { const bad = (c, x) => { if (x && typeof x === 'object' && (x.sure || x.weight || x.alt)) dup.push(`${c} 寫了 sure／weight／alt：資料、欄位、頁不單獨請人確認，要人決定的事寫成一條原則`); }; bad(d.id, d); (d.fields || []).forEach(f => bad(`${d.id}.${f && f.id}`, f)); });
    (J.pages || []).forEach(p => { if (p.sure || p.weight || p.alt) dup.push(`頁 ${p.id} 寫了 sure／weight／alt：資料、欄位、頁不單獨請人確認，要人決定的事寫成一條原則`); });
    items.forEach(([c, x]) => { if (x.weight && !['重', '輕'].includes(x.weight)) dup.push(`${c} 的 weight 只能寫「重」或「輕」`); });
    (J.principles || []).forEach(p => { if (p.data && !(J.data || []).some(d => d.id === p.data)) dup.push(`原則 ${p.id} 的 data 寫 ${p.data}，沒有這種資料`); });
    (J.numbers || []).forEach(x => { if (!x.id || !x.text) dup.push('numbers 每一筆都要有 id 和 text'); else if (codes.has(x.id)) dup.push(`numbers 的 ${x.id} 跟別的東西重名`); if (x.data && !(J.data || []).some(d => d.id === x.data)) dup.push(`numbers 的 ${x.id} 的 data 寫 ${x.data}，沒有這種資料`); }); }
  // analyses：主管問一份資料的整體時看什麼。維度、數值是程式統計引擎的名字，這裡只擋結構；對不對得上由專案的測試對程式擋
  { const R_IDS = new Set((J.roles || []).map(r => r.id)), FORMS = ['rank', 'share', 'trend'], seen = new Set();
    const roleOk = rs => rs === undefined || (Array.isArray(rs) && rs.length && rs.every(r => R_IDS.has(r)));
    (J.analyses || []).forEach((a, i) => { const who = a && a.id ? `analyses 的 ${a.id}` : `analyses 第 ${i + 1} 筆`;
      if (!a || !a.id || !/^analysis_[a-z0-9_]+$/.test(a.id)) dup.push(`${who}：id 要寫成 analysis_英文`);
      else if (seen.has(a.id)) dup.push(`${who} 重複了`); else seen.add(a.id);
      if (!a || !a.name || !a.text) dup.push(`${who}：要有 name（短名）和 text（一句：問整體時看什麼）`);
      if (!a || !a.metric) dup.push(`${who}：要寫 metric（程式裡那份統計的 id）`);
      if (!a || !(J.data || []).some(d => d.id === a.data)) dup.push(`${who} 的 data 寫 ${a && a.data}，沒有這種資料`);
      if (a && !roleOk(a.roles)) dup.push(`${who} 的 roles 要是角色 id 的陣列`);
      const views = (a && a.views) || [], kpis = (a && a.kpis) || [];
      if (!Array.isArray(views) || !Array.isArray(kpis) || !(views.length + kpis.length)) dup.push(`${who}：views（圖）、kpis（指標卡）至少要有一種，都是陣列`);
      (Array.isArray(kpis) ? kpis : []).forEach((k, j) => { if (!k || !k.measure || !k.name) dup.push(`${who} 的 kpis 第 ${j + 1} 筆要有 measure 和 name`); });
      (Array.isArray(views) ? views : []).forEach((v, j) => { const w = `${who} 的 views 第 ${j + 1} 筆`;
        if (!v || !v.dim || !v.measure || !v.name) { dup.push(`${w}：要有 dim、measure、name`); return; }
        if (!FORMS.includes(v.form)) dup.push(`${w} 的 form 只能是 rank（前幾名）、share（佔比）、trend（趨勢）`);
        if (!roleOk(v.roles)) dup.push(`${w} 的 roles 要是角色 id 的陣列`);
        if (v.highlight && !['self', 'my_org'].includes(v.highlight)) dup.push(`${w} 的 highlight 只能是 self（問的人自己）或 my_org（問的人的組織）`);
        if (v.from && !v.note) dup.push(`${w} 從別份統計（from）拿：要寫 note 講口徑差在哪`); });
      // examples：助理開場給這些角色的範例問法（點了就問）
      if (a && a.examples !== undefined && (!Array.isArray(a.examples) || a.examples.some(e => !e || !String(e.q || '').trim() || !roleOk(e.roles) || !e.roles)))
        dup.push(`${who} 的 examples 每一筆要有 q（一句問法）和 roles（給哪些角色當開場範例）`); }); }
  (J.principles || []).forEach(p => { if (noWhy(p)) dup.push(`原則 ${p.id || p.text} 標了 AI 推的，但沒寫根據（basis）或 AI 的理由（reason）`); });
  // 權限的範圍：同一頁、不同角色、看得到哪幾筆
  (J.pages || []).forEach(p => Object.keys(p.scope || {}).forEach(r => { if (!(J.roles || []).some(x => x.id === r)) dup.push(`頁 ${p.id} 的 scope 寫到的角色 ${r} 不存在`); }));
  const add = (id, what) => { if (!id) return; if (seen.has(id)) dup.push(`${id}（${seen.get(id)} 與 ${what}）`); else seen.set(id, what); };
  (J.roles || []).forEach(r => add(r.id, '角色 ' + r.name));
  (J.modules || []).forEach(m => add(m.id, '模組 ' + m.name));
  (J.data || []).forEach(d => add(d.id, '資料 ' + d.name));
  (J.pages || []).forEach(p => add(p.id, '頁 ' + p.name));
  (J.principles || []).forEach(p => add(p.id, '原則 ' + p.text));
  (J.data || []).forEach(d => { const seen2 = new Set(); (d.fields || []).forEach(f => { if (f && typeof f === 'object' && f.id) { if (seen2.has(f.id)) dup.push(`${d.id}.${f.id}（${d.name} 的欄位重複）`); seen2.add(f.id); } }); });
  (J.data || []).forEach(d => (d.fields || []).forEach(f => { if (f && typeof f === 'object' && f.ref && !(J.data || []).some(x => x.id === f.ref)) dup.push(`${d.id}.${f.id || f.text} 引用的 ${f.ref} 不存在`); }));
  // 功能（feature）：誰、做什麼。role 要是角色（或 system）；用到的頁要存在；別的東西指到的功能要存在
  (J.features || []).forEach(st => { add(st.id, '功能 ' + st.text);
    if (st.role !== 'system' && !(J.roles || []).some(r => r.id === st.role)) dup.push(`功能 ${st.id} 的 role ${st.role} 不是角色 id`);
    (st.pages || []).forEach(pg => { if (!(J.pages || []).some(x => x.id === pg)) dup.push(`功能 ${st.id} 用到的頁 ${pg} 不存在`); });
    if (noWhy(st)) dup.push(`功能 ${st.id} 標了 AI 推的，但沒寫根據（basis）或 AI 的理由（reason）`); });
  { const sid = new Set((J.features || []).map(x => x.id)), chk = (c, x) => { if (x && typeof x === 'object' && x.feature && !sid.has(x.feature)) dup.push(`${c} 的 feature 寫 ${x.feature}，沒有這個功能`); };
    (J.principles || []).forEach(x => chk(x.id, x)); (J.pages || []).forEach(x => chk(x.id, x)); (J.data || []).forEach(d => { chk(d.id, d); (d.fields || []).forEach(f => chk(`${d.id}.${f && f.id}`, f)); }); }
  // 一件事一個詞（2026-10-12 使用者定）：按鈕名就是動詞（停售、離職、成交、核銷），不寫「改成 X」「標成 X」、不帶括號說明（條件寫在規則或 lock）。
  //   轉到某個狀態的按鈕，名字就用那個狀態的詞（去掉「已」：已核銷 → 核銷）；轉回第一個狀態的（復職、改了成交過的單再儲存）自己取詞
  { const BAD = /改成|標成|變成|[（()]/, verb = s => String(s || '').replace(/^已/, '').replace(/中$/, '');
    (J.features || []).forEach(st => { if (BAD.test(st.name || '')) dup.push(`功能 ${st.id} 的名稱「${st.name}」：動作就寫動詞（停售、離職、成交），不寫「改成」「標成」、不帶括號`); });
    (J.pages || []).forEach(p => (p.actions || []).forEach(a => { if (typeof a !== 'object') return; if (BAD.test(a.label || '')) { dup.push(`頁 ${p.id} 的按鈕「${a.label}」：按鈕名只寫動詞加受詞，不寫「改成」「標成」、不帶括號（條件寫在規則或 lock）`); return; }
      (a.turns || []).forEach(t => { const did = t.data || p.data; if (did !== p.data || !t.from || t.from === t.to) return; const sts = ((J.data || []).find(x => x.id === did) || {}).states || []; if (!sts.length || sts[0].id === t.to) return;
        // 往回轉的（退回、重新生產）自己取詞；狀態是「生產中」，按鈕叫「生產」；「完成審核」轉到「已審核」也算同一個詞
        if (sts.findIndex(o => o.id === t.to) < sts.findIndex(o => o.id === t.from)) return;
        const o = sts.find(o => o.id === t.to); if (!o) return; const v = verb(o.text); if (!String(a.label).startsWith(v) && !String(a.label).startsWith('完成' + v)) dup.push(`頁 ${p.id} 的按鈕「${a.label}」轉到「${o.text}」：按鈕名用那個狀態的詞，「${v}」開頭`); }); })); }
  // 系統總覽：每種資料歸得到；被選來用的要有功能維護它；有狀態的主要資料要有 life（一句白話：從開始到結束經過哪些狀態）
  (J.data || []).forEach(d => { const k = DCLASS[d.id], pgs = (J.pages || []).filter(p => p.data === d.id).map(p => p.id), used = (J.features || []).some(st => (st.pages || []).some(id => pgs.includes(id)));
    if (k === 'main' && statesOf(d).length && !String(d.life || '').trim()) dup.push(`資料 ${d.id} 是有狀態的主要資料，要寫 life：一句白話講它從開始到結束經過哪些狀態`);
    if (k === 'pick' && !used) dup.push(`資料 ${d.id} 歸不到：沒有動作改它、沒有動作產生它，也沒有功能維護它`); });
  // 每個狀態都要有東西轉到它：按鈕的 turns、系統步驟 auto，或在那個選項寫 by（一句：怎麼來的，例「跟著底下的訂單算」）
  (J.data || []).forEach(d => (d.states || []).forEach(o => { const hit = (J.pages || []).some(p => (p.actions || []).some(a => typeof a === 'object' && (a.turns || []).some(t => (t.data || p.data) === d.id && t.to === o.id))) || (d.auto || []).some(a => a.to === o.id);
    if (!hit && !String(o.by || '').trim()) dup.push(`資料 ${d.id} 的狀態「${o.text}」沒有按鈕或系統步驟會轉到它：補 turns，或在選項寫 by（怎麼來的）`); }));
  // 根據（basis）要照抄得到：在意圖功能.md 或原話裡找得到那一句（舊專案還有功能清單、頁面清單）；寫「畫面：」（舊的「原型：」）開頭的不查
  { const dir = path.dirname(src), norm = t => String(t || '').replace(/\s+/g, ''); const read = f => fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
    const saidDir = path.join(dir, '原話'); const pool = norm([read(INTENT_MD || ''), read(path.join(dir, '功能清單.md')) || read(path.join(dir, '意圖清單.md')), read(path.join(dir, '頁面清單.md')), ...(fs.existsSync(saidDir) ? fs.readdirSync(saidDir).filter(f => f.endsWith('.md')).map(f => read(path.join(saidDir, f))) : [])].join('\n'));
    // 根據也可以是專案裡的文件（既有系統的手冊、規則）：「docs/…/x.md」「docs/…/x.md §段落」或「docs/…/x.md §段落：照抄的那句」（檔名可以有空白）。檔要在、有寫段落就要在檔裡找得到（2026-10-22 ns-erp：手冊才是人寫的根據）
    const DOC = /^((?:[^\/\s§]+\/)+[^\/§]*?\.md)(?:\s*§?\s*(.*))?$/, docTxt = {}, docOf = f => { if (docTxt[f] === undefined) { const at = [ROOT, dir].filter(Boolean).map(r => path.join(r, f)).find(x => fs.existsSync(x)); docTxt[f] = at ? norm(fs.readFileSync(at, 'utf8').normalize('NFKC')) : null; } return docTxt[f]; };
    const docBad = q => { const m = String(q).match(DOC); if (!m) return null; const t = docOf(m[1]); if (t === null) return `文件 ${m[1]} 不在`; if (!String(m[2] || '').trim()) return ''; const [sec, ...rest] = m[2].split(/[：:]/), quote = rest.join('：'), key = String(sec).split(/[\s、，,。．.／/（）()①-⑳0-9A-Za-z#\-—–「」『』]+/).filter(w => w.length >= 2).sort((x, y) => y.length - x.length)[0] || sec;
      return t.includes(norm(String(key).normalize('NFKC'))) || (quote && t.includes(norm(quote.normalize('NFKC')))) ? '' : `文件 ${m[1]} 裡找不到「${sec}」`; };   // 段落名常是改寫過的標題（帶編號、Panel ②），取最長的那段字找
    allItems.forEach(x => (Array.isArray(x.basis) ? x.basis : x.basis ? [x.basis] : []).forEach(q => { const d = docBad(q); if (d) dup.push(`${x.id || x.label} 的根據：${d}（「${q}」）`); }));
    // 意圖功能.md、原話都還沒有，照抄的根據就一定找不到：一樣擋（2026-10-22 稽核：原本整段不查）
    allItems.forEach(x => (Array.isArray(x.basis) ? x.basis : x.basis ? [x.basis] : []).forEach(q => { if (!/^(原型|畫面)[：:]/.test(q) && docBad(q) === null && !pool.includes(norm(q))) dup.push(`${x.id || x.label} 的根據找不到：「${q}」（要照抄意圖功能.md、原話裡的那一句，或寫「docs/…md §段落」指到專案裡的文件）`); })); }
  // 原話：intents/原話/ 底下有檔案，就要每條你講的功能都指得到原話裡的一句（said）；指不到的標 AI 推的
  { const said = path.join(path.dirname(src), '原話');
    if (fs.existsSync(said) && fs.statSync(said).isDirectory()) { const norm = t => String(t || '').replace(/\s+/g, ''); const all = fs.readdirSync(said).filter(f => f.endsWith('.md')).map(f => norm(fs.readFileSync(path.join(said, f), 'utf8'))).join('\n');
      // 寫了 said 就要找得到（人確認清單的 dec 也一樣）；人講的（src）一定要寫（2026-10-22 稽核：原本只查 src）
      (J.features || []).forEach(st => { if (!String(st.said || '').trim() && st.mark && st.mark !== 'src') return; if (!String(st.said || '').trim()) dup.push(`功能 ${st.id} 標成人講的，要寫 said：原話裡的哪一句`); else if (!all.includes(norm(st.said))) dup.push(`功能 ${st.id} 的 said 在原話裡找不到：「${st.said}」`); }); } }
  // 交接：決定要記是誰定的（角色 id，或 pm＝產品經理）。接手的人才知道要改這條去找誰；「你決定的」換一個人讀就指錯人了
  [...allItems, ...(J.roles || []), ...(J.data || []), ...(J.pages || [])].forEach(x => { if (x.decided && !whoOk(x.decided.who)) dup.push(`${x.id || x.label} 的 decided 要寫 who：誰定的（角色 id，或 pm＝產品經理）`); });
  (J.roles || []).forEach(r => { if (r.decides !== undefined && r.decides !== true) dup.push(`角色 ${r.id} 的 decides 只能寫 true（最後決定的人）`); });
  const SYS = J.system || {};
  if (SYS.problem) dup.push('system.problem 不再使用：痛點寫在每句「一定不能錯」的 happened（發生過的事）');
  (SYS.musts || []).forEach(m => (m.rules || []).forEach(id => { if (!(J.principles || []).some(p => p.id === id)) dup.push(`一定不能錯「${m.text}」寫到的原則 ${id} 不存在`); }));
  if (SYS.out !== undefined) LATE_NOTES.push('提醒：system.out 不再使用（先不做的正本是 意圖功能.md「先不做」，json 不抄、網頁不列），拿掉');
  // about 寫成字串（2026-11-16 重跑：產生器 TypeError 當掉）：擋下來說要寫陣列，先當成一個 id 的陣列往下查，後面的程式不會當
  (SYS.open || []).forEach((x, i) => { if (x && x.about !== undefined && !Array.isArray(x.about)) { dup.push(`system.open「${x.text || `第 ${i + 1} 項`}」的 about 要寫成陣列（例 ["${typeof x.about === 'string' ? x.about : 'feature_x'}"]）`); x.about = typeof x.about === 'string' ? [x.about] : []; } });
  (SYS.open || []).forEach((x, i) => { if (!String(x.text || '').trim()) dup.push(`system.open 第 ${i + 1} 項沒寫 text`); const ab = x.about || []; ab.forEach(id => { if (!(J.features || []).some(f => f.id === id) && !(J.principles || []).some(r => r.id === id) && !(J.pages || []).some(pg => (pg.actions || []).some(a => typeof a === 'object' && a.id === id)) && !(J.data || []).some(d => d.id === id)) dup.push(`system.open「${x.text}」的 about 寫 ${id}，不是功能、業務邏輯、按鈕或資料`); });
    if (x.ask && !whoOk(x.ask)) dup.push(`system.open「${x.text}」的 ask 寫 ${x.ask}，不是角色 id 或 pm（沒寫就是問最後決定的人）`); });
  (J.numbers || []).forEach(x => { if (x.ask && !whoOk(x.ask)) dup.push(`numbers 的 ${x.id} 的 ask 寫 ${x.ask}，不是角色 id 或 pm`); });
  // 頁做到哪由產生器從程式算（2026-10-15 使用者定），不手標
  [...(J.pages || []), ...(J.data || [])].forEach(x => { if (x.built !== undefined) dup.push(`${x.id} 的 built 不再使用：頁做到哪（尚無頁面、只有頁面、接好後端）由產生器從程式算，把它拿掉`); });
  // life 要講到每一個狀態名：人讀這一句就知道它會停在哪些階段。沒有狀態就沒有生命週期（2026-10-25 使用者）：帳戶型的餘額怎麼加減是業務邏輯，跟著誰建、什麼時候刪不掉寫在欄位的 calc 和刪除的規則
  (J.data || []).forEach(d => { if (d.life && !statesOf(d).length) dup.push(`資料 ${d.id} 沒有狀態，就沒有生命週期：life 拿掉（餘額怎麼加減寫成業務邏輯，跟著誰建寫在欄位的 calc，什麼時候刪不掉寫在刪除的規則）`); });
  (J.data || []).forEach(d => { if (!d.life) return; const miss = statesOf(d).filter(o => !d.life.includes(o.text)).map(o => o.text); if (miss.length) dup.push(`資料 ${d.id} 的 life 沒講到狀態：${miss.join('、')}（life 要講到每一個狀態名）`); });
  // 意圖功能.md 已確認的功能清單對系統架構的功能（2026-11-16 使用者）：兩個方向都要對得上，對不上不出頁。
  //   清單一條「誰｜資料：動作、動作」（設計.md 第 1 步）；比的單位是「誰＋資料＋一個動作」：一條清單照「、」拆成幾個動作，
  //   系統架構的功能名也照「、」拆。所以清單一條寫「新增、查看、修改、刪除」、系統架構拆成兩條或合成一條都對得上；動作改了名、漏了一個就對不上。
  //   誰：角色的名字（系統寫「系統」）；資料：功能那種資料的名字，有種類的寫「資料・種類」（只寫資料名也認）。
  //   一、清單的每一個動作，系統架構要有那個誰、那種資料、名字含這個動作的功能；二、人確認過的功能（mark 是 dec），每一個動作要在清單裡。
  //   AI 推論、人還沒確認的功能（ai）不用在清單；骨架帶的功能（骨架.json 的 id、decided 寫骨架帶的）不在意圖裡，不比。
  //   「先不做」「待釐清」不比：只看已確認那一段裡每件意圖底下「功能」那一串。
  //   還沒建系統架構（系統架構裡只有骨架帶的功能）：清單的功能找不到不擋，記進 PENDING_FNS，功能頁照清單列出來；
  //   人說「建立系統架構」之後（系統架構有了這套系統自己的功能），清單有、系統架構沒有的照樣擋。
  function intentFeatureCheck(lines) {
    const a = lines.findIndex(l => /^##\s*(已確認|討論好的)\s*$/.test(l)); if (a < 0) return;
    const items = []; let it = null, inFn = false;
    for (let k = a + 1; k < lines.length && !/^##\s/.test(lines[k]); k++) { const l = lines[k];
      if (/^###\s/.test(l)) { it = /^###\s*先不做/.test(l) ? null : l.replace(/^###\s*/, '').replace(/[（(][^）)]*[）)]\s*$/, '').trim(); inFn = false; continue; }
      if (!it) continue;
      if (/^功能/.test(l.trim())) { inFn = true; continue; }
      if (!inFn) continue;
      const m = l.match(/^\s*[-*]\s+(.+?)\s*[｜|]\s*(.+?)\s*[：:]\s*(.+?)\s*$/);
      if (m) { items.push({ it, line: l.replace(/^\s*[-*]\s+/, '').trim(), who: m[1], data: m[2], acts: m[3].split(/[、,，]\s*/).map(x => x.trim()).filter(Boolean) }); continue; }
      if (l.trim() && !/^\s*[-*]\s/.test(l)) inFn = false; }
    if (!items.length && !(J.features || []).some(f => f.mark === 'dec')) return;
    const rn = id => id === 'system' ? '系統' : ((J.roles || []).find(r => r.id === id) || {}).name || id;
    const dOf = st => { const d = (J.data || []).find(x => x.id === st.data); if (d) return d; const ps = (st.pages || []).map(id => (J.pages || []).find(p => p.id === id)).filter(Boolean), p = ps.find(x => x.kind !== 'widget') || ps[0]; return p ? (J.data || []).find(x => x.id === p.data) : null; };
    const varOf = (st, d) => { if (!st.variant || !d) return ''; for (const f of d.fields || []) for (const o of (f && f.options) || []) if (o && o.id === st.variant) return o.text || ''; return ''; };
    const acts = st => String(st.name || '').split(/[、,，]\s*/).map(x => x.trim()).filter(Boolean);
    const F = (J.features || []).map(st => { const d = dOf(st), v = varOf(st, d); return { st, who: rn(st.role), names: d ? [d.name, ...(v ? [`${d.name}・${v}`] : [])] : [], acts: acts(st) }; });
    const fits = (x, y) => x.who === y.who && y.names.includes(x.data);
    const skel = st => SKELETON_IDS.has(st.id) || /骨架帶的/.test(String((st.decided || {}).reason || ''));
    const notBuilt = !(J.features || []).some(f => !skel(f)); PENDING_FNS.length = 0;
    items.forEach(x => { const miss = x.acts.filter(w => !F.some(f => fits(x, f) && f.acts.includes(w))); if (!miss.length) return;
      if (notBuilt) { PENDING_FNS.push({ it: x.it, who: x.who, data: x.data, acts: miss }); return; }
      const near = F.filter(f => fits(x, f)).map(f => `${f.st.id}「${f.st.name}」`);
      // 同一種資料、同一個動作，系統架構是另一個人做的（2026-11-16 課程：清單寫「店員｜訂單：出貨時傳 LINE 通知客戶」，那是系統做的）
      const other = F.filter(f => f.who !== x.who && f.names.includes(x.data) && miss.some(w => f.acts.includes(w))).map(f => `「${f.who}｜${x.data}：${f.st.name}」`);
      dup.push(`${INTENT_NAME}「${x.it}」底下的功能「${x.line}」，系統架構找不到「${x.who}｜${x.data}：${miss.join('、')}」${near.length ? `（同一個人、同一種資料的功能有 ${near.join('、')}）` : ''}${other.length ? `（系統架構有 ${[...new Set(other)].join('、')}，是另一個人做的：清單的誰要跟系統架構一樣，系統自己做的寫「系統」）` : ''}：功能改了名就兩邊一起改，漏了就補進系統架構`); });
    if (PENDING_FNS.length) LATE_NOTES.push(`${INTENT_NAME} 已確認的功能有 ${PENDING_FNS.length} 條還沒建進系統架構，網頁的功能頁先照清單列出來。人說「建立系統架構」才往下建（設計.md 第 3 步），不自己接著建、不為了出頁先補資料或頁面`);
    F.filter(f => f.st.mark === 'dec' && !skel(f.st)).forEach(f => { const miss = f.acts.filter(w => !items.some(x => x.who === f.who && f.names.includes(x.data) && x.acts.includes(w))); if (!miss.length) return;
      dup.push(`功能 ${f.st.id}「${f.who}｜${f.names[f.names.length - 1] || '?'}：${f.st.name}」標了人確認過（dec），${INTENT_NAME} 已確認的功能清單裡沒有「${f.who}｜${f.names[f.names.length - 1] || '?'}：${miss.join('、')}」：人確認的功能寫進那件意圖底下的功能清單，人還沒確認就標 ai`); }); }
  // 意圖功能.md（舊專案是功能清單.md）：「先不做」「待釐清」都不對 json，只數進總覽（OUT_N、UNSETTLED）
  //   檔名（2026-11-16）：意圖功能.md；舊專案的 意圖.md 照樣讀、照樣檢查（提醒改名）；兩個都在就擋。更舊的功能清單.md、意圖清單.md 只當根據的出處，不比件數、不比功能
  if (INTENT_BOTH) dup.push(`intents/ 裡同時有 ${INTENT_NEW} 和 ${INTENT_OLD}：正本只能一份（現在讀的是 ${INTENT_NEW}，${INTENT_OLD} 改了也不算）。把 ${INTENT_OLD} 還沒搬過去的內容併進 ${INTENT_NEW}，再刪掉 ${INTENT_OLD}`);
  else if (INTENT_MD && INTENT_NAME === INTENT_OLD) LATE_NOTES.push(`提醒：intents/${INTENT_OLD} 改名叫 ${INTENT_NEW} 了（放的是意圖和人確認過的功能，檔內格式不變）：git mv intents/${INTENT_OLD} intents/${INTENT_NEW}`);
  { const dir = path.dirname(src), cands = [INTENT_MD, ...['功能清單.md', '意圖清單.md'].map(x => path.join(dir, x))].filter(Boolean), f = cands.find(x => fs.existsSync(x)), isIntent = !!f && f === INTENT_MD;
    if (!f && (SYS.intents || []).length) LATE_NOTES.push(`提醒：系統架構寫了 ${(SYS.intents || []).length} 件意圖，intents/ 裡沒有 ${INTENT_NEW}：意圖和功能的正本是 ${INTENT_NEW}，照 設計.md 第 1 步建一份（從 system.intents 抄）`);
    if (f) { const lines = fs.readFileSync(f, 'utf8').split('\n');
      // 意圖：意圖功能.md 已確認的每一件（「### 誰｜工作」）都要在 system.intents
      if (isIntent) { const ni = (() => { const a = lines.findIndex(l => /^##\s*(已確認|討論好的)\s*$/.test(l)); if (a < 0) return 0; let n = 0; for (let k = a + 1; k < lines.length && !/^##\s/.test(lines[k]); k++) if (/^###\s+\S+[｜|]/.test(lines[k])) n++; return n; })();
        if ((ni > 0 || (SYS.intents || []).length) && ni !== (SYS.intents || []).length) dup.push(`${INTENT_NAME} 已確認的有 ${ni} 件意圖（標題寫「### 誰｜工作」才數得到），system.intents 有 ${(SYS.intents || []).length} 件：每一件都要進 intents（who、job、pain、output）`);
        intentFeatureCheck(lines); } } }
  // system.intents：誰來使用要是角色、三樣都要寫
  (SYS.intents || []).forEach((x, i) => { const n = `system.intents 第 ${i + 1} 件`; if (!(J.roles || []).some(r => r.id === x.who)) dup.push(`${n} 的 who 寫 ${x.who || '（沒寫）'}，不是角色 id`);
    ['job', 'pain', 'output'].forEach(k => { if (!String(x[k] || '').trim() && !(k === 'pain' && x.pain === null)) dup.push(`${n} 沒寫 ${k}（${{ job: '他要做的工作', pain: '想解決的痛點；說不出就寫 null', output: '想要的結果' }[k]}）`); }); });
  // 外部系統：每筆 id、name、does、features（都要存在）、down、code 齊；id 不跟別的東西重名
  { const all = new Set([...(J.features || []), ...(J.data || []), ...(J.pages || []), ...(J.principles || []), ...(J.roles || []), ...(J.modules || [])].map(x => x.id)), seenX = new Set();
    EXTS.forEach((x, i) => { const tag = `外部系統 ${x.id || `第 ${i + 1} 筆`}`;
      if (!x.id || !/^[a-z][a-z0-9_]*$/.test(x.id)) dup.push(`${tag}：id 要寫，小寫英文、數字、底線`);
      else if (seenX.has(x.id) || all.has(x.id)) dup.push(`${tag}：id 跟別的東西重名`); seenX.add(x.id);
      ['name', 'does', 'down'].forEach(k => { if (!String(x[k] || '').trim()) dup.push(`${tag}：要寫 ${k}（${{ name: '人叫它什麼', does: '這套系統拿它做什麼，一句', down: '它不通時系統怎麼辦，一句；人要決定的事，推論的標 mark、寫 reason' }[k]}）`); });
      if (!Array.isArray(x.code) || !x.code.length || x.code.some(c => typeof c !== 'string' || !c.trim())) dup.push(`${tag}：要寫 code[]（程式裡它叫什麼：套件名或模組路徑，例 boto3、google.genai）`);
      (x.features || []).forEach(id => { if (!(J.features || []).some(f => f.id === id)) dup.push(`${tag} 的 features 寫 ${id}，沒有這條功能`); });
      if (!(x.features || []).length) dup.push(`${tag}：要寫 features[]（哪幾條功能用到它）`); });
    // 程式有接、系統架構沒寫：掃後端的 import。反過來，寫了的 code 程式裡找不到也提醒
    const backFiles = Object.entries(NOWS.files).filter(([f]) => f.startsWith(CODE.back + '/') && STACK.isBackCode(f));
    if (backFiles.length) { const seenLib = new Map(), usedCode = new Set();
      backFiles.forEach(([f, t]) => { for (const mod of STACK.importedModules(t)) {
        EXTS.forEach(x => (x.code || []).forEach(c => { if (libMatch(mod, c)) usedCode.add(c); }));
        KNOWN_LIBS.forEach(([lib, desc]) => { if (libMatch(mod, lib) && !EXTS.some(x => (x.code || []).some(c => libMatch(mod, c))) && !seenLib.has(lib)) seenLib.set(lib, { desc, f }); }); } });
      seenLib.forEach(({ desc, f }, lib) => LATE_NOTES.push(`提醒：程式有接 ${lib}（${desc}；${shortCode(f)}），系統架構沒寫它是哪個外部系統：system.external 加一筆（id、name、does、features、down、code）`));
      EXTS.forEach(x => (x.code || []).forEach(c => { if (!usedCode.has(c)) LATE_NOTES.push(`提醒：外部系統 ${x.id} 的 code「${c}」後端程式裡沒有 import 它：拿掉，或改成程式裡真的用的名字`); })); } }
  // 換成假的（2026-10-15 使用者定，YC 踩過的坑：AI 為了讓測試過，把被測的東西 mock 掉）：同名測試 test_rule_x／test_act_x 要真的走到那條業務邏輯，
  //   不准 patch 掉自己專案的 model、計算、檢查。可以換掉的只有外部系統（system.external 的 code）和時間、亂數（那不是業務邏輯）。擋下來不出頁
  //   背景任務的派工（.delay、.apply_async）也可以換：那是骨架的佇列，不是業務邏輯；任務本身的函式不行
  { const OK = ['time', 'datetime', 'timezone', 'now', 'today', 'sleep', 'random', 'uuid', 'uuid4', 'delay', 'apply_async', 'send_task', 'environ'];
    //   專案自己包的外部系統（S3 的 storage class、client 函式）寫在外部系統的 fakes；專案自己的派工（不是 celery 的 .delay）寫在 code.queue
    const hit = (t, segs, c) => t === c || t.startsWith(c + '.') || t.includes('.' + c + '.') || t.endsWith('.' + c) || segs.includes(c.split('.').pop());
    const okTarget = t => { const segs = String(t).split('.'); return OK.includes(segs[segs.length - 1]) || OK.includes(segs[0]) || EXTS.some(x => [...(x.code || []), ...(x.fakes || [])].some(c => hit(t, segs, c))) || (CODE.queue || []).some(c => hit(t, segs, c)); };
    TEST_BODIES.forEach(({ file, text: own, ctx }, name) => { const bad = [], text = own + '\n' + (ctx || '');
      for (const m of text.matchAll(/^\s*(?!self\.)([A-Za-z_][\w.]*\.\w+)\s*=\s*(?:lambda\b|(?:mock\.)?(?:Magic)?Mock\()/gm)) { if (!okTarget(m[1])) bad.push(m[1]); }
      // self.client.patch(…) 是 HTTP 的 PATCH，不算：patch 前面不能是「.」（mock.patch、mocker.patch 整個算一組）
      // 測試自己定義了叫 patch 的函式（打 HTTP PATCH 的小幫手），光寫 patch( 的就是在叫它，不算 mock
      const ownPatch = /^\s*def patch\(/m.test(text);
      // patch.object(模組, 'ALL_CAPS') 換的是設定才算數（路徑、金鑰、網址這種）；REMIND_DAYS 這種業務數值換掉就是換掉業務邏輯（2026-10-22 稽核）
      const CONF = /(PATH|DIR|URL|URI|KEY|TOKEN|SECRET|HOST|BUCKET|ENDPOINT|TIMEOUT|EMAIL|DEBUG|REGION|PORT)/;
      // from unittest.mock import patch as p：改了名字的 patch 一樣查
      const alias = [...text.matchAll(/import\s+[^\n]*\bpatch\s+as\s+(\w+)/g)].map(m => m[1]), PATCH = ['patch', ...alias].join('|');
      for (const m of text.matchAll(new RegExp(`(?<![\\w.])((?:unittest\\.)?mock\\.|mocker\\.)?(${PATCH})(\\.object|\\.dict|\\.multiple)?\\(\\s*(?:['"]([^'"]+)['"]|([\\w.]+))(?:\\s*,\\s*['"]([A-Za-z_]\\w*)['"])?`, 'g'))) { if (ownPatch && !m[1] && m[2] === 'patch') continue; if (m[3] === '.object' && m[6] && /^[A-Z][A-Z0-9_]*$/.test(m[6]) && CONF.test(m[6])) continue; const t = (m[4] || m[5]) + (m[3] === '.object' && m[6] ? '.' + m[6] : ''); if (!okTarget(t)) bad.push(t); }
      // setattr(模組, '名字', 假的)：跟 patch 一樣是換掉（self 自己的屬性不算）
      for (const m of text.matchAll(/(?<![\w.])setattr\(\s*([\w.]+)\s*,\s*['"](\w+)['"]/g)) { if (m[1] === 'self') continue; const t = `${m[1]}.${m[2]}`; if (!okTarget(t)) bad.push(t); }
      for (const m of text.matchAll(/monkeypatch\.setattr\(\s*(?:['"]([^'"]+)['"]|([\w.]+))/g)) { const t = m[1] || m[2]; if (!okTarget(t)) bad.push(t); }
      if (/\b(MagicMock|Mock)\(/.test(text) && !bad.length && !/patch/.test(text)) bad.push('MagicMock');
      if (bad.length) CODE_DRIFT.push(`${file} 的 ${name} 把 ${[...new Set(bad)].join('、')} 換成假的：同名測試要走真的業務邏輯，只能換掉外部系統${EXTS.length ? `（${EXTS.map(x => x.name).join('、')}）` : '（系統架構還沒寫任何外部系統）'}和時間、亂數、背景任務的派工`); }); }
  // 驗收案例：每則屬於一條功能（feature），是那條功能可以重複用的劇本：去哪一頁、先準備、做什麼、應該看到、驗的是哪幾條。
  //   是功能對話框裡的例子、知識庫的情境，不是人一則一則走的驗收（驗收看 E2E）；功能改了，AI 改劇本
  { const ids = new Set([...(J.features || []).map(x => x.id), ...(J.principles || []).map(x => x.id), ...(J.pages || []).flatMap(p => (p.actions || []).filter(a => typeof a === 'object' && a.id).map(a => a.id)),
      // 欄位也可以是驗的對象（例：運費的算法寫在欄位上），寫 資料.欄位
      ...(J.data || []).flatMap(d => (d.fields || []).filter(f => f && typeof f === 'object' && f.id).map(f => `${d.id}.${f.id}`))]), seenC = new Set();
    const actIds = new Set((J.pages || []).flatMap(p => (p.actions || []).filter(a => typeof a === 'object' && a.id && ((a.turns || []).length || (a.makes || []).length || (a.changes || []).length)).map(a => a.id)));
    const covered = new Set();
    (J.cases || []).forEach((c, i) => { const n = c.id || `第 ${i + 1} 則`;
      if (!c.id) dup.push(`cases 第 ${i + 1} 則沒有 id`); else if (seenC.has(c.id)) dup.push(`案例 ${c.id} 重複`); else seenC.add(c.id);
      // 從頭走到想要的結果的那一則標 intent：第幾件意圖（system.intents 的順序，1 起算）
      if (c.intent !== undefined && !(Number.isInteger(c.intent) && c.intent >= 1 && c.intent <= ((J.system || {}).intents || []).length)) dup.push(`案例 ${c.id} 的 intent 寫 ${c.intent}：要寫第幾件意圖（1 到 ${((J.system || {}).intents || []).length}）`);
      if (!(J.features || []).some(st => st.id === c.feature)) dup.push(`案例 ${n} 要寫 feature（驗哪一條功能），${c.feature || '沒寫'} 不是功能`);
      ['from', 'status', 'checked', 'note', 'expect', 'verifies'].forEach(k => { if (c[k] !== undefined) dup.push(`案例 ${n} 的 ${k} 不再使用：應該看到、驗的是哪幾條寫在每一步（steps[].see、steps[].verifies）；驗收看 E2E，人看過哪一版記在 驗收紀錄.json`); });
      if (!(J.pages || []).some(p => p.id === c.page)) dup.push(`案例 ${n} 的 page 寫 ${c.page}，沒有這一頁`);
      ['title', 'given'].forEach(k => { if (!String(c[k] || '').trim()) dup.push(`案例 ${n} 沒寫 ${k}`); });
      if (!Array.isArray(c.steps) || !c.steps.length) dup.push(`案例 ${n} 沒寫 steps：一步一個 { do, see, verifies }`);
      else c.steps.forEach((s, k) => { if (!s || typeof s !== 'object' || !String(s.do || '').trim() || !String(s.see || '').trim()) return dup.push(`案例 ${n} 第 ${k + 1} 步要有 do（做什麼）和 see（應該看到）`);
        (s.verifies || []).forEach(id => { if (!ids.has(id)) dup.push(`案例 ${n} 第 ${k + 1} 步驗的 ${id} 不存在`); else covered.add(id); }); }); });
    // 每條規則、每顆會改狀態或產生資料的按鈕，都要有某一步驗它（工程做法有同名測試就算）：沒有的就是沒人會走到的規則（ISTQB 狀態轉換覆蓋：每條轉換走一次）
    //   工程做法畫面上看不到的（2026-11-16 重跑：案例審查說那一步驗錯規則，拿掉就不出頁）：不擋，提醒；每條規則都要同名測試（needsTest），有沒有案例驗都一樣，做那條功能時「還差什麼」會列
    { const engLeft = [];
      (J.principles || []).forEach(p => { if (covered.has(p.id) || p.about === 'sop' || (TEST_NAMES && TEST_NAMES.has(`test_${p.id}`))) return; if (ruleKind(p) === '工程做法') return engLeft.push(p.id); dup.push(`原則 ${p.id} 沒有案例的步驟驗它：在它那條功能的案例補一步（verifies 寫 ${p.id}）`); });
      if (engLeft.length) LATE_NOTES.push(`提醒：${engLeft.length} 條工程做法沒有案例的步驟驗它（${engLeft.slice(0, 6).join('、')}${engLeft.length > 6 ? '…' : ''}）：畫面上看得到的補一步；只在後端、看不到的不用硬掛一步，做那條功能時「還差什麼」會要它的同名測試`); }
    actIds.forEach(id => { if (!covered.has(id)) dup.push(`按鈕 ${id} 會改狀態或產生資料，沒有案例的步驟驗它：補一步（verifies 寫 ${id}）`); });
    // 孤兒測試：程式裡有 test_rule_x／test_act_x／test_page_x，系統架構卻沒有 rule_x／act_x／頁 x，規則拿掉了測試要一起刪
    // 頁的權限（誰看得到）也可以掛同名測試 test_page_<頁 id>：權限只寫在結構（頁、按鈕的 roles），不另寫一條只重述的規則（2026-10-29 ns-erp：砍掉 60 條「某頁只有某部門」的規則）
    const testIds = new Set([...ids, ...(J.pages || []).map(p => p.id)]);
    if (TEST_NAMES) [...TEST_NAMES].filter(t => /^test_(rule|act|page)_/.test(t)).map(t => t.startsWith('test_page_') ? t.slice(10) : t.slice(5)).filter(x => !testIds.has(x)).forEach(x => CODE_DRIFT.push(`程式裡有 test_${x}，系統架構沒有 ${x}：規則拿掉了，測試要一起刪${SKELETON_IDS.has(x) ? `；這條是 lean-stack 骨架帶的（骨架.json 有），從 lean-stack 拉了更新就照 骨架.json 把它加進系統架構（設計.md 第 3 步「拉 lean-stack 的更新」）` : ''}`)); }
  // 版本是上線時打的 git tag，改了什麼由產生器算；人看過哪一版 E2E 記在 驗收紀錄.json。這兩樣不寫在系統架構裡
  if (J.releases) dup.push('releases 不再使用：版本是 ./ops deploy 上線時打的 git tag，改了什麼由產生器算；誰決定、為什麼寫在每一項的 decided');
  (J.features || []).forEach(st => { if (st.checked !== undefined) dup.push(`功能 ${st.id} 的 checked 不再使用：拿掉。驗收看驗收頁的 E2E，人看過一支跑 --seen <E2E 名字> --by <誰>`);
    if (st.hold !== undefined && !String(st.hold || '').trim()) dup.push(`功能 ${st.id} 的 hold 要寫一句原因（這一版為什麼先不上）`); });
  // 驗收紀錄的 e2e 那一塊是人看過哪一版 E2E（--seen 寫的），不是功能
  Object.keys(REC).filter(id => id !== 'e2e').forEach(id => { if (!(J.features || []).some(st => st.id === id)) LATE_NOTES.push(`提醒：驗收紀錄.json 裡的 ${id} 已經不是功能，可以刪掉那一筆`); });
  // 程式的標記：後端每個端點、每個對到資料的 model 都要在標記的區段裡（改了才知道改到哪幾條功能）；標記寫的 id 要存在
  if (ROOT && MARKED) { const sids = new Set((J.features || []).map(x => x.id)), dset = new Set((J.data || []).map(x => x.id)), pascal = id => id.split('_').map(w => w[0].toUpperCase() + w.slice(1)).join('');
    const models = {}; (J.data || []).forEach(d => { models[pascal(d.id)] = d.id; });
    const bizApps = new Set(Object.entries(NOWS.files).filter(([f, t]) => backApp(f) && STACK.isModelFile(f) && t.split('\n').some(l => models[STACK.modelAt(l)])).map(([f]) => backApp(f)));
    const pset = new Set((J.pages || []).map(x => x.id));
    Object.entries(NOWS.files).forEach(([f, t]) => { if (/\/management\//.test(f)) return; t.split('\n').forEach((l, i) => { for (const m of l.matchAll(MENTION_RE)) idList(m[2]).forEach(id => { if (!(m[1] === '功能' ? sids : m[1] === '資料' ? dset : pset).has(id)) CODE_DRIFT.push(`${shortCode(f)} 第 ${i + 1} 行寫的${m[1]} ${id} 不存在`); }); }); });
    if (REGION_MARKED) Object.entries(NOWS.files).forEach(([f, t]) => { if (!regionFile(f)) return; const r = regionsOf(t), lines = t.split('\n'), regionAt = i => r.regions.filter(g => g.from <= i).pop();
      if (!bizApps.has(backApp(f)) || isSharedBack(f)) return;   // 骨架帶的共用程式（code.shared_back，例會員的登入 members/auth.py）不屬於哪條功能，不分區段
      lines.forEach((l, i) => { if (STACK.isEndpointLine(l) && !regionAt(i)) CODE_DRIFT.push(`${shortCode(f)} 第 ${i + 1} 行的端點沒在標記的區段裡：上面加「# 系統架構・功能 <功能 id>」`);
        const mn = STACK.isModelFile(f) ? STACK.modelAt(l) : null; if (mn && models[mn]) { const g = regionAt(i); if (!g || g.kind !== '資料' || !g.ids.includes(models[mn])) CODE_DRIFT.push(`${shortCode(f)} 第 ${i + 1} 行的 ${mn} 沒在「系統架構・資料 ${models[mn]}」的區段裡`); } }); }); }
  // 先不上只給新功能：上一版已經上線的功能被改壞了，要修好或把改壞它的改動撤回，不能藏起來（藏起來等於這一版功能變少）
  if (BASEP && BASEP.json) (J.features || []).forEach(st => { const old = (BASEP.json.features || []).find(x => x.id === st.id); if (st.hold && old && !old.hold) dup.push(`功能 ${st.id} 在 ${LIVE.name} 已經${LIVE_ONLINE ? '上線' : '定版本'}，不能標先不上：被改壞了就修好，或把改壞它的改動撤回`); });
  // 先不上的功能：只有它用的列表頁、詳細頁、報表頁不能在側欄（人點得到，就等於上線了）。跟別的功能共用的頁，AI 把那顆鈕藏起來
  if (APP) { const navTos = {}; CODE.fronts.forEach(x => { const shell = path.join(ROOT || '', x.nav), navT = fs.existsSync(shell) ? fs.readFileSync(shell, 'utf8') : ''; navTos[x.src] = new Set([...navT.matchAll(/['"]([^'"\n]+)['"]/g)].map(m => m[1])); });
    const navOfFile = f => navTos[(frontOf(f) || {}).src] || new Set();
    (J.features || []).filter(st => st.hold).forEach(st => (st.pages || []).forEach(pid => { const p = (J.pages || []).find(x => x.id === pid); if (!p || p.kind === 'widget') return;
      if ((J.features || []).some(o => !o.hold && (o.pages || []).includes(pid))) return;
      (APP.files[pid] || []).forEach(f => { const r = APP.routes[f], navTo = navOfFile(f); if (r && (navTo.has(r) || navTo.has(APP.names[f]))) CODE_DRIFT.push(`功能 ${st.id} 先不上，但它的「${p.name}」（${r}）還在側欄：從 ${path.posix.basename((frontOf(f) || CODE).nav)} 拿掉`); }); })); }
  // 一條功能一個動作：資料的新增、修改、刪除一條；改狀態（停用也算）、產生別的資料的動作各自一條。同一條功能不能同時有建立的鈕和動作的鈕
  { const by = {}; (J.pages || []).forEach(p => (p.actions || []).forEach(a => { if (typeof a !== 'object' || !a.feature) return; const ts = a.turns || [], k = by[a.feature] = by[a.feature] || { make: [], act: [] };
      if (ts.some(t => !t.from)) k.make.push(a.label); else if (ts.some(t => t.from && t.from !== t.to) || (a.makes || []).length) k.act.push(a.label); }));
    Object.entries(by).forEach(([id, k]) => { if (k.make.length && k.act.length) dup.push(`功能 ${id} 同時有建立的鈕（${k.make.join('、')}）和動作的鈕（${k.act.join('、')}）：改狀態、產生別的資料的動作各自一條功能`); }); }
  (J.numbers || []).forEach(x => { if (x.feature && !(J.features || []).some(st => st.id === x.feature)) dup.push(`numbers 的 ${x.id} 的 feature 寫 ${x.feature}，沒有這個功能`); });
  // code 寫的位置要找得到
  if (J.code && ROOT) ['front', 'back', 'back_apps', 'nav', 'logo'].forEach(k => { if (J.code[k] && !fs.existsSync(path.join(ROOT, J.code[k]))) dup.push(`code.${k} 寫的 ${J.code[k]} 找不到（路徑相對專案根 ${path.basename(ROOT)}）`); });
  if (J.code && ROOT && Array.isArray(J.code.fronts)) J.code.fronts.forEach((x, i) => ['src', 'nav'].forEach(k => { if (x && x[k] && !fs.existsSync(path.join(ROOT, x[k]))) dup.push(`code.fronts 第 ${i + 1} 個的 ${k} 寫的 ${x[k]} 找不到（路徑相對專案根 ${path.basename(ROOT)}）`); }));
  if (APP) Object.keys(APP.files).forEach(id => { if (!(J.pages || []).some(p => p.id === id)) CODE_DRIFT.push(`程式 ${APP.files[id].join('、')} 寫了頁 ${id}，系統架構沒有這一頁`); });
  // 詞彙（2026-10-15 使用者定）：一件事一個詞、兩件事不共用一個詞。資料、角色、模組、頁彼此不同名；
  //   不算撞名：頁用它那種資料的名字（「銀行帳號」頁就是銀行帳號的列表）、模組用角色的名字（業務的那一塊叫業務）或它裡面那種資料的名字、不同資料用同一個狀態名（同一個意思）、
  //   記人的資料（kind 是人員或對象）用系統外那個角色的名字（2026-11-21 使用者定：買東西的人叫會員，店裡記他的那一筆資料也叫會員；登入用的那一種照舊叫會員帳號）。系統裡的角色（老闆、店員）不算：員工那種資料不叫「老闆」。
  //   狀態跟別種資料同名擋；跟自己那種資料同名只提醒（看板「待辦」第一欄也叫待辦，詞彙表寫清楚）
  { const own = new Map(), add = (w, o) => { if (!w) return; if (!own.has(w)) own.set(w, []); own.get(w).push(o); };
    (J.roles || []).forEach(r => add(r.name, { k: '角色', id: r.id }));
    (J.modules || []).forEach(m => add(m.name, { k: '模組', id: m.id }));
    (J.data || []).forEach(d => add(d.name, { k: '資料', id: d.id, mod: d.module }));
    (J.pages || []).forEach(p => add(p.name, { k: '頁', id: p.id, data: p.data }));
    own.forEach((xs, w) => { const ds = xs.filter(x => x.k === '資料');
      const outsideRole = xs.some(x => x.k === '角色' && ((J.roles || []).find(r => r.id === x.id) || {}).outside === true);
      const person = x => x.k === '資料' && outsideRole && ['人員', '對象'].includes(((J.data || []).find(d => d.id === x.id) || {}).kind);
      const rest = xs.filter(x => !person(x) && !(x.k === '頁' && ds.length === 1 && x.data === ds[0].id) && !(x.k === '模組' && (xs.some(y => y.k === '角色') || ds.some(d => d.mod === x.id))));
      if (rest.length > 1) dup.push(`「${w}」同時是${rest.map(x => `${x.k} ${x.id}`).join('、')}：兩件事不共用一個詞，改一個名字，舊的說法寫成別名（terms 的 aliases）`); });
    const stateWords = new Set();
    (J.data || []).forEach(d => (d.states || []).forEach(o => { stateWords.add(o.text); (own.get(o.text) || []).forEach(x => {
      if (x.k === '資料' && x.id === d.id) { if (!(J.terms || []).some(t => t && t.text === o.text && String(t.means || '').trim())) LATE_NOTES.push(`提醒：資料「${d.name}」有個狀態也叫「${o.text}」：詞彙表寫清楚這個狀態指什麼（terms 加一筆「${o.text}」的 means）`); }
      else if (!(x.k === '頁' && x.data === d.id)) dup.push(`資料 ${d.id} 的狀態「${o.text}」跟${x.k} ${x.id} 同名：兩件事不共用一個詞`); }); }));
    const T = J.terms || [], tSeen = new Set(), aSeen = new Map(), dIds = new Set((J.data || []).map(d => d.id));
    if (J.terms && !Array.isArray(J.terms)) dup.push('terms 要是陣列：[{ text, means, aliases, data, basis }]');
    T.forEach(t => { if (!t || !t.text) return dup.push('terms 有一筆沒寫 text'); if (tSeen.has(t.text)) dup.push(`詞「${t.text}」寫了兩次`); tSeen.add(t.text);
      if (!own.has(t.text) && !stateWords.has(t.text) && !String(t.means || '').trim()) dup.push(`詞「${t.text}」不是資料、狀態、角色、模組、頁的名字，要寫 means（它是什麼）`);
      if (t.data && !dIds.has(t.data)) dup.push(`詞「${t.text}」的 data 寫 ${t.data}，沒有這種資料`);
      (t.aliases || []).forEach(a => { const onlyPages = own.has(a) && own.get(a).every(x => x.k === '頁');
        if (onlyPages) LATE_NOTES.push(`提醒：頁 ${own.get(a).map(x => x.id).join('、')} 的名字「${a}」是「${t.text}」的別名：畫面上一件事一個詞，頁名改成${t.text}，或把${t.text}改叫${a}`);
        else if (own.has(a) || stateWords.has(a) || T.some(x => x && x.text === a)) dup.push(`別名「${a}」（${t.text}）本身是正式的名字：一件事一個詞，別名只放不用的說法`);
        if (aSeen.has(a)) dup.push(`別名「${a}」對到兩個詞：${aSeen.get(a)}、${t.text}`); aSeen.set(a, t.text); }); }); }
  // 權限對得上程式（見上面「權限一層」）：頁、按鈕寫了 api 才比（還沒寫 api 的系統，先不擋）
  if (ROOT && (J.pages || []).some(p => p.api)) {
    const all = (J.roles || []).map(r => r.id), rName = id => ((J.roles || []).find(r => r.id === id) || {}).name || id, nm = rs => rs.length ? rs.map(rName).join('、') : '沒有人';
    const dRoles = id => { const d = (J.data || []).find(x => x.id === id); return (d && d.roles) || all; };
    const pRoles = p => p.roles || dRoles(p.data), aRoles = (a, p) => a.roles || pRoles(p), norm = rs => [...new Set(rs)].filter(r => r !== 'admin').sort(), same = (a, b) => a.join() === b.join();
    const isGuest = id => !!((J.roles || []).find(r => r.id === id) || {}).guest;
    const want = {}, who = {}, add = (fn, rs, by) => { want[fn] = want[fn] || new Set(); rs.forEach(r => want[fn].add(r)); (who[fn] = who[fn] || []).push(by); };
    (J.pages || []).forEach(p => { (p.api || []).forEach(fn => add(fn, pRoles(p), `頁〈${p.name}〉`)); (p.actions || []).forEach(a => { if (typeof a === 'object') (a.api || []).forEach(fn => add(fn, aRoles(a, p), `〈${p.name}〉的「${a.label}」`)); }); });
    Object.entries(want).forEach(([fn, set]) => { const eps = epOf(fn); if (!eps) return PERM_MISSING.push({ fn, by: who[fn] });
      if (eps.length > 1) return CODE_DRIFT.push(`後端有 ${eps.length} 支端點都叫 ${fn}（${eps.map(e => shortCode(e.f)).join('、')}）：改成不同的名字，或 api 寫 app.函式名（${eps.map(e => `${backApp(e.f)}.${fn}`).join('、')}）才對得到`);
      const e = eps[0], need = norm([...set]), at = `${shortCode(e.f)} 第 ${e.line} 行的 ${fn}`;
      // 不用登入就能打的端點（auth=None）：系統架構要寫訪客（角色 guest: true，還沒登入的人）用得到它，例前台的註冊、看商品（2026-11-16）
      if (e.public) { if (need.some(isGuest)) { PERM_ROWS.push({ k: '後端', at, have: need, need, by: who[fn] }); return; } return CODE_DRIFT.push(`權限對不上：${at} 不用登入就能打，系統架構的${who[fn].join('、')}只給 ${nm(need)}：要給還沒登入的人用，頁或按鈕的 roles 寫訪客（guest: true 的角色）；不然端點拿掉 auth=None`); }
      if (need.some(isGuest)) return CODE_DRIFT.push(`權限對不上：系統架構的${who[fn].join('、')}給訪客（還沒登入的人）用，${at} 卻要登入才打得到：端點寫 auth=None，或 roles 拿掉訪客`);
      if (e.unread) return CODE_DRIFT.push(`讀不出 ${at} 的 require_role 給哪些角色：寫成 require_role(request, Employee.Role.X)、一個大寫常數（BOSS = Employee.Role.BOSS）、*TUPLE 或 'boss'`);
      const have = norm(e.roles || all); PERM_ROWS.push({ k: '後端', at, have, need, by: who[fn] }); if (!same(have, need)) CODE_DRIFT.push(`權限對不上：${at} 讓 ${nm(have)} 打；系統架構的${who[fn].join('、')}寫 ${nm(need)}。照系統架構改程式；要改的是權限，先改系統架構`); });
    // 前端：一頁的路由（同一個檔有好幾個網址就合起來）、側欄那一項，跟頁的 roles 一樣。對話框跟著打開它的頁，不另外比
    if (APP && FRONT_PERMS) { const skip = f => frontSkip(f), pagesIn = f => (J.pages || []).filter(p => p.kind !== 'widget' && (APP.files[p.id] || []).includes(f));
      const byFile = {}; FRONT_PERMS.routes.forEach(r => { if (!skip(r.file)) (byFile[r.file] = byFile[r.file] || []).push(r); });
      Object.entries(byFile).forEach(([f, rs]) => { const have = rs.some(r => !r.roles) ? norm(all) : norm(rs.flatMap(r => r.roles));
        pagesIn(f).forEach(p => { const need = norm(pRoles(p)); PERM_ROWS.push({ k: '路由', at: rs.map(r => r.path).join('、'), have, need, by: [`頁〈${p.name}〉`] }); if (!same(have, need)) CODE_DRIFT.push(`權限對不上：前端路由 ${rs.map(r => r.path).join('、')} 讓 ${nm(have)} 進〈${p.name}〉；系統架構寫 ${nm(need)}（${shortCode(f)}）`); }); });
      FRONT_PERMS.nav.forEach(n => { const r = FRONT_PERMS.routes.find(x => x.path === n.to && (!n.front || !x.front || x.front === n.front)); if (!r || skip(r.file)) return; const have = norm(n.roles || all);
        pagesIn(r.file).forEach(p => { const need = norm(pRoles(p)); PERM_ROWS.push({ k: '側欄', at: n.to, have, need, by: [`頁〈${p.name}〉`] }); if (!same(have, need)) CODE_DRIFT.push(`權限對不上：側欄的 ${n.to} 給 ${nm(have)} 看〈${p.name}〉；系統架構寫 ${nm(need)}（${path.posix.basename((CODE.fronts.find(x => x.src === n.front) || CODE).nav)}）`); }); }); } }
  // 決策紀錄（system.history[]，2026-11-21 使用者定：放進系統架構的 json）：人確認過的東西每加一次、每改一次記一筆，舊的不刪不改；後來又推翻的新記一筆，replaces 寫被取代那一筆的 id
  //   about 可以指到已經拿掉的項目（紀錄留著），所以不查 id 還在不在
  { const H = (J.system && J.system.history) || [], hids = new Set();
    H.forEach((h, i) => { const tag = `決策紀錄第 ${i + 1} 筆${h && h.id ? `（${h.id}）` : ''}`;
      if (!h || typeof h !== 'object' || Array.isArray(h)) { dup.push(`${tag} 要寫成 { id, date, about, was, now, why, who }`); return; }
      if (!String(h.id || '').trim()) dup.push(`${tag} 沒寫 id：照順序 h1、h2…，寫了不改`); else if (hids.has(h.id)) dup.push(`${tag} 的 id 跟前面重複：換下一個號碼`); hids.add(h.id);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(h.date || ''))) dup.push(`${tag} 的 date 寫哪天改的（例 2026-11-21）`);
      if (!Array.isArray(h.about) || !h.about.length) dup.push(`${tag} 的 about 寫動到哪幾項，寫成陣列：功能、資料、規則、頁、按鈕的 id；意圖寫 intent:第幾件（例 ["intent:1"]）`);
      if (!String(h.was || '').trim() && !String(h.now || '').trim()) dup.push(`${tag} 的 was（原本是什麼）、now（改成什麼）至少寫一個：新增的只寫 now，拿掉的只寫 was`);
      if (!String(h.why || '').trim()) dup.push(`${tag} 沒寫 why：為什麼改，照抄人講的那一句`);
      if (!String(h.who || '').trim()) dup.push(`${tag} 沒寫 who：誰定的（角色 id，或 pm）`);
      if (h.replaces && !H.slice(0, i).some(x => x && x.id === h.replaces)) dup.push(`${tag} 的 replaces 寫 ${h.replaces}：前面沒有這一筆`); });
    // 加了、改了沒記（只在 --gate 查：commit 前的 hook 跑的就是它，exit 1 不讓 commit；平常出頁不擋，改到一半也看得到網頁）：
    //   跟上一次 commit 比，人確認過的功能、規則改了或拿掉了，意圖的哪一行改了，這一次要多一筆紀錄指到它。上一次 commit 還沒有系統架構（第一次建）不查
    const OLD = OPT.gate && typeof archAt === 'function' ? archAt('HEAD') : null;
    if (OLD) { const oldH = new Set(((OLD.system && OLD.system.history) || []).map(h => h && h.id)), fresh = new Set(H.filter(h => h && !oldH.has(h.id)).flatMap(h => Array.isArray(h.about) ? h.about : []));
      const need = (id, what) => { if (!fresh.has(id)) dup.push(`${what}，沒有記為什麼：在 system.history 加一筆 { "id": "h${H.length + 1}", "date": 今天, "about": ["${id}"], "was": 原本是什麼, "now": 改成什麼, "why": 照抄人講的那一句, "who": 誰定的 }`); };
      const core = x => stable({ text: x.text, name: x.name, role: x.role, data: x.data });
      [['features', '功能'], ['principles', '規則']].forEach(([k, zh]) => (OLD[k] || []).filter(o => o && o.mark === 'dec' && !(o.decided && o.decided.reason === '骨架帶的')).forEach(o => { const n = (J[k] || []).find(x => x.id === o.id);
        if (!n) need(o.id, `人確認過的${zh} ${o.id} 拿掉了`); else if (core(n) !== core(o)) need(o.id, `人確認過的${zh} ${o.id} 改了`); }));
      const ikey = x => stable({ who: x.who, job: x.job, pain: x.pain, output: x.output });
      ((OLD.system && OLD.system.intents) || []).forEach((o, i) => { const n = ((J.system && J.system.intents) || [])[i]; if (!n) need(`intent:${i + 1}`, `第 ${i + 1} 件意圖拿掉了`); else if (ikey(n) !== ikey(o)) need(`intent:${i + 1}`, `第 ${i + 1} 件意圖改了`); });
      // 新加的也記（2026-11-21 使用者定：每一次往系統架構收都是一筆決策，定版本時照這幾筆分出動到的和沒動到的）：
      //   這一次多了人確認過的功能或規則（骨架帶的不算），這一次至少要多一筆紀錄；不逐項對 about，一次收進來的可以記成一筆
      const added = [['features', '功能'], ['principles', '規則']].flatMap(([k, zh]) => (J[k] || []).filter(n => n && n.mark === 'dec' && !(n.decided && n.decided.reason === '骨架帶的') && !(OLD[k] || []).some(o => o && o.id === n.id)).map(n => `${zh} ${n.id}`));
      if (added.length && !H.some(h => h && !oldH.has(h.id))) dup.push(`新加了人確認過的${added.slice(0, 5).join('、')}${added.length > 5 ? ` 等 ${added.length} 項` : ''}，這一次沒有記決策紀錄：在 system.history 加一筆 { "id": "h${H.length + 1}", "date": 今天, "about": [新加的那幾項的 id], "now": 加了什麼, "why": 為了哪一件意圖的痛點，照抄人講的那一句, "who": 誰定的 }`); } }
  if (dup.length) dataProblems(dup);
})();
