'use strict';
// 出頁之後：印摘要、提醒，把總覽寫進 AGENTS.md
const nPages = PAGES.length;
OUTPUT_CASES.filter(o => !o.cs.length).forEach(o => LATE_NOTES.push(`提醒：意圖 ${o.n}〈${roleName(o.x.who)}｜${o.x.job}〉想要的結果（${o.x.output}）還沒有從頭走到想要的結果的驗收案例：寫一則、標 intent: ${o.n}`));
const nCls = k => J.data.filter(d => DCLASS[d.id] === k).length;
console.log(`出 ${out}：主要資料 ${nCls('main')} 種、被選來用的 ${nCls('pick')} 種、過程中產生的 ${nCls('made')} 種，${J.features.length} 個功能、${J.data.length} 種資料、${nPages} 頁（不含互動元件）\nAI 推論的：${CERT.ask} 項（要問人 ${WAITF} 項${INF.some(r => r.ans && r.state === 'ask' && r.defer) ? `（另有人說過先不決定的 ${INF.filter(r => r.ans && r.state === 'ask' && r.defer).length} 項，照推論做、不再問）` : ''}、工程決定 ${INF.filter(r => r.eng).length} 項、數值 ${todoNums.length} 個）；人決定的：${CERT.ok} 項`);
console.log(`線上：${ONLINE ? ONLINE.name + ' ' + ONLINE.date : 'v0'}${LIVE && !LIVE_ONLINE ? `；已定版本 ${LIVE.name}（${LIVE.date}）還沒上線` : ''}${LIVE ? `；定版本之後改了 ${CHANGED.length} 條功能` : ''}；要寫 E2E 的地方 ${E2E.length} 個${E2E.length ? `（${Object.entries(E2E_STATE).map(([k, t]) => [t, E2E.filter(x => x.state === k).length]).filter(x => x[1]).map(([t, n]) => `${t} ${n}`).join('、')}）` : ''}${HOLDS.length ? `；先不上 ${HOLDS.length} 條功能` : ''}`);
if (PERM_RULES.length && TEST_NAMES) console.log(`權限：${PERM_RULES.length} 條，找得到同名測試 ${PERM_RULES.length - PERM_UNTESTED.length - PERM_BROKEN.length} 條${PERM_BROKEN.length ? `、測出程式沒照做 ${PERM_BROKEN.length} 條（${PERM_BROKEN.map(p => p.id).join('、')}）` : ''}${PERM_UNTESTED.length ? `、沒有測試 ${PERM_UNTESTED.length} 條` : ''}${PERM_UNTESTED.length || PERM_BROKEN.length ? '；上線關卡擋' : ''}`);
STALE_HOLD.forEach(st => console.log(`先不上已經跨了一版：功能 ${st.n}〈${fnLabel(st)}〉，做好，或拿掉先不上`));
// 總覽寫進 AGENTS.md（2026-10-21 使用者定：系統架構常駐在專案裡；2026-11-16 從「地圖」改叫「總覽」，跟網頁第一頁同一個詞）：AGENTS.md 每次都載入，AI 打開專案就是這套系統的 PM，不用先跑 --map。
//   只動兩個標記之間，標記外的不碰；沒有標記就接在檔尾；舊專案還是「地圖」的標記，換成新的。找不到 AGENTS.md（ROOT 沒有 apps/，或沒這個檔）就不寫，印一句。標題降成 ###，不跟 AGENTS.md 自己的段搶。
{ const ag = ROOT ? path.join(ROOT, 'AGENTS.md') : null, S = '<!-- 總覽：產生器寫的，不手改 -->', E = '<!-- /總覽 -->', S0 = '<!-- 地圖：產生器寫的，不手改 -->', E0 = '<!-- /地圖 -->';
  if (!ag || !fs.existsSync(ag)) console.log(`總覽沒寫進 AGENTS.md：${ag ? '沒有這個檔' : '找不到專案根（有 apps/ 的那一層）'}。要常駐就加一個 AGENTS.md，裡面放 ${S} 和 ${E}`);
  else { const body = `${S}\n## 這套系統的總覽（產生器寫的，不手改；改了 json 重出頁就會更新）\n\n${mapLines().map(l => /^#{1,2} /.test(l) ? '### ' + l.replace(/^#+ /, '') : l).join('\n')}\n${E}`, old = fs.readFileSync(ag, 'utf8');
    const [s0, e0] = old.indexOf(S) >= 0 ? [S, E] : [S0, E0], i = old.indexOf(s0), j = old.indexOf(e0);
    const next = i >= 0 && j > i ? old.slice(0, i) + body + old.slice(j + e0.length) : old.replace(/\s*$/, '\n\n') + body + '\n';
    if (next !== old) { fs.writeFileSync(ag, next); console.log(`總覽寫進 ${path.relative(process.cwd(), ag) || 'AGENTS.md'}（跟 json、html 一起 commit）`); } } }
