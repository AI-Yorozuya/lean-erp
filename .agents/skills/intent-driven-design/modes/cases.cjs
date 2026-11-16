'use strict';
// --ask（2026-10-21 實測：定版本時要把沒問過人的 AI 推論一起問，但沒有指令列得出來，AI 自己 jq 數出來的數跟整份出頁印的不一樣）：
//   要問人的每一項，跟整份出頁「要問人 N 項」、功能頁「AI 會問 N 件」同一個算法（askQ），照功能分段、影響大的在前；再列待決定的題和還沒定的數值。
//   做那條功能前看它那一段；定版本時只看待驗收的那幾條。
// --cases（2026-10-21 實測：定版本要「把待驗收的案例一次貼出來」，17 條要跑 17 次 --feature 再剪）：印貼給人走的案例文字，
//   不帶功能是全部待驗收的；帶功能 id 或編號就那幾條；all 是每一條（2026-11-16 試跑：建立時審案例，功能都還沒有頁，不帶功能一則都不印）。
if (OPT.cases) {
  if (!OPT.cases.length) { console.log(VERIFY_TEXT); process.exit(0); }
  if (OPT.cases.length === 1 && /^(all|全部)$/i.test(OPT.cases[0])) OPT.cases = ST.map(st => st.id);

  const bad = OPT.cases.filter(q => !stOf(q)); if (bad.length) { console.error(`找不到這條功能：${bad.join('、')}。功能 id 或編號，跑 --map 看全部`); process.exit(1); }
  console.log(OPT.cases.map(stOf).map(st => casesOf(st).length ? fnCasesText(st) : `功能 ${st.n}〈${fnLabel(st)}〉\n（還沒有驗收案例）`).join('\n\n')); process.exit(0); }
