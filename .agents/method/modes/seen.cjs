'use strict';
// --seen <E2E 名字> --by <誰>：人看那支 E2E 在瀏覽器跑過一次、說對了，記下他看的是哪一版（那支檔的內容指紋）。
//   記在 驗收紀錄.json 的 e2e：{ 名字: { hash, by, date, commit } }。只能這樣記，不手改；之後那支檔改了，驗收頁就寫「改過，還沒看」。
//   好幾支用逗號分開；名字寫 e2e_flow_order、e2e_flow_order.spec.js 或路徑都認。
if (OPT.seen) {
  if (!String(OPT.by || '').trim()) { console.error('不能記成看過：要寫誰看它跑過、說對的，例 --seen e2e_flow_order --by 老闆'); process.exit(1); }
  if (!OPT.seen.length) { console.error(`--seen 要寫哪一支 E2E。要寫 E2E 的地方：\n  ${E2E.map(e2eLine).join('\n  ') || '（沒有）'}`); process.exit(1); }
  const bad = [], hits = [];
  OPT.seen.forEach(q => { const x = e2eByName(q);
    if (!x) return bad.push(`${q} 不是驗收頁的一個地方。要寫 E2E 的地方：\n    ${E2E.map(e2eLine).join('\n    ') || '（沒有）'}`);
    if (x.state === 'none') return bad.push(`${x.name} 還沒寫：先寫 ${x.file}，在瀏覽器跑給人看，人說對再記`);
    hits.push(x); });
  if (bad.length) { console.error('不能記成看過：\n  ' + bad.join('\n  ')); process.exit(1); }
  const commit = (git(['rev-parse', '--short', 'HEAD']) || '').trim() || null;
  hits.forEach(x => { E2E_REC[x.name] = { hash: x.hash, by: OPT.by, date: today(), commit }; x.rec = E2E_REC[x.name]; x.state = 'seen'; });
  REC.e2e = Object.fromEntries(Object.keys(E2E_REC).sort().map(k => [k, E2E_REC[k]]));
  const sorted = Object.fromEntries(Object.keys(REC).sort().map(k => [k, REC[k]]));
  fs.writeFileSync(REC_FILE, JSON.stringify(sorted, null, 2).replace(/\[\n\s+("(?:[^"\\]|\\.)*"),\n\s+("(?:[^"\\]|\\.)*")\n\s+\]/g, '[$1, $2]') + '\n');
  console.log(`記下看過（${today()}，${OPT.by}）：${hits.map(x => x.name).join('、')}`);
  const dirty = ROOT ? hits.filter(x => (git(['status', '--porcelain', '--', x.file]) || '').trim()) : [];
  if (dirty.length) console.log(`提醒：${dirty.map(x => x.file).join('、')} 還沒 commit：跟驗收紀錄一起 commit`); }
