'use strict';
// life 裡的狀態名標出來：不另外列一排狀態，讀這一句就看得到它會停在哪些階段（資料頁上面那排卡）
// ── 版本（2026-10-15 使用者定）：線上是哪一版、上線之後改了哪幾條功能、改了什麼（照改動列）。歷史、細節都問 AI（git tag、驗收紀錄都查得到）
//   能不能上線看驗收頁的 E2E（lib/e2e.cjs、modes/gate.cjs），不在功能上數已驗收、待驗收
const HOLDS = ST.filter(st => st.hold);
// 先不上是暫時的：上一版 tag 時就標著、這一版還標著，提醒人做好，或拿掉先不上
const STALE_HOLD = BASEP ? HOLDS.filter(st => ((BASEP.json.features || []).find(x => x.id === st.id) || {}).hold) : [];
const CHANGED = BASEP ? ST.filter(st => sinceLive(st).length) : [];
// 上一版之後存的原話：intents/原話/ 底下每個檔比上一版多出來的那一段（每次 commit 存一段，定版本時彙整成決策紀錄；定完版本這裡就是空的）
const SAID_SINCE = (() => { const dir = path.join(path.dirname(src), '原話'); if (!fs.existsSync(dir)) return []; const rel = REL_JSON ? path.posix.join(path.posix.dirname(REL_JSON), '原話') : null;
  return fs.readdirSync(dir).filter(f => f.endsWith('.md')).sort().map(f => { const now = fs.readFileSync(path.join(dir, f), 'utf8'), old = LIVE && rel ? git(['show', `${LIVE.name}:${rel}/${f}`]) : null; return { f, text: (old == null ? now : now.startsWith(old) ? now.slice(old.length) : now).trim() }; }).filter(x => x.text); })();
