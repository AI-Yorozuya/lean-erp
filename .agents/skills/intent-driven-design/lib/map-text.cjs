'use strict';
// 總覽：--map 印的那份，也是每次出頁寫進 AGENTS.md 的那段（2026-10-21 使用者定：系統架構的總覽常駐在專案裡，AI 打開就看到，不用先跑 --map）
const mapLines = () => { const L = [], put = (...xs) => L.push(...xs);
  const stLine = st => `功能 ${st.n} ${st.id}｜${roleName(st.role)}｜${fnLabel(st)}｜${fnStage(st)}${st.mark === 'ai' ? '｜AI 推論要有的' : ''}`;
  put(`# ${J.system.name} 系統架構全貌（給 AI 讀；一條功能的細節跑 --feature <功能 id 或編號>）`, '', J.system.purpose || '');
  OUTPUT_CASES.forEach(({ x, n, cs }) => put(`意圖 ${n}：${roleName(x.who)}｜${x.job}｜痛點：${x.pain || '（說不出）'}｜想要的結果：${x.output}｜走到想要的結果的案例：${cs.length ? cs.map(c => { const st = byId(J.features, c.feature); return `${c.id}（功能 ${st ? st.n : '?'}${st && st.hold ? '，先不上' : ''}）`; }).join('、') : '還沒有（案例標 intent）'}`));
  if (J.system.problem) put(`現在的痛：${J.system.problem}`);
  put('', `角色：${J.roles.map(r => `${r.name} ${r.id}`).join('、')}`);
  put(`版本：線上 ${ONLINE ? ONLINE.name : 'v0'}${LIVE && !LIVE_ONLINE ? `；已定版本 ${LIVE.name}（${LIVE.date}）還沒上線` : ''}；下一版 ${NEXT_V}；E2E 人看過的那一版 ${E2E.filter(x => x.state === 'seen').length} / ${E2E.length} 支${HOLDS.length ? `；先不上 ${HOLDS.length} 條` : ''}`);
  put(`待決定 ${OPEN.length} 題；AI 推論的 ${nState('ask')} 項、人決定的 ${nState('ok')} 項；待釐清 ${UNSETTLED} 件、先不做 ${OUT_N} 件（intents/${INTENT_NAME}；新需求先對照先不做）`);
  // 還沒往上收的（2026-11-21 使用者定：問「現在做到哪」先講這幾件；聊過還沒收成意圖的在對話裡，產生器算不到，AI 自己講）
  { const hs = ((J.system || {}).history || []).filter(h => h && (!LIVE || String(h.date) >= String(LIVE.date).slice(0, 10))).length;
    put(`還沒往上收的：意圖功能.md 確認了、還沒進系統架構的功能 ${PENDING_FNS.length} 條；${LIVE ? `${LIVE.name} 之後改了 ${CHANGED.length} 條功能、` : '還沒定過版本，'}記了 ${hs} 筆決策紀錄，還沒定成版本${CODE_DRIFT.length ? `；跟程式對不上 ${CODE_DRIFT.length} 處（定版本時要對齊）` : ''}`); }
  if (PERM_RULES.length && TEST_NAMES) put(`權限 ${PERM_RULES.length} 條：找得到同名測試 ${PERM_RULES.length - PERM_UNTESTED.length - PERM_BROKEN.length} 條${PERM_BROKEN.length ? `，測出程式沒照做 ${PERM_BROKEN.length} 條（${PERM_BROKEN.map(p => p.id).join('、')}）` : ''}${PERM_UNTESTED.length ? `，沒有測試 ${PERM_UNTESTED.length} 條` : ''}`);
  const groups = MODS.length ? [...MODS.map(m => ({ m, sts: ST.filter(st => modOf(featureData(st)) === m), ds: J.data.filter(d => modOf(d) === m) })), { m: null, sts: ST.filter(st => !modOf(featureData(st))), ds: J.data.filter(d => !modOf(d)) }].filter(g => g.sts.length || g.ds.length) : [{ m: null, sts: ST, ds: J.data }];
  groups.forEach(g => { put('', g.m ? `## 模組 ${g.m.no} ${g.m.name} ${g.m.id}（${MOD_KINDS[g.m.kind] ? MOD_KINDS[g.m.kind] + '；' : ''}檔：${archWhere(g.m.id)}${g.m.mark === 'ai' ? `；怎麼分是 ${STATE.ask}` : ''}）` : (MODS.length ? '## 不屬於模組的' : '## 資料與功能'));
    if (g.m && g.m.purpose) put(g.m.purpose);
    put('資料：');
    g.ds.forEach(d => put(`- 資料 ${d.no} ${d.name} ${d.id}（${DCLASS_NAME[DCLASS[d.id]] || '從屬'}）${d.life ? `：${d.life}` : ''}`));
    if (g.sts.length) { put('功能：'); g.sts.forEach(st => put(`- ${stLine(st)}`)); } });
  if (EXTS.length) { put('', '## 外部系統（這套系統跟外面接的）'); EXTS.forEach(x => put(`- ${x.name} ${x.id}：${x.does}｜用到它的功能：${(x.features || []).map(id => { const f = byId(J.features, id); return f ? `功能 ${f.n}` : id; }).join('、')}｜不通時：${x.down}｜程式：${(x.code || []).join('、')}`)); }
  const tg = GLOSS.filter(g => g.term || g.aliases.length);
  if (tg.length) { put('', '## 詞彙（資料、狀態、角色、模組的名字見上面；這裡是另外的詞和別名）'); tg.forEach(g => put(`- 詞 ${g.no} ${g.w}${g.term && g.term.means ? `：${g.term.means}` : ''}${g.aliases.length ? `（別名，不要說成：${g.aliases.join('、')}）` : ''}`)); }
  return L; };
