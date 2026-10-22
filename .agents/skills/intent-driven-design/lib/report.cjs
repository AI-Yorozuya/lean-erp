'use strict';
// 出頁之後：印摘要、提醒，把地圖寫進 AGENTS.md
const nPages = PAGES.length;
OUTPUT_CASES.filter(o => !o.cs.length).forEach(o => LATE_NOTES.push(`提醒：意圖 ${o.n}〈${roleName(o.x.who)}｜${o.x.job}〉的產出（${o.x.output}）還沒有從頭走到產出的驗收案例：寫一則、標 intent: ${o.n}`));
const nCls = k => J.data.filter(d => DCLASS[d.id] === k).length;
console.log(`出 ${out}：主要資料 ${nCls('main')} 種、被選來用的 ${nCls('pick')} 種、過程中產生的 ${nCls('made')} 種，${J.features.length} 個功能、${J.data.length} 種資料、${nPages} 頁（不含互動元件）\nAI 推論的：${CERT.ask} 項（要問人 ${WAITF} 項${INF.some(r => r.ans && r.state === 'ask' && r.defer) ? `（另有人說過先不決定的 ${INF.filter(r => r.ans && r.state === 'ask' && r.defer).length} 項，照推論做、不再問）` : ''}、工程決定 ${INF.filter(r => r.eng).length} 項、數值 ${todoNums.length} 個）；人決定的：${CERT.ok} 項`);
console.log(`線上：${ONLINE ? ONLINE.name + ' ' + ONLINE.date : 'v0'}${LIVE && !LIVE_ONLINE ? `；已定版本 ${LIVE.name}（${LIVE.date}）還沒上線` : ''}${LIVE ? `；定版本之後改了 ${CHANGED.length} 條功能` : ''}；已驗收 ${ST.filter(st => !st.hold && chkOf(st).k === 'ok').length} / ${ST.length} 條${HOLDS.length ? `（先不上 ${HOLDS.length} 條）` : ''}`);
if (PERM_RULES.length && TEST_NAMES) console.log(`權限：${PERM_RULES.length} 條，找得到同名測試 ${PERM_RULES.length - PERM_UNTESTED.length - PERM_BROKEN.length} 條${PERM_BROKEN.length ? `、測出程式沒照做 ${PERM_BROKEN.length} 條（${PERM_BROKEN.map(p => p.id).join('、')}）` : ''}${PERM_UNTESTED.length ? `、沒有測試 ${PERM_UNTESTED.length} 條` : ''}${PERM_UNTESTED.length || PERM_BROKEN.length ? '；上線關卡擋' : ''}`);
STALE_HOLD.forEach(st => console.log(`先不上已經跨了一版：功能 ${st.n}〈${fnLabel(st)}〉，做好、驗收，或拿掉`));
// 地圖寫進 AGENTS.md（2026-10-21 使用者定：系統架構常駐在專案裡）：AGENTS.md 每次都載入，AI 打開專案就是這套系統的 PM，不用先跑 --map。
//   只動兩個標記之間，標記外的不碰；沒有標記就接在檔尾。找不到 AGENTS.md（ROOT 沒有 apps/，或沒這個檔）就不寫，印一句。地圖的標題降成 ###，不跟 AGENTS.md 自己的段搶。
{ const ag = ROOT ? path.join(ROOT, 'AGENTS.md') : null, S = '<!-- 地圖：產生器寫的，不手改 -->', E = '<!-- /地圖 -->';
  if (!ag || !fs.existsSync(ag)) console.log(`地圖沒寫進 AGENTS.md：${ag ? '沒有這個檔' : '找不到專案根（有 apps/ 的那一層）'}。要常駐就加一個 AGENTS.md，裡面放 ${S} 和 ${E}`);
  else { const body = `${S}\n## 這套系統的地圖（產生器寫的，不手改；改了 json 重出頁就會更新）\n\n${mapLines().map(l => /^#{1,2} /.test(l) ? '### ' + l.replace(/^#+ /, '') : l).join('\n')}\n${E}`, old = fs.readFileSync(ag, 'utf8');
    const i = old.indexOf(S), j = old.indexOf(E);
    const next = i >= 0 && j > i ? old.slice(0, i) + body + old.slice(j + E.length) : old.replace(/\s*$/, '\n\n') + body + '\n';
    if (next !== old) { fs.writeFileSync(ag, next); console.log(`地圖寫進 ${path.relative(process.cwd(), ag) || 'AGENTS.md'}（跟 json、html 一起 commit）`); } } }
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
if (APP && !MARKED) console.log(`提醒：程式還沒標記。頁的程式開頭寫「系統架構・頁面 <id>」、後端和 api 照功能分區段，才對得到頁和程式、算得出改了程式要重驗哪幾條功能`);
if (APP && MARKED) { const miss = APP.views.filter(v => !v.ids.length).map(v => shortFile(v.rel)).filter(f => !SKELETON_VIEWS.includes(f)); if (miss.length) console.log(`提醒：這些頁的程式開頭沒寫頁的 id：${miss.join('、')}`); }
// 狀態名是階段：兩到四個字、不帶「了」。超過或帶了就提醒（不擋，名字要人定）
{ const bad = J.data.flatMap(d => (d.states || []).filter(o => [...o.text].length > 4 || /了/.test(o.text)).map(o => `${d.name}「${o.text}」`)); if (bad.length) console.log(`提醒：這些狀態名不像階段，問人這一行叫什麼：${bad.join('、')}`); }
// 系統總覽的上限：一套簡易後台二到五種主要資料。超過就提醒：先問是不是該切成兩套系統（功能條數不設上限）
if (!MODS.length && nCls('main') > 5) console.log(`提醒：主要資料 ${nCls('main')} 種，一張表、一張圖讀不完：分模組（modules），一種資料歸給決定它業務邏輯的那群人；不共用資料、不共用人的才切成兩套系統`);
// 人寫的規則文件（json 的 docs：相對專案根的檔或資料夾）：每一份都要有業務邏輯的 basis 引用到它；引用太少的列出來（一條平均管超過 25 行）。
//   系統架構要當 AI 助理回答員工問題的依據，手冊上的規則漏寫，助理就答不出來
if (J.docs && ROOT) { const files = []; const walkD = f => { const a = path.join(ROOT, f); if (!fs.existsSync(a)) return console.log(`提醒：docs 寫的 ${f} 找不到`); if (fs.statSync(a).isDirectory()) fs.readdirSync(a).filter(x => !x.startsWith('.')).forEach(x => walkD(path.posix.join(f, x))); else if (/\.md$/.test(f) && !/(^|\/)(_index|index|README)\.md$/i.test(f)) files.push(f); };
  J.docs.forEach(walkD);
  const cites = f => (J.principles || []).filter(p => (Array.isArray(p.basis) ? p.basis : p.basis ? [p.basis] : []).some(b => String(b).includes(path.posix.basename(f)))).length;
  const thin = files.map(f => ({ f, n: cites(f), lines: fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n').filter(l => l.trim()).length })).filter(x => !x.n || x.lines / x.n > 25);
  if (thin.length) console.log(`提醒：這些人寫的文件引用它的業務邏輯太少，規則可能沒寫進來：\n  ${thin.map(x => `${x.f}（${x.lines} 行，${x.n} 條）`).join('\n  ')}`); }
// 模組裡的資料跟同一塊的其他資料完全沒有引用：漏寫了引用，或它不屬於這一塊
MODS.forEach(m => { const ds = J.data.filter(d => modOf(d) === m && !parentOf(d)); if (ds.length < 2) return; const ids = new Set(ds.map(d => d.id)), linked = new Set();
  ds.forEach(d => [...(d.refs || []).map(r => r.to), ...(d.fields || []).filter(f => f && f.ref).map(f => f.ref)].forEach(t => { const tp = dataById(t), top = tp && parentOf(tp) ? parentOf(tp).id : t; if (ids.has(top) && top !== d.id) { linked.add(d.id); linked.add(top); } }));
  J.data.filter(k => parentOf(k) && ids.has(parentOf(k).id)).forEach(k => [...(k.fields || []).filter(f => f && f.ref).map(f => f.ref)].forEach(t => { if (ids.has(t) && t !== parentOf(k).id) { linked.add(parentOf(k).id); linked.add(t); } }));
  const lone = ds.filter(d => !linked.has(d.id) && !String(d.module_why || '').trim()); /* 人定過就留在這一塊的，寫 module_why */ if (lone.length) console.log(`提醒：模組「${m.name}」裡這幾種資料跟同一塊的其他資料沒有引用：${lone.map(d => d.name).join('、')}（漏寫了引用，或它不屬於這一塊）`); });
