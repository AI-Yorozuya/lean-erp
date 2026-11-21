'use strict';
// --gate：上線關卡（./ops release、deploy、git pre-commit 用）。沒過 exit 3；系統架構自己有錯在前面就 exit 1。
//   跟程式對不上的（CODE_DRIFT）、變了沒有決策紀錄的（HIST_MISSING）算關卡沒過（exit 3）：commit 不擋，定版本擋
if (OPT.gate) { const out = [], held = new Set(HOLDS.map(st => st.id));
  CODE_DRIFT.forEach(x => out.push(`- 跟程式對不上：${x}`));
  HIST_MISSING.forEach(x => out.push(`- ${x}`));
  HIST_STALE.forEach(x => out.push(`- ${x}`));
  PERM_BROKEN.forEach(p => out.push(`- 權限 ${p.id}：${p.text}（同名測試標了 expectedFailure：程式沒照做，修好拿掉標記）`));
  PERM_UNTESTED.forEach(p => out.push(`- 權限 ${p.id}：${p.text}（沒有同名測試：寫 test_${p.id}，每個角色的帳號各打一次）`));
  // 業務區段裡沒被任何頁或按鈕的 api 指到的端點：誰能打它，系統架構沒寫、權限也就沒比過
  Object.values(ENDPOINTS).flat().filter(e => e.region && !API_USED.has(e.fn) && !(e.region.ids || []).every(id => held.has(id))).forEach(e => out.push(`- 端點 ${e.fn}（${shortCode(e.f)}:${e.line}）沒對到系統架構的頁或按鈕：在用它的頁或按鈕寫 api，權限才比得到`));
  RULE_BROKEN.filter(p => !held.has(p.feature)).forEach(p => out.push(`- ${ruleKind(p)} ${p.id}：${p.text}（同名測試標了 expectedFailure：程式沒照做，修好拿掉標記）`));
  // 還沒接好後端的功能（尚無頁面、只有頁面、按鈕還沒做、尚無後端）：這一版要上就做好，不上就標先不上。--pass 記的已驗收不再看（驗收看 E2E）
  ST.filter(st => !st.hold && !chkOf(st).built).forEach(st => { const c = chkOf(st); out.push(`- 功能 ${st.n}〈${fnLabel(st)}〉${STAGE[c.show]}：${stuckPages(st)}，做好，或標成先不上`); });
  // E2E（系統架構 v3 第十二節）：驗收頁列的每一個地方都有一支，而且是人看過的那一版（--seen 記的指紋跟檔現在的內容一樣）。跑不跑得過由 ./ops release 跑
  E2E.filter(x => x.state !== 'seen').forEach(x => out.push(`- E2E ${x.name}（${x.kind}｜${x.what}）${x.state === 'none' ? `還沒寫：寫 ${x.file}` : x.state === 'unseen' ? '寫了，還沒看：在瀏覽器跑給人看，人說對再 --seen ' + x.name + ' --by <誰>' : `改過，還沒看（上次是 ${x.rec.by} ${x.rec.date} 看的）：只請人看這一支跑一次，說對再 --seen ${x.name} --by <誰>`}`));
  // 人要知道的（不擋）：走到想要的結果的案例都在先不上的功能裡、一定不能錯的規定在先不上的功能裡。關卡過不過都印（2026-10-22 稽核：原本只在過了才印）
  const warn = [...OUTPUT_CASES.filter(o => o.cs.length && o.cs.every(c => held.has(c.feature))).map(o => `- 意圖 ${o.n}〈${roleName(o.x.who)}｜${o.x.job}〉想要的結果（${o.x.output}）這一版上不了：走到想要的結果的案例都在先不上的功能裡`),
    ...(J.principles || []).filter(p => p.core && held.has(p.feature)).map(p => `- 一定不能錯的「${p.text}」在先不上的功能裡，這一版不會照它做`),
    // 別的功能的案例驗到先不上的功能的按鈕：那一步這一版走不到（2026-10-22 走一遍）
    ...(() => { const heldActs = new Map(J.pages.flatMap(p => (p.actions || []).filter(a => typeof a === 'object' && a.id && held.has(a.feature)).map(a => [a.id, a])));
      return CASES.filter(c => !held.has(c.feature)).flatMap(c => (c.steps || []).flatMap((s, i) => (s.verifies || []).filter(id => heldActs.has(id)).map(id => `- 案例〈${c.title}〉第 ${i + 1} 步驗的「${heldActs.get(id).label}」屬於先不上的功能：這一版走不到，改案例或把那條功能做完`))); })()];
  if (out.length) { console.log('上線關卡沒過：\n' + out.join('\n') + (warn.length ? '\n人要知道的（不擋）：\n' + warn.join('\n') : '')); process.exit(3); }   // 3＝關卡沒過（人要去驗、AI 要修程式）；1＝系統架構本身有錯（AI 修）
  console.log(`上線關卡過了（系統架構這一關；後端測試、E2E 由 ./ops release 另外跑）：E2E ${E2E.length} 支都是人看過的那一版；這一版上線 ${SHIP.length} 條功能${HOLDS.length ? `，先不上 ${HOLDS.length} 條` : ''}${warn.length ? '\n人要知道的（不擋）：\n' + warn.join('\n') : ''}`); process.exit(0); }
if (OPT.notes) {   // 驗收看 E2E，不再一條功能一條功能標待驗收；E2E 還沒齊，關卡沒過前上不了
  const e2eLeft = E2E.filter(x => x.state !== 'seen').length;
  console.log(SHIP.length ? `上線的功能${e2eLeft ? `（還有 ${e2eLeft} 支 E2E 還沒寫或還沒看，關卡沒過前上不了）` : ''}：\n${SHIP.map(st => `- 功能 ${st.n}〈${fnLabel(st)}〉${LIVE ? '：' + sinceLive(st).join('；') : ''}`).join('\n')}` : '沒有改到功能');
  const shared = [...new Set(SCREENS.flatMap(x => x.why.filter(w => w.startsWith('共用'))))]; if (shared.length) console.log(shared.join('\n'));
  { const hs = HIST_SINCE;
    if (hs.length) console.log(`這一版記的決策紀錄 ${hs.length} 筆：\n${hs.map(h => `- ${h.id} ${h.date}｜動到 ${(h.about || []).join('、')}｜${h.was ? h.was + ' → ' : ''}${h.now || '（拿掉）'}｜為什麼：${h.why}${verifiersOf(h).map(v => `\n    驗它的：規則 ${v.id}｜${v.test ? `${v.test}${LIVE ? (v.same ? '（跟上一版一樣）' : '（這一版寫的或改過）') : ''}` : '沒有同名測試'}${v.steps.length ? `｜案例${v.steps.join('、')}` : ''}`).join('')}`).join('\n')}`); }
  console.log(`功能：${SHIP.map(st => st.id).join(' ')}`); process.exit(0); }
// --said：上一版之後存的原話（/to-ver 彙整決策紀錄用；新開的對話開工前也讀它）。不出頁
if (OPT.said) { const since = LIVE ? `${LIVE.name} 之後` : '到現在'; console.log(SAID_SINCE.length ? `${since}存的原話 ${SAID_TITLES.length} 段：\n\n${SAID_SINCE.map(x => `--- 原話/${x.f} ---\n${x.text}`).join('\n\n')}` : `${since}沒有存原話`); process.exit(0); }
