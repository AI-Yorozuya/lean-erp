'use strict';
// --ask（2026-10-21 實測：定版本時要把沒問過人的 AI 推論一起問，但沒有指令列得出來，AI 自己 jq 數出來的數跟整份出頁印的不一樣）：
//   要問人的每一項，跟整份出頁「要問人 N 項」、功能頁「AI 會問 N 件」同一個算法（askQ），照功能分段、影響大的在前；再列待決定的題和還沒定的數值。
//   做那條功能前看它那一段。
// --cases：印例子（驗收案例）的文字，帶功能 id 或編號就那幾條，all 是每一條（建立時審案例用）。
//   例子是功能對話框裡的例子、知識庫的情境，不是人一則一則走的驗收（驗收看 E2E，驗收與上線.md）；不帶功能只印怎麼用
if (OPT.cases) {
  if (!OPT.cases.length) { console.log('要看哪一條功能的例子：--cases <功能 id 或編號>（幾條用空格隔開）；每一條功能的，跑 --cases all。驗收看驗收頁的 E2E，不是一則一則走例子'); process.exit(0); }
  if (OPT.cases.length === 1 && /^(all|全部)$/i.test(OPT.cases[0])) OPT.cases = ST.map(st => st.id);

  const bad = OPT.cases.filter(q => !stOf(q)); if (bad.length) { console.error(`找不到這條功能：${bad.join('、')}。功能 id 或編號，跑 --map 看全部`); process.exit(1); }
  console.log(OPT.cases.map(stOf).map(st => casesOf(st).length ? fnCasesText(st) : `功能 ${st.n}〈${fnLabel(st)}〉\n（還沒有例子）`).join('\n\n')); process.exit(0); }