// 頁對到程式：路由載入、沒寫頁 id 的檔（code.skip 的骨架不用寫）；程式一個標記都還沒有，就提醒從哪裡開始
// 別名用在句子裡：業務邏輯、功能、按鈕、欄位、驗收案例（待決定不掃，題目常常就是在問用詞）。總數印一行；
//   不整批替換（換了可能變意思），做到那條功能時照 --feature 的「用到的詞」改那條功能的句子
{ const tot = new Map(), add = txt => aliasesIn(txt).forEach(({ a, w, n }) => { const k = `「${a}」→ ${w}`; tot.set(k, (tot.get(k) || 0) + n); });
  J.principles.forEach(p => add(p.text)); J.features.forEach(st => { add(st.text); add(st.name); });
  J.pages.forEach(p => { add(p.name); (p.actions || []).forEach(a => typeof a === 'object' && add(a.label)); });
  J.data.forEach(d => (d.fields || []).map(cell).forEach(f => { add(f.text); add(f.calc); }));
  CASES.forEach(c => { add(c.title); add(c.given); c.steps.forEach(s2 => { add(s2.do); add(s2.see); }); });
  if (tot.size) { const xs = [...tot.entries()].sort((a, b) => b[1] - a[1]), n = xs.reduce((s2, x) => s2 + x[1], 0);
    console.log(`提醒：句子裡用了別名 ${n} 處（${xs.length} 個），做到那條功能時改成正式的詞（--feature 的「用到的詞」會列）：${xs.slice(0, 6).map(([k, c]) => `${k} ${c} 處`).join('、')}${xs.length > 6 ? '…' : ''}`); } }
LATE_NOTES.forEach(x => console.log(x));
if (CODE_DRIFT.length) console.log(`跟程式對不上 ${CODE_DRIFT.length} 處（平常不擋；收版本時要對齊，./ops release 會擋）：\n  ${CODE_DRIFT.join('\n  ')}`);
if (APP && !MARKED) console.log(`提醒：程式還沒標記。頁的程式開頭寫「系統架構・頁面 <id>」、後端和 api 照功能分區段，才對得到頁和程式、算得出改了程式改到哪幾條功能、會動到哪幾支 E2E`);
if (APP && MARKED) { const miss = APP.views.filter(v => !v.ids.length && !frontSkip(v.rel)).map(v => shortFile(v.rel)); if (miss.length) console.log(`提醒：這些頁的程式開頭沒寫頁的 id：${miss.join('、')}`); }
// 狀態名是階段：兩到四個字、不帶「了」。超過或帶了就提醒（不擋，名字要人定）
{ const bad = J.data.flatMap(d => (d.states || []).filter(o => [...o.text].length > 4 || /了/.test(o.text)).map(o => `${d.name}「${o.text}」`)); if (bad.length) console.log(`提醒：這些狀態名不像階段，問人這一行叫什麼：${bad.join('、')}`); }
// 系統總覽的上限：一套簡易後台二到五種主要資料。超過就提醒：先問是不是該切成兩套系統（功能條數不設上限）
// 模組照意圖長（系統架構 v3 第六節）：lean-stack 帶的員工管理一塊，其他每件意圖一枝。還沒分的舊專案提醒（不擋，舊的照樣跑）
if (!MODS.length) console.log(`提醒：還沒分模組：員工管理（lean-stack 帶的，跟著 lean-stack 更新）一塊，其他每件意圖長一枝${nCls('main') > 5 ? `；主要資料 ${nCls('main')} 種，看是不是其實有兩件意圖` : ''}。modules 寫出來（每塊寫 intents）、每種資料寫 module，再跑 --split（職位/系統分析師.md「模組：從意圖長出來」）`);
// 員工是 lean-stack 帶的：跟這套系統的業務放在同一塊，拉 lean-stack 的更新時就分不開
else { const sk = J.data.filter(d => SKELETON_IDS.has(d.id) && /骨架帶的/.test(String((d.decided || {}).reason || '')) && modOf(d)), mixed = [...new Set(sk.map(d => modOf(d)))].filter(m => J.data.some(d => modOf(d) === m && !SKELETON_IDS.has(d.id) && !parentOf(d)));
  if (mixed.length) console.log(`提醒：模組「${mixed.map(m => m.name).join('、')}」裡混了 lean-stack 帶的員工和這套系統自己的資料：員工自己一塊（照 骨架.json 的 mod_staff），拉 lean-stack 的更新才只動那一塊`); }
