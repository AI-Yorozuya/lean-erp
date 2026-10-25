'use strict';
// life 裡的狀態名標出來：不另外列一排狀態，讀這一句就看得到它會停在哪些階段（資料頁上面那排卡）
// ── 決策、版本兩頁（2026-10-15 使用者定，原本是一頁「進度」）：只放人要看了才能做決定的
//   （還有幾項要決定、幾條已驗收、能不能上線）。歷史、細節都問 AI（git tag、驗收紀錄都查得到）
//   版本：線上是哪一版、上線之後改了幾條功能、要上線還有幾條待驗收、改了什麼（照改動列，一句後面寫影響到哪幾條功能）
const UNVER = ST.filter(st => !st.hold && chkOf(st).k !== 'ok');
const HOLDS = ST.filter(st => st.hold);
// 先不上是暫時的：上一版 tag 時就標著、這一版還標著，提醒人做好、驗收，或拿掉
const STALE_HOLD = BASEP ? HOLDS.filter(st => ((BASEP.json.features || []).find(x => x.id === st.id) || {}).hold) : [];
const CHANGED = BASEP ? ST.filter(st => sinceLive(st).length) : [];
const SKELETON_VIEWS = CODE.skip;
// 用誰的帳號驗：功能的角色；系統自己做的，用看得到那一頁的人。請誰來驗也看這個
const verifier = st => { if (!st) return ''; if (st.role && st.role !== 'system') return roleName(st.role); const rs = [...new Set(featurePages(st).filter(p => p.kind !== 'widget').flatMap(p => p.roles || dataRoles(dataById(p.data))))]; return roleName(rs[0] || ''); };
const pageUrl = pg => { const r = pg ? pagePath(pg) : null; return r ? APP_URL + r : ''; };
// 一個檔管好幾個網址的頁（新增、看一張、改一張同一頁），網址印第一個不帶參數的（/quotes/new）不一定是案例要的那一張：改成從同一種資料的列表頁點進去（2026-10-22 代走撞到）
// 要打開某一筆的頁（一個檔管好幾個網址，或網址裡帶 :id）：從同一種資料的列表點進去（2026-10-22 走一遍：印出 /repairs/:id 人打不開）
const caseVia = pg => (pageFiles(pg).some(f => (APP.nurl || {})[f] > 1) || /\/:\w/.test(pageUrl(pg) || '')) && J.pages.find(q => q.kind === 'list' && q.data === pg.data && pageUrl(q) && !/\/:\w/.test(pageUrl(q))) || null;
// 人在真的系統裡怎麼走到這一頁（2026-10-25 使用者退「對話框全都是 /sales-order/create（門片對話框）」）：{ page: 從哪一頁開始, url, steps: [之後一步一步] }。
// 一般的頁就是它的網址；要打開某一筆的頁從列表點一筆進去；對話框沒有網址，從它所在的頁一路寫怎麼打開：按鈕的 opens，不是按鈕打開的寫在互動元件的 open_by（點一列、點圖上一格、選了類別再按），都沒寫就是在〈頁〉裡
const openerOf = w => { for (const p of J.pages) for (const a of (p.actions || [])) if (a && typeof a === 'object' && a.opens === w.id) return { p, a }; return null; };
const howToOpen = (pg, seen = new Set()) => { if (!pg || seen.has(pg.id)) return null; seen.add(pg.id);
  if (pg.kind !== 'widget') { const lst = caseVia(pg); if (lst && lst !== pg) return { page: lst, url: pageUrl(lst), steps: ['點一筆進去'] }; const u = pageUrl(pg); return u && !/\/:\w/.test(u) ? { page: pg, url: u, steps: [] } : null; }
  const o = openerOf(pg), host = o ? o.p : pageById((pg.used_by || [])[0]), up = howToOpen(host, seen); if (!up) return null;
  return { ...up, steps: [...up.steps, o ? `按「${o.a.label}」` : String(pg.open_by || '').trim() || `在〈${host.name}〉裡`] }; };
{ const miss = J.pages.filter(p => p.kind === 'widget' && !openerOf(p) && !String(p.open_by || '').trim());
  if (miss.length) LATE_NOTES.push(`提醒：${miss.length} 個互動元件沒寫怎麼打開（${miss.slice(0, 6).map(p => `〈${p.name}〉`).join('')}${miss.length > 6 ? `…等 ${miss.length} 個` : ''}）：按鈕打開的在那顆按鈕寫 opens；點一列、點圖上一格、選了類別再按、一直在頁裡的分頁或下拉，寫 open_by（一句：在打開它的那一頁怎麼打開）`); }
const caseWhere = pg => { const h = howToOpen(pg); return !h ? pg.name : h.page === pg ? `${pg.name} ${h.url}` : `${pg.name}（${h.page.name} ${h.url} → ${h.steps.join(' → ')}）`; };
// 複製出去的驗收案例：人照著做、一步一個結果，貼回對話；也可以直接傳給要驗的那個人
const caseText = (c, k) => { const pg = pageById(c.page);
  return [`${k + 1}. ${c.title}（${tOf(c)}）`, `   用誰的帳號：${verifier(byId(J.features, c.feature))}`, `   去哪一頁：${caseWhere(pg)}`, `   先準備：${c.given}`, ...c.steps.map((s, i) => `   (${i + 1}) ${s.do}\n       應該看到：${s.see}\n       結果：`)].join('\n'); };
