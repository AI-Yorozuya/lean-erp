#!/usr/bin/env node
'use strict';
// arch.cjs 的測試：node .agents/arch/test.cjs
// 一、電商範例（範例/電商）寫法對、畫得出網頁。二、故意寫錯的每一種，要講得出哪一行、怎麼改。三、掃一個小的假專案，寫得出 frontend.md、backend.md。
const fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process');
// git 的 hook 會帶著 GIT_DIR 這些變數：不拿掉，下面在暫存資料夾跑的 git 會動到真正的 repo
for (const k of Object.keys(process.env)) if (k.startsWith('GIT_')) delete process.env[k];
const ARCH = path.join(__dirname, 'arch.cjs'), SHOP = path.join(__dirname, '範例', '電商');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arch-test-'));
let failed = 0, ran = 0;
const ok = (name, cond, detail) => { ran++; if (cond) return; failed++; console.error(`✗ ${name}${detail ? `\n${detail}` : ''}`); };
const run = (dir, ...flags) => { const r = spawnSync('node', [ARCH, dir, ...flags], { encoding: 'utf8' }); return { code: r.status, out: r.stdout + r.stderr }; };
const shopCopy = () => { const d = fs.mkdtempSync(path.join(tmp, 'shop-')); for (const f of fs.readdirSync(SHOP)) if (f.endsWith('.md')) fs.copyFileSync(path.join(SHOP, f), path.join(d, f)); return d; };
const write = (dir, file, text) => fs.writeFileSync(path.join(dir, file), text);
const edit = (dir, file, from, to) => { const p = path.join(dir, file), t = fs.readFileSync(p, 'utf8'); if (!t.includes(from)) throw new Error(`範例的 ${file} 裡找不到「${from}」：測試要跟著範例改`); fs.writeFileSync(p, t.replace(from, to)); };

// 一、電商範例
{
  const d = shopCopy(), r = run(d);
  ok('電商範例畫得出網頁', r.code === 0 && fs.existsSync(path.join(d, '知識架構.html')), r.out);
  const html = r.code === 0 ? fs.readFileSync(path.join(d, '知識架構.html'), 'utf8') : '';
  for (const s of ['訂單不漏寄', '訂單管理', '會員管理', '登記出貨', '已收款的訂單才能出貨', '訂單列表', '/admin/orders', 'POST /api/v1/orders', '訂單品項'])
    ok(`網頁上有「${s}」`, html.includes(s));
  for (const nav of ['意圖', '模組', '功能', '畫面', '路由', 'API', '資料', '流程', '計算', '權限', '版本'])
    ok(`選單有「${nav}」`, new RegExp(`<a [^>]*data-nav="[a-z]+">${nav}</a>`).test(html));
  ok('功能連到規則：登記出貨那一塊有流程的連結', /id="fn-登記出貨"[\s\S]*?href="#\/flow\/[^"]+">流程<\/a>/.test(html));
  ok('API 連到功能', html.includes(`href="#/fn/${encodeURIComponent('登記收款')}"`));
  const before = fs.readdirSync(d).filter(f => f.endsWith('.md')).map(f => fs.readFileSync(path.join(d, f), 'utf8')).join('');
  run(d);
  ok('畫網頁不改五個檔', before === fs.readdirSync(d).filter(f => f.endsWith('.md')).map(f => fs.readFileSync(path.join(d, f), 'utf8')).join(''));
  ok('--check 過', run(d, '--check').code === 0);
}

// 第一圈：只有 intent.md 一個檔也畫得出來，功能用「要做的事」
{
  const d = fs.mkdtempSync(path.join(tmp, 'one-'));
  fs.copyFileSync(path.join(SHOP, 'intent.md'), path.join(d, 'intent.md'));
  const r = run(d);
  ok('只有 intent.md 畫得出網頁', r.code === 0 && /id="fn-建立訂單"/.test(fs.readFileSync(path.join(d, '知識架構.html'), 'utf8')), r.out);
}

// 第一圈之後：intent.md「要做的事」多一條還沒搬進 feature.md 的，照樣畫得出來，規則也掛得上去
{
  const d = shopCopy();
  edit(d, 'intent.md', '- 通知出貨', '- 通知出貨\n- 匯出訂單');
  edit(d, 'rule.md', '## 權限\n', '## 權限\n\n### 匯出訂單\n\n- 店員才能匯出\n');
  const r = run(d);
  ok('要做的事裡還沒搬進 feature.md 的功能照樣畫', r.code === 0 && /id="fn-匯出訂單"/.test(fs.readFileSync(path.join(d, '知識架構.html'), 'utf8')), r.out);
}

// 骨架自己的功能和規則（範例/骨架）寫法對
ok('範例/骨架 寫法對', run(path.join(__dirname, '範例', '骨架'), '--check').code === 0, run(path.join(__dirname, '範例', '骨架'), '--check').out);

