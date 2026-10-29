'use strict';
// ── 誰看得到什麼：知識庫每一段給哪些角色，都在這裡算 (2026-10-29 重構：原本寫在 wiki.cjs 的 view 裡，「這一版改了什麼」又寫了第二份 ruleOk)
//   一、有效角色：角色加上他一定也是的角色（roles[].also；everyone 的角色每個員工都是）。業務也是全體人員，全體人員看得到的業務也看得到，
//       檢索端不用再把全體人員那份併進每個角色（2026-10-29 ns-erp：併了之後「看不到〈報價單〉」跑進業務那份）。
//   二、兩種看得到分開：能操作那種資料＝data.roles（資料、頁、按鈕、「看不到」照它）；要知道它的規定＝data.readers，沒寫等於 roles（規定、詞彙、狀態照它）
//       (2026-10-29 ns-erp 人事稽核：薪資的 roles 是管薪資的人，員工問薪資條、全勤就撈到「看不到〈薪資〉」)。從屬的資料連母資料也要看得到。
//   三、規定寫了 roles 就照它（about: roles 的權限規則講的是哪幾個角色，要寫）；沒寫的，講到他看不到的欄位就不給；工程做法不給。
//   四、做好了沒：先不上（hold）＝held；程式還沒做到（featureStage 不是接好後端）＝unbuilt；其他＝live。只有 live 的進知識，其他的出一筆「還沒有」。
//       後端一個「系統架構・功能」區段都沒有、前端一頁都沒標的專案，掃不到不代表沒做，當 live（2026-10-29 ns-erp：整個後端沒有標記）。mark=ai 只是還沒有人確認，不是沒做。
//   五、用得到一種資料：data.roles 有他，或那種資料有一頁（不算對話框）自己寫的 roles 有他（2026-10-29 ns-erp：薪資、出勤、請假只有人事、營運能操作，
//       每個員工都有〈我的薪資條〉這種自己的頁；只看 data.roles，每個員工多出「看不到〈薪資〉」，「我的薪資條怎麼看」只剩人事讀得到）。data.roles 照舊管沒寫 roles 的頁、按鈕預設誰能按。
//   系統外的角色（outside）不出員工的知識庫；管理員是系統帳號，也不出。
KB.audience = (() => {
  const ROLES = J.roles.filter(r => r.id !== 'admin' && !r.outside);
  const EVERYONE = J.roles.filter(r => r.everyone && r.id !== 'admin' && !r.outside).map(r => r.id);
  const effective = id => { const r = byId(J.roles, id); if (!r || r.outside || id === 'admin') return [id]; return [...new Set([id, ...(r.also || []), ...EVERYONE])]; };
  const restricted = d => (d.fields || []).map(cell).filter(f => f.text && f.roles);   // 只給某些角色看的欄位
  const mentions = (txt, f) => f.text.length >= 2 && String(txt || '').includes(f.text);
  const usersOf = d => [...new Set([...dataRoles(d), ...J.pages.filter(p => p.data === d.id && p.kind !== 'widget' && p.roles).flatMap(p => p.roles)])];
  const readersOf = d => d.readers || usersOf(d);
  // 做好了沒
  const BACK_MARKED = BACK_FEATS.size > 0, FRONT_MARKED = !!(APP && Object.values(APP.files || {}).some(fs => fs && fs.length));
  const STATUS = new Map();
  const statusOf = st => { if (!st) return 'live'; if (STATUS.has(st.id)) return STATUS.get(st.id);
    const k = st.hold ? 'held' : featureStage(st), s = k === 'held' ? 'held' : k === 'done' || (k === 'noback' && !BACK_MARKED) || (k === 'todo' && !FRONT_MARKED) ? 'live' : 'unbuilt';
    STATUS.set(st.id, s); return s; };
  const live = st => statusOf(st) === 'live';
  // 資料只有還沒做的功能在用：誰都不算看得到，資料、詞彙、規定、「看不到」都不寫（2026-10-29 ns-erp：營運被「看不到〈LINE 群組〉請營運處理」帶偏，LINE 還沒做）
  const notLiveData = d => { const fs = ST.filter(st => featureData(st).id === d.id); return fs.length > 0 && fs.every(st => !live(st)); };
  const allHeld = d => { const fs = ST.filter(st => featureData(st).id === d.id); return fs.length > 0 && fs.every(st => st.hold); };
  const notLiveIds = () => new Set([...ST.filter(st => !live(st)).map(st => st.id), ...J.data.filter(notLiveData).map(d => d.id), ...(J.principles || []).filter(p => p.feature && !live(byId(J.features, p.feature))).map(p => p.id)]);
  const pageRoles = p => p.roles || dataRoles(dataById(p.data) || {});
  // 按鈕屬於哪條功能：寫了 feature 就是它；沒寫的（儲存、新增這種）算那種資料的「新增、修改、刪除」（2026-10-22 稽核：沒寫 feature 的鈕被算到整頁每一條功能）
  const owns = (a, p, st) => a.feature ? a.feature === st.id : st.id === `feature_${p.data}` && (!!a.opens || /儲存|新增|刪除|修改|編輯/.test(a.label || ''));   // 匯出、列印這種便利的鈕不算
  const actLive = a => !a.feature || live(byId(J.features, a.feature));
  // 一個角色看得到的全部：資料、頁、按鈕、功能、規定、詞彙，和他看不到的資料、欄位
  const view = R => { const E = effective(R.id), has = rs => (rs || []).some(r => E.includes(r));
    // 資料：roles 有他，從屬的連母資料也要看得到（2026-10-22 稽核：母資料只給老闆、品項沒寫 roles，業務照樣讀到品項的規定）
    const see = (who, d, seen = new Set()) => { if (!d || seen.has(d.id)) return false; seen.add(d.id); const p = parentOf(d); return has(who(d)) && !notLiveData(d) && (!p || see(who, p, seen)); };
    const data = J.data.filter(d => see(usersOf, d)), dset = new Set(data.map(d => d.id));
    const rdata = J.data.filter(d => see(readersOf, d)), rset = new Set(rdata.map(d => d.id));
    const hiddenFields = [...new Set([...data, ...rdata])].flatMap(d => restricted(d).filter(f => !has(f.roles)).map(f => ({ d, f })));
    const fieldOk = (d, f) => !f.roles || has(f.roles);
    const pages0 = J.pages.filter(p => dset.has(p.data) && has(pageRoles(p)));
    const press = (a, p) => actLive(a) && has(actRoles(p, a));
    // 規定：要知道那種資料的規定（readers）；寫了 roles 照它；沒寫的，講到他看不到的欄位就不放（產生器另外擋：講到只給某些角色看的欄位的規定要寫 roles）；工程做法是給後端工程師的，不放
    const ruleOk = p => rset.has(p.data) && ruleKind(p) !== '工程做法' && (p.roles ? has(p.roles) : !hiddenFields.some(({ d, f }) => d.id === p.data && [p.text, p.reason, p.decided && p.decided.reason, p.alt && p.alt.text, p.alt && p.alt.effect].some(t => mentions(t, f))));
    const rules = (J.principles || []).filter(p => ruleOk(p) && (!p.feature || live(byId(J.features, p.feature))));
    const doer = st => dset.has(featureData(st).id) && (E.includes(st.role) || featurePages(st).some(p => pages0.includes(p) && actsOf(p).some(a => owns(a, p, st) && press(a, p))));
    // 還沒做的功能這一版沒有：不寫進怎麼做、別人做的，它自己的規定也不寫（2026-10-22 走一遍：教練被叫去按還沒做的「取消」）；問到就說還沒有，給本來會做它、會用那種資料的人
    const feats = ST.filter(st => live(st) && doer(st)), others = ST.filter(st => live(st) && !feats.includes(st) && dset.has(featureData(st).id));
    const notyet = ST.filter(st => !live(st) && (E.includes(st.role) || has(usersOf(featureData(st)))));
    // 詞彙：只收人寫了 means 的（資料、狀態、角色的名字本身不用寫，沒寫就不出詞彙那一筆）
    const termOk = t => (!t.data || rset.has(t.data)) && (t.roles ? has(t.roles) : !hiddenFields.some(({ f }) => mentions(t.means, f) || mentions(t.text, f)));
    const glos = GLOSS.filter(g => g.term && g.term.means && termOk(g.term));
    const hidden = J.data.filter(d => !dset.has(d.id) && !parentOf(d) && !notLiveData(d));
    // 功能的一句話講到他看不到的欄位：只寫功能名，不寫那句（2026-10-27 ns-erp：業務讀到人事結算的「薪資減額」）
    const textOk = t => hiddenFields.some(({ f }) => mentions(t, f)) ? '' : t;
    // 他在這一頁看得到哪幾筆：自己的角色能進這一頁就照自己的 scope，靠 also 才進得來的照那個角色的
    // 這個角色沒寫範圍，就看它也算進去的角色（業務也是全體人員）：〈我的出勤〉只寫了「全體人員：只看自己的」，
    // 業務、工務列在頁的角色裡卻沒寫，原本落成「全部」（ns-erp 抽題評測 2026-10-29）
    const scopeOf = p => { const sc = p.scope || {}; if (pageRoles(p).includes(R.id)) return sc[R.id] || E.filter(x => x !== R.id).map(x => sc[x]).find(Boolean) || null; const e = E.find(x => x !== R.id && pageRoles(p).includes(x)); return e ? sc[e] || null : null; };
    const pages = pages0.filter(p => (J.features || []).some(st => live(st) && (st.pages || []).includes(p.id)) || !(J.features || []).some(st => (st.pages || []).includes(p.id)));
    return { R, E, has, textOk, data, dset, rdata, rset, pages, press, owns, rules, ruleOk, feats, others, notyet, held: notyet, glos, hidden, hiddenFields, fieldOk, pageRoles, scopeOf }; };
  return { ROLES, EVERYONE, effective, restricted, mentions, usersOf, readersOf, statusOf, live, notLiveData, notLiveIds, allHeld, pageRoles, owns, actLive, view };
})();