const SAID_TITLES = SAID_SINCE.flatMap(x => { const hs = x.text.split('\n').filter(l => /^## /.test(l)).map(l => l.replace(/^## /, '').trim()); return hs.length ? hs : [x.f.replace(/\.md$/, '')]; });
// 上一版之後記的決策紀錄：拿上一版那一刻的紀錄比 id，不比日期（定版本當天、定之前記的已經在那一版裡）
const HIST_SINCE = (() => { const all = ((J.system || {}).history || []).filter(Boolean); if (!BASEP) return all; const old = new Set((((BASEP.json || {}).system || {}).history || []).map(h => h && h.id)); return all.filter(h => !old.has(h.id)); })();
// 定版本時查（--gate，exit 3）：跟上一版比，變了或拿掉的功能、規則、意圖的哪一行，上一版之後要有一筆決策紀錄指到它；多了功能或規則，上一版之後至少要有一筆。還沒定過版本不查
const HIST_MISSING = (() => { const OLD = BASEP && BASEP.json && Array.isArray(BASEP.json.features) ? BASEP.json : null; if (!OLD) return [];
  const out = [], told = new Set(HIST_SINCE.flatMap(h => Array.isArray(h.about) ? h.about : [])), how = id => `從這一版存的原話（--said）找它為什麼改，在 system.history 記一筆、about 寫 "${id}"；原話裡找不到，給人看、問他要不要這個改動`;
  const need = (id, what) => { if (!told.has(id)) out.push(`${what}，${LIVE.name} 之後沒有決策紀錄指到它：${how(id)}`); };
  const core = x => stable({ text: x.text, name: x.name, role: x.role, data: x.data });
  [['features', '功能'], ['principles', '規則']].forEach(([k, zh]) => (OLD[k] || []).filter(o => o && o.id).forEach(o => { const n = (J[k] || []).find(x => x.id === o.id);
    if (!n) need(o.id, `${zh} ${o.id} 拿掉了`); else if (core(n) !== core(o)) need(o.id, `${zh} ${o.id} 改了`); }));
  const ikey = x => stable({ who: x.who, job: x.job, pain: x.pain, output: x.output });
  ((OLD.system && OLD.system.intents) || []).forEach((o, i) => { const n = ((J.system && J.system.intents) || [])[i]; if (!n) need(`intent:${i + 1}`, `第 ${i + 1} 件意圖拿掉了`); else if (ikey(n) !== ikey(o)) need(`intent:${i + 1}`, `第 ${i + 1} 件意圖改了`); });
  const added = [['features', '功能'], ['principles', '規則']].flatMap(([k, zh]) => (J[k] || []).filter(n => n && n.id && !(OLD[k] || []).some(o => o && o.id === n.id)).map(n => `${zh} ${n.id}`));
  if (added.length && !HIST_SINCE.length) out.push(`${LIVE.name} 之後多了${added.slice(0, 5).join('、')}${added.length > 5 ? ` 等 ${added.length} 項` : ''}，還沒有決策紀錄：照這一版存的原話（--said），一個決定記一筆（about 列它動到的每一項、now 加了什麼、why 照抄人講的那一句或那件意圖的痛點）`);
  return out; })();
// 一筆決定誰在驗（--notes 那張表、定版本的檢查用）：about 裡的每條規則 → 同名測試（內文跟上一版一不一樣）、案例裡驗它的那幾步
const verifiersOf = h => (Array.isArray(h.about) ? h.about : []).filter(id => (J.principles || []).some(p => p.id === id)).map(id => { const t = TEST_BODIES.get(`test_${id}`), old = t && LIVE ? git(['show', `${LIVE.name}:${t.file}`]) : null;
  return { id, test: t ? `test_${id}` : null, same: !!(t && old != null && old.includes(t.text)), steps: CASES.flatMap(c => (c.steps || []).map((x, k) => (x.verifies || []).includes(id) ? `〈${c.title}〉第 ${k + 1} 步` : null).filter(Boolean)) }; });
// 定版本時查（--gate，exit 3）：紀錄說一條規則改了（有原本、有改成，沒寫 reword），它的同名測試內文卻跟上一版一樣：舊測試沒改還照過，沒驗到這個改動
const HIST_STALE = !LIVE ? [] : HIST_SINCE.filter(h => h.was && h.now && !h.reword).flatMap(h => verifiersOf(h).filter(v => v.same).map(v => `決策紀錄 ${h.id} 說規則 ${v.id} 改了（${h.was} → ${h.now}），${v.test} 卻跟 ${LIVE.name} 一樣，沒驗到這個改動：照這筆決定的例子改測試，數字用人講的那個情況；只改了句子的字、行為沒變的，在那一筆寫 "reword": true`));
// 例子用誰的帳號：功能的角色；系統自己做的，用看得到那一頁的人
const verifier = st => { if (!st) return ''; if (st.role && st.role !== 'system') return roleName(st.role); const rs = [...new Set(featurePages(st).filter(p => p.kind !== 'widget').flatMap(p => p.roles || dataRoles(dataById(p.data))))]; return roleName(rs[0] || ''); };
const pageUrl = pg => { const r = pg ? pagePath(pg) : null; return r ? APP_URL + r : ''; };
// 一個檔管好幾個網址的頁（新增、看一張、改一張同一頁），網址印第一個不帶參數的（/quotes/new）不一定是案例要的那一張：改成從同一種資料的列表頁點進去（2026-10-22 代走撞到）
// 要打開某一筆的頁（一個檔管好幾個網址，或網址裡帶 :id）：從同一種資料的列表點進去（2026-10-22 走一遍：印出 /repairs/:id 人打不開）
const caseVia = pg => (pageFiles(pg).some(f => (APP.nurl || {})[f] > 1) || /\/:\w/.test(pageUrl(pg) || '')) && J.pages.find(q => q.kind === 'list' && q.data === pg.data && pageUrl(q) && !/\/:\w/.test(pageUrl(q))) || null;
// 打開：這一頁在哪（2026-10-25 使用者：要的是在哪，不是一步一步的操作，那是例子（驗收案例）的事）。{ page, url, steps } 或 { inside: 上一層 }
// 一般的頁是它的網址；要打開某一筆的頁（一個檔好幾個網址、網址帶 :id）從同一種資料的列表點一筆進去；對話框沒有網址，寫在哪一層裡（打開它的按鈕所在的頁，沒有就是 used_by 的第一個）
const openerOf = w => { for (const p of J.pages) for (const a of (p.actions || [])) if (a && typeof a === 'object' && a.opens === w.id) return { p, a }; return null; };
const howToOpen = pg => { if (!pg) return null;
  if (pg.kind === 'widget') { const o = openerOf(pg), host = o ? o.p : pageById((pg.used_by || [])[0]); return host ? { inside: host } : null; }
  const lst = caseVia(pg); if (lst && lst !== pg) return { page: lst, url: pageUrl(lst), steps: ['點一筆進去'] };
  const u = pageUrl(pg); return u && !/\/:\w/.test(u) ? { page: pg, url: u, steps: [] } : null; };
const caseWhere = pg => { const h = howToOpen(pg); return !h ? pg.name : h.inside ? `${pg.name}（在〈${h.inside.name}〉裡）` : h.page === pg ? `${pg.name} ${h.url}` : `${pg.name}（${h.page.name} ${h.url} → ${h.steps.join(' → ')}）`; };
// 例子（驗收案例）的文字：--cases 印、功能對話框複製。驗收看 E2E，例子不是人一則一則走的
const caseText = (c, k) => { const pg = pageById(c.page);
  return [`${k + 1}. ${c.title}（${tOf(c)}）`, `   用誰的帳號：${verifier(byId(J.features, c.feature))}`, `   去哪一頁：${caseWhere(pg)}`, `   先準備：${c.given}`, ...c.steps.map((s, i) => `   (${i + 1}) ${s.do}\n       應該看到：${s.see}`)].join('\n'); };
const fnCasesText = st => `功能 ${st.n}〈${fnLabel(st)}〉\n${casesOf(st).map(caseText).join('\n')}`;
const SHARED_CHG = BASEP ? [...new Set([...Object.keys(BASEP.shared), ...Object.keys(NOWP.shared)])].filter(f => BASEP.shared[f] !== NOWP.shared[f]) : [];
// 上線之後改到畫面的頁（--notes 列給人看）：功能自己的頁改了、共用元件改了
const SCR_PIDS = (P0, P1, from) => diffItems(P0, P1).filter(it => it.pre === '畫面').flatMap(it => [...(NOWP.filePages[it.id] || []), ...((from && from.filePages[it.id]) || [])]);
const SCREENS = (() => { const m = new Map(), add = (pid, why) => { const p = pageById(pid); if (!p) return; if (!m.has(p)) m.set(p, new Set()); m.get(p).add(why); };
  CHANGED.forEach(st => SCR_PIDS(BASEP.S[st.id], NOWP.S[st.id], BASEP).forEach(pid => add(pid, '這一頁的畫面改了')));
  SHARED_CHG.filter(f => inFront(f) && !regionFile(f)).forEach(f => (NOWP.usedBy[f] || []).forEach(pid => add(pid, `共用元件〈${path.posix.basename(f).replace(/\.(vue|js)$/, '')}〉改了`)));
  return J.pages.filter(p => m.has(p)).map(p => ({ p, why: [...m.get(p)] })); })();
// 分了模組的表：卡片裡上面一排模組頁籤（全部＋每一塊，頁籤上的數字各頁自己定），選一塊時表上面多一行那一塊的數字；表在卡片裡捲、表頭固定
const modGroups = (xs, mOf) => MODS.length ? [...MODS.map(m => ({ m, xs: xs.filter(x => mOf(x) === m) })), { m: null, xs: xs.filter(x => !mOf(x)) }].filter(g => g.xs.length) : [{ m: null, xs }];
// 版本號：線上是 vN，下一版是 vN+1；還沒上線過算 v0（2026-10-15 使用者定）
const NEXT_V = `v${(LIVE ? parseInt(String(LIVE.name).replace(/^v/, ''), 10) || 0 : 0) + 1}`;
// --gate：上線關卡（modes/gate.cjs）。驗收頁每個地方都有一支 E2E、是人看過的那一版；還沒接好後端的功能要做好或標先不上。不出頁
// --notes：這一版的版本說明（./ops deploy 寫進 tag）：上線之後改到、這一版真的上線的功能（先不上的不算）。不出頁
const SHIP = ST.filter(st => !st.hold && (!LIVE || sinceLive(st).length));
// 權限有沒有照做（2026-10-22 使用者：權限檢查不該跟框架綁）：每條權限（about: roles）一個同名測試，用各角色的帳號打一次、看擋得住。
//   測試名照規則 id，python、js 都認，跟用 ninja 還是 DRF 無關。lean-stack 的 ninja 另外把 require_role、路由、側欄跟 roles 靜態比一次，是多的一道
const PERM_RULES = (J.principles || []).filter(p => p.about === 'roles'), PERM_UNTESTED = TEST_NAMES ? PERM_RULES.filter(p => !guardOf(p) && !(p.feature && (byId(J.features, p.feature) || {}).hold)) : [];   // 先不上的功能這一版沒有，它的權限規則不擋
// 測試寫了、但標 expectedFailure：測出程式沒照做（已知的 bug），不算守著
const PERM_BROKEN = PERM_RULES.filter(p => guardOf(p) && TEST_XFAIL.has(`test_${p.id}`));
// 業務邏輯、工程做法的同名測試標了 expectedFailure 一樣是測出程式沒照做，上線關卡擋（2026-10-22 稽核：原本只擋權限）
const RULE_BROKEN = (J.principles || []).filter(p => p.about !== 'roles' && guardOf(p) && TEST_XFAIL.has(`test_${p.id}`));