// 二、故意寫錯：每一種都要擋下來（exit 1、不出網頁），訊息講哪個檔第幾行、怎麼改
const BAD = [
  ['rule.md 的名字在 feature.md 找不到', d => edit(d, 'rule.md', '### 登記出貨', '### 出貨登記'), /rule\.md 第 9 行：「### 出貨登記」在 feature\.md 找不到同名的功能或模組：改成「### 登記出貨」/],
  ['功能的名字重複', d => edit(d, 'feature.md', '- 新增會員：', '- 建立訂單：'), /feature\.md 第 12 行：功能「建立訂單」第 5 行已經有了/],
  ['rule.md 用了不是流程、計算、權限的組', d => edit(d, 'rule.md', '## 計算', '## 金額'), /rule\.md 第 18 行：rule\.md 的「## 」只有「## 流程」「## 計算」「## 權限」：把「## 金額」改成其中一個/],
  ['規則沒有寫在功能底下', d => edit(d, 'rule.md', '### 訂單管理\n', ''), /rule\.md 第 6 行：規則要寫在某一條功能底下：在這一行上面加一行「### 功能的名字」/],
  ['少了第一行標題', d => edit(d, 'feature.md', '# 功能\n', ''), /feature\.md 第 \d+ 行：檔案第一行要是標題：在最上面加一行「# 功能」/],
  ['# 後面沒空格', d => edit(d, 'feature.md', '## 會員管理', '##會員管理'), /feature\.md 第 10 行：「##」後面要空一格：改成「## 會員管理」/],
  ['用 * 當開頭', d => edit(d, 'feature.md', '- 登記收款', '* 登記收款'), /feature\.md 第 6 行：一條用「- 」開頭：把「\*」改成「-」/],
  ['用數字當開頭', d => edit(d, 'feature.md', '- 登記收款', '1. 登記收款'), /feature\.md 第 6 行：一條用「- 」開頭/],
  ['feature.md 多寫一層', d => edit(d, 'feature.md', '- 登記出貨：讓店員登記出貨', '### 登記出貨'), /feature\.md 第 7 行：feature\.md 只有兩層.*改成「- 登記出貨：說明」/],
  ['意圖底下沒有內容', d => write(d, 'intent.md', '# 意圖\n\n## 訂單不漏寄\n'), /intent\.md 第 3 行：「## 訂單不漏寄」底下還沒有內容：加三行/],
  ['intent.md 的 ### 不是要做的事', d => edit(d, 'intent.md', '### 要做的事', '### 功能'), /intent\.md 第 9 行：intent\.md 的「### 」只有「### 要做的事」/],
  ['一條寫在任何一組之前', d => edit(d, 'feature.md', '## 訂單管理\n', ''), /feature\.md 第 4 行：這一條上面要先有一行「## 名字」/],
  ['frontend.md 的組名不對', d => edit(d, 'frontend.md', '## 畫面', '## 頁面'), /frontend\.md 第 5 行：frontend\.md 的「## 」只有「## 畫面」「## 路由」/],
  ['同一組寫兩次', d => edit(d, 'feature.md', '## 會員管理', '## 訂單管理'), /feature\.md 第 10 行：「## 訂單管理」第 3 行已經有了/],
];
for (const [name, breakIt, expect] of BAD) {
  const d = shopCopy(); breakIt(d);
  const r = run(d);
  ok(`擋得到：${name}`, r.code === 1 && expect.test(r.out) && /上面 1 行照說明改好/.test(r.out) && !fs.existsSync(path.join(d, '知識架構.html')), `  exit ${r.code}\n${r.out.replace(/^/gm, '  ')}`);
}

// 三、掃一個小的假專案
{
  const root = fs.mkdtempSync(path.join(tmp, 'proj-')), put = (f, t) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), t); };
  put('app/shop-admin/vite.config.js', "export default { base: '/admin/' }\n");
  put('app/shop-admin/src/router/index.js', "const routes = [\n  { path: '/orders', name: 'orders', component: () => import('@/views/OrderListView.vue'), meta: { roles: ['CLERK'] } },\n  { path: '/login', component: () => import('@/views/LoginView.vue'), meta: { public: true } },\n]\n");
  put('app/shop-admin/src/views/OrderListView.vue', '<script setup>\n// 畫面：訂單列表、訂單收款對話框\n</script>\n');
  put('app/shop-admin/src/views/LoginView.vue', '<template><div /></template>\n');
  put('app/shop-backend/go.mod', 'module shop-backend\n');
  put('app/shop-backend/core/web/web.go', 'package web\n\n// Prefix 是所有 API 的路徑開頭。\nconst Prefix = "/api/v1"\n\nfunc New() {\n\thuma.Get(api, "/health/live", live, Public)\n\thuma.Get(api, "/health/ready", readiness(o.Ping).handle, Public)\n}\n');
  put('app/shop-backend/db/model/order.go', 'package model\n\n// 資料：訂單\ntype Order struct {\n\tent.Schema\n}\n\nfunc (Order) Mixin() []ent.Mixin {\n\treturn []ent.Mixin{mixin.Time{}}\n}\n\nfunc (Order) Fields() []ent.Field {\n\treturn []ent.Field{\n\t\tfield.Enum("status").Values("NEW", "PAID").Comment("狀態"),\n\t\tfield.Int("amount").\n\t\t\tDefault(0).\n\t\t\tComment("金額"),\n\t\tfield.String("note").Default(""),\n\t}\n}\n');
  put('app/shop-backend/db/model/item.go', 'package model\n\ntype Item struct {\n\tent.Schema\n}\n');
  put('app/shop-backend/db/gen/order.go', 'package gen\n\n// 資料：不該出現\ntype Ghost struct {\n\tent.Schema\n}\n');
  put('app/shop-backend/apps/staff/schema.go', 'package staff\n\nconst (\n\tClerk = entstaff.RoleCLERK\n)\n\nfunc roleLabel(role Role) string {\n\tswitch role {\n\tcase Clerk:\n\t\treturn "店員"\n\t}\n\treturn ""\n}\n');
  put('app/shop-backend/apps/order/api.go', 'package order\n\nfunc (h *handlers) routes(api huma.API) {\n\t// 公開：客人付款完會打過來。\n\thuma.Post(api, "/orders/paid", h.paid, web.Public)\n\n\tclerk := web.Group(api, "/orders", h.clerk)\n\thuma.Post(clerk, "", h.create)\n\thuma.Post(clerk, "/{id}/pay", h.markPaid)\n}\n\nfunc (h *handlers) paid() {}\n\n// 功能：建立訂單\nfunc (h *handlers) create(ctx context.Context) {}\n\n// 功能：登記收款、開收據\nfunc (h *handlers) markPaid(ctx context.Context) {}\n');
  const dir = path.join(root, 'intent'), r = run(dir, '--scan');
  const fe = r.code === 0 ? fs.readFileSync(path.join(dir, 'frontend.md'), 'utf8') : '', be = r.code === 0 ? fs.readFileSync(path.join(dir, 'backend.md'), 'utf8') : '';
  ok('--scan 寫得出兩個檔', r.code === 0 && fe && be, r.out);
  for (const s of ['- 訂單列表：app/shop-admin/src/views/OrderListView.vue', '- 訂單收款對話框：app/shop-admin/src/views/OrderListView.vue', '- /admin/orders：訂單列表、訂單收款對話框｜店員', '- /admin/login：LoginView｜不用登入'])
    ok(`frontend.md 有「${s}」`, fe.includes(s), fe);
  for (const s of ['- 訂單：Order｜狀態、金額、note｜app/shop-backend/db/model/order.go', '- POST /api/v1/orders：建立訂單｜create｜app/shop-backend/apps/order/api.go', '- POST /api/v1/orders/{id}/pay：登記收款、開收據｜markPaid｜', '- POST /api/v1/orders/paid：｜paid｜', '- GET /api/v1/health/live：｜live｜', '- GET /api/v1/health/ready：｜handle｜'])
    ok(`backend.md 有「${s}」`, be.includes(s), be);
  ok('ent 產生的程式不列', !be.includes('Ghost') && !be.includes('不該出現'), be);
  ok('沒寫名字的資料表會講怎麼補', /item\.go 的 Item 沒有名字.*「\/\/ 資料：它的名字」/.test(r.out), r.out);
  ok('沒寫名字的畫面會講怎麼補', /LoginView\.vue 沒有名字，先用檔名：.*「\/\/ 畫面：這一頁的名字」/.test(r.out), r.out);
  ok('掃出來的兩個檔寫法對', run(dir, '--check').code === 0, run(dir, '--check').out);
  const again = run(dir, '--scan');
  ok('程式沒變，重掃內容一樣', again.code === 0 && fe === fs.readFileSync(path.join(dir, 'frontend.md'), 'utf8') && be === fs.readFileSync(path.join(dir, 'backend.md'), 'utf8'));
}

// 四、版本：定過一版（git tag v1）之後加一條、改一條，--diff 和版本頁列得出來
{
  const d = shopCopy(), git = (...a) => spawnSync('git', ['-C', d, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { encoding: 'utf8' });
  ok('還沒定過版本', /還沒有定過的版本/.test(run(d, '--diff').out));
  git('init', '-q'); git('add', '.'); git('commit', '-q', '-m', 'v1'); git('tag', 'v1');
  edit(d, 'feature.md', '- 新增會員：讓店員新增會員', '- 新增會員：讓店員新增會員\n- 修改會員：讓店員修改會員');
  edit(d, 'feature.md', '- 通知出貨：出貨後通知會員', '- 通知出貨：出貨後用 LINE 通知會員');
  const r = run(d, '--diff');
  ok('--diff 列得出多了、改了', /多了：\n\s+feature\.md　會員管理／修改會員/.test(r.out) && /改了：\n\s+feature\.md　訂單管理／通知出貨/.test(r.out), r.out);
  run(d);
  ok('版本頁寫跟 v1 比', /跟 v1 比[\s\S]*會員管理／修改會員/.test(fs.readFileSync(path.join(d, '知識架構.html'), 'utf8')));
}

fs.rmSync(tmp, { recursive: true, force: true });
if (failed) { console.error(`\n${failed} 項沒過（共 ${ran} 項）`); process.exit(1); }
console.log(`${ran} 項都過`);