// 人寫的規則文件（json 的 docs：相對專案根的檔或資料夾）：每一份都要有業務邏輯的 basis 引用到它；引用太少的列出來（一條平均管超過 25 行）。
//   系統架構要當 AI 助理回答員工問題的依據，手冊上的規則漏寫，助理就答不出來
if (J.docs && ROOT) { const files = []; const walkD = f => { const a = path.join(ROOT, f); if (!fs.existsSync(a)) return console.log(`提醒：docs 寫的 ${f} 找不到`); if (fs.statSync(a).isDirectory()) fs.readdirSync(a).filter(x => !x.startsWith('.')).forEach(x => walkD(path.posix.join(f, x))); else if (/\.md$/.test(f) && !/(^|\/)(_index|index|README)\.md$/i.test(f)) files.push(f); };
  J.docs.forEach(walkD);
  const cites = f => [...(J.principles || []), ...(J.terms || [])].filter(p => (Array.isArray(p.basis) ? p.basis : p.basis ? [p.basis] : []).some(b => String(b).includes(path.posix.basename(f)))).length;
  const thin = files.map(f => ({ f, n: cites(f), lines: fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n').filter(l => l.trim()).length })).filter(x => !x.n || x.lines / x.n > 25);
  if (thin.length) console.log(`提醒：這些人寫的文件引用它的業務邏輯太少，規則可能沒寫進來：\n  ${thin.map(x => `${x.f}（${x.lines} 行，${x.n} 條）`).join('\n  ')}`); }
// 模組切得對不對（2026-10-23）：Service Cutter 的耦合準則裡，業務系統用得到的三條。誰決定（Shared Owner）是模組的定義；
//   一起建立、一起刪（Identity & Lifecycle）就是從屬跟著母資料，checks.cjs 擋；常一起被動到（Semantic Proximity）在這裡量。
//   被選來用的共用資料（客戶、商品、員工）被別塊引用是正常的：歸給維護它的那一塊，別塊只引用。所以「該不該在這一塊」不看引用，看誰的按鈕在改它、產生它；
//   「跟這一塊有沒有關係」才看引用。照 Bounded Context Canvas 的 Verification Metrics，只提醒、不擋：判斷交給人，拿不定的寫進 system.open 問人
if (MODS.length) {
  const top = d => d && parentOf(d) ? parentOf(d) : d, refTie = new Map(), changedBy = new Map();
  const tie = (a, b) => { a = top(a); b = top(b); if (!a || !b || a === b) return; [[a, b], [b, a]].forEach(([x, y]) => { if (!refTie.has(x)) refTie.set(x, new Set()); refTie.get(x).add(y); }); };
  J.data.forEach(d => [...(d.refs || []).filter(r => !r.part).map(r => r.to), ...(d.fields || []).filter(f => f && f.ref).map(f => f.ref)].forEach(t => tie(d, dataById(t))));
  //   通用的一塊（帳號、批次任務、系統參數）的按鈕去改別塊的資料是系統的管線，不是那群人在決定它，不算
  J.pages.forEach(p => { const from = modOf(dataById(p.data)); if (!from || from.kind === 'generic') return;
    (p.actions || []).filter(a => a && typeof a === 'object').forEach(a => [...(a.turns || []).map(t => t.data || p.data), ...(a.makes || []), ...(a.changes || []).map(c => c.data)].forEach(x => { const d = top(dataById(x)); if (!d) return; const m = changedBy.get(d) || new Map(); m.set(from, (m.get(from) || 0) + 1); changedBy.set(d, m); })); });
  MODS.forEach(m => { const ds = J.data.filter(d => modOf(d) === m && !parentOf(d)), main = ds.filter(d => DCLASS[d.id] === 'main');
    if (main.length > 5 && !String(m.size_why || '').trim()) console.log(`提醒：模組「${m.name}」有 ${main.length} 種主要資料，一塊讀不完：看裡面每種資料的業務邏輯是不是同一群人定的，不是就拆出去；人看過還是一塊，那個模組寫 size_why`);
    const lone = [], pulled = [];
    ds.forEach(d => { if (String(d.module_why || '').trim()) return; const by = changedBy.get(d) || new Map(), own = by.get(m) || 0;
      const [bm, bn] = [...by.entries()].filter(([x]) => x !== m).sort((x, y) => y[1] - x[1])[0] || [];
      if (bm && bn > own) pulled.push(`${d.name}（「${bm.name}」的按鈕改它 ${bn} 處、這一塊 ${own} 處）`);
      else if (ds.length > 1 && ![...(refTie.get(d) || [])].some(t => modOf(t) === m)) lone.push(d.name); });
    if (pulled.length) console.log(`提醒：模組「${m.name}」裡這幾種資料多半是別塊的按鈕在改：${pulled.join('、')}。改它的那群人可能才是決定它業務邏輯的人；人定過還是放這裡，那種資料寫 module_why`);
    if (lone.length) console.log(`提醒：模組「${m.name}」裡這幾種資料跟同一塊的其他資料沒有引用：${lone.join('、')}（漏寫了引用，或它不屬於這一塊；人定過還是放這裡，寫 module_why）`); }); }