const fnCasesText = st => `功能 ${st.n}〈${fnLabel(st)}〉\n${casesOf(st).map(caseText).join('\n')}`;
// 跟版本面板的「待驗收」同一個範圍：程式做好了、還沒驗收（或驗收之後改了）的；還沒做好的（尚無頁面、只有頁面、按鈕還沒做、尚無後端）不遞給人走（2026-10-22 稽核）
const READY = UNVER.filter(st => chkOf(st).built && casesOf(st).length);
const VERIFY_TEXT = READY.length ? `驗收（每一步的結果寫「對」，或「不對：哪裡不對」；每一則案例走之前請 AI 重建 seed）：\n\n${READY.map(fnCasesText).join('\n\n')}` : '沒有待驗收的功能（程式還沒做好的不算：先做完再驗）';
// 已驗收、又被改到的（先不上的這一版不上，不用現在重走）
const REDO = ST.filter(st => !st.hold && REC[st.id] && chkOf(st).since.length);
const SHARED_CHG = BASEP ? [...new Set([...Object.keys(BASEP.shared), ...Object.keys(NOWP.shared)])].filter(f => BASEP.shared[f] !== NOWP.shared[f]) : [];
// 已驗收又改到的頁，功能上的改動那張卡已經寫了「〈頁〉的畫面改了」、也列了要重走的案例：畫面上的改動不再列一次（2026-10-22 代走看到同一個改動列兩遍；那張卡又寫「不擋」，列在這裡會讓人以為不用重走）
const SCR_PIDS = (P0, P1, from) => diffItems(P0, P1).filter(it => it.pre === '畫面').flatMap(it => [...(NOWP.filePages[it.id] || []), ...((from && from.filePages[it.id]) || [])]);
const REDO_PIDS = new Set(REDO.flatMap(st => SCR_PIDS(REC[st.id].parts, NOWP.S[st.id], null)));
const SCREENS = (() => { const m = new Map(), add = (pid, why) => { const p = pageById(pid); if (!p) return; if (!m.has(p)) m.set(p, new Set()); m.get(p).add(why); };
  CHANGED.forEach(st => SCR_PIDS(BASEP.S[st.id], NOWP.S[st.id], BASEP).filter(pid => !REDO_PIDS.has(pid)).forEach(pid => add(pid, '這一頁的畫面改了')));
  SHARED_CHG.filter(f => inFront(f) && !regionFile(f)).forEach(f => (NOWP.usedBy[f] || []).forEach(pid => add(pid, `共用元件〈${path.posix.basename(f).replace(/\.(vue|js)$/, '')}〉改了`)));
  return J.pages.filter(p => m.has(p)).map(p => ({ p, why: [...m.get(p)] })); })();
// 分了模組的表：卡片裡上面一排模組頁籤（全部＋每一塊，頁籤上的數字各頁自己定），選一塊時表上面多一行那一塊的數字；表在卡片裡捲、表頭固定
const modGroups = (xs, mOf) => MODS.length ? [...MODS.map(m => ({ m, xs: xs.filter(x => mOf(x) === m) })), { m: null, xs: xs.filter(x => !mOf(x)) }].filter(g => g.xs.length) : [{ m: null, xs }];
const okOf = xs => xs.filter(st => !st.hold && chkOf(st).k === 'ok').length;
// 版本號：線上是 vN，下一版是 vN+1；還沒上線過算 v0（2026-10-15 使用者定）
const NEXT_V = `v${(LIVE ? parseInt(String(LIVE.name).replace(/^v/, ''), 10) || 0 : 0) + 1}`;
// --gate：上線關卡。每條功能都已驗收，或標了先不上；待驗收的擋下來。不出頁
// --notes：這一版的版本說明（./ops deploy 寫進 tag）：上線之後改到、這一版真的上線的功能（先不上的不算）。不出頁
const SHIP = ST.filter(st => !st.hold && (!LIVE || sinceLive(st).length));
// 權限有沒有照做（2026-10-22 使用者：權限檢查不該跟框架綁）：每條權限（about: roles）一個同名測試，用各角色的帳號打一次、看擋得住。
//   測試名照規則 id，python、js 都認，跟用 ninja 還是 DRF 無關。lean-stack 的 ninja 另外把 require_role、路由、側欄跟 roles 靜態比一次，是多的一道
const PERM_RULES = (J.principles || []).filter(p => p.about === 'roles'), PERM_UNTESTED = TEST_NAMES ? PERM_RULES.filter(p => !guardOf(p) && !(p.feature && (byId(J.features, p.feature) || {}).hold)) : [];   // 先不上的功能這一版沒有，它的權限規則不擋
// 測試寫了、但標 expectedFailure：測出程式沒照做（已知的 bug），不算守著
const PERM_BROKEN = PERM_RULES.filter(p => guardOf(p) && TEST_XFAIL.has(`test_${p.id}`));
// 業務邏輯、工程做法的同名測試標了 expectedFailure 一樣是測出程式沒照做，上線關卡擋（2026-10-22 稽核：原本只擋權限）
const RULE_BROKEN = (J.principles || []).filter(p => p.about !== 'roles' && guardOf(p) && TEST_XFAIL.has(`test_${p.id}`));
