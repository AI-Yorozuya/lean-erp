'use strict';
// ── 掃描器介面（2026-10-23 使用者定：判準和 json 不綁 stack，讀程式的那半抽成介面，一套 stack 一個檔）──
//   lib/stacks/<code.stack>.cjs 跑在同一個命名空間，把實作放進 globalThis.STACK_IMPL。核心只透過 STACK 讀程式，拿到的都是表，不碰語法。
//   每個掃描器要給：
//     id                      stack 的名字
//     testCommand             本機跑全部測試的指令（上線關卡、文件用）
//     isCode(rel)             這個檔算不算程式（算進指紋；測試、migration、node_modules 不算）
//     isBackCode(rel)         後端的程式檔（掃 import 用）；isFrontFile(name) 前端的程式檔（找頁 id 用）
//     isModelFile(rel)、modelAt(line)   資料的 model 寫在哪個檔、這一行定義的 model 叫什麼（對「系統架構・資料 <id>」的區段）
//     isEndpointLine(line)    這一行是不是一支端點（要在標記的區段裡）
//     importedModules(text)   後端一個檔 import 了哪些套件（對 system.external 的 code）
//     tests({ root, TEST_BODIES, TEST_XFAIL, TEST_EMPTY })   掃測試：回 test_ 開頭的名字（Set），把 test_rule_x／test_act_x 的內文、expectedFailure、沒有 assert 的填進那三個表
//     endpoints(files)        後端每支端點：{ byName: { 函式名: [端點] }, byApp: { 'app.函式名': [端點] } }；端點 = { fn, f, line, method, path, public, unread, roles, region }
//                             roles：誰能打（null＝登入的都能打），照 require_role、code.auth 的 auth= 符號、code.back_roles 的路徑前綴算
//     routes()                前端路由：[{ path, file, name, roles }]（file 相對專案根）
//     nav()                   側欄每一項：[{ to, roles, label, group }]
//     imports(rel, text, files)   一個前端檔 import 了哪些自己專案的檔（相對專案根；barrel 的 index.js 照名字對到那幾個檔）
//     defs(files)             後端最外層的 def／class（連裝飾器）：{ 名字: [{ f, text }] }，指紋順著呼叫找用
//   頁 id 的標記（系統架構・頁面 x）、區段標記（# 或 // 系統架構・功能 x）是方法的一部分，不綁 stack，留在 fingerprint.cjs。
const STACK = (() => { const f = path.join(GEN_DIR, 'lib', 'stacks', `${CODE.stack}.cjs`);
  if (!fs.existsSync(f)) { console.error(`沒有 ${CODE.stack} 的掃描器：lib/stacks/ 底下有 ${fs.readdirSync(path.join(GEN_DIR, 'lib', 'stacks')).filter(x => x.endsWith('.cjs')).map(x => x.replace(/\.cjs$/, '')).join('、')}；要接別的 stack，照 lib/stack.cjs 的介面寫一個`); process.exit(1); }
  new (require('vm').Script)(fs.readFileSync(f, 'utf8'), { filename: f }).runInThisContext(); const impl = globalThis.STACK_IMPL; delete globalThis.STACK_IMPL;
  const need = ['id', 'testCommand', 'isCode', 'isBackCode', 'isFrontFile', 'isModelFile', 'modelAt', 'isEndpointLine', 'importedModules', 'tests', 'endpoints', 'routes', 'nav', 'imports', 'defs'].filter(k => impl[k] === undefined);
  if (need.length) { console.error(`掃描器 ${CODE.stack} 少了 ${need.join('、')}（介面見 lib/stack.cjs）`); process.exit(1); } return impl; })();
