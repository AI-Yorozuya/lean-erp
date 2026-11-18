'use strict';
// --pass（舊專案的做法：驗收改看 E2E 之後，關卡、網頁、--map 都不看它；留給已經記過的專案和課程範例）：人驗收了，把這條功能現在用到的東西和每則案例的預期結果記進 驗收紀錄.json。頁都做好、有驗收案例、案例沒有被改到「過了」才能記
// 驗收前先看有沒有還沒 commit 的改動（驗收紀錄自己不算；2026-10-22 走一遍：剛 commit 完還提醒，因為算到了自己剛寫的紀錄）
const DIRTY_BEFORE = OPT.pass && ROOT ? (git(['status', '--porcelain', '--', path.relative(ROOT, path.dirname(src)) || '.', CODE.back, ...CODE.fronts.map(x => x.src)]) || '').split('\n').filter(l => l.trim() && !l.includes(path.basename(REC_FILE))).length > 0 : false;
if (OPT.pass) { const bad = []; if (!String(OPT.by || '').trim()) { console.error('不能記成已驗收：要寫誰照案例走過的，例 --pass feature_quote --by 老闆'); process.exit(1); }
  OPT.pass = OPT.pass.map(q => (stOf(q) || { id: q }).id);
  OPT.pass.forEach(id => { const st = byId(J.features, id); if (!st) return bad.push(`${id} 不是功能（功能 id 或編號，跑 --map 看全部）`);
    // 程式還沒照規則做完的不能記：規則還沒有同名測試，或同名測試標了 expectedFailure（測出程式沒照做）
    { const rs = (J.principles || []).filter(p => p.feature === id), no = TEST_NAMES ? rs.filter(p => !guardOf(p) && needsTest(p)) : [], xf = rs.filter(p => guardOf(p) && TEST_XFAIL.has(`test_${p.id}`));
      if (no.length) return bad.push(`${id} 還有規則沒有同名測試（${no.map(p => p.id).join('、')}）：照 --feature 的「還差什麼」做完再驗收`);
      if (xf.length) return bad.push(`${id} 的同名測試測出程式沒照做（${xf.map(p => p.id).join('、')} 標了 expectedFailure）：修好、拿掉標記再驗收`); } if (!featureBuilt(st)) return bad.push(`${id} 還沒接好後端（${stuckPages(st)}），不能記成已驗收`); if (!casesOf(st).length) return bad.push(`${id} 還沒有驗收案例：先寫案例，請人照著驗`);
    const bent = bentSteps(st, REC[id]); if (bent.length) return bad.push(`${id} 驗${bent.map(x => x.id === id ? '這條功能本身' : x.id).join('、')}的步驟（應該看到改了、少了、或整則拿掉了），但它們在系統架構裡都沒變：新版本來就要這樣，就先改系統架構（寫決定）；不是的話，把案例改回來、修程式`);
    REC[id] = { date: today(), by: OPT.by, commit: (git(['rev-parse', '--short', 'HEAD']) || '').trim() || null, dirty: !!(git(['status', '--porcelain']) || '').trim(), parts: NOWP.S[id],
      cases: Object.fromEntries(casesOf(st).map(c => [c.id, caseSig(c)])), full: Object.fromEntries(casesOf(st).map(c => [c.id, caseFull(c)])), head: Object.fromEntries(casesOf(st).map(c => [c.id, caseHead(c)])),
      targets: targetsOf(st), revs: Object.fromEntries(casesOf(st).map(c => [c.id, revOf(c)])) }; });
  if (bad.length) { console.error('不能記成已驗收：\n  ' + bad.join('\n  ')); process.exit(1); }
  const sorted = Object.fromEntries(Object.keys(REC).sort().map(k => [k, REC[k]]));
  fs.writeFileSync(REC_FILE, JSON.stringify(sorted, null, 2).replace(/\[\n\s+("(?:[^"\\]|\\.)*"),\n\s+("(?:[^"\\]|\\.)*")\n\s+\]/g, '[$1, $2]') + '\n');
  console.log(`記下已驗收（${today()}）：${OPT.pass.join('、')}`);
  if (DIRTY_BEFORE) console.log('提醒：有還沒 commit 的改動，驗收紀錄記的是這些檔現在的樣子：跟驗收紀錄一起 commit'); }
