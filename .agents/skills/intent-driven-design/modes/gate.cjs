'use strict';
if (OPT.gate) { const out = [], held = new Set(HOLDS.map(st => st.id));
  PERM_BROKEN.forEach(p => out.push(`- 權限 ${p.id}：${p.text}（同名測試標了 expectedFailure：程式沒照做，修好拿掉標記）`));
  PERM_UNTESTED.forEach(p => out.push(`- 權限 ${p.id}：${p.text}（沒有同名測試：寫 test_${p.id}，每個角色的帳號各打一次）`));
  // 業務區段裡沒被任何頁或按鈕的 api 指到的端點：誰能打它，系統架構沒寫、權限也就沒比過
  Object.values(ENDPOINTS).flat().filter(e => e.region && !API_USED.has(e.fn) && !(e.region.ids || []).every(id => held.has(id))).forEach(e => out.push(`- 端點 ${e.fn}（${shortCode(e.f)}:${e.line}）沒對到系統架構的頁或按鈕：在用它的頁或按鈕寫 api，權限才比得到`));
  RULE_BROKEN.filter(p => !held.has(p.feature)).forEach(p => out.push(`- ${ruleKind(p)} ${p.id}：${p.text}（同名測試標了 expectedFailure：程式沒照做，修好拿掉標記）`));
  UNVER.forEach(st => { const c = chkOf(st); out.push(`- 功能 ${st.n}〈${fnLabel(st)}〉${!c.built ? `${STAGE[c.show]}：${stuckPages(st)}，做好再驗，或標成先不上` : '待驗收：' + (!casesOf(st).length ? '還沒有驗收案例' : c.since.length ? '驗收之後改了：' + c.since.join('；') : '還沒驗收')}`); });
  // 人要知道的（不擋）：走到想要的結果的案例都在先不上的功能裡、一定不能錯的規定在先不上的功能裡。關卡過不過都印（2026-10-22 稽核：原本只在過了才印）
  const warn = [...OUTPUT_CASES.filter(o => o.cs.length && o.cs.every(c => held.has(c.feature))).map(o => `- 意圖 ${o.n}〈${roleName(o.x.who)}｜${o.x.job}〉想要的結果（${o.x.output}）這一版上不了：走到想要的結果的案例都在先不上的功能裡`),
    ...(J.principles || []).filter(p => p.core && held.has(p.feature)).map(p => `- 一定不能錯的「${p.text}」在先不上的功能裡，這一版不會照它做`),
    // 別的功能的案例驗到先不上的功能的按鈕：那一步這一版走不到（2026-10-22 走一遍）
    ...(() => { const heldActs = new Map(J.pages.flatMap(p => (p.actions || []).filter(a => typeof a === 'object' && a.id && held.has(a.feature)).map(a => [a.id, a])));
      return CASES.filter(c => !held.has(c.feature)).flatMap(c => (c.steps || []).flatMap((s, i) => (s.verifies || []).filter(id => heldActs.has(id)).map(id => `- 案例〈${c.title}〉第 ${i + 1} 步驗的「${heldActs.get(id).label}」屬於先不上的功能：這一版走不到，改案例或把那條功能做完`))); })()];
  if (out.length) { console.log('上線關卡沒過：\n' + out.join('\n') + (warn.length ? '\n人要知道的（不擋）：\n' + warn.join('\n') : '')); process.exit(3); }   // 3＝關卡沒過（人要去驗、AI 要修程式）；1＝系統架構本身有錯（AI 修）
  console.log(`上線關卡過了（系統架構這一關；後端測試由 ./ops 另外跑）：這一版上線 ${SHIP.length} 條功能${HOLDS.length ? `，先不上 ${HOLDS.length} 條` : ''}${warn.length ? '\n人要知道的（不擋）：\n' + warn.join('\n') : ''}`); process.exit(0); }
if (OPT.notes) { const unver = new Set(UNVER.map(st => st.id));   // 關卡沒過時單獨跑也不誤導：待驗收的標出來（2026-10-26 稽核）
  console.log(SHIP.length ? `上線的功能${unver.size ? `（還有 ${unver.size} 條待驗收，關卡沒過前上不了）` : ''}：\n${SHIP.map(st => `- 功能 ${st.n}〈${fnLabel(st)}〉${unver.has(st.id) ? '（待驗收）' : ''}${LIVE ? '：' + sinceLive(st).join('；') : ''}`).join('\n')}` : '沒有改到功能');
  const shared = [...new Set(SCREENS.flatMap(x => x.why.filter(w => w.startsWith('共用'))))]; if (shared.length) console.log(shared.join('\n'));
  console.log(`功能：${SHIP.map(st => st.id).join(' ')}`); process.exit(0); }
