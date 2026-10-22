#!/usr/bin/env node
// 系統架構產生器：讀 系統架構.json，出 系統架構.html（一頁式、自足、不載函式庫）。
// 用法：node build.cjs <json 檔或專案資料夾> [輸出 html] [--pass 功能,功能 --by 誰] [--gate] [--notes] [--map] [--feature 功能] [--ask] [--cases [功能]] [--impact id] [--perms] [--method]
//   node build.cjs 專案/                → 專案/系統架構.html
//   node build.cjs 範例.json 範例.html
//   node build.cjs intents/ --pass feature_quote   人驗收那條功能：把它現在用到的東西記進 驗收紀錄.json（只能這樣寫，不手改）
//   node build.cjs intents/ --gate               上線關卡：每條功能都已驗收，或標了先不上才過（./ops deploy 用）
//   node build.cjs intents/ --notes              這一版的版本說明：上線之後改到哪些功能（./ops deploy 打 tag 用）
//   node build.cjs intents/ --map                給 AI 讀的全貌：模組、每條功能一行、每種資料一行（不出頁）
//   node build.cjs intents/ --feature 27         給 AI 讀的一條功能：寫程式要的那一塊（功能 id 或編號；不出頁）
//   node build.cjs --selfcheck   改了這支就跑：skill 的 .md 跟產生器對不對得上（不用專案資料夾）
//   node build.cjs intents/ [出到哪.html] --method   方法頁單獨出成一頁〈意圖驅動設計〉（預設 intents/意圖驅動設計.html），內容跟側欄「方法」同一份
// 正本是 json：AI 改 json、重跑；人看 html，html 不手改。
// 版面 token 照 lean-admin（shadcn neutral、Inter、圓角 6px、卡片 border＋shadow-sm、頁標題 18px semibold），
// 課程語意色只留三種標記（近黑／灰／橘）和泳道的人藍、系統綠、第二個人橘。
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { execFileSync } = require('child_process');

const ARGV = process.argv.slice(2), POS = [], OPT = {};
for (let i = 0; i < ARGV.length; i++) { const a = ARGV[i]; if (a === '--pass') OPT.pass = (ARGV[++i] || '').split(/[,，、\s]+/).filter(Boolean); else if (a === '--feature') OPT.feature = (ARGV[++i] || '').split(/[,，、\s]+/).filter(Boolean); else if (a === '--by' || a === '--impact') OPT[a.slice(2)] = ARGV[++i] || ''; else if (a === '--cases') OPT.cases = ARGV[i + 1] && !ARGV[i + 1].startsWith('--') ? (ARGV[++i] || '').split(/[,，、\s]+/).filter(Boolean) : []; else if (a.startsWith('--')) OPT[a.slice(2)] = true; else POS.push(a); }
// --selfcheck（2026-10-22：skill 的文件一再跟不上產生器，example、方法頁版本都漂過）：改完 build.cjs 跑這個，不用專案資料夾。
//   一、這支產生器說「不再使用」的欄位，skill 的 .md 還在某一行用 `欄位` 寫、那一行又沒說它不再使用或是舊的 → 列出來；
//   二、方法頁的版本（<title>意圖驅動設計 vX>）跟 .md 裡寫的〈意圖驅動設計〉vY 對不上 → 列出來。
if (ARGV.includes('--selfcheck')) {
  const me = fs.readFileSync(__filename, 'utf8'), bad = [];
  const gone = [...new Set([...me.matchAll(/([a-z_]+)`? 不再使用/g)].map(m => m[1]))];
  const ver = (me.match(/<title>意圖驅動設計 (v[\d.]+)<\/title>/) || [])[1];
  fs.readdirSync(__dirname).filter(f => f.endsWith('.md')).forEach(f => fs.readFileSync(path.join(__dirname, f), 'utf8').split('\n').forEach((l, i) => {
    gone.forEach(k => { if (l.includes('`' + k + '`') && !/不再使用|舊的/.test(l)) bad.push(`${f} 第 ${i + 1} 行還在用 ${k}（產生器不再收它）`); });
    for (const m of l.matchAll(/〈意圖驅動設計〉(v[\d.]+)/g)) if (ver && m[1] !== ver) bad.push(`${f} 第 ${i + 1} 行寫方法頁是 ${m[1]}，產生器出的是 ${ver}`); }));
  console.log(bad.length ? bad.join('\n') : `skill 的文件跟產生器對得上（不再使用的欄位 ${gone.length} 個、方法頁 ${ver}）`); process.exit(bad.length ? 1 : 0); }
const arg = POS[0];
if (!arg) { console.error('用法：node build.cjs <系統架構.json 或專案資料夾> [輸出.html] [--pass 功能 --by 誰] [--gate] [--notes] [--map] [--feature 功能] [--ask] [--cases [功能]] [--impact id] [--perms] [--method]'); process.exit(1); }
const isDir = fs.existsSync(arg) && fs.statSync(arg).isDirectory();
const src = isDir ? path.join(arg, '系統架構.json') : arg;
if (isDir && !fs.existsSync(src) && fs.existsSync(path.join(arg, '系統總覽.json'))) { console.error('找到舊檔名 系統總覽.json：請改名成 系統架構.json 再跑'); process.exit(1); }
if (!fs.existsSync(src)) { console.log(`還沒有系統架構：${isDir ? arg : src} 裡沒有 系統架構.json。人講想做什麼，先收斂意圖（設計.md 第 1、2 步）；第一次建從 skill 的 骨架.json 起`); process.exit(0); }   // 空專案跑 --map 不要炸 stack trace（2026-10-22 乾跑）
const out = POS[1] || (isDir ? path.join(arg, '系統架構.html') : src.replace(/\.json$/, '.html'));
const RAW = fs.readFileSync(src, 'utf8');
const J = JSON.parse(RAW);
// 專案根：從資料檔所在的資料夾往上找，有 apps/ 的那一層
const ROOT = (() => { let dir = path.resolve(path.dirname(src)); for (let i = 0; i < 4; i++) { if (fs.existsSync(path.join(dir, 'apps'))) return dir; dir = path.dirname(dir); } return null; })();
// 意圖.md「沒討論好的」：講過但還沒想清楚、還沒進系統架構的，一行一件；數進地圖，不對 json（2026-10-21 使用者定：意圖.md 分討論好的、沒討論好的）
const UNSETTLED = (() => { const f = path.join(path.dirname(src), '意圖.md'); if (!fs.existsSync(f)) return 0; const ls = fs.readFileSync(f, 'utf8').split('\n'), a = ls.findIndex(l => /^##\s*沒討論好的\s*$/.test(l)); if (a < 0) return 0; let n = 0; for (let k = a + 1; k < ls.length && !/^##?\s/.test(ls[k]); k++) if (/^\s*[-*]\s+\S/.test(ls[k])) n++; return n; })();
// 程式在哪：系統架構.json 的 code，路徑都相對專案根；沒寫的照 lean-stack 的位置。
//   front：前端原始碼（@/ 指到這裡）；back：後端；back_apps：後端照功能分區段的模組（預設 back/apps）；
//   api：前端照功能分區段的檔（相對 front，資料夾結尾寫 /）；shared：前端共用的資料夾或檔（相對 front，改了不自動要重驗）；
//   router：路由檔所在（相對 front，資料夾底下的 .js 都讀）；nav：側欄的檔（相對專案根，寫網址或路由名都認得）；
//   skip：路由載入、不用寫頁 id 的檔（登入這種骨架，相對 front）；url：「打開」連到哪一台（跑產生器時設 APP_URL 優先）
const CODE = (() => { const c = J.code || {}, front = c.front || 'apps/lean-admin/src', back = c.back || 'apps/lean-backend';
  return { front, back, backApps: c.back_apps || back + '/apps', api: c.api || ['api/index.js'], router: c.router || 'router/',
    shared: c.shared || ['components/ui/', 'components/base/', 'components/layout/', 'lib/', 'composables/', 'router/', 'api/', 'assets/', 'main.js', 'App.vue', 'session.js'],
    queue: c.queue || [], nav: c.nav || front + '/components/layout/AppShell.vue', skip: c.skip || ['views/LoginView.vue', 'views/BackgroundTaskView.vue', 'views/DashboardView.vue'], url: c.url || 'http://localhost:5174' }; })();
// 側欄的 logo：code.logo（相對專案根的圖檔），沒寫就是「架」字方塊。圖檔直接嵌進網頁，網頁單獨傳出去也看得到
const LOGO = (() => { const f = J.code && J.code.logo && ROOT ? path.join(ROOT, J.code.logo) : null; if (!f || !fs.existsSync(f)) return null;
  const ext = path.extname(f).slice(1).toLowerCase(), mime = ext === 'svg' ? 'image/svg+xml' : ext === 'jpg' ? 'image/jpeg' : 'image/' + ext;
  return `data:${mime};base64,${fs.readFileSync(f).toString('base64')}`; })();
// logo 圖四周常有透明邊（ns 的 logo 94×104，圖案只佔中間一半）：PNG 量出看得到的範圍，用 CSS 裁掉，圖案剛好填滿 28px、對齊下面選單的 icon（2026-10-15）
const LOGO_BOX = (() => { try { const f = J.code && J.code.logo && ROOT ? path.join(ROOT, J.code.logo) : null; if (!f || !/\.png$/i.test(f) || !fs.existsSync(f)) return null;
  const b = fs.readFileSync(f), zlib = require('zlib'); let o = 8, ihdr, trns = null; const idat = [];
  while (o < b.length) { const n = b.readUInt32BE(o), t = b.toString('ascii', o + 4, o + 8), d = b.slice(o + 8, o + 8 + n); if (t === 'IHDR') ihdr = d; else if (t === 'IDAT') idat.push(d); else if (t === 'tRNS') trns = d; o += 12 + n; }
  const W = ihdr.readUInt32BE(0), H = ihdr.readUInt32BE(4), bd = ihdr[8], ct = ihdr[9]; if (bd !== 8 || ihdr[12]) return null;
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ct]; if (!ch) return null;
  const raw = zlib.inflateSync(Buffer.concat(idat)), stride = W * ch, px = Buffer.alloc(H * stride);
  for (let y = 0; y < H; y++) { const ft = raw[y * (stride + 1)], src = raw.slice(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) { const a = x >= ch ? px[y * stride + x - ch] : 0, up = y ? px[(y - 1) * stride + x] : 0, ul = y && x >= ch ? px[(y - 1) * stride + x - ch] : 0;
      const pr = ft === 4 ? (() => { const p0 = a + up - ul, pa = Math.abs(p0 - a), pb = Math.abs(p0 - up), pc = Math.abs(p0 - ul); return pa <= pb && pa <= pc ? a : pb <= pc ? up : ul; })() : [0, a, up, (a + up) >> 1][ft] || 0;
      px[y * stride + x] = (src[x] + pr) & 255; } }
  const alpha = (x, y) => { const i = y * stride + x * ch; return ct === 6 ? px[i + 3] : ct === 4 ? px[i + 1] : ct === 3 ? (trns && px[i] < trns.length ? trns[px[i]] : 255) : 255; };
  let x0 = W, y0 = H, x1 = -1, y1 = -1; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (alpha(x, y) > 16) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null; return { W, H, x0, y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }; } catch (e) { return null; } })();
// 圖案縮到 28px 見方，置中在框裡；不裁（圖案以外本來就透明，裁了反而切到邊）
const logoImgStyle = () => { if (!LOGO_BOX) return ''; const S = 28, k = S / Math.max(LOGO_BOX.w, LOGO_BOX.h), dx = (S - LOGO_BOX.w * k) / 2 - LOGO_BOX.x0 * k, dy = (S - LOGO_BOX.h * k) / 2 - LOGO_BOX.y0 * k;
  return ` style="width:${(LOGO_BOX.W * k).toFixed(2)}px;height:${(LOGO_BOX.H * k).toFixed(2)}px;max-width:none;object-fit:fill;position:absolute;left:${dx.toFixed(2)}px;top:${dy.toFixed(2)}px"`; };
const inFront = f => f.startsWith(CODE.front + '/'), frontRel = f => f.slice(CODE.front.length + 1);
const listHas = (list, rel) => list.some(x => x.endsWith('/') ? rel.startsWith(x) : rel === x);
// 後端分區段的模組：back_apps 底下的第一層資料夾
const backApp = f => f.startsWith(CODE.backApps + '/') ? f.slice(CODE.backApps.length + 1).split('/')[0] : null;
// 測試：從資料檔所在的資料夾往上找專案根（有 apps/ 的那一層），掃 apps 底下的測試檔，收集 test_ 開頭的函式名
// 找不到程式（示範資料夾、還沒有專案）就是 null
const TEST_BODIES = new Map();   // test_rule_x／test_act_x → { file, text, ctx }（ctx：它那個 class 的裝飾器和 setUp，查「換成假的」用）
const TEST_EMPTY = new Set();    // 有同名測試的名字，但裡面沒有任何檢查（assert）：不算有測試
const TEST_NAMES = (() => { let dir = path.resolve(path.dirname(src)), root = null;
  for (let i = 0; i < 4 && !root; i++) { if (fs.existsSync(path.join(dir, 'apps'))) root = path.join(dir, 'apps'); dir = path.dirname(dir); }
  if (!root) return null;
  const names = new Set(), walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.') || e.name === '__pycache__') continue;
    const f = path.join(d, e.name);
    if (e.isDirectory()) walk(f);
    else if (/^tests?(_.*)?\.py$|_test\.py$|\.(test|spec)\.[jt]s$/.test(e.name)) { const t = fs.readFileSync(f, 'utf8');
      // python 只認真的函式 def test_x（寫在註解、字串裡的名字不算，2026-10-21）；js 照舊認名字
      if (!/\.py$/.test(e.name)) (t.match(/\btest_[A-Za-z0-9_]+/g) || []).forEach(n => names.add(n));
      // 同名測試的內文（python）：連同它上面的裝飾器，到下一個同層或更外層的 def／class 為止。查「換成假的」用（見 checkNames）
      if (/\.py$/.test(e.name)) { const ls = t.split('\n'), blockAt = (i, ind) => { let s = i; while (s > 0 && new RegExp(`^\\s{${ind}}@`).test(ls[s - 1])) s--;
          let e2 = i + 1; while (e2 < ls.length && !(ls[e2].trim() && (ls[e2].match(/^\s*/)[0].length <= ind) && /^\s*(def |class |@)/.test(ls[e2]))) e2++; return ls.slice(s, e2).join('\n'); };
        // 有沒有檢查：assert、self.assertX、或叫到會 assert 的小工具（同一個檔裡的 self.ok 這種）、別的測試
        const ASSERT_RE = /\bassert|\.assert[A-Z]\w*\(|\bfail\(/, helpers = new Set(); ls.forEach((l, i) => { const h = l.match(/^(\s*)def (\w+)\s*\(/); if (h && !/^test_/.test(h[2]) && ASSERT_RE.test(blockAt(i, h[1].length).split('\n').slice(1).join('\n'))) helpers.add(h[2]); });
        const checks = body => ASSERT_RE.test(body) || [...body.matchAll(/self\.(\w+)\(/g)].some(x => helpers.has(x[1]) || /^test_/.test(x[1]));
        ls.forEach((l, i) => { const m = l.match(/^(\s*)def (test_[A-Za-z0-9_]+)\s*\(/); if (!m) return; const ind = m[1].length, text = blockAt(i, ind);
          if (/^test_(rule|act)_/.test(m[2]) && !checks(text.split('\n').slice(1).join('\n'))) { TEST_EMPTY.add(m[2]); return; }
          names.add(m[2]); if (!/^test_(rule|act)_/.test(m[2])) return;
          // 它那個 class：class 上的裝飾器、setUp／setUpClass／setUpTestData 也算進來（patch 寫在那裡一樣是換成假的）
          let c = i - 1; while (c >= 0 && !(new RegExp(`^\\s{0,${Math.max(ind - 1, 0)}}class `).test(ls[c]))) c--;
          let ctx = ''; if (c >= 0) { const cind = ls[c].match(/^\s*/)[0].length; let d0 = c; while (d0 > 0 && new RegExp(`^\\s{${cind}}@`).test(ls[d0 - 1])) d0--; ctx = ls.slice(d0, c + 1).join('\n');
            for (let k = c + 1; k < ls.length && !(ls[k].trim() && ls[k].match(/^\s*/)[0].length <= cind); k++) { const sm = ls[k].match(/^(\s*)def (setUp|setUpClass|setUpTestData)\s*\(/); if (sm) ctx += '\n' + blockAt(k, sm[1].length); } }
          TEST_BODIES.set(m[2], { file: path.relative(path.dirname(root), f).split(path.sep).join('/'), text, ctx }); }); } } } };
  walk(root); return names; })();
// 頁面對到真的系統：前端在 code.front。頁的 id 寫在程式檔開頭的註解（「系統架構・頁面 quote_list」），
// 網址從路由檔讀。畫面直接做在前端（只有頁面的頁用前端寫死的資料），不另外做原型。找不到程式就是 null
const APP = (() => { if (!ROOT || !fs.existsSync(path.join(ROOT, CODE.front))) return null;
  const root = ROOT, srcDir = path.join(root, CODE.front), files = {}, idsOf = {};
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name);
    if (e.isDirectory()) { if (e.name !== 'node_modules' && !e.name.startsWith('.')) walk(f); continue; }
    if (!/\.(vue|js)$/.test(e.name)) continue;
    const rel = path.relative(root, f).split(path.sep).join('/'), ids = [...fs.readFileSync(f, 'utf8').matchAll(/系統架構・頁面 ([a-z0-9_]+(?:[、,，]\s*[a-z0-9_]+)*)/g)].flatMap(m => m[1].split(/[、,，]\s*/));
    idsOf[rel] = ids; ids.forEach(id => { files[id] = files[id] || []; if (!files[id].includes(rel)) files[id].push(rel); }); } };
  walk(srcDir);
  // 路由裡每一筆的 path、name 和它載入的檔（直接 import 的，或先存在變數裡的）；同一個檔有好幾個網址，取第一個不帶參數的
  const routes = {}, names = {}, nurl = {}, rp = path.join(srcDir, CODE.router), rts = [];
  const walkR = d => { if (!fs.existsSync(d)) return; if (fs.statSync(d).isFile()) return rts.push(d); for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walkR(f); else if (/\.js$/.test(e.name)) rts.push(f); } };
  walkR(rp);
  rts.forEach(rt => { const t = fs.readFileSync(rt, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, ''), vars = {};  // 註解裡的例子不算
    for (const m of t.matchAll(/const\s+(\w+)\s*=\s*\(\)\s*=>\s*import\(['"]@\/([^'"]+)['"]\)/g)) vars[m[1]] = m[2];
    for (const m of t.matchAll(/\bpath:\s*['"]([^'"]*)['"]((?:(?!\bpath:)[\s\S])*?)\bcomponent:\s*(?:\(\)\s*=>\s*import\(['"]@\/([^'"]+)['"]\)|(\w+))/g)) {
      const v = m[3] || vars[m[4]]; if (!v || idsOf[CODE.front + '/' + v] === undefined) continue; const file = CODE.front + '/' + v, url = m[1].startsWith('/') ? m[1] : '/' + m[1], nm = (m[2].match(/\bname:\s*['"]([^'"]+)['"]/) || [])[1];
      nurl[file] = (nurl[file] || 0) + 1;
      if (!routes[file] || (routes[file].includes(':') && !url.includes(':'))) { routes[file] = url; if (nm) names[file] = nm; } } });
  // 路由載入的檔就是一頁的程式；沒寫頁 id 的要提醒
  const views = Object.keys(routes).map(rel => ({ rel, ids: idsOf[rel] || [] }));
  return { files, views, routes, names, nurl };
})();
// 「打開」連到哪一台：code.url（預設 lean-admin 的 vite port）；要連別台，跑產生器時設 APP_URL
const APP_URL = (process.env.APP_URL || CODE.url).replace(/\/$/, '');

// ── 版本與驗收：一條功能「改了什麼」照內容算，不記 commit（rebase 會換 commit 的編號，已驗收的紀錄就對不回去）──
//   一條功能用到的東西：它那一句話；它的頁（按鈕、誰能用、看得到哪幾筆）；那些頁的資料和欄位；這些資料上的規則；它的數值；它的程式。
//   每一樣算一個指紋。人驗收時存進 驗收紀錄.json（--pass），之後有一樣不同就變回待驗收。
//   上線的版本是 git tag（v1、v2…，./ops deploy 打的），拿那時候的檔案用同一套算法比，就是「上線之後改了什麼」。
//   程式對到功能靠標記：前端的頁看檔頭的「系統架構・頁面 id」；後端和 api/index.js 分區段，標「系統架構・功能 id」或「系統架構・資料 id」，
//   一個標記管到下一個標記為止。沒歸到任何功能的是共用的程式：不自動變回待驗收，首頁「改了什麼」列出來給人看。
const REL_JSON = ROOT ? path.relative(ROOT, path.resolve(src)).split(path.sep).join('/') : null;
const REC_FILE = path.join(path.dirname(src), '驗收紀錄.json');
const git = args => { if (!ROOT) return null; try { return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 << 20 }); } catch (e) { return null; } };
const CODE_ROOTS = [CODE.front, CODE.back];
// 算進來的程式：前端 .vue／.js、後端 .py。測試不算（測試改了，行為沒變）；migration 不算（跟著 model 改，model 有標記）
const codeFile = f => /\.(vue|js|py)$/.test(f) && !/(^|\/)(node_modules|\.venv|__pycache__|migrations|dist|tests)\//.test(f) && !/(^|\/)(tests?(_[^/]*)?\.py|test_[^/]*\.py|[^/]*_test\.py|[^/]*\.(test|spec)\.js)$/.test(f);
const snapNow = () => { const files = {}; if (!ROOT) return { json: JSON.parse(RAW), files };
  const walk = d => { if (!fs.existsSync(d)) return; for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.name.startsWith('.') || e.name === 'node_modules' || e.name === '__pycache__') continue; const f = path.join(d, e.name), rel = path.relative(ROOT, f).split(path.sep).join('/');
    if (e.isDirectory()) walk(f); else if (codeFile(rel)) files[rel] = fs.readFileSync(f, 'utf8'); } };
  CODE_ROOTS.forEach(r => walk(path.join(ROOT, r))); return { json: JSON.parse(RAW), files }; };
// 某個 tag 那時候的檔案：一次用 cat-file --batch 讀完
const snapAt = ref => { const ls = git(['ls-tree', '-r', '-z', '--name-only', ref, '--', ...CODE_ROOTS]); if (ls == null) return null;
  const names = [REL_JSON, ...ls.split('\0').filter(codeFile)];
  let buf; try { buf = execFileSync('git', ['cat-file', '--batch'], { cwd: ROOT, input: names.map(n => `${ref}:${n}`).join('\n') + '\n', maxBuffer: 512 << 20, stdio: ['pipe', 'pipe', 'ignore'] }); } catch (e) { return null; }
  const got = {}; let pos = 0;
  for (const n of names) { const nl = buf.indexOf(10, pos); if (nl < 0) break; const head = buf.slice(pos, nl).toString(); pos = nl + 1; if (/ missing$/.test(head)) continue; const size = +head.split(' ')[2]; got[n] = buf.slice(pos, pos + size).toString('utf8'); pos += size + 1; }
  let json = null; try { json = got[REL_JSON] ? JSON.parse(got[REL_JSON]) : null; } catch (e) {}
  delete got[REL_JSON]; return { json, files: got }; };
const hsh = s => crypto.createHash('sha1').update(String(s)).digest('hex').slice(0, 10);
// 只比會影響行為的內容：標記、根據、理由、決定、例子這些說明改了，程式的行為沒變
const NOISE = new Set(['mark', 'basis', 'reason', 'decided', 'kp', 'feature', 'tag', 'sure', 'weight', 'alt', 'why', 'said', 'built', 'check']);
const stable = x => JSON.stringify(x, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).filter(kk => !NOISE.has(kk)).sort().reduce((o, kk) => { o[kk] = v[kk]; return o; }, {}) : v);
// 區段標記是單獨一行的註解（# 或 //）；寫在說明裡提到的「系統架構・功能 x」只是說明，不分區段（但 id 一樣要存在）
const MARK_RE = /^\s*(?:#|\/\/)\s*系統架構・(功能|資料) ([a-z0-9_]+(?:[、,，]\s*[a-z0-9_]+)*)/;
const MENTION_RE = /系統架構・(功能|資料|頁面) ([a-z0-9_]+(?:[、,，]\s*[a-z0-9_]+)*)/g;
const PAGE_RE = /系統架構・頁面 ([a-z0-9_]+(?:[、,，]\s*[a-z0-9_]+)*)/g;
const idList = s => s.split(/[、,，]\s*/);
// 後端的端點：ninja 的 @router.get(…)；DRF 的 ViewSet、APIView 和 @action
const ENDPOINT_RE = /^@\w*router\.(get|post|put|patch|delete)\(|^\s*@action\(|^class \w+\([^)]*(ViewSet|APIView)\b/;
// 分區段的檔：後端的模組（管理指令除外，那是假資料）和前端的 api 檔（code.api）。第一個標記之前是共用的（import、共用的小工具）
const regionFile = f => (backApp(f) && !/\/management\//.test(f)) || (inFront(f) && listHas(CODE.api, frontRel(f)));
const regionsOf = text => { const regions = [], head = []; let cur = null;
  text.split('\n').forEach((l, i) => { const m = l.match(MARK_RE); if (m) { cur = { kind: m[1], ids: idList(m[2]), lines: [], from: i }; regions.push(cur); } (cur ? cur.lines : head).push(l); });
  return { head: head.join('\n'), regions: regions.map(r => ({ ...r, text: r.lines.join('\n') })) }; };
// 前端共用的程式：元件庫、版面、工具、路由、api 的檔頭。被每一頁用，改了不自動要重驗
const isSharedFE = f => inFront(f) && listHas(CODE.shared, frontRel(f));
// 一個檔 import 了哪些自己專案的檔。從 index.js 一次 export 很多個的（components/base），照 import 的名字對到那幾個檔
const resolveSpec = (dir, p, files) => { if (p.startsWith('@/')) p = CODE.front + '/' + p.slice(2); else if (p.startsWith('.')) p = path.posix.normalize(dir + '/' + p); else return null;
  return [p, p + '.vue', p + '.js', p + '/index.js'].find(x => files[x] !== undefined) || null; };
const importsOf = (rel, text, files) => { const dir = path.posix.dirname(rel), outs = [], add = c => { if (c && !outs.includes(c)) outs.push(c); };
  for (const m of String(text).matchAll(/import\s+(?:([\w*\s{},$]+?)\s+from\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    const c = resolveSpec(dir, m[2] || m[3], files); if (!c) continue;
    const names = m[1] ? [...m[1].matchAll(/\{([^}]*)\}/g)].flatMap(x => x[1].split(',').map(s => s.trim().split(/\s+as\s+/)[0]).filter(Boolean)) : [];
    const barrel = names.length ? names.map(n => { const e = String(files[c]).match(new RegExp('export\\s*\\{\\s*default\\s+as\\s+' + n + '\\s*\\}\\s*from\\s*[\'"]([^\'"]+)[\'"]')); return e ? resolveSpec(path.posix.dirname(c), e[1], files) : null; }) : [];
    if (barrel.length && barrel.every(Boolean)) barrel.forEach(add); else add(c); }
  return outs; };
const shortCode = f => [CODE.backApps, CODE.back, CODE.front].reduce((x, r) => x.startsWith(r + '/') ? x.slice(r.length + 1) : x, f);
// 一條功能用到什麼（2026-10-21：AI 要守的、改了要重驗的、網頁上列的，都用這一個算法）。R 是系統架構的 json（現在的或某個 tag 那時候的）
//   頁：功能的 pages。按鈕：那些頁上屬於這條功能的（沒寫 feature 的算用到這頁的每條功能）。
//   資料（base）：功能的 data、頁的 data、自己按鈕改狀態或產生的、自己規則的；主資料和它的從屬資料一起。
//   引用的資料（refd）：base 引用到的（例：報價單引用客戶）：--feature 列名字，不算進指紋。
//   從它算出來的（refs 寫 derived: true，例：銷售分析從報價單算出來）：連它（和它的從屬資料）的規則一起算。
//   規則：這條功能的，加上 base、從它算出來的資料上的每一條（權限、別條功能的業務邏輯一樣要守）。
const scopeOf = (R, st) => { const pages = {}, datas = {}; (R.pages || []).forEach(p => { pages[p.id] = p; }); (R.data || []).forEach(d => { datas[d.id] = d; });
  const ps = (st.pages || []).map(id => pages[id]).filter(Boolean), own = a => typeof a === 'object' && (!a.feature || a.feature === st.id);
  const base = new Set(st.data ? [st.data] : []);
  ps.forEach(p => { if (p.data) base.add(p.data); (p.actions || []).filter(own).forEach(a => { (a.turns || []).forEach(t => { if (t.data) base.add(t.data); }); (a.makes || []).forEach(x => base.add(x)); }); });
  (R.principles || []).forEach(p => { if (p.feature === st.id && p.data) base.add(p.data); });
  [...base].forEach(id => ((datas[id] || {}).refs || []).forEach(r => { if (r.part) base.add(r.to); }));
  (R.data || []).forEach(d => { if ((d.refs || []).some(r => r.part && base.has(r.to))) base.add(d.id); });
  const refd = new Set(), derived = new Set(); base.forEach(id => ((datas[id] || {}).refs || []).forEach(r => { if (!base.has(r.to) && datas[r.to]) { refd.add(r.to); if (r.derived) derived.add(r.to); } }));
  (R.data || []).forEach(d => { if ((d.refs || []).some(r => r.part && derived.has(r.to))) { derived.add(d.id); if (!base.has(d.id)) refd.add(d.id); } });
  const rules = (R.principles || []).filter(p => p.feature === st.id || base.has(p.data) || derived.has(p.data));
  const nums = (R.numbers || []).filter(x => x.feature ? x.feature === st.id : base.has(x.data));   // 寫了 feature 就只列在那一條（2026-10-21 走一遍：數值在同一種資料的每條功能都列一次，看起來像都缺）
  return { pages: ps, own, base, refd, derived, rules, nums, datas }; };
const partsOf = snap => { const R = (snap && snap.json) || {}, F = (snap && snap.files) || {}, S = {}, shared = {}, usedBy = {};
  const pages = {}, datas = {}; (R.pages || []).forEach(p => { pages[p.id] = p; }); (R.data || []).forEach(d => { datas[d.id] = d; });
  const stName = st => { const ps = (st.pages || []).map(id => pages[id]).filter(Boolean), pg = ps.find(x => x.kind !== 'widget') || ps[0], d = datas[st.data] || (pg && datas[pg.data]); return st.name && d ? `${d.name}：${st.name}` : (st.name || st.text || st.id); };
  // 前端：頁的檔（檔頭寫頁 id）、頁引用但自己沒標頁 id 的元件；其餘是共用的
  const pageFiles = {}, owned = new Set();
  Object.entries(F).forEach(([f, t]) => { if (!inFront(f)) return; for (const m of t.matchAll(PAGE_RE)) idList(m[1]).forEach(id => { (pageFiles[id] = pageFiles[id] || new Set()).add(f); owned.add(f); }); });
  // 共用的檔被哪些頁用：順著共用的檔再往下找（頁 import components/base，base 再 import BaseTable.vue）
  const useShared = (c, id, seen) => { if (seen.has(c)) return; seen.add(c); (usedBy[c] = usedBy[c] || new Set()).add(id); importsOf(c, F[c], F).forEach(x => { if (isSharedFE(x)) useShared(x, id, seen); }); };
  const pageKids = {}; Object.entries(pageFiles).forEach(([id, set]) => { pageKids[id] = new Set(); const seen = new Set(); set.forEach(f => importsOf(f, F[f], F).forEach(c => { if (owned.has(c)) return; if (isSharedFE(c)) useShared(c, id, seen); else pageKids[id].add(c); })); });
  const regs = {}; Object.entries(F).forEach(([f, t]) => { if (regionFile(f)) regs[f] = regionsOf(t); });
  // 後端每個最外層的 def／class（連同裝飾器）：端點、共用的小工具（檔頭的 balance_of、別的區段的 _check_allocations）都在這。
  //   一條功能的程式＝它的區段、它的頁和按鈕打的端點，再順著呼叫找下去（2026-10-21：區段放錯、小工具放檔頭，改了一樣算到用它的功能）
  const DEFS = {}; Object.entries(F).forEach(([f, t]) => { if (!backApp(f) || /\/management\//.test(f) || !/\.py$/.test(f)) return; const ls = String(t).split('\n'), starts = [];
    ls.forEach((l, i) => { const m = l.match(/^(?:async\s+)?(?:def|class)\s+(\w+)/) || l.match(/^([A-Z][A-Z0-9_]*)\s*=/); if (!m) return; let s0 = i; while (s0 > 0 && /^@/.test(ls[s0 - 1])) s0--; starts.push({ name: m[1], s0, i }); });
    starts.forEach((d, n) => { let e = d.i + 1; while (e < ls.length && !(ls[e].trim() && /^[^\s)\]]/.test(ls[e]))) e++; (DEFS[d.name] = DEFS[d.name] || []).push({ f, text: ls.slice(d.s0, e).join('\n') }); }); });
  const callsIn = text => new Set([...[...String(text).matchAll(/\b([A-Za-z_]\w*)\s*\(/g)].map(m => m[1]), ...[...String(text).matchAll(/\b([A-Z][A-Z0-9_]{2,})\b/g)].map(m => m[1])]);
  const defsOf = (name, f) => { const ds = DEFS[name] || []; const same = ds.filter(d => d.f === f); return same.length ? same : ds; };
  (R.features || []).forEach(st => { const P = {}, put = (k, v, label) => { P[k] = [hsh(stable(v)), label]; };
    put('功能', { text: st.text, role: st.role, pages: (st.pages || []).slice().sort() }, stName(st));
    const sc = scopeOf(R, st), dids = sc.base;
    // 頁只算這條功能自己的按鈕（同頁別條功能的按鈕改了，不用重驗這條）、誰看得到、看得到哪幾筆
    sc.pages.forEach(p => put('頁:' + p.id, { actions: (p.actions || []).filter(sc.own), roles: p.roles || null, scope: p.scope || null }, p.name));
    dids.forEach(did => { const d = datas[did]; if (!d) return; put('資料:' + did, { auto: d.auto || [], refs: (d.refs || []).map(r => ({ to: r.to, part: !!r.part })), roles: d.roles || null }, d.name);
      (d.fields || []).forEach(f => { if (f && typeof f === 'object' && f.id) put(`欄位:${did}.${f.id}`, f, `${d.name}|${f.text}`); }); });
    // 從它算出來的資料：只算它算出來的欄位（例：銷售分析用報價單的運費、總額），一般欄位改了不影響這條功能
    sc.derived.forEach(did => { const d = datas[did]; (d.fields || []).forEach(f => { if (f && typeof f === 'object' && f.id && f.calc) put(`欄位:${did}.${f.id}`, f, `${d.name}|${f.text}`); }); });
    sc.rules.forEach(p => put('規則:' + p.id, { text: String(p.text || '').replace(/[\s，,。.、；;：:（）()「」〈〉]/g, ''), about: p.about || null }, p.text));
    sc.nums.forEach(x => put('數值:' + x.id, { text: x.text }, x.text));
    (st.pages || []).forEach(id => { const nm = (pages[id] || {}).name || id;
      [...(pageFiles[id] || [])].forEach(f => { P['畫面:' + f] = [hsh(F[f]), `〈${nm}〉的畫面`]; });
      [...(pageKids[id] || [])].forEach(f => { P['畫面:' + f] = [hsh(F[f]), `〈${nm}〉的畫面`]; }); });
    Object.entries(regs).forEach(([f, r]) => { const by = {};
      r.regions.forEach(g => { if (!(g.kind === '功能' ? g.ids.includes(st.id) : g.ids.some(x => dids.has(x) || sc.derived.has(x)))) return; const k = `程式:${f}:${g.kind}:${g.ids.join(',')}`; (by[k] = by[k] || { g, t: [] }).t.push(g.text); });
      // 分區段的檔（後端、api/index.js 這段畫面跟後端接的地方）都算後端：人看「後端改了」就夠，哪個檔問 AI
      Object.entries(by).forEach(([k, { t }]) => { P[k] = [hsh(t.join('\n')), '後端']; }); });
    // 頁和這條功能的按鈕打的端點，加上區段和端點呼叫到的函式（往下找三層）
    const seen = new Set(), todo = [];
    sc.pages.forEach(p => { (p.api || []).forEach(fn => todo.push([fn, null, 0])); (p.actions || []).filter(sc.own).forEach(a => (a.api || []).forEach(fn => todo.push([fn, null, 0]))); });
    Object.entries(regs).forEach(([f, r]) => { if (!backApp(f)) return; r.regions.forEach(g => { if (g.kind === '功能' ? g.ids.includes(st.id) : g.ids.some(x => dids.has(x) || sc.derived.has(x))) callsIn(g.text).forEach(n => todo.push([n, f, 1])); }); });
    while (todo.length) { const [name, f, dep] = todo.shift(); defsOf(name, f).forEach(d => { const k = `程式:${d.f}:def:${name}`; if (seen.has(k)) return; seen.add(k); P[k] = [hsh(d.text), '後端'];
      if (dep < 3) callsIn(d.text).forEach(n => { if (n !== name && DEFS[n]) todo.push([n, d.f, dep + 1]); }); }); }
    S[st.id] = P; });
  // 共用的：沒歸到任何一頁的前端檔、分區段檔的檔頭、沒有標記的後端檔
  const kids = new Set(Object.values(pageKids).flatMap(s => [...s]));
  Object.entries(F).forEach(([f, t]) => { if (owned.has(f) || kids.has(f)) return; const body = regs[f] ? regs[f].head : t; if (!String(body).trim()) return; shared[f] = hsh(body); });
  const filePages = {}; Object.entries(pageFiles).forEach(([id, set]) => [...set, ...(pageKids[id] || [])].forEach(f => { (filePages[f] = filePages[f] || []).push(id); }));
  return { json: R, filePages, S, shared, usedBy: Object.fromEntries(Object.entries(usedBy).map(([k, v]) => [k, [...v]])), names: Object.fromEntries((R.features || []).map(st => [st.id, stName(st)])) }; };
// 兩份指紋比出來，照種類寫成人話
const PART_ORD = ['功能', '頁', '資料', '欄位', '規則', '數值', '畫面', '程式'];
// 每一項：s 人話、pre 種類、id 哪一樣（頁 id、資料.欄位、規則 id、檔名…），首頁拿來算影響到哪幾頁
const diffItems = (a, b) => { a = a || {}; b = b || {}; if (!a['功能']) return [{ s: '新功能', pre: '新功能', id: '' }];
  const out = [], keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort((x, y) => PART_ORD.indexOf(x.split(':')[0]) - PART_ORD.indexOf(y.split(':')[0]));
  keys.forEach(k => { const A = a[k], B = b[k]; if (A && B && A[0] === B[0]) return; const pre = k.split(':')[0], id = k.slice(pre.length + 1), L = (B || A)[1], push = s => out.push({ s, pre, id });
    if (pre === '功能') push('功能的說法改了');
    else if (pre === '頁') push(!A ? `多了〈${L}〉` : !B ? `少了〈${L}〉` : `〈${L}〉的按鈕或誰能用改了`);
    else if (pre === '資料') push(!A ? `多用到〈${L}〉` : !B ? `不再用到〈${L}〉` : `〈${L}〉的狀態轉換或關係改了`);
    else if (pre === '欄位') { const [dn, fn] = String(L).split('|'); push(!A ? `${dn}多了欄位〈${fn}〉` : !B ? `${dn}少了欄位〈${fn}〉` : `${dn}的欄位〈${fn}〉改了`); }
    else if (pre === '規則') { const p = (J.principles || []).find(x => x.id === id), k = p ? ruleKind(p) : '業務邏輯'; push(!A ? `新的${k}：${L}` : !B ? `拿掉${k}：${L}` : `${k}改了：${L}`); }
    else if (pre === '數值') push(!A ? `新的數值要定：${L}` : !B ? `數值定了：${L}` : `數值改了：${L}`);
    else push(`${L}改了`); });   // 畫面：〈報價單詳細〉的畫面改了；程式：後端改了、畫面改了
  return out; };
const diffParts = (a, b) => [...new Set(diffItems(a, b).map(x => x.s))];
const NOWS = snapNow(), NOWP = partsOf(NOWS);
// 程式裡有沒有標記（系統架構・頁面／功能／資料）。既有的系統剛開始用，一個都還沒標：標記的檢查先不擋，提醒一行
const MARKED = Object.values(NOWS.files).some(t => /系統架構・(功能|資料|頁面) /.test(t));
// 後端、api 照功能分區段了沒：只標了頁（既有的系統先標頁，才算得出頁做到哪）不開區段的檢查
const REGION_MARKED = Object.values(NOWS.files).some(t => /系統架構・(功能|資料) /.test(t));
// ── 權限一層（2026-10-21 使用者定：功能展開成資料、頁面、權限、規格；權限跟資料、頁面一樣是好幾條功能共用的一層）──
//   正本是系統架構的角色：資料的 roles（誰能用）、欄位的 roles（誰看得到這一欄）、頁的 roles（誰看得到）、按鈕的 roles（誰能按），沒寫的照上一層。
//   頁的 api、按鈕的 api 寫它打後端哪幾支端點（函式名；空陣列＝只在畫面，例：匯出 PDF 是瀏覽器列印）。
//   產生器拿程式裡每支端點的 require_role、前端路由的 meta.roles、側欄的 roles 跟系統架構比，對不上就不出頁：權限只改了一邊，人和 AI 都看得到
const ROLE_IDS = (() => { const m = {}; Object.entries(NOWS.files).forEach(([f, t]) => { if (!/\.py$/.test(f)) return; const c = String(t).match(/class Role\([^)]*\):\n((?:[ \t]+\w+\s*=\s*['"][^'"]+['"].*\n)+)/); if (c) for (const x of c[1].matchAll(/(\w+)\s*=\s*['"]([^'"]+)['"]/g)) m[x[1]] = x[2]; }); return m; })();
const rolesIn = (s, consts) => { const out = new Set(); for (const m of String(s).matchAll(/\*([A-Z][A-Z0-9_]*)|Role\.([A-Z][A-Z0-9_]*)|['"]([a-z][a-z0-9_]*)['"]/g)) { if (m[1]) (consts[m[1]] || []).forEach(r => out.add(r)); else if (m[2]) out.add(ROLE_IDS[m[2]] || m[2].toLowerCase()); else out.add(m[3]); } return [...out]; };
// 後端每支端點：函式名、哪個檔哪一行、在哪個區段、誰能打（require_role；沒寫＝登入的都能打；auth=None＝不用登入）
const ENDPOINTS = (() => { const out = {}; Object.entries(NOWS.files).forEach(([f, t]) => { if (!backApp(f) || /\/management\//.test(f) || !/\.py$/.test(f)) return;
    const consts = {}; for (const m of t.matchAll(/^([A-Z][A-Z0-9_]*)\s*=\s*\(([^)]*)\)/gm)) consts[m[1]] = rolesIn(m[2], consts);
    const lines = t.split('\n'), regs = regionsOf(t).regions;
    lines.forEach((l, i) => { const m = l.match(/^@\w+\.(get|post|put|patch|delete)\(\s*['"]([^'"]*)['"]/); if (!m) return;
      let j = i + 1; while (j < lines.length && !/^(async\s+)?def\s+\w+/.test(lines[j])) j++; const d = (lines[j] || '').match(/def\s+(\w+)/); if (!d) return;
      let k = j + 1; while (k < lines.length && !(lines[k].trim() && /^\S/.test(lines[k]))) k++;
      const body = lines.slice(j, k).join('\n'), rr = [...body.matchAll(/require_role\(\s*request\s*,([^)]*)\)/g)];
      const g = regs.filter(x => x.from <= i).pop() || null;
      (out[d[1]] = out[d[1]] || []).push({ fn: d[1], f, line: i + 1, method: m[1].toUpperCase(), path: m[2], public: /auth\s*=\s*None/.test(lines.slice(i, j).join(' ')), roles: rr.length ? [...new Set(rr.flatMap(x => rolesIn(x[1], consts)))] : null, region: g ? { kind: g.kind, ids: g.ids } : null }); }); });
  return out; })();
// 前端：路由的 meta.roles（每一筆對到它載入的檔）和側欄每一項的 roles（沒寫的照它那一組）
const FRONT_PERMS = (() => { if (!ROOT || !fs.existsSync(path.join(ROOT, CODE.front))) return null; const srcDir = path.join(ROOT, CODE.front), routes = [], rp = path.join(srcDir, CODE.router), rts = [];
  const arr = s => [...String(s).matchAll(/['"]([^'"]+)['"]/g)].map(m => m[1]);
  const walkR = d => { if (!fs.existsSync(d)) return; if (fs.statSync(d).isFile()) return rts.push(d); for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walkR(f); else if (/\.js$/.test(e.name)) rts.push(f); } };
  walkR(rp);
  rts.forEach(rt => { const t = fs.readFileSync(rt, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, ''), vars = {}, consts = {};
    for (const m of t.matchAll(/const\s+(\w+)\s*=\s*\(\)\s*=>\s*import\(['"]@\/([^'"]+)['"]\)/g)) vars[m[1]] = m[2];
    for (const m of t.matchAll(/const\s+(\w+)\s*=\s*(\[[^\]]*\])/g)) consts[m[1]] = arr(m[2]);
    for (const m of t.matchAll(/\{\s*path:\s*['"]([^'"]*)['"]((?:[^{}]|\{[^{}]*\})*)\}/g)) { const c = m[2].match(/component:\s*(?:\(\)\s*=>\s*import\(['"]@\/([^'"]+)['"]\)|(\w+))/); if (!c) continue;
      const v = c[1] || vars[c[2]]; if (!v) continue; const r = m[2].match(/meta:\s*\{[^}]*\broles:\s*(\[[^\]]*\]|\w+)/);
      routes.push({ path: m[1].startsWith('/') ? m[1] : '/' + m[1], file: CODE.front + '/' + v, roles: r ? (r[1].startsWith('[') ? arr(r[1]) : consts[r[1]] || null) : null }); } });
  // 側欄：nav 陣列裡每個 { to, roles } 和它那一組的 roles
  const nav = [], navF = path.join(ROOT, CODE.nav);
  if (fs.existsSync(navF)) { const t = fs.readFileSync(navF, 'utf8').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/[^'"\n]*$/gm, ''), s = t.search(/const\s+nav\s*=\s*\[/);
    const close = (txt, at) => { let dep = 0, q = null; for (let i = at; i < txt.length; i++) { const ch = txt[i]; if (q) { if (ch === q && txt[i - 1] !== '\\') q = null; continue; } if (ch === '"' || ch === "'" || ch === '`') q = ch; else if (ch === '[' || ch === '{') dep++; else if (ch === ']' || ch === '}') { dep--; if (!dep) return i; } } return -1; };
    const objs = txt => { const out = []; let i = 0; while ((i = txt.indexOf('{', i)) >= 0) { const e = close(txt, i); if (e < 0) break; out.push(txt.slice(i, e + 1)); i = e + 1; } return out; };
    const walkN = (txt, inherit) => objs(txt).forEach(o => { const ch = o.search(/children:\s*\[/); let own = o, kids = null;
      if (ch >= 0) { const a = o.indexOf('[', ch), e = close(o, a); kids = o.slice(a + 1, e); own = o.slice(0, ch) + o.slice(e + 1); }
      const r = own.match(/\broles:\s*(\[[^\]]*\])/), roles = r ? arr(r[1]) : inherit, to = own.match(/\bto:\s*['"]([^'"]+)['"]/);
      if (to) nav.push({ to: to[1], roles }); if (kids) walkN(kids, roles); });
    if (s >= 0) { const a = t.indexOf('[', s), e = close(t, a); walkN(t.slice(a + 1, e), null); } }
  return { routes, nav }; })();
// 上線的版本：tag 叫 v 加數字；第一行是版本名，「功能：」那一行是這一版上線的功能，用 --force 上線的有「跳過關卡：」
const TAGS = (() => { const t = git(['for-each-ref', '--format=%(refname:short)%09%(creatordate:short)%09%(contents)%00', 'refs/tags']); if (!t) return [];
  return t.split('\0').map(x => x.replace(/^\n+/, '')).filter(Boolean).map(x => { const [name, date, ...rest] = x.split('\t'), lines = rest.join('\t').split('\n'), line = re => (lines.find(l => re.test(l)) || '').replace(re, '').trim();
    return { name, date, title: (lines[0] || '').trim(), features: line(/^功能[:：]\s*/).split(/\s+/).filter(Boolean), force: line(/^跳過關卡[:：]\s*/) }; })
    .filter(x => /^v\d+$/.test(x.name)).sort((a, b) => +a.name.slice(1) - +b.name.slice(1)); })();
const LIVE = TAGS[TAGS.length - 1] || null;
// 線上是哪一版另外標（2026-10-21 使用者定：定版本和上線分開，沒有伺服器也能定版本）：./ops deploy 成功把 online 這個 tag 標到那一版；LIVE 是最新定的版本，不一定上線了
const ONLINE = (() => { const c = (git(['rev-parse', '-q', '--verify', 'refs/tags/online^{commit}']) || '').trim(); if (!c) return null; const names = (git(['tag', '--points-at', c, '-l', 'v[0-9]*']) || '').split(/\s+/).filter(Boolean).sort((a, b) => +a.slice(1) - +b.slice(1)); return names.length ? TAGS.find(x => x.name === names[names.length - 1]) || null : null; })();
const LIVE_ONLINE = !!(LIVE && ONLINE && ONLINE.name === LIVE.name);
const BASEP = LIVE ? partsOf(snapAt(LIVE.name) || { json: {}, files: {} }) : null;
const REC = (() => { if (!fs.existsSync(REC_FILE)) return {}; try { return JSON.parse(fs.readFileSync(REC_FILE, 'utf8')); } catch (e) { console.error(`驗收紀錄.json 讀不了：${e.message}`); process.exit(1); } })();
J.principles = (J.principles || []).map((p, i) => ({ id: p.id || `rule_${p.module}_${i + 1}`, ...p }));
J.features = J.features || [];
// 舊版的規格（specs）、驗收（tests）不再使用：算法寫在欄位的 calc，條件和限制寫成原則，測試跟原則同名
const OLD_IDS = new Set([...(J.specs || []), ...(J.tests || [])].map(x => x.id));
if (OLD_IDS.size) console.error('提醒：specs、tests 不再使用，這次略過。算法寫進欄位的 calc，條件寫成原則。');

// 狀態只寫一處：帶 state 的選項欄位（或 id 叫 status 的）就是狀態；流程的 from／to 寫選項 id
for (const d of J.data || []) {
  const fs = (d.fields || []).filter(f => f && typeof f === 'object');
  const sf = fs.find(f => f.state) || fs.find(f => f.id === 'status' && f.options);
  d.states = sf && sf.options ? sf.options.map(o => typeof o === 'object' ? o : { text: o, id: o }) : [];
}

// 原則的種類：權限（about roles）、工程做法（mark eng；人決定過的寫 eng: true，照樣是工程做法）、其餘業務邏輯
const ruleKind = p => p.about === 'roles' ? '權限' : (p.mark === 'eng' || p.eng) ? '工程做法' : '業務邏輯';
const kindLabel = ruleKind;
// ── 資料輕重照動作算，不先猜 ──
// 動作＝頁上帶 turns（改狀態）或 makes（產生別的資料）的按鈕。
// 主要資料：有動作改它的狀態（不算建立、不算原地改、不算轉進轉出停用的狀態 off），或建立它的動作同時改到別的資料。
// 過程中產生的：某個動作 makes 它。被選來用的：其餘的，只有維護。從屬的（refs 有 part）跟著母資料。
const DCLASS_NAME = { main: '主要資料', made: '過程中產生的', pick: '被選來用的', part: '從屬' };
const bizActs = () => { const r = []; (J.pages || []).forEach(p => (p.actions || []).forEach(a => { if (typeof a === 'object' && ((a.turns || []).length || (a.makes || []).length)) r.push({ a, p }); })); return r; };
const DCLASS = (() => { const main = new Set(), made = new Set();
  const off = (did, id) => { const d = (J.data || []).find(x => x.id === did); const o = d && (d.states || []).find(o => o.id === id); return !!(o && o.off); };
  bizActs().forEach(({ a, p }) => { const turns = (a.turns || []).map(t => ({ ...t, data: t.data || p.data })), makes = a.makes || [];
    turns.forEach(t => { if (t.from && t.from !== t.to && !off(t.data, t.from) && !off(t.data, t.to)) main.add(t.data); });
    const touched = turns.filter(t => t.from && t.from !== t.to).map(t => t.data);
    [...turns.filter(t => !t.from).map(t => t.data), ...makes].forEach(x => { if (touched.some(y => y !== x)) main.add(x); });
    makes.forEach(x => made.add(x)); });
  const c = {}; (J.data || []).forEach(d => { c[d.id] = (d.refs || []).some(r => r.part) ? 'part' : main.has(d.id) ? 'main' : made.has(d.id) ? 'made' : 'pick'; }); return c; })();

// ── 一個東西一個名字：資料、頁、步驟、原則的 id 全站不重名，重了不出頁 ──
const LATE_NOTES = [];
const PERM_ROWS = [];   // 權限的對照（--perms 印出來）：每支端點、每頁的路由、側欄每一項，程式給誰、系統架構寫誰   // 檢查時發現、不擋出頁的提醒，出完頁再印
// ── 外部系統（2026-10-15 使用者定，借 C4 最上面那層）：這套系統跟外面接的東西（寄信、S3、Gemini、LINE）。
//   system.external[]：id、name、does（拿它做什麼）、features[]（哪幾條功能用到）、down（它不通時系統怎麼辦，人要決定的事）、code[]（程式裡它叫什麼：套件名或模組路徑）。
//   code 一邊拿來對程式的 import（有接沒寫→提醒），一邊是同名測試可以換成假的白名單（見下面「換成假的」）
const EXTS = ((J.system || {}).external || []);
const extsOf = st => EXTS.filter(x => (x.features || []).includes(st.id));
// 程式裡常見的對外套件：import 了、系統架構卻沒有哪筆外部系統的 code 對得上，就提醒
const KNOWN_LIBS = [['boto3', 'S3／物件儲存'], ['google.genai', 'Gemini'], ['google.generativeai', 'Gemini'], ['openai', 'OpenAI'], ['anthropic', 'Anthropic'], ['requests', '對外的 HTTP'], ['httpx', '對外的 HTTP'], ['django.core.mail', '寄信'], ['smtplib', '寄信'], ['sendgrid', '寄信'], ['linebot', 'LINE'], ['stripe', 'Stripe'], ['twilio', '簡訊'], ['weasyprint', 'PDF'], ['googleapiclient', 'Google API'], ['google.oauth2', 'Google 登入'], ['firebase_admin', 'Firebase']];
const libMatch = (mod, c) => mod === c || mod.startsWith(c + '.');
(function checkNames() {
  const seen = new Map(), dup = [], whoOk0 = w => w === 'pm' || (J.roles || []).some(r => r.id === w);
  // 「誰」可以是系統：沒有人按、時間到了或某件事發生了才做的步驟，走系統道（lane: "system"），一定要寫 when
  if ((J.roles || []).some(r => r.id === 'system')) dup.push('角色 id 不能叫 system（保留給系統道）');
  // 狀態轉換寫在頁面的按鈕上（turns）：from／to 要在那種資料的狀態選項裡；系統自己做的寫在資料的 auto，一定要寫 when
  const stOk = (did, k) => { const d = (J.data || []).find(x => x.id === did); return !k || (d && d.states.some(o => o.id === k)); };
  (J.pages || []).forEach(p => (p.actions || []).forEach(a => { if (typeof a !== 'object') return; (a.turns || []).forEach(t => { const did = t.data || p.data; if (!(J.data || []).some(x => x.id === did)) dup.push(`頁 ${p.id} 的按鈕「${a.label}」的狀態轉換寫到 ${did}，沒有這種資料`); ['from', 'to'].forEach(k => { if (t[k] && !stOk(did, t[k])) dup.push(`頁 ${p.id} 的按鈕「${a.label}」寫的狀態 ${t[k]} 不在 ${did} 的狀態選項裡`); }); }); }));
  (J.data || []).forEach(d => (d.auto || []).forEach(a => { if (!a.when) dup.push(`資料 ${d.id} 的系統步驟「${a.label}」沒寫 when（什麼時候做）`); ['from', 'to'].forEach(k => { if (a[k] && !stOk(d.id, a[k])) dup.push(`資料 ${d.id} 的系統步驟「${a.label}」寫的狀態 ${a[k]} 不在狀態選項裡`); }); }));
  (J.data || []).forEach(d => { (d.roles || []).forEach(r => { if (!(J.roles || []).some(x => x.id === r)) dup.push(`資料 ${d.id} 的 roles 寫到的角色 ${r} 不存在`); }); if (d.kind && !['事', '對象', '項目', '人員'].includes(d.kind)) dup.push(`資料 ${d.id} 的 kind 只能是事、對象、項目、人員`); });
  (J.features || []).forEach(st => { if (st.data && !(J.data || []).some(x => x.id === st.data)) dup.push(`功能 ${st.id} 的 data 寫 ${st.data}，沒有這種資料`); });
  // 英文名一件事一個字：功能叫 feature_<資料>（新增、修改、刪除），動作接 _<動作>
  (J.features || []).forEach(st => { const pg = (st.pages || []).map(id => (J.pages || []).find(p => p.id === id)).find(p => p && p.kind !== 'widget'); const d = st.data || (pg && pg.data); if (d && !new RegExp('^feature_' + d + '(_[a-z]+)*$').test(st.id)) dup.push(`功能 ${st.id} 的程式名要叫 feature_${d}（新增、修改、刪除）或 feature_${d}_<動作>`); });
  // 模組（2026-10-15 使用者定）：一塊由同一群人決定業務邏輯的範圍。資料大到一張表、一張圖讀不完才分；一種資料屬於決定它業務邏輯的那一塊
  if (J.modules) { const mids = new Set();
    J.modules.forEach((m, i) => { if (!m.id || !m.name) dup.push(`modules 第 ${i + 1} 個要有 id 和 name`); else if (mids.has(m.id)) dup.push(`模組 ${m.id} 重複`); mids.add(m.id); if (m.owner && !whoOk0(m.owner)) dup.push(`模組 ${m.id} 的 owner 寫 ${m.owner}，不是角色 id 或 pm`); });
    (J.data || []).forEach(d => { const part = (d.refs || []).some(r => r.part); if (d.module && !mids.has(d.module)) dup.push(`資料 ${d.id} 的 module 寫 ${d.module}，沒有這個模組`); if (!d.module && !part) dup.push(`資料 ${d.id} 沒寫 module：分了模組，每種資料都要歸一塊（決定它業務邏輯的那群人；從屬的跟著母資料）`);
      const par = part && (J.data || []).find(x => x.id === (d.refs || []).find(r => r.part).to); if (par && d.module && par.module && d.module !== par.module) dup.push(`資料 ${d.id} 從屬於 ${par.id}，模組卻不一樣：從屬的跟著母資料；決定它業務邏輯的是另一群人，它就不是從屬，拿掉 part`); });
    J.modules.forEach(m => { if (!(J.data || []).some(d => d.module === m.id)) dup.push(`模組 ${m.id} 底下沒有資料`); }); }
  else (J.data || []).forEach(d => { if (d.module) dup.push(`資料 ${d.id} 寫了 module，但沒有 modules：要分模組就把 modules 寫出來`); });
  if (J.flows) dup.push('flows 不再使用：狀態轉換寫在頁面按鈕的 turns，系統自己做的寫在資料的 auto');
  // AI 推的每一項都要寫為什麼這樣推：人沒有原因就判斷不了對不對
  const hasB = c => Array.isArray(c.basis) ? c.basis.length > 0 : !!String(c.basis || '').trim();
  // AI 推的每一項：有根據（basis，照抄人講過的話）或寫 AI 的理由（reason），人才判斷得了
  const noWhy = c => c && typeof c === 'object' && c.mark === 'ai' && !hasB(c) && !String(c.reason || '').trim();
  // 工程決定（AI 定的）：只能標在原則上，四格決定紀錄（情況、我這樣做、另一種做法、為什麼）和知識點都要有
  const WHY_KEYS = ['situation', 'chose', 'alt', 'reason'];
  const badWhy = x => !x.why || typeof x.why !== 'object' || WHY_KEYS.some(k => !String(x.why[k] || '').trim());
  ['features', 'data', 'pages'].forEach(k => (J[k] || []).forEach(x => { if (x.mark === 'eng') dup.push(`${x.id} 標了 eng：工程決定只能標在原則上`); (x.fields || []).forEach(f => { if (f && f.mark === 'eng') dup.push(`${x.id}.${f.id} 標了 eng：工程決定只能標在原則上`); }); }));
  (J.principles || []).forEach(p => { if (p.layer) dup.push(`原則 ${p.id} 的 layer 不再使用：工程做法只收後端`); });
  (J.principles || []).forEach(p => { if (p.mark === 'eng') { if (!String(p.reason || '').trim()) dup.push(`工程決定 ${p.id} 要寫 reason：為什麼這樣做`); if (!String(p.kp || '').trim()) dup.push(`工程決定 ${p.id} 沒寫 kp（對到哪個觀念）`); } });
  // 人決定過的（dec）要留得住來龍去脈：有 why 就檢查四格齊；沒有 why 的舊資料只靠 tag，產生器提醒
  // 你決定的要寫 decided：哪天、理由；舊的 tag、sure、why 不再使用
  const allItems = [...(J.principles || []), ...(J.features || []), ...(J.pages || []).flatMap(p => (p.actions || []).filter(a => typeof a === 'object'))];
  allItems.forEach(x => { if (x.mark === 'dec' && !(x.decided && String(x.decided.date || '').trim())) dup.push(`${x.id || x.label} 是人決定的，要寫 decided：{ date, who, reason }`); });
  [...allItems, ...(J.data || []), ...(J.data || []).flatMap(d => (d.fields || []).filter(f => f && typeof f === 'object')), ...(J.pages || [])].forEach(x => { ['tag', 'sure', 'why'].forEach(k => { if (x[k] !== undefined) dup.push(`${x.id || x.label || x.text} 的 ${k} 不再使用：根據寫 basis、AI 的理由寫 reason、人決定的寫 decided`); }); });
  (J.data || []).forEach(d => { if (noWhy(d)) dup.push(`資料 ${d.id} 標了 AI 推的，但沒寫根據（basis）或 AI 的理由（reason）`); (d.fields || []).forEach(f => { if (noWhy(f)) dup.push(`${d.id}.${f.id || f.text} 標了 AI 推的，但沒寫根據（basis）或 AI 的理由（reason）`); }); });
  (J.pages || []).forEach(p => { if (noWhy(p)) dup.push(`頁 ${p.id} 標了 AI 推的，但沒寫根據（basis）或 AI 的理由（reason）`); });
  // 兩種結構性的推論一定要有句子，人才確認得了：權限（資料不是全部角色都能用）、狀態怎麼轉（有狀態欄位）。每條原則都要有例子（什麼情況、做了什麼、結果）
  const ABOUT = ['roles'];
  const noEx = (x, n) => { if (x.example !== undefined) dup.push(`${n} 的 example 不再使用：例子就是驗它的那一步，寫在案例的 steps（do、see、verifies）`); };
  // 按鈕的狀態轉換是推論：有 turns 的按鈕要有 id、feature（哪個功能的）、mark、例子；AI 推的要寫 tag
  (J.pages || []).forEach(p => (p.actions || []).forEach(a => { if (typeof a !== 'object' || !((a.turns || []).length || (a.makes || []).length)) return;
    (a.makes || []).forEach(x => { if (!(J.data || []).some(d => d.id === x)) dup.push(`頁 ${p.id} 的按鈕「${a.label}」的 makes 寫 ${x}，沒有這種資料`); });
    if (!a.id) dup.push(`頁 ${p.id} 的按鈕「${a.label}」會改狀態或產生資料，要有 id（例 act_quote_send）`);
    if (!a.feature || !(J.features || []).some(st => st.id === a.feature)) dup.push(`頁 ${p.id} 的按鈕「${a.label}」要寫 feature（屬於哪個功能）`);
    if (noWhy(a)) dup.push(`頁 ${p.id} 的按鈕「${a.label}」標了 AI 推的，但沒寫根據（basis）或 AI 的理由（reason）`);
    noEx(a, `頁 ${p.id} 的按鈕「${a.label}」`); }));
  (J.principles || []).forEach(p => { if (p.about && !ABOUT.includes(p.about)) dup.push(`原則 ${p.id} 的 about 只能是 roles`); if (p.about && !p.data) dup.push(`原則 ${p.id} 標了 about 就要寫 data`);
    if (p.check) dup.push(`原則 ${p.id} 的 check 不再使用：工程做法有同名測試就夠了，人走得到的寫一步案例`); noEx(p, `原則 ${p.id}`); });
  (J.features || []).forEach(st => noEx(st, `功能 ${st.id}`));
  { const allRoles = (J.roles || []).filter(r => r.id !== 'admin').map(r => r.id);   // 管理員是系統帳號，什麼都能做，不算在「全部角色」裡（系統架構欄位.md 權限那節；2026-10-22 乾跑）
    (J.data || []).forEach(d => { const has = k => (J.principles || []).some(p => p.about === k && p.data === d.id);
      if (d.roles && allRoles.some(r => !d.roles.includes(r)) && !has('roles')) dup.push(`資料 ${d.id} 不是全部角色都能用，要有一條 about: "roles" 的原則講權限：誰看得到、誰做得到`);
    }); }
  { const codes = new Set(), items = [];
    (J.data || []).forEach(d => { codes.add(d.id); items.push([d.id, d]); (d.fields || []).forEach(f => { if (f && typeof f === 'object' && f.id) { codes.add(`${d.id}.${f.id}`); items.push([`${d.id}.${f.id}`, f]); } }); });
    (J.pages || []).forEach(p => { codes.add(p.id); items.push([p.id, p]); }); (J.principles || []).forEach(p => { codes.add(p.id); items.push([p.id, p]); });
    (J.data || []).forEach(d => { const bad = (c, x) => { if (x && typeof x === 'object' && (x.sure || x.weight || x.alt)) dup.push(`${c} 寫了 sure／weight／alt：資料、欄位、頁不單獨請人確認，要人決定的事寫成一條原則`); }; bad(d.id, d); (d.fields || []).forEach(f => bad(`${d.id}.${f && f.id}`, f)); });
    (J.pages || []).forEach(p => { if (p.sure || p.weight || p.alt) dup.push(`頁 ${p.id} 寫了 sure／weight／alt：資料、欄位、頁不單獨請人確認，要人決定的事寫成一條原則`); });
    items.forEach(([c, x]) => { if (x.weight && !['重', '輕'].includes(x.weight)) dup.push(`${c} 的 weight 只能寫「重」或「輕」`); });
    (J.principles || []).forEach(p => { if (p.data && !(J.data || []).some(d => d.id === p.data)) dup.push(`原則 ${p.id} 的 data 寫 ${p.data}，沒有這種資料`); });
    (J.numbers || []).forEach(x => { if (!x.id || !x.text) dup.push('numbers 每一筆都要有 id 和 text'); else if (codes.has(x.id)) dup.push(`numbers 的 ${x.id} 跟別的東西重名`); if (x.data && !(J.data || []).some(d => d.id === x.data)) dup.push(`numbers 的 ${x.id} 的 data 寫 ${x.data}，沒有這種資料`); }); }
  (J.principles || []).forEach(p => { if (noWhy(p)) dup.push(`原則 ${p.id || p.text} 標了 AI 推的，但沒寫根據（basis）或 AI 的理由（reason）`); });
  // 權限的範圍：同一頁、不同角色、看得到哪幾筆
  (J.pages || []).forEach(p => Object.keys(p.scope || {}).forEach(r => { if (!(J.roles || []).some(x => x.id === r)) dup.push(`頁 ${p.id} 的 scope 寫到的角色 ${r} 不存在`); }));
  const add = (id, what) => { if (!id) return; if (seen.has(id)) dup.push(`${id}（${seen.get(id)} 與 ${what}）`); else seen.set(id, what); };
  (J.roles || []).forEach(r => add(r.id, '角色 ' + r.name));
  (J.modules || []).forEach(m => add(m.id, '模組 ' + m.name));
  (J.data || []).forEach(d => add(d.id, '資料 ' + d.name));
  (J.pages || []).forEach(p => add(p.id, '頁 ' + p.name));
  (J.principles || []).forEach(p => add(p.id, '原則 ' + p.text));
  (J.data || []).forEach(d => { const seen2 = new Set(); (d.fields || []).forEach(f => { if (f && typeof f === 'object' && f.id) { if (seen2.has(f.id)) dup.push(`${d.id}.${f.id}（${d.name} 的欄位重複）`); seen2.add(f.id); } }); });
  (J.data || []).forEach(d => (d.fields || []).forEach(f => { if (f && typeof f === 'object' && f.ref && !(J.data || []).some(x => x.id === f.ref)) dup.push(`${d.id}.${f.id || f.text} 引用的 ${f.ref} 不存在`); }));
  // 功能（feature）：誰、做什麼。role 要是角色（或 system）；用到的頁要存在；別的東西指到的功能要存在
  (J.features || []).forEach(st => { add(st.id, '功能 ' + st.text);
    if (st.role !== 'system' && !(J.roles || []).some(r => r.id === st.role)) dup.push(`功能 ${st.id} 的 role ${st.role} 不是角色 id`);
    (st.pages || []).forEach(pg => { if (!(J.pages || []).some(x => x.id === pg)) dup.push(`功能 ${st.id} 用到的頁 ${pg} 不存在`); });
    if (noWhy(st)) dup.push(`功能 ${st.id} 標了 AI 推的，但沒寫根據（basis）或 AI 的理由（reason）`); });
  { const sid = new Set((J.features || []).map(x => x.id)), chk = (c, x) => { if (x && typeof x === 'object' && x.feature && !sid.has(x.feature)) dup.push(`${c} 的 feature 寫 ${x.feature}，沒有這個功能`); };
    (J.principles || []).forEach(x => chk(x.id, x)); (J.pages || []).forEach(x => chk(x.id, x)); (J.data || []).forEach(d => { chk(d.id, d); (d.fields || []).forEach(f => chk(`${d.id}.${f && f.id}`, f)); }); }
  // 一件事一個詞（2026-10-12 使用者定）：按鈕名就是動詞（停售、離職、成交、核銷），不寫「改成 X」「標成 X」、不帶括號說明（條件寫在規則或 lock）。
  //   轉到某個狀態的按鈕，名字就用那個狀態的詞（去掉「已」：已核銷 → 核銷）；轉回第一個狀態的（復職、改了成交過的單再儲存）自己取詞
  { const BAD = /改成|標成|變成|[（()]/, verb = s => String(s || '').replace(/^已/, '').replace(/中$/, '');
    (J.features || []).forEach(st => { if (BAD.test(st.name || '')) dup.push(`功能 ${st.id} 的名稱「${st.name}」：動作就寫動詞（停售、離職、成交），不寫「改成」「標成」、不帶括號`); });
    (J.pages || []).forEach(p => (p.actions || []).forEach(a => { if (typeof a !== 'object') return; if (BAD.test(a.label || '')) { dup.push(`頁 ${p.id} 的按鈕「${a.label}」：按鈕名只寫動詞加受詞，不寫「改成」「標成」、不帶括號（條件寫在規則或 lock）`); return; }
      (a.turns || []).forEach(t => { const did = t.data || p.data; if (did !== p.data || !t.from || t.from === t.to) return; const sts = ((J.data || []).find(x => x.id === did) || {}).states || []; if (!sts.length || sts[0].id === t.to) return;
        // 往回轉的（退回、重新生產）自己取詞；狀態是「生產中」，按鈕叫「生產」；「完成審核」轉到「已審核」也算同一個詞
        if (sts.findIndex(o => o.id === t.to) < sts.findIndex(o => o.id === t.from)) return;
        const o = sts.find(o => o.id === t.to); if (!o) return; const v = verb(o.text); if (!String(a.label).startsWith(v) && !String(a.label).startsWith('完成' + v)) dup.push(`頁 ${p.id} 的按鈕「${a.label}」轉到「${o.text}」：按鈕名用那個狀態的詞，「${v}」開頭`); }); })); }
  // 系統總覽：每種資料歸得到；被選來用的要有功能維護它；主要資料要有 life（一句白話：從開始到結束經過什麼）
  (J.data || []).forEach(d => { const k = DCLASS[d.id], pgs = (J.pages || []).filter(p => p.data === d.id).map(p => p.id), used = (J.features || []).some(st => (st.pages || []).some(id => pgs.includes(id)));
    if (k === 'main' && !String(d.life || '').trim()) dup.push(`資料 ${d.id} 是主要資料，要寫 life：一句白話講它從開始到結束經過哪些動作`);
    if (k === 'pick' && !used) dup.push(`資料 ${d.id} 歸不到：沒有動作改它、沒有動作產生它，也沒有功能維護它`); });
  // 每個狀態都要有東西轉到它：按鈕的 turns、系統步驟 auto，或在那個選項寫 by（一句：怎麼來的，例「跟著底下的訂單算」）
  (J.data || []).forEach(d => (d.states || []).forEach(o => { const hit = (J.pages || []).some(p => (p.actions || []).some(a => typeof a === 'object' && (a.turns || []).some(t => (t.data || p.data) === d.id && t.to === o.id))) || (d.auto || []).some(a => a.to === o.id);
    if (!hit && !String(o.by || '').trim()) dup.push(`資料 ${d.id} 的狀態「${o.text}」沒有按鈕或系統步驟會轉到它：補 turns，或在選項寫 by（怎麼來的）`); }));
  // 根據（basis）要照抄得到：在意圖.md 或原話裡找得到那一句（舊專案還有功能清單、頁面清單）；寫「畫面：」（舊的「原型：」）開頭的不查
  { const dir = path.dirname(src), norm = t => String(t || '').replace(/\s+/g, ''); const read = f => fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
    const saidDir = path.join(dir, '原話'); const pool = norm([read(path.join(dir, '意圖.md')), read(path.join(dir, '功能清單.md')) || read(path.join(dir, '意圖清單.md')), read(path.join(dir, '頁面清單.md')), ...(fs.existsSync(saidDir) ? fs.readdirSync(saidDir).filter(f => f.endsWith('.md')).map(f => read(path.join(saidDir, f))) : [])].join('\n'));
    // 根據也可以是專案裡的文件（既有系統的手冊、規則）：「docs/…/x.md」「docs/…/x.md §段落」或「docs/…/x.md §段落：照抄的那句」（檔名可以有空白）。檔要在、有寫段落就要在檔裡找得到（2026-10-22 ns-erp：手冊才是人寫的根據）
    const DOC = /^((?:[^\/\s§]+\/)+[^\/§]*?\.md)(?:\s*§?\s*(.*))?$/, docTxt = {}, docOf = f => { if (docTxt[f] === undefined) { const at = [ROOT, dir].filter(Boolean).map(r => path.join(r, f)).find(x => fs.existsSync(x)); docTxt[f] = at ? norm(fs.readFileSync(at, 'utf8').normalize('NFKC')) : null; } return docTxt[f]; };
    const docBad = q => { const m = String(q).match(DOC); if (!m) return null; const t = docOf(m[1]); if (t === null) return `文件 ${m[1]} 不在`; if (!String(m[2] || '').trim()) return ''; const [sec, ...rest] = m[2].split(/[：:]/), quote = rest.join('：'), key = String(sec).split(/[\s、，,。．.／/（）()①-⑳0-9A-Za-z#\-—–「」『』]+/).filter(w => w.length >= 2).sort((x, y) => y.length - x.length)[0] || sec;
      return t.includes(norm(String(key).normalize('NFKC'))) || (quote && t.includes(norm(quote.normalize('NFKC')))) ? '' : `文件 ${m[1]} 裡找不到「${sec}」`; };   // 段落名常是改寫過的標題（帶編號、Panel ②），取最長的那段字找
    allItems.forEach(x => (Array.isArray(x.basis) ? x.basis : x.basis ? [x.basis] : []).forEach(q => { const d = docBad(q); if (d) dup.push(`${x.id || x.label} 的根據：${d}（「${q}」）`); }));
    if (pool) allItems.forEach(x => (Array.isArray(x.basis) ? x.basis : x.basis ? [x.basis] : []).forEach(q => { if (!/^(原型|畫面)[：:]/.test(q) && docBad(q) === null && !pool.includes(norm(q))) dup.push(`${x.id || x.label} 的根據找不到：「${q}」（要照抄意圖.md、原話裡的那一句，或寫「docs/…md §段落」指到專案裡的文件）`); })); }
  // 原話：intents/原話/ 底下有檔案，就要每條你講的功能都指得到原話裡的一句（said）；指不到的標 AI 推的
  { const said = path.join(path.dirname(src), '原話');
    if (fs.existsSync(said) && fs.statSync(said).isDirectory()) { const norm = t => String(t || '').replace(/\s+/g, ''); const all = fs.readdirSync(said).filter(f => f.endsWith('.md')).map(f => norm(fs.readFileSync(path.join(said, f), 'utf8'))).join('\n');
      (J.features || []).forEach(st => { if (st.mark && st.mark !== 'src') return; if (!String(st.said || '').trim()) dup.push(`功能 ${st.id} 標成人講的，要寫 said：原話裡的哪一句`); else if (!all.includes(norm(st.said))) dup.push(`功能 ${st.id} 的 said 在原話裡找不到：「${st.said}」`); }); } }
  // 交接：決定要記是誰定的（角色 id，或 pm＝產品經理）。接手的人才知道要改這條去找誰；「你決定的」換一個人讀就指錯人了
  const whoOk = w => w === 'pm' || (J.roles || []).some(r => r.id === w);
  [...allItems, ...(J.roles || []), ...(J.data || []), ...(J.pages || [])].forEach(x => { if (x.decided && !whoOk(x.decided.who)) dup.push(`${x.id || x.label} 的 decided 要寫 who：誰定的（角色 id，或 pm＝產品經理）`); });
  (J.roles || []).forEach(r => { if (r.decides !== undefined && r.decides !== true) dup.push(`角色 ${r.id} 的 decides 只能寫 true（拍板的人）`); });
  const SYS = J.system || {};
  if (SYS.problem) dup.push('system.problem 不再使用：痛點寫在每句「一定不能錯」的 happened（發生過的事）');
  (SYS.musts || []).forEach(m => (m.rules || []).forEach(id => { if (!(J.principles || []).some(p => p.id === id)) dup.push(`一定不能錯「${m.text}」寫到的原則 ${id} 不存在`); }));
  (SYS.out || []).forEach((x, i) => { if (!String(x.text || '').trim()) dup.push(`system.out 第 ${i + 1} 項沒寫 text`); });
  (SYS.open || []).forEach((x, i) => { if (!String(x.text || '').trim()) dup.push(`system.open 第 ${i + 1} 項沒寫 text`); const ab = x.about || []; ab.forEach(id => { if (!(J.features || []).some(f => f.id === id) && !(J.principles || []).some(r => r.id === id) && !(J.pages || []).some(pg => (pg.actions || []).some(a => typeof a === 'object' && a.id === id)) && !(J.data || []).some(d => d.id === id)) dup.push(`system.open「${x.text}」的 about 寫 ${id}，不是功能、業務邏輯、按鈕或資料`); });
    if (x.ask ? !whoOk(x.ask) : !(J.modules || []).length || !ab.length) dup.push(`system.open「${x.text}」要寫 ask：去問誰（角色 id，或 pm）${(J.modules || []).length ? '；或寫 about，問那一塊的負責人' : ''}`); });
  (J.numbers || []).forEach(x => { if (x.ask && !whoOk(x.ask)) dup.push(`numbers 的 ${x.id} 的 ask 寫 ${x.ask}，不是角色 id 或 pm`); });
  // 頁做到哪由產生器從程式算（2026-10-15 使用者定），不手標
  [...(J.pages || []), ...(J.data || [])].forEach(x => { if (x.built !== undefined) dup.push(`${x.id} 的 built 不再使用：頁做到哪（尚無頁面、只有頁面、接好後端）由產生器從程式算，把它拿掉`); });
  // life 要講到每一個狀態名：人讀這一句就知道它會停在哪些階段
  (J.data || []).forEach(d => { if (!d.life) return; const miss = (d.states || []).filter(o => !d.life.includes(o.text)).map(o => o.text); if (miss.length) dup.push(`資料 ${d.id} 的 life 沒講到狀態：${miss.join('、')}（life 要講到每一個狀態名）`); });
  // 意圖.md（舊專案是功能清單.md）：討論好的底下「先不做」每一項都要進 json（system.out），網頁才帶得出來；「沒討論好的」還沒進系統架構，不對 json，只數進地圖（UNSETTLED）
  { const dir = path.dirname(src), cands = ['意圖.md', '功能清單.md', '意圖清單.md'].map(x => path.join(dir, x)), f = cands.find(x => fs.existsSync(x)), nm = f ? path.basename(f, '.md') : '';
    if (f) { const lines = fs.readFileSync(f, 'utf8').split('\n');
      const count = hs => { const i = lines.findIndex(l => hs.some(h => new RegExp('^#{2,3}\\s*' + h + '\\s*$').test(l))); if (i < 0) return 0; let n = 0; for (let k = i + 1; k < lines.length && !/^#{1,3}\s/.test(lines[k]); k++) if (/^\s*[-*]\s+\S/.test(lines[k])) n++; return n; };
      const nOut = count(['先不做', '先不做的']);
      const hasOut = lines.some(l => /^#{2,3}\s*先不做(的)?\s*$/.test(l));
      if (hasOut && nOut !== (SYS.out || []).length) dup.push(`${nm}「先不做」有 ${nOut} 項，system.out 有 ${(SYS.out || []).length} 項：每一項都要進 out（text、why）`);
      // 意圖：意圖.md 討論好的每一件（「### 誰｜工作」）都要在 system.intents
      if (nm === '意圖') { const ni = (() => { const a = lines.findIndex(l => /^##\s*討論好的\s*$/.test(l)); if (a < 0) return 0; let n = 0; for (let k = a + 1; k < lines.length && !/^##\s/.test(lines[k]); k++) if (/^###\s+\S+[｜|]/.test(lines[k])) n++; return n; })();
        if (ni > 0 && ni !== (SYS.intents || []).length) dup.push(`意圖.md 有 ${ni} 件意圖，system.intents 有 ${(SYS.intents || []).length} 件：每一件都要進 intents（who、job、pain、output）`); } } }
  // system.intents：誰來使用要是角色、三樣都要寫
  (SYS.intents || []).forEach((x, i) => { const n = `system.intents 第 ${i + 1} 件`; if (!(J.roles || []).some(r => r.id === x.who)) dup.push(`${n} 的 who 寫 ${x.who || '（沒寫）'}，不是角色 id`);
    ['job', 'pain', 'output'].forEach(k => { if (!String(x[k] || '').trim() && !(k === 'pain' && x.pain === null)) dup.push(`${n} 沒寫 ${k}（${{ job: '他要做的工作', pain: '想解決的痛點；說不出就寫 null', output: '明確的產出' }[k]}）`); }); });
  // 外部系統：每筆 id、name、does、features（都要存在）、down、code 齊；id 不跟別的東西重名
  { const all = new Set([...(J.features || []), ...(J.data || []), ...(J.pages || []), ...(J.principles || []), ...(J.roles || []), ...(J.modules || [])].map(x => x.id)), seenX = new Set();
    EXTS.forEach((x, i) => { const tag = `外部系統 ${x.id || `第 ${i + 1} 筆`}`;
      if (!x.id || !/^[a-z][a-z0-9_]*$/.test(x.id)) dup.push(`${tag}：id 要寫，小寫英文、數字、底線`);
      else if (seenX.has(x.id) || all.has(x.id)) dup.push(`${tag}：id 跟別的東西重名`); seenX.add(x.id);
      ['name', 'does', 'down'].forEach(k => { if (!String(x[k] || '').trim()) dup.push(`${tag}：要寫 ${k}（${{ name: '人叫它什麼', does: '這套系統拿它做什麼，一句', down: '它不通時系統怎麼辦，一句；人要決定的事，推論的標 mark、寫 reason' }[k]}）`); });
      if (!Array.isArray(x.code) || !x.code.length || x.code.some(c => typeof c !== 'string' || !c.trim())) dup.push(`${tag}：要寫 code[]（程式裡它叫什麼：套件名或模組路徑，例 boto3、google.genai）`);
      (x.features || []).forEach(id => { if (!(J.features || []).some(f => f.id === id)) dup.push(`${tag} 的 features 寫 ${id}，沒有這條功能`); });
      if (!(x.features || []).length) dup.push(`${tag}：要寫 features[]（哪幾條功能用到它）`); });
    // 程式有接、系統架構沒寫：掃後端的 import。反過來，寫了的 code 程式裡找不到也提醒
    const backFiles = Object.entries(NOWS.files).filter(([f]) => f.startsWith(CODE.back + '/') && f.endsWith('.py'));
    if (backFiles.length) { const seenLib = new Map(), usedCode = new Set();
      backFiles.forEach(([f, t]) => { for (const m of t.matchAll(/^\s*(?:from\s+([\w.]+)\s+import|import\s+([\w.]+))/gm)) { const mod = m[1] || m[2];
        EXTS.forEach(x => (x.code || []).forEach(c => { if (libMatch(mod, c)) usedCode.add(c); }));
        KNOWN_LIBS.forEach(([lib, desc]) => { if (libMatch(mod, lib) && !EXTS.some(x => (x.code || []).some(c => libMatch(mod, c))) && !seenLib.has(lib)) seenLib.set(lib, { desc, f }); }); } });
      seenLib.forEach(({ desc, f }, lib) => LATE_NOTES.push(`提醒：程式有接 ${lib}（${desc}；${shortCode(f)}），系統架構沒寫它是哪個外部系統：system.external 加一筆（id、name、does、features、down、code）`));
      EXTS.forEach(x => (x.code || []).forEach(c => { if (!usedCode.has(c)) LATE_NOTES.push(`提醒：外部系統 ${x.id} 的 code「${c}」後端程式裡沒有 import 它：拿掉，或改成程式裡真的用的名字`); })); } }
  // 換成假的（2026-10-15 使用者定，YC 踩過的坑：AI 為了讓測試過，把被測的東西 mock 掉）：同名測試 test_rule_x／test_act_x 要真的走到那條業務邏輯，
  //   不准 patch 掉自己專案的 model、計算、檢查。可以換掉的只有外部系統（system.external 的 code）和時間、亂數（那不是業務邏輯）。擋下來不出頁
  //   背景任務的派工（.delay、.apply_async）也可以換：那是骨架的佇列，不是業務邏輯；任務本身的函式不行
  { const OK = ['time', 'datetime', 'timezone', 'now', 'today', 'sleep', 'random', 'uuid', 'uuid4', 'delay', 'apply_async', 'send_task'];
    //   專案自己包的外部系統（S3 的 storage class、client 函式）寫在外部系統的 fakes；專案自己的派工（不是 celery 的 .delay）寫在 code.queue
    const hit = (t, segs, c) => t === c || t.startsWith(c + '.') || t.includes('.' + c + '.') || t.endsWith('.' + c) || segs.includes(c.split('.').pop());
    const okTarget = t => { const segs = String(t).split('.'); return OK.includes(segs[segs.length - 1]) || OK.includes(segs[0]) || EXTS.some(x => [...(x.code || []), ...(x.fakes || [])].some(c => hit(t, segs, c))) || (CODE.queue || []).some(c => hit(t, segs, c)); };
    TEST_BODIES.forEach(({ file, text: own, ctx }, name) => { const bad = [], text = own + '\n' + (ctx || '');
      for (const m of text.matchAll(/^\s*(?!self\.)([A-Za-z_][\w.]*\.\w+)\s*=\s*(?:lambda\b|(?:mock\.)?(?:Magic)?Mock\()/gm)) { if (!okTarget(m[1])) bad.push(m[1]); }
      // self.client.patch(…) 是 HTTP 的 PATCH，不算：patch 前面不能是「.」（mock.patch、mocker.patch 整個算一組）
      // 測試自己定義了叫 patch 的函式（打 HTTP PATCH 的小幫手），光寫 patch( 的就是在叫它，不算 mock
      const ownPatch = /^\s*def patch\(/m.test(text);
      // patch.object(模組, 'ALL_CAPS') 換的是設定（路徑、金鑰這種常數），不是業務邏輯，不算
      for (const m of text.matchAll(/(?<![\w.])((?:unittest\.)?mock\.|mocker\.)?patch(\.object)?\(\s*(?:['"]([^'"]+)['"]|([\w.]+))(?:\s*,\s*['"]([A-Za-z_]\w*)['"])?/g)) { if (ownPatch && !m[1]) continue; if (m[2] && m[5] && /^[A-Z][A-Z0-9_]*$/.test(m[5])) continue; const t = m[3] || m[4]; if (!okTarget(t)) bad.push(t); }
      for (const m of text.matchAll(/monkeypatch\.setattr\(\s*(?:['"]([^'"]+)['"]|([\w.]+))/g)) { const t = m[1] || m[2]; if (!okTarget(t)) bad.push(t); }
      if (/\b(MagicMock|Mock)\(/.test(text) && !bad.length && !/patch/.test(text)) bad.push('MagicMock');
      if (bad.length) dup.push(`${file} 的 ${name} 把 ${[...new Set(bad)].join('、')} 換成假的：同名測試要走真的業務邏輯，只能換掉外部系統${EXTS.length ? `（${EXTS.map(x => x.name).join('、')}）` : '（系統架構還沒寫任何外部系統）'}和時間、亂數`); }); }
  // 驗收案例：每則屬於一條功能（feature），是那條功能可以重複用的劇本：去哪一頁、先準備、做什麼、應該看到、驗的是哪幾條。
  //   已驗收記在 驗收紀錄.json（--pass），不記在案例上；功能改了，AI 改劇本
  { const ids = new Set([...(J.features || []).map(x => x.id), ...(J.principles || []).map(x => x.id), ...(J.pages || []).flatMap(p => (p.actions || []).filter(a => typeof a === 'object' && a.id).map(a => a.id)),
      // 欄位也可以是驗的對象（例：運費的算法寫在欄位上），寫 資料.欄位
      ...(J.data || []).flatMap(d => (d.fields || []).filter(f => f && typeof f === 'object' && f.id).map(f => `${d.id}.${f.id}`))]), seenC = new Set();
    const actIds = new Set((J.pages || []).flatMap(p => (p.actions || []).filter(a => typeof a === 'object' && a.id && ((a.turns || []).length || (a.makes || []).length)).map(a => a.id)));
    const covered = new Set();
    (J.cases || []).forEach((c, i) => { const n = c.id || `第 ${i + 1} 則`;
      if (!c.id) dup.push(`cases 第 ${i + 1} 則沒有 id`); else if (seenC.has(c.id)) dup.push(`案例 ${c.id} 重複`); else seenC.add(c.id);
      if (!(J.features || []).some(st => st.id === c.feature)) dup.push(`案例 ${n} 要寫 feature（驗哪一條功能），${c.feature || '沒寫'} 不是功能`);
      ['from', 'status', 'checked', 'note', 'expect', 'verifies'].forEach(k => { if (c[k] !== undefined) dup.push(`案例 ${n} 的 ${k} 不再使用：應該看到、驗的是哪幾條寫在每一步（steps[].see、steps[].verifies）；已驗收記在 驗收紀錄.json`); });
      if (!(J.pages || []).some(p => p.id === c.page)) dup.push(`案例 ${n} 的 page 寫 ${c.page}，沒有這一頁`);
      ['title', 'given'].forEach(k => { if (!String(c[k] || '').trim()) dup.push(`案例 ${n} 沒寫 ${k}`); });
      if (!Array.isArray(c.steps) || !c.steps.length) dup.push(`案例 ${n} 沒寫 steps：一步一個 { do, see, verifies }`);
      else c.steps.forEach((s, k) => { if (!s || typeof s !== 'object' || !String(s.do || '').trim() || !String(s.see || '').trim()) return dup.push(`案例 ${n} 第 ${k + 1} 步要有 do（做什麼）和 see（應該看到）`);
        (s.verifies || []).forEach(id => { if (!ids.has(id)) dup.push(`案例 ${n} 第 ${k + 1} 步驗的 ${id} 不存在`); else covered.add(id); }); }); });
    // 每條規則、每顆會改狀態或產生資料的按鈕，都要有某一步驗它（工程做法有同名測試就算）：沒有的就是沒人會走到的規則（ISTQB 狀態轉換覆蓋：每條轉換走一次）
    (J.principles || []).forEach(p => { if (!covered.has(p.id) && !(p.mark === 'eng' && TEST_NAMES && TEST_NAMES.has(`test_${p.id}`))) dup.push(`原則 ${p.id} 沒有案例的步驟驗它：在它那條功能的案例補一步（verifies 寫 ${p.id}）${p.mark === 'eng' ? '，或寫同名測試' : ''}`); });
    actIds.forEach(id => { if (!covered.has(id)) dup.push(`按鈕 ${id} 會改狀態或產生資料，沒有案例的步驟驗它：補一步（verifies 寫 ${id}）`); });
    // 孤兒測試：程式裡有 test_rule_x／test_act_x，系統架構卻沒有 rule_x／act_x，規則拿掉了測試要一起刪
    if (TEST_NAMES) [...TEST_NAMES].filter(t => /^test_(rule|act)_/.test(t)).map(t => t.slice(5)).filter(x => !ids.has(x)).forEach(x => dup.push(`程式裡有 test_${x}，系統架構沒有 ${x}：規則拿掉了，測試要一起刪`)); }
  // 版本是上線時打的 git tag，改了什麼由產生器算；已驗收記在 驗收紀錄.json。這兩樣不寫在系統架構裡
  if (J.releases) dup.push('releases 不再使用：版本是 ./ops deploy 上線時打的 git tag，改了什麼由產生器算；誰決定、為什麼寫在每一項的 decided');
  (J.features || []).forEach(st => { if (st.checked !== undefined) dup.push(`功能 ${st.id} 的 checked 不再使用：人驗收就跑 node build.cjs intents/ --pass ${st.id}`);
    if (st.hold !== undefined && !String(st.hold || '').trim()) dup.push(`功能 ${st.id} 的 hold 要寫一句原因（這一版為什麼先不上）`); });
  Object.keys(REC).forEach(id => { if (!(J.features || []).some(st => st.id === id)) console.log(`提醒：驗收紀錄.json 裡的 ${id} 已經不是功能，可以刪掉那一筆`); });
  // 程式的標記：後端每個端點、每個對到資料的 model 都要在標記的區段裡（改了才知道是哪條功能要重驗）；標記寫的 id 要存在
  if (ROOT && MARKED) { const sids = new Set((J.features || []).map(x => x.id)), dset = new Set((J.data || []).map(x => x.id)), pascal = id => id.split('_').map(w => w[0].toUpperCase() + w.slice(1)).join('');
    const models = {}; (J.data || []).forEach(d => { models[pascal(d.id)] = d.id; });
    const bizApps = new Set(Object.entries(NOWS.files).filter(([f, t]) => backApp(f) && f === `${CODE.backApps}/${backApp(f)}/models.py` && [...t.matchAll(/^class (\w+)\(/gm)].some(m => models[m[1]])).map(([f]) => backApp(f)));
    const pset = new Set((J.pages || []).map(x => x.id));
    Object.entries(NOWS.files).forEach(([f, t]) => { if (/\/management\//.test(f)) return; t.split('\n').forEach((l, i) => { for (const m of l.matchAll(MENTION_RE)) idList(m[2]).forEach(id => { if (!(m[1] === '功能' ? sids : m[1] === '資料' ? dset : pset).has(id)) dup.push(`${shortCode(f)} 第 ${i + 1} 行寫的${m[1]} ${id} 不存在`); }); }); });
    if (REGION_MARKED) Object.entries(NOWS.files).forEach(([f, t]) => { if (!regionFile(f)) return; const r = regionsOf(t), lines = t.split('\n'), regionAt = i => r.regions.filter(g => g.from <= i).pop();
      if (!bizApps.has(backApp(f))) return;
      lines.forEach((l, i) => { if (ENDPOINT_RE.test(l) && !regionAt(i)) dup.push(`${shortCode(f)} 第 ${i + 1} 行的端點沒在標記的區段裡：上面加「# 系統架構・功能 <功能 id>」`);
        const m = l.match(/^class (\w+)\(/); if (m && models[m[1]] && /models\.py$/.test(f)) { const g = regionAt(i); if (!g || g.kind !== '資料' || !g.ids.includes(models[m[1]])) dup.push(`${shortCode(f)} 第 ${i + 1} 行的 ${m[1]} 沒在「系統架構・資料 ${models[m[1]]}」的區段裡`); } }); }); }
  // 先不上只給新功能：上一版已經上線的功能被改壞了，要修好或把改壞它的改動撤回，不能藏起來（藏起來等於這一版功能變少）
  if (BASEP && BASEP.json) (J.features || []).forEach(st => { const old = (BASEP.json.features || []).find(x => x.id === st.id); if (st.hold && old && !old.hold) dup.push(`功能 ${st.id} 在 ${LIVE.name} 已經上線，不能標先不上：被改壞了就修好，或把改壞它的改動撤回`); });
  // 先不上的功能：只有它用的列表頁、詳細頁、報表頁不能在側欄（人點得到，就等於上線了）。跟別的功能共用的頁，AI 把那顆鈕藏起來
  if (APP) { const shell = path.join(ROOT || '', CODE.nav), navT = fs.existsSync(shell) ? fs.readFileSync(shell, 'utf8') : '';
    const navTo = new Set([...navT.matchAll(/['"]([^'"\n]+)['"]/g)].map(m => m[1]));
    (J.features || []).filter(st => st.hold).forEach(st => (st.pages || []).forEach(pid => { const p = (J.pages || []).find(x => x.id === pid); if (!p || p.kind === 'widget') return;
      if ((J.features || []).some(o => !o.hold && (o.pages || []).includes(pid))) return;
      (APP.files[pid] || []).forEach(f => { const r = APP.routes[f]; if (r && (navTo.has(r) || navTo.has(APP.names[f]))) dup.push(`功能 ${st.id} 先不上，但它的「${p.name}」（${r}）還在側欄：從 ${path.posix.basename(CODE.nav)} 拿掉`); }); })); }
  // 一條功能一個動作：資料的新增、修改、刪除一條；改狀態（停用也算）、產生別的資料的動作各自一條。同一條功能不能同時有建立的鈕和動作的鈕
  { const by = {}; (J.pages || []).forEach(p => (p.actions || []).forEach(a => { if (typeof a !== 'object' || !a.feature) return; const ts = a.turns || [], k = by[a.feature] = by[a.feature] || { make: [], act: [] };
      if (ts.some(t => !t.from)) k.make.push(a.label); else if (ts.some(t => t.from && t.from !== t.to) || (a.makes || []).length) k.act.push(a.label); }));
    Object.entries(by).forEach(([id, k]) => { if (k.make.length && k.act.length) dup.push(`功能 ${id} 同時有建立的鈕（${k.make.join('、')}）和動作的鈕（${k.act.join('、')}）：改狀態、產生別的資料的動作各自一條功能`); }); }
  (J.numbers || []).forEach(x => { if (x.feature && !(J.features || []).some(st => st.id === x.feature)) dup.push(`numbers 的 ${x.id} 的 feature 寫 ${x.feature}，沒有這個功能`); });
  // code 寫的位置要找得到
  if (J.code && ROOT) ['front', 'back', 'back_apps', 'nav', 'logo'].forEach(k => { if (J.code[k] && !fs.existsSync(path.join(ROOT, J.code[k]))) dup.push(`code.${k} 寫的 ${J.code[k]} 找不到（路徑相對專案根 ${path.basename(ROOT)}）`); });
  if (APP) Object.keys(APP.files).forEach(id => { if (!(J.pages || []).some(p => p.id === id)) dup.push(`程式 ${APP.files[id].join('、')} 寫了頁 ${id}，系統架構沒有這一頁`); });
  // 詞彙（2026-10-15 使用者定）：一件事一個詞、兩件事不共用一個詞。資料、角色、模組、頁彼此不同名；
  //   不算撞名：頁用它那種資料的名字（「銀行帳號」頁就是銀行帳號的列表）、模組用負責角色或它裡面那種資料的名字、不同資料用同一個狀態名（同一個意思）。
  //   狀態跟別種資料同名擋；跟自己那種資料同名只提醒（看板「待辦」第一欄也叫待辦，詞彙表寫清楚）
  { const own = new Map(), add = (w, o) => { if (!w) return; if (!own.has(w)) own.set(w, []); own.get(w).push(o); };
    (J.roles || []).forEach(r => add(r.name, { k: '角色', id: r.id }));
    (J.modules || []).forEach(m => add(m.name, { k: '模組', id: m.id, owner: m.owner }));
    (J.data || []).forEach(d => add(d.name, { k: '資料', id: d.id, mod: d.module }));
    (J.pages || []).forEach(p => add(p.name, { k: '頁', id: p.id, data: p.data }));
    own.forEach((xs, w) => { const ds = xs.filter(x => x.k === '資料');
      const rest = xs.filter(x => !(x.k === '頁' && ds.length === 1 && x.data === ds[0].id) && !(x.k === '模組' && (xs.some(y => y.k === '角色' && y.id === x.owner) || ds.some(d => d.mod === x.id))));
      if (rest.length > 1) dup.push(`「${w}」同時是${rest.map(x => `${x.k} ${x.id}`).join('、')}：兩件事不共用一個詞，改一個名字，舊的說法寫成別名（terms 的 aliases）`); });
    const stateWords = new Set();
    (J.data || []).forEach(d => (d.states || []).forEach(o => { stateWords.add(o.text); (own.get(o.text) || []).forEach(x => {
      if (x.k === '資料' && x.id === d.id) { if (!(J.terms || []).some(t => t && t.text === o.text && String(t.means || '').trim())) LATE_NOTES.push(`提醒：資料「${d.name}」有個狀態也叫「${o.text}」：詞彙表寫清楚這個狀態指什麼（terms 加一筆「${o.text}」的 means）`); }
      else if (!(x.k === '頁' && x.data === d.id)) dup.push(`資料 ${d.id} 的狀態「${o.text}」跟${x.k} ${x.id} 同名：兩件事不共用一個詞`); }); }));
    const T = J.terms || [], tSeen = new Set(), aSeen = new Map(), dIds = new Set((J.data || []).map(d => d.id));
    if (J.terms && !Array.isArray(J.terms)) dup.push('terms 要是陣列：[{ text, means, aliases, data, basis }]');
    T.forEach(t => { if (!t || !t.text) return dup.push('terms 有一筆沒寫 text'); if (tSeen.has(t.text)) dup.push(`詞「${t.text}」寫了兩次`); tSeen.add(t.text);
      if (!own.has(t.text) && !stateWords.has(t.text) && !String(t.means || '').trim()) dup.push(`詞「${t.text}」不是資料、狀態、角色、模組、頁的名字，要寫 means（它是什麼）`);
      if (t.data && !dIds.has(t.data)) dup.push(`詞「${t.text}」的 data 寫 ${t.data}，沒有這種資料`);
      (t.aliases || []).forEach(a => { const onlyPages = own.has(a) && own.get(a).every(x => x.k === '頁');
        if (onlyPages) LATE_NOTES.push(`提醒：頁 ${own.get(a).map(x => x.id).join('、')} 的名字「${a}」是「${t.text}」的別名：畫面上一件事一個詞，頁名改成${t.text}，或把${t.text}改叫${a}`);
        else if (own.has(a) || stateWords.has(a) || T.some(x => x && x.text === a)) dup.push(`別名「${a}」（${t.text}）本身是正式的名字：一件事一個詞，別名只放不用的說法`);
        if (aSeen.has(a)) dup.push(`別名「${a}」對到兩個詞：${aSeen.get(a)}、${t.text}`); aSeen.set(a, t.text); }); }); }
  // 權限對得上程式（見上面「權限一層」）：頁、按鈕寫了 api 才比（還沒寫 api 的系統，先不擋）
  if (ROOT && (J.pages || []).some(p => p.api)) {
    const all = (J.roles || []).map(r => r.id), rName = id => ((J.roles || []).find(r => r.id === id) || {}).name || id, nm = rs => rs.length ? rs.map(rName).join('、') : '沒有人';
    const dRoles = id => { const d = (J.data || []).find(x => x.id === id); return (d && d.roles) || all; };
    const pRoles = p => p.roles || dRoles(p.data), aRoles = (a, p) => a.roles || pRoles(p), norm = rs => [...new Set(rs)].filter(r => r !== 'admin').sort(), same = (a, b) => a.join() === b.join();
    const want = {}, who = {}, add = (fn, rs, by) => { want[fn] = want[fn] || new Set(); rs.forEach(r => want[fn].add(r)); (who[fn] = who[fn] || []).push(by); };
    (J.pages || []).forEach(p => { (p.api || []).forEach(fn => add(fn, pRoles(p), `頁〈${p.name}〉`)); (p.actions || []).forEach(a => { if (typeof a === 'object') (a.api || []).forEach(fn => add(fn, aRoles(a, p), `〈${p.name}〉的「${a.label}」`)); }); });
    Object.entries(want).forEach(([fn, set]) => { const eps = ENDPOINTS[fn]; if (!eps) return;
      if (eps.length > 1) return dup.push(`後端有 ${eps.length} 支端點都叫 ${fn}（${eps.map(e => shortCode(e.f)).join('、')}）：改成不同的名字，api 才對得到`);
      const e = eps[0], need = norm([...set]), at = `${shortCode(e.f)} 第 ${e.line} 行的 ${fn}`;
      if (e.public) return dup.push(`權限對不上：${at} 不用登入就能打，系統架構的${who[fn].join('、')}只給 ${nm(need)}`);
      const have = norm(e.roles || all); PERM_ROWS.push({ k: '後端', at, have, need, by: who[fn] }); if (!same(have, need)) dup.push(`權限對不上：${at} 讓 ${nm(have)} 打；系統架構的${who[fn].join('、')}寫 ${nm(need)}。照系統架構改程式；要改的是權限，先改系統架構`); });
    // 前端：一頁的路由（同一個檔有好幾個網址就合起來）、側欄那一項，跟頁的 roles 一樣。對話框跟著打開它的頁，不另外比
    if (APP && FRONT_PERMS) { const skip = f => CODE.skip.some(s => f === CODE.front + '/' + s), pagesIn = f => (J.pages || []).filter(p => p.kind !== 'widget' && (APP.files[p.id] || []).includes(f));
      const byFile = {}; FRONT_PERMS.routes.forEach(r => { if (!skip(r.file)) (byFile[r.file] = byFile[r.file] || []).push(r); });
      Object.entries(byFile).forEach(([f, rs]) => { const have = rs.some(r => !r.roles) ? norm(all) : norm(rs.flatMap(r => r.roles));
        pagesIn(f).forEach(p => { const need = norm(pRoles(p)); PERM_ROWS.push({ k: '路由', at: rs.map(r => r.path).join('、'), have, need, by: [`頁〈${p.name}〉`] }); if (!same(have, need)) dup.push(`權限對不上：前端路由 ${rs.map(r => r.path).join('、')} 讓 ${nm(have)} 進〈${p.name}〉；系統架構寫 ${nm(need)}（${shortCode(f)}）`); }); });
      FRONT_PERMS.nav.forEach(n => { const r = FRONT_PERMS.routes.find(x => x.path === n.to); if (!r || skip(r.file)) return; const have = norm(n.roles || all);
        pagesIn(r.file).forEach(p => { const need = norm(pRoles(p)); PERM_ROWS.push({ k: '側欄', at: n.to, have, need, by: [`頁〈${p.name}〉`] }); if (!same(have, need)) dup.push(`權限對不上：側欄的 ${n.to} 給 ${nm(have)} 看〈${p.name}〉；系統架構寫 ${nm(need)}（${path.posix.basename(CODE.nav)}）`); }); }); } }
  if (dup.length) { console.error('資料檔有問題，不出頁：\n  ' + dup.join('\n  ')); process.exit(1); }
})();
// --perms：權限的對照表（給 AI 讀：誰能打哪支端點、進哪一頁、看到側欄哪一項，程式和系統架構各寫什麼）
if (OPT.perms) { const rn = id => ((J.roles || []).find(r => r.id === id) || {}).name || id, nm = rs => rs.map(rn).join('、') || '沒有人';
  console.log('# 權限對照（管理員什麼都能做，不列）'); ['後端', '路由', '側欄'].forEach(k => { const rs = PERM_ROWS.filter(r => r.k === k); if (!rs.length) return; console.log(`\n## ${k}`); rs.forEach(r => console.log(`- ${r.at}：${nm(r.have)}${r.have.join() === r.need.join() ? '' : `（系統架構寫 ${nm(r.need)}）`}｜${r.by.join('、')}`)); });
  const un = Object.values(ENDPOINTS).flat().filter(e => !PERM_ROWS.some(r => r.k === '後端' && r.at.endsWith(' ' + e.fn)) && e.region); if (un.length) { console.log('\n## 沒對到頁或按鈕的端點'); un.forEach(e => console.log(`- ${shortCode(e.f)} 第 ${e.line} 行 ${e.fn}（${e.method} ${e.path}）`)); }
  process.exit(0); }

// ── 小工具 ──────────────────────────────────────────────
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const cell = v => typeof v === 'object' && v !== null ? v : { text: v, mark: 'src' };
const tagHtml = (c, cls) => c.reason ? `<span class="tag">${esc(c.reason)}</span>` : '';
const li = (c, extra = '') => { c = cell(c); return `<li class="${c.mark || 'src'}${extra}">${esc(c.text)}${tagHtml(c)}</li>`; };
const cjkW = (s, px) => { let w = 0; for (const ch of String(s)) w += /[⺀-﫿＀-￯]/.test(ch) ? px : px * 0.58; return w; };
const byId = (arr, id) => arr.find(x => x.id === id);

const LANE = { system: { name: '系統', c: '#059669', bg: '#ecfdf5' } };
const roleColor = i => ['#2563eb', '#c2410c', '#7c3aed', '#0d9488', '#db2777', '#b45309', '#4f46e5', '#65a30d', '#475569'][i % 9];
const roleBg = i => ['#eff6ff', '#fff7ed', '#f5f3ff', '#f0fdfa', '#fdf2f8', '#fffbeb', '#eef2ff', '#f7fee7', '#f8fafc'][i % 9];
J.roles.forEach((r, i) => { LANE[r.id] = { name: r.name, c: roleColor(i), bg: roleBg(i) }; });

const KIND = { list: '列表頁', detail: '詳細頁', widget: '對話框', report: '報表頁' };
const pageById = id => byId(J.pages, id);
const dataById = id => byId(J.data, id);
const pagesOfData = d => J.pages.filter(p => p.data === d.id);
const dataRoles = d => d.roles || J.roles.map(r => r.id);
const prinOfData = d => J.principles.filter(p => p.data === d.id);
const parentOf = d => { const r = (d.refs || []).find(r => r.part); return r ? dataById(r.to) : null; };
const CLS_ORD = { main: 0, pick: 1, made: 2, part: 3 };
// 模組：資料照模組排，功能、頁面、權限跟著資料的順序，所以都照模組連在一起
const MODS = J.modules || [];
const modOf = d => { if (!d) return null; if (d.module) return byId(MODS, d.module); const p = (d.refs || []).find(r => r.part); return p ? modOf(dataById(p.to)) : null; };
const modIdx = d => { const m = modOf(d); return m ? MODS.indexOf(m) : -1; };
const ownerName = m => m.owner ? (m.owner === 'pm' ? '產品經理' : roleName(m.owner)) : '';
// 模組分段的那一列：模組名、負責人
const modRow = (m, n) => `<tr class="mh mod"><td colspan="${n}">${esc(m.name)}${m.owner ? `<small>負責：${esc(ownerName(m))}</small>` : ''}</td></tr>`;
const MAIN = J.data.filter(d => !parentOf(d)).sort((a, b) => (modIdx(a) - modIdx(b)) || (CLS_ORD[DCLASS[a.id]] - CLS_ORD[DCLASS[b.id]]));          // 主要資料：側欄一種一項；從屬的（報價單品項）收在母資料底下
const DATA_ORDER = MAIN.flatMap(d => [d, ...J.data.filter(x => parentOf(x) === d)]);
const PAGES = J.pages.filter(p => p.kind !== 'widget');
// 交接：一個模組的頁上的按鈕，改到（turns）或產生（makes）別的模組的資料。模組圖上的線就是它們
const HANDOFFS = MODS.length ? J.pages.flatMap(p => (p.actions || []).filter(a => typeof a === 'object').flatMap(a => { const from = modOf(dataById(p.data));
  return [...new Set([...(a.turns || []).map(t => t.data || p.data), ...(a.makes || [])])].map(x => ({ a, p, from, data: dataById(x), to: modOf(dataById(x)) })).filter(h => h.from && h.to && h.from !== h.to); })) : [];
// 狀態怎麼轉：從頁面按鈕的 turns 和資料的 auto 推導出來，不另外寫一份流程
const transOf = d => { const rows = [];
  J.pages.forEach(p => (p.actions || []).forEach(a => { if (typeof a !== 'object') return; (a.turns || []).forEach(t => { if ((t.data || p.data) !== d.id) return; rows.push({ label: a.label, page: p, act: a, roles: a.roles || null, from: t.from || null, to: t.to || null, lock: t.lock || null }); }); }));
  (d.auto || []).forEach(a => rows.push({ label: a.label, page: null, roles: ['system'], when: a.when, from: a.from || null, to: a.to || null, lock: a.lock || null }));
  const ord = id => { const i = (d.states || []).findIndex(o => o.id === id); return i < 0 ? -1 : i; };
  return rows.sort((a, b) => (ord(a.from) - ord(b.from)) || (ord(a.to) - ord(b.to))); };
let MK = 0;

const sub = (m, k) => `<h3 id="${k}-${m.id}">${esc(m.name)}</h3>`;
const tdc = c => { c = cell(c); return `<td class="${c.mark || 'src'}">${esc(c.text)}${c.reason ? `<span class="tag">${esc(c.reason)}</span>` : ''}</td>`; };

// ── 資料：一列一種資料；欄位、關係、狀態怎麼轉、頁、功能、原則都在對話框裡 ──
const optText = o => typeof o === 'object' ? o.text : o;
const typeCell = c => c.type ? esc(c.type) : '<span class="none">—</span>';
const isNum = c => c.type === '數字' || c.type === '金額';
const rangeCell = c => { if (!isNum(c) || c.calc) return ''; const bits = [];
  if (c.min != null && c.max != null) bits.push(`${c.min}～${c.max}`); else if (c.min != null) bits.push(`最小 ${c.min}`); else if (c.max != null) bits.push(`最大 ${c.max}`);
  if (c.decimals != null) bits.push(+c.decimals === 0 ? '整數' : `小數 ${c.decimals} 位`);
  return esc(bits.join('、')); };
const noteCell = c => [c.calc ? (typeof c.calc === 'string' ? `系統算出：${c.calc}` : '系統算出') : ''].filter(Boolean).map(esc).join('<br>');
const optsCell = c => c.options ? c.options.map(optText).map(esc).join('、') : c.ref ? `引用 <a class="lnk" href="#/data/${esc(c.ref)}">${esc((dataById(c.ref) || {}).name || c.ref)}</a>` : '';
const fieldTable = d => `<table class="dtbl"><colgroup><col class="c-st"><col class="c-fld"><col class="c-typ"><col class="c-ck"><col class="c-ck"><col class="c-rng"><col><col class="c-code2"></colgroup><thead><tr><th>狀態</th><th>欄位</th><th>型別</th><th>必填</th><th>唯一</th><th>範圍</th><th>選項、引用、備註</th><th>程式名</th></tr></thead><tbody>${d.fields.map(f => { const c = cell(f); return `<tr><td>${objChip(c, d.feature, c.id ? `${d.id}.${c.id}` : '')}</td><td>${esc(c.text)}${c.state && !/狀態/.test(c.text) ? '<span class="chip">狀態</span>' : ''}</td><td>${typeCell(c)}</td><td class="c">${c.required ? '✓' : ''}</td><td class="c">${c.unique ? '✓' : ''}</td><td>${rangeCell(c)}</td><td>${[optsCell(c), noteCell(c)].filter(Boolean).join('<br>')}</td><td class="code">${c.id ? esc(c.id) : ''}</td></tr>`; }).join('')}</tbody></table>`;
const transTable = d => { const rows = transOf(d); if (!rows.length) return '';
  const stName = id => { const o = (d.states || []).find(o => o.id === id); return o ? o.text : id || ''; };
  return `<table class="dtbl"><colgroup><col class="c-st"><col class="c-stn"><col class="c-stn"><col><col class="c-pg2"><col class="c-who"><col></colgroup><thead><tr><th>狀態</th><th>從</th><th>到</th><th>按什麼</th><th>在哪一頁</th><th>誰</th><th>進了之後</th></tr></thead><tbody>${rows.map(r => `<tr><td>${r.act && r.act.id ? objChip(r.act, r.act.feature, r.act.id) : ''}</td><td>${r.from ? esc(stName(r.from)) : '<span class="none">（新的）</span>'}</td><td><b>${esc(stName(r.to))}</b></td><td>${esc(r.label)}${r.when ? `<small class="dim2">${esc(r.when)}</small>` : ''}</td><td>${r.page ? `<a class="lnk" href="#/page/${esc(r.page.id)}">${esc(r.page.name)}</a>` : '<span class="none">系統自己做</span>'}</td><td>${(r.roles || (r.page ? dataRoles(dataById(r.page.data)) : [])).map(roleName).map(esc).join('、')}</td><td>${r.lock ? esc(r.lock) : ''}</td></tr>`).join('')}</tbody></table>`; };
const refsOf = d => (d.refs || []).filter(r => dataById(r.to) && r.to !== d.id);
const refdBy = d => J.data.flatMap(x => (x.refs || []).filter(r => r.to === d.id && x.id !== d.id).map(r => ({ x, r })));
const dataFeatures = d => ST.filter(st => featureData(st) === d);
const markWord = x => x.mark === 'ai' ? 'AI 推論的' : x.mark === 'dec' ? '人決定的' : '';
// AI 加的資料、欄位、頁不各自推論：它跟著那個功能，標 AI 推論的；人決定了才變人決定的。原型上有的（src）不標
// 東西身上的標記：帳本有它那一列就用那一列的狀態，點了跳到帳本那一列
const objChip = (x, feature, code) => { if (!x || !x.mark || x.mark === 'src') return ''; const r = code ? INF.find(i => i.code === code) : null; let k; if (r) k = r.state; else if (x.mark === 'dec') k = 'ok'; else k = 'ask'; const chip = `<span class="qst st-${k}">${STATE[k]}</span>`; return code ? `<a class="lnk" href="#/infer/${esc(code)}">${chip}</a>` : chip; };
// 回答鈕：鈕上的字、寫給 AI 的話、要不要寫一句
const aboutRule = (d, k) => J.principles.find(p => p.about === k && p.data === d.id);
const aboutChip = (d, k) => { const p = aboutRule(d, k); return p ? `<a class="lnk" href="#/infer/${esc(p.id)}">${ruleChip(p.id)}</a>` : ''; };
const dataDialog = d => { const pg = pagesOfData(d), par = parentOf(d), kids = J.data.filter(x => parentOf(x) === d), rs = prinOfData(d), ss = ST.filter(st => touchesData(st, d)), outs = refsOf(d), ins = refdBy(d), first = pg.find(p => p.kind !== 'widget');
  return `<template id="dlg-${esc(d.id)}" data-head="資料：${esc(d.name)}（${esc(d.id)}）">
<h2 class="ds">${esc(d.name)}</h2>
<dl class="dmeta">${isMarked(d) ? `<dt>狀態</dt><dd>${objChip(d, '', d.id)}</dd>` : ''}${par ? `<dt>從屬於</dt><dd><a class="lnk" href="#/data/${esc(par.id)}">${esc(par.name)}</a></dd>` : ''}<dt>誰用</dt><dd>${dataRoles(d).map(roleName).map(esc).join('、')}</dd>${d.mark && d.mark !== 'src' && d.tag ? `<dt>為什麼有它</dt><dd>${esc(whyOf(d))}</dd>` : ''}${kids.length ? `<dt>含</dt><dd>${kids.map(k => `<a class="lnk" href="#/data/${esc(k.id)}">${esc(k.name)}</a>`).join('、')}</dd>` : ''}</dl>
${dSec('欄位', fieldTable(d))}
${(d.states || []).length ? dSec('狀態怎麼轉', transTable(d) || `<p class="dim">${d.states.map(o => esc(o.text)).join(' → ')}；還沒有按鈕讓它轉</p>`) : ''}
${outs.length || ins.length ? dSec('關係', `<ul class="dlist">${outs.map(r => `<li>${r.part ? '從屬於' : '引用'} <a class="lnk" href="#/data/${esc(r.to)}">${esc(dataById(r.to).name)}</a>：${esc(r.text || '')}</li>`).join('')}${ins.map(({ x, r }) => `<li><a class="lnk" href="#/data/${esc(x.id)}">${esc(x.name)}</a> ${r.part ? '從屬於它' : '引用它'}：${esc(r.text || '')}</li>`).join('')}</ul>`) : ''}
${pg.length ? dSec('頁面', `<ul class="dlist">${pg.map(p => `<li><a class="lnk" href="#/page/${esc(p.id)}">${esc(p.name)}</a><span class="dim2">${KIND[p.kind]}${p.kind === 'widget' && (p.used_by || []).length ? `，${p.used_by.map(u => esc((pageById(u) || {}).name || u)).join('、')}用` : ''}</span></li>`).join('')}</ul>`) : ''}
${ss.length ? dSec('功能', `<ul class="dlist">${ss.map(st => `<li><a class="lnk" href="#/infer/${esc(st.id)}">${esc(featureShort(st))}</a><span class="dim2">${esc(featureText(st))}</span></li>`).join('')}</ul>`) : ''}
${['業務邏輯', '權限', '工程做法'].map(k => { const ks = rs.filter(p => ruleKind(p) === k); return ks.length ? dSec(k, `<ul class="dlist">${ks.map(p => `<li>${ruleChip(p.id)}<a class="lnk" href="#/infer/${esc(p.id)}">${esc(p.text)}</a>${guardOf(p) ? `<small class="dim2">${esc(guardOf(p))}</small>` : ''}</li>`).join('')}</ul>`) : ''; }).join('\n')}
<div class="dft"><code>${esc(d.id)}</code></div>
</template>`; };
// ── 頁面：系統架構的每一頁對到真的系統和程式。網址從 router 讀、程式從檔頭的頁 id 註解找；對話框連到打開它的那一頁 ──
const widgetsOf = p => J.pages.filter(w => w.kind === 'widget' && (w.used_by || []).includes(p.id));
const actsOf = p => (p.actions || []).map(a => typeof a === 'object' ? a : { label: a });
const pageFeatures = p => ST.filter(st => (st.pages || []).includes(p.id));
const pageFiles = p => APP ? (APP.files[p.id] || []) : [];
const pagePath = (p, seen = new Set()) => { if (!APP || seen.has(p.id)) return null; seen.add(p.id); for (const f of pageFiles(p)) if (APP.routes[f]) return APP.routes[f]; for (const u of (p.used_by || [])) { const q = pageById(u), r = q && pagePath(q, seen); if (r) return r; } return null; };
const openLink = (p, label) => { const r = pagePath(p); return r && pageStage(p) !== 'todo' ? `<a class="lnk" href="${esc(APP_URL + r)}" target="_blank" rel="noopener">${esc(label || r)}</a>` : ''; };
const shortFile = f => inFront(f) ? frontRel(f) : f;
const stageCell = p => { const k = pageStage(p); return `<span class="pst ps-${k}">${STAGE[k]}</span>`; };
const pageRow = p => { const host = p.kind === 'widget' && (p.used_by || []).length ? pageById(p.used_by[0]) : null, fs2 = pageFiles(p);
  return `<tr class="orow" id="page-${esc(p.id)}" data-code="${esc(p.id)}"><td class="nowrap">${objChip(p, '', p.id)}</td><td class="key">${esc(p.name)}</td><td class="nowrap">${stageCell(p)}</td><td class="nowrap">${openLink(p) ? `${openLink(p)}${host ? `（${esc(host.name)}）` : ''}` : '<span class="none">—</span>'}</td><td>${fs2.length ? fs2.map(f => `<code>${esc(shortFile(f))}</code>`).join('<br>') : '<span class="none">—</span>'}</td></tr>`; };
const pageDialog = p => { const d = dataById(p.data), acts = actsOf(p), ws = widgetsOf(p), ss = pageFeatures(p), roles = p.roles || dataRoles(d);
  const stName = (did, id) => { const x = dataById(did); const o = x && (x.states || []).find(o => o.id === id); return o ? o.text : id; };
  return `<template id="dlg-${esc(p.id)}" data-head="頁面：${esc(p.name)}（${esc(p.id)}）">
<h2 class="ds">${esc(p.name)}</h2>
<dl class="dmeta"><dt>做到哪</dt><dd>${STAGE[pageStage(p)]}</dd>${isMarked(p) ? `<dt>狀態</dt><dd>${objChip(p, '', p.id)}</dd>` : ''}<dt>資料</dt><dd><a class="lnk" href="#/data/${esc(d.id)}">${esc(d.name)}</a></dd><dt>誰看得到</dt><dd>${roles.map(roleName).map(esc).join('、')}${Object.keys(p.scope || {}).length ? `<small class="dim2">${Object.entries(p.scope).map(([r, sc]) => `${esc(roleName(r))}${esc(sc)}`).join('；')}</small>` : ''}</dd>${p.kind === 'widget' && (p.used_by || []).length ? `<dt>用在</dt><dd>${p.used_by.map(u => `<a class="lnk" href="#/page/${esc(u)}">${esc((pageById(u) || {}).name || u)}</a>`).join('、')}</dd>` : ''}${p.mark && p.mark !== 'src' && p.tag ? `<dt>為什麼有它</dt><dd>${esc(whyOf(p))}</dd>` : ''}</dl>
${acts.length ? dSec('按鈕', `<table class="dtbl"><colgroup><col class="c-st"><col><col class="c-who"><col class="c-pg2"><col><col></colgroup><thead><tr><th>狀態</th><th>按什麼</th><th>誰能按</th><th>開什麼</th><th>狀態變成</th><th>進了之後</th></tr></thead><tbody>${acts.map(a => `<tr><td>${a.id && (a.turns || []).length ? objChip(a, a.feature, a.id) : ''}</td><td>${esc(a.label)}</td><td>${(a.roles || roles).map(roleName).map(esc).join('、')}</td><td>${a.opens ? `<a class="lnk" href="#/page/${esc(a.opens)}">${esc((pageById(a.opens) || {}).name || a.opens)}</a>` : ''}</td><td>${(a.turns || []).map(t => `${t.data && t.data !== p.data ? esc(dataById(t.data).name) + '：' : ''}${t.from ? esc(stName(t.data || p.data, t.from)) + ' → ' : ''}<b>${esc(stName(t.data || p.data, t.to))}</b>`).join('<br>')}</td><td>${(a.turns || []).map(t => t.lock ? esc(t.lock) : '').filter(Boolean).join('<br>')}</td></tr>`).join('')}</tbody></table>`) : ''}
${ws.length ? dSec('對話框', `<ul class="dlist">${ws.map(w => `<li><a class="lnk" href="#/page/${esc(w.id)}">${esc(w.name)}</a><small class="dim2">${STAGE[pageStage(w)]}</small></li>`).join('')}</ul>`) : ''}
${ss.length ? dSec('功能', `<ul class="dlist">${ss.map(st => `<li><a class="lnk" href="#/infer/${esc(st.id)}">${esc(featureShort(st))}</a><span class="dim2">${esc(featureText(st))}</span></li>`).join('')}</ul>`) : ''}
<div class="dft"><code>${esc(p.id)}</code>${pageFiles(p).map(f => `<code>${esc(shortFile(f))}</code>`).join('')}${openLink(p, '打開')}</div>
</template>`; };
// ── 模組頁：系統的目的＋有哪幾個模組、誰用、各管哪些資料和頁（全是從別的地方帶來的，不另寫）──
// 誰驗的：AI 驗的＝原則在程式裡有同名測試（rule_x → test_rule_x）；你驗的＝人實際走過那個功能（功能的 checked，寫日期）
const guardOf = p => TEST_NAMES && TEST_NAMES.has(`test_${p.id}`) ? `test_${p.id}` : null;
// 頁、按鈕寫了 api 的系統，才檢查接到後端（見「權限一層」）
const API_ON = (J.pages || []).some(p => p.api);
const API_USED = new Set((J.pages || []).flatMap(p => [...(p.api || []), ...(p.actions || []).flatMap(a => typeof a === 'object' ? a.api || [] : [])]));
// 畫面上有沒有這顆按鈕：頁的檔、它 import 的自己的元件（不含共用的元件庫）裡找得到按鈕的名字
const labelOnScreen = (p, label) => { const seen = new Set(), todo = [...pageFiles(p)]; while (todo.length) { const f = todo.shift(); if (seen.has(f) || NOWS.files[f] === undefined) continue; seen.add(f); if (String(NOWS.files[f]).includes(label)) return true;
  importsOf(f, NOWS.files[f], NOWS.files).forEach(c => { if (!isSharedFE(c)) todo.push(c); }); } return false; };
// 一頁做到哪，從程式算（2026-10-15 使用者定，拿掉手標的 built）：
//   尚無頁面＝前端找不到開頭寫了「系統架構・頁面 <id>」的檔；只有頁面＝有檔，但它和它引入的自己的檔都沒用到前端的 api 檔（code.api），資料是寫死的；接好後端＝有用到
//   （對話框、分頁元件：打開它的頁有用到也算，見 linked）
//   只看有沒有接，不看接得對不對：對不對是驗收的事
const isApiFile = f => inFront(f) && listHas(CODE.api, frontRel(f));
const usesApi = (() => { const memo = {}, F = NOWS.files;
  const go = (f, seen) => { if (memo[f] !== undefined) return memo[f]; if (seen.has(f)) return false; seen.add(f);
    const outs = importsOf(f, F[f] || '', F); return (memo[f] = outs.some(isApiFile) || outs.some(c => inFront(c) && !isSharedFE(c) && go(c, seen))); };
  return f => go(f, new Set()); })();
// 對話框、分頁元件常常自己不叫後端：資料從打開它的頁傳進來、存也是那一頁存。所以往上找引入它的檔，到有網址的頁為止，有一個用到 api 就算接好
const IMPORTERS = (() => { const m = {}, F = NOWS.files; Object.keys(F).filter(f => inFront(f) && !isSharedFE(f) && !isApiFile(f)).forEach(f => importsOf(f, F[f], F).forEach(c => { (m[c] = m[c] || []).push(f); })); return m; })();
const ROUTED = new Set(APP ? Object.keys(APP.routes) : []);
const linked = (f, seen = new Set()) => { if (seen.has(f)) return false; seen.add(f); if (usesApi(f)) return true; if (ROUTED.has(f)) return false; return (IMPORTERS[f] || []).some(g => linked(g, seen)); };
const pageStage = p => { if (p._stage) return p._stage; const fs_ = APP ? (APP.files[p.id] || []) : []; return (p._stage = !fs_.length ? 'todo' : fs_.some(f => linked(f)) ? 'done' : 'ui'); };
const STAGE = { todo: '尚無頁面', ui: '只有頁面', btn: '按鈕還沒做', done: '接好後端', noback: '尚無後端' };
const pageBuilt = p => pageStage(p) === 'done';
// 一種資料做出來了沒：它的列表頁、詳細頁都接好後端了（互動元件可以晚點做）
const dataBuilt = d => (() => { const ps = (J.pages || []).filter(p => p.data === d.id && p.kind !== 'widget'); return ps.length > 0 && ps.every(pageBuilt); })();
// 兩個標籤沒寫的，當成「沒把握」「重」：寧可排到前面讓人看到
// 有沒有人的話可依據看 basis，不靠 AI 自己標；它只決定 AI 要不要先問，不是狀態
const hasBasis = x => Array.isArray(x.basis) ? x.basis.length > 0 : !!String(x.basis || '').trim();
const isUnsure = x => !hasBasis(x), isHeavy = x => x.weight !== '輕', isDeferTag = x => !!x.defer;
// ── 功能（feature）：人的主要抽象層。一句話：誰、做什麼、為了什麼。AI 把它落成資料、頁面、規則 ──
const HAS_ST = J.features.length > 0;
const roleName = id => id === 'system' ? '系統' : ((byId(J.roles, id) || {}).name || id);
// 誰定的、去問誰：角色 id，或 pm＝產品經理（不是系統的使用者，不在 roles 裡）
const whoName = w => w === 'pm' ? '產品經理' : roleName(w);
// 拍板的人（roles 標 decides）：權限、數值、業務邏輯最後由他定
const DECIDER = J.roles.filter(r => r.decides);
const featureText = st => roleName(st.role) + st.text;
const featureShort = st => st.name ? `${st.n}　${featureData(st).name}：${st.name}` : `功能 ${st.n}`;   // 帶資料名：報價單、客戶、商品都有「新增、修改、刪除」，不帶分不出來（2026-10-22 使用者）
const featurePages = st => (st.pages || []).map(pageById).filter(Boolean);
// 後端有哪幾條功能的區段（# 系統架構・功能 <id>）
const BACK_FEATS = new Set(Object.entries(NOWS.files).filter(([f]) => f.startsWith(CODE.back + '/')).flatMap(([, t]) => regionsOf(t).regions.filter(r => r.kind === '功能').flatMap(r => r.ids)));
// 功能做到哪（2026-10-15 使用者定）：不是每條功能都有頁
//   有人按的功能看它的頁，取最差的那一頁：有一頁尚無頁面就是尚無頁面，否則有一頁只有頁面就是只有頁面。只用到互動元件的（例：側邊的 AI 助理面板）看那個元件
//   系統自己做的功能（role 是 system，或沒有頁）沒有人按，程式只會在後端：後端找不到它的區段就是尚無後端；它的頁只是看結果的地方，照樣要接好
const isSysFeature = st => st.role === 'system' || !featurePages(st).length;
const featureStage = st => { const all = featurePages(st), main = all.filter(p => p.kind !== 'widget'), ps = main.length ? main : all, ks = ps.map(pageStage);
  if (isSysFeature(st) && !BACK_FEATS.has(st.id)) return 'noback';
  const k = ks.includes('todo') ? 'todo' : ks.includes('ui') ? 'ui' : 'done';
  return k === 'done' && featureBtnGaps(st).length ? 'btn' : k; };
// 頁接好後端不等於功能做好：這條功能自己的按鈕要在畫面上、它打的端點要在，不然是「按鈕還沒做」（2026-10-21 走一遍：報價單詳細一接好，成交、沒成交全變待驗收）
const featureBtnGaps = st => { if (!API_ON) return []; const out = []; featurePages(st).forEach(p => (p.actions || []).forEach(a => { if (typeof a !== 'object' || a.feature !== st.id) return;
  if ((a.api || []).some(fn => !ENDPOINTS[fn])) out.push(`按鈕「${a.label}」（${p.name}）打的端點還沒有`); else if (APP && !labelOnScreen(p, a.label)) out.push(`畫面上還沒有按鈕「${a.label}」（${p.name}）`); })); return out; };
const featureBuilt = st => featureStage(st) === 'done';
// 卡在哪：滑過去看
const stuckPages = st => [...(isSysFeature(st) && !BACK_FEATS.has(st.id) ? ['後端找不到「系統架構・功能 ' + st.id + '」的區段'] : []), ...featurePages(st).filter(p => pageStage(p) !== 'done').map(p => `${p.name}：${STAGE[pageStage(p)]}`), ...(featureStage(st) === 'btn' ? featureBtnGaps(st) : [])].join('、');
// 功能的狀態 chip：全站只有兩種，AI 推論的、人決定的（在推論管理的模型算好後才用得到）
const ruleChip = id => { const r = INF.find(x => x.code === id); return r ? `<span class="qst st-${r.state}">${STATE[r.state]}</span>` : ''; };
const fnState = st => INF.some(r => r.st === st && r.ans && r.state === 'ask') ? 'ask' : 'ok';
// 功能沒有自己的狀態：它旁邊只寫 AI 要問你幾件（底下的項目各自有狀態）
// 要問你的＝AI 推論的業務邏輯裡，沒有你的話可依據的（unsure）；工程決定、數值另外算
const askQ = r => r.ans && r.state === 'ask' && r.unsure && !r.eng && !r.num;
const featureRules = st => J.principles.filter(p => p.feature === st.id);
const featureOf = x => x && x.feature ? byId(J.features, x.feature) : null;
// 顯示的順序：先照模組、資料照輕重；同一種資料裡完全照 json 的順序（就是人確認功能清單的順序，投影片、對話都用同一組編號），不照角色、也不分建立和動作（2026-10-21 使用者定：網頁照投影片；系統自己做的功能沒有按鈕，分建立和動作會把它排錯）；編號照這個順序，給人指著講用
const roleIdx = id => { const i = J.roles.findIndex(r => r.id === id); return i < 0 ? 999 : i; };
// 功能屬於哪種資料：自己寫了 data 就照寫的；沒寫就看它用到的第一個列表頁或詳細頁管哪種資料
const featureData = st => dataById(st.data) || (() => { const ps = featurePages(st), p = ps.find(x => x.kind !== 'widget') || ps[0]; return (p && dataById(p.data)) || J.data[0]; })();
// 功能的順序（也是編號）：照系統總覽，資料照輕重排；同一種資料裡照 json 寫的順序。isActFeature 只拿來分種類（建立 vs 動作），不排序
// 有建立鈕的（turns 沒有 from）就是建立那條，它順便轉的狀態不算
const isActFeature = st => !bizActs().some(({ a }) => a.feature === st.id && (a.turns || []).some(t => !t.from)) && bizActs().some(({ a }) => a.feature === st.id && ((a.turns || []).some(t => t.from && t.from !== t.to) || (a.makes || []).length));
const ST = J.features.map((st, i) => ({ st, i })).sort((a, b) => (DATA_ORDER.indexOf(featureData(a.st)) - DATA_ORDER.indexOf(featureData(b.st))) || (a.i - b.i)).map(x => x.st);
ST.forEach((st, i) => { st.n = i + 1; });
// ── 驗收：一條功能只有驗收、待驗收；人決定這一版先不給人用的，寫先不上（hold）──
//   已驗收＝驗收紀錄裡有它，而且它用到的東西跟驗收那時一樣；驗收之後有改，就變回待驗收（驗收頁籤寫改了什麼）。
//   頁還沒接好後端的功能（尚無頁面、只有頁面）不算待驗收、不能記成已驗收，要上線就標先不上；功能顯示它卡在哪一種
const CASES = J.cases || [];
// 案例編號（使用者 2026-10-13 定）：每則案例 t1、t2…；預期結果一改就加一，人看得出案例換了一版
const revOf = c => c.rev || 1, tOf = c => 't' + revOf(c);
const casesOf = st => CASES.filter(c => c.feature === st.id);
const today = () => new Date().toLocaleDateString('sv-SE');
const CHK = { ok: '已驗收', no: '待驗收', hold: '先不上', ui: STAGE.ui, btn: STAGE.btn, todo: STAGE.todo, noback: STAGE.noback };
// 案例改了也算：人上次走的是舊劇本。多了一則、或預期結果改了，就要再走
const caseDiff = (st, rec) => !rec || !rec.cases ? [] : [...casesOf(st).flatMap(c => { const old = rec.cases[c.id], now = caseSig(c); const tr = `（t${(rec.revs || {})[c.id] || 1} → ${tOf(c)}）`; if (!old) return [{ c, s: `多了驗收案例〈${c.title}〉` }];
  if (rec.head && rec.head[c.id] !== undefined && rec.head[c.id] !== caseHead(c)) return [{ c, s: `驗收案例〈${c.title}〉的先準備或去哪一頁改了` }];
  if (!Array.isArray(old) || old.length !== now.length) return [{ c, s: `驗收案例〈${c.title}〉${Array.isArray(old) && now.length < old.length ? '少了' : '多了'}一步${tr}` }];
  const full = rec.full && rec.full[c.id], nowF = caseFull(c);
  return now.map((sig, i) => sig !== old[i] ? { c, i, s: `驗收案例〈${c.title}〉第 ${i + 1} 步的應該看到改了${tr}` } : full && full[i] !== nowF[i] ? { c, i, s: `驗收案例〈${c.title}〉第 ${i + 1} 步的做什麼或驗什麼改了` } : null).filter(Boolean); }),
  ...Object.keys(rec.cases).filter(id => !casesOf(st).some(c => c.id === id)).map(id => ({ c: null, s: `少了驗收案例 ${id}` }))];
const chkOf = st => { if (st._chk) return st._chk; const rec = REC[st.id], built = featureBuilt(st), since = rec ? [...diffParts(rec.parts, NOWP.S[st.id]), ...caseDiff(st, rec).map(x => x.s)] : [];
  const k = built && rec && !since.length ? 'ok' : 'no';
  return (st._chk = { k, show: st.hold ? 'hold' : built ? k : featureStage(st), built, date: rec ? rec.date : null, since: k === 'no' ? since : [] }); };
// 上線之後改了什麼：跟上一版 tag 那時候比；還沒上線過，全部都是新功能
const sinceLive = st => !BASEP ? ['新功能'] : diffParts(BASEP.S[st.id], NOWP.S[st.id]);
// 案例的預期結果是人決定過的事：要改它，系統架構裡它驗的那幾條（功能、規則、按鈕）一定要先有改動。
//   不然就是把壞掉的東西改案例改到「過了」。--pass 時記下每則案例的預期結果，下次 --pass 拿來比
const seeSig = s => hsh(String(s || '').replace(/[\s，,。.、；;：:（）()「」〈〉]/g, ''));
const caseSig = c => (c.steps || []).map(s => seeSig(s.see));
// 整則案例的指紋（2026-10-21：只比應該看到，換掉做什麼、先準備、驗什麼都看不出來）
const caseHead = c => hsh(seeSig(c.given) + '|' + (c.page || ''));
const caseFull = c => (c.steps || []).map(s => hsh(seeSig(s.do) + '|' + seeSig(s.see) + '|' + (s.verifies || []).slice().sort().join(',')));
// 每一項（規則、按鈕、欄位；沒寫驗什麼的步驟算這條功能本身）由哪幾步的應該看到在驗：跟位置、案例 id 無關。--pass 記下來，下次比
const targetsOf = st => { const t = {}; casesOf(st).forEach(c => (c.steps || []).forEach(s => ((s.verifies || []).length ? s.verifies : [st.id]).forEach(id => { (t[id] = t[id] || []).push(seeSig(s.see)); }))); Object.values(t).forEach(a => a.sort()); return t; };
const MAP_PART = /^(功能|頁|資料|欄位|規則|數值)(:|$)/;
const mapChanged = (old, now, st, id) => { const keys = id === st.id ? Object.keys({ ...old, ...now }).filter(k => MAP_PART.test(k)) : byId(J.principles, id) ? ['規則:' + id] : /^\w+\.\w+$/.test(id) ? ['欄位:' + id]
    : (() => { const pg = J.pages.find(p => (p.actions || []).some(a => typeof a === 'object' && a.id === id)); return pg ? ['頁:' + pg.id] : []; })();
  return keys.some(k => (old[k] || [])[0] !== (now[k] || [])[0]); };
// 驗某一項的那幾步，應該看到改了、少了、整則刪了，那一項在系統架構裡卻沒變：擋。插一步、換案例 id、照新規則改案例都不擋
const bentSteps = (st, rec) => { if (!rec || !rec.targets) return []; const now = targetsOf(st), P0 = rec.parts || {}, P1 = NOWP.S[st.id] || {};
  const changed = new Set([...new Set([...Object.keys(rec.targets), ...Object.keys(now)])].filter(id => mapChanged(P0, P1, st, id)));
  const owners = {}; Object.entries(rec.targets).forEach(([id, sigs]) => sigs.forEach(x => (owners[x] = owners[x] || new Set()).add(id)));
  const minus = (a, b) => { const left = [...b]; return a.filter(x => { const i = left.indexOf(x); if (i >= 0) { left.splice(i, 1); return false; } return true; }); };
  return Object.entries(rec.targets).filter(([id]) => !changed.has(id)).filter(([id, old]) => minus(old, now[id] || []).some(x => ![...(owners[x] || [])].some(o => changed.has(o)))).map(([id]) => ({ id })); };
// 案例的預期結果跟上次驗收時不一樣（多一步、少一步、應該看到改了），編號就要比那時大；沒加就不出頁
{ const bad = []; CASES.forEach(c => { const st = byId(J.features, c.feature), rec = st && REC[st.id]; if (!rec || !rec.cases || !rec.cases[c.id]) return;
    const old = rec.cases[c.id], now = caseSig(c), was = (rec.revs || {})[c.id] || 1; if (c.rev !== undefined && !(Number.isInteger(c.rev) && c.rev >= 1)) return bad.push(`案例 ${c.id} 的 rev 要是 1 以上的整數`);
    if (JSON.stringify(old) !== JSON.stringify(now) && revOf(c) <= was) bad.push(`案例〈${c.title}〉（${c.id}）的預期結果跟 t${was} 驗收時不一樣，rev 要改成 ${was + 1}`); });
  if (bad.length) { console.error('資料檔有問題，不出頁：\n  ' + bad.join('\n  ')); process.exit(1); } }
// --pass：人驗收了，把這條功能現在用到的東西和每則案例的預期結果記進 驗收紀錄.json。頁都做好、有驗收案例、案例沒有被改到「過了」才能記
if (OPT.pass) { const bad = []; if (!String(OPT.by || '').trim()) { console.error('不能記成已驗收：要寫誰照案例走過的，例 --pass feature_quote --by 老闆'); process.exit(1); }
  OPT.pass.forEach(id => { const st = byId(J.features, id); if (!st) return bad.push(`${id} 不是功能`); if (!featureBuilt(st)) return bad.push(`${id} 還沒接好後端（${stuckPages(st)}），不能記成已驗收`); if (!casesOf(st).length) return bad.push(`${id} 還沒有驗收案例：先寫案例，請人照著驗`);
    const bent = bentSteps(st, REC[id]); if (bent.length) return bad.push(`${id} 驗${bent.map(x => x.id === id ? '這條功能本身' : x.id).join('、')}的步驟（應該看到改了、少了、或整則拿掉了），但它們在系統架構裡都沒變：新版本來就要這樣，就先改系統架構（寫決定）；不是的話，把案例改回來、修程式`);
    REC[id] = { date: today(), by: OPT.by, commit: (git(['rev-parse', '--short', 'HEAD']) || '').trim() || null, dirty: !!(git(['status', '--porcelain']) || '').trim(), parts: NOWP.S[id],
      cases: Object.fromEntries(casesOf(st).map(c => [c.id, caseSig(c)])), full: Object.fromEntries(casesOf(st).map(c => [c.id, caseFull(c)])), head: Object.fromEntries(casesOf(st).map(c => [c.id, caseHead(c)])),
      targets: targetsOf(st), revs: Object.fromEntries(casesOf(st).map(c => [c.id, revOf(c)])) }; });
  if (bad.length) { console.error('不能記成已驗收：\n  ' + bad.join('\n  ')); process.exit(1); }
  const sorted = Object.fromEntries(Object.keys(REC).sort().map(k => [k, REC[k]]));
  fs.writeFileSync(REC_FILE, JSON.stringify(sorted, null, 2).replace(/\[\n\s+("(?:[^"\\]|\\.)*"),\n\s+("(?:[^"\\]|\\.)*")\n\s+\]/g, '[$1, $2]') + '\n');
  console.log(`記下已驗收（${today()}）：${OPT.pass.join('、')}`); }
// 已驗收是功能上的事：程式照系統架構做了。它不改底下規則是誰定的（2026-10-13 使用者定：驗收跟誰定的是兩件事）
ST.forEach(st => { const c = chkOf(st); st.checked = c.k === 'ok' ? c.date : undefined; });

// ── AI 推論的：人讀的每一張卡都是一句話（一條功能或一條原則）。
//    功能帶出來的資料、欄位、頁面不各自成卡，掛在那條功能底下（cons）。沒有功能的舊資料，照舊每項一張卡 ──
const fieldSay = (d, c) => { const opts = (c.options || []).map(o => typeof o === 'object' ? o.text : o); const t = c.ref ? byId(J.data, c.ref) : null;
  return `${d.name}的資料要記「${c.text}」` + (opts.length ? `，分成：${opts.join('、')}` : t ? `，從${t.name}裡選` : ''); };
const whyOf = c => String(c.reason || '');
// alt：沒把握、而且有另一個也合理的做法時才寫。{ text: 另一個做法, effect: 選它會怎樣 }；舊的字串寫法整段當後果
const altOf = c => !c.alt ? null : typeof c.alt === 'string' ? { text: '', effect: c.alt } : { text: c.alt.text || '', effect: c.alt.effect || '' };
const todoRows = [], todoNums = [], cons = {};
const tRow = (x, o) => ({ ...o, obj: x, st: o.st || featureOf(x), why: whyOf(x), alt: altOf(x), defer: isDeferTag(x), unsure: isUnsure(x), heavy: isHeavy(x) });
const side = (x, o, feature) => { if (!HAS_ST) return todoRows.push(tRow(x, o)); const k = feature || ''; (cons[k] = cons[k] || []).push({ text: o.name, href: o.href, obj: x, feature: k }); };
J.features.forEach(st => { if (st.mark === 'ai') todoRows.push(tRow(st, { st, top: true, where: '功能', say: '要有這個功能', name: featureText(st), href: `#/feature/feature-${st.id}`, code: st.id })); });
J.data.forEach(d => {
  if (d.mark === 'ai') side(d, { d, where: '資料', name: `系統要管「${d.name}」這種資料`, href: `#/data/d-row-${d.id}`, code: d.id }, d.feature);
  d.fields.forEach(f => { const c = cell(f); const href = `#/data/d-row-${d.id}`, code = c.id ? `${d.id}.${c.id}` : d.id;
    if (c.mark === 'ai') side(c, { d, where: '資料', name: fieldSay(d, c), href, code }, c.feature || d.feature); }); });
(J.numbers || []).forEach(x => { const d = x.data ? byId(J.data, x.data) : null; todoNums.push({ d, where: '數值', name: x.text, href: d ? `#/data/d-row-${d.id}` : '#/mod', code: x.id, num: true }); });
J.pages.forEach(p => { if (p.mark === 'ai') side(p, { d: byId(J.data, p.data), where: '頁面', name: `要有「${p.name}」這一頁`, href: `#/page/page-${p.id}`, code: p.id }, p.feature); });
// 決定紀錄：人決定的（dec）和 AI 定的工程決定（eng）都用同四格：遇到什麼情況、選了什麼、沒選什麼、為什麼。收起來，點開才看，不佔地圖
const WHY_LABEL = { situation: '遇到什麼情況', chose: '選了', alt: '沒選', reason: '為什麼' };
const whyHtml = x => x.why && typeof x.why === 'object' ? `<details class="why"><summary>來龍去脈</summary><dl>${Object.keys(WHY_LABEL).map(k => `<dt>${WHY_LABEL[k]}</dt><dd>${esc(x.why[k] || '')}</dd>`).join('')}</dl></details>` : '';
const kpHtml = x => x.kp ? `<span class="kp">${esc(x.kp)}</span>` : '';
const doneRows = [];
J.features.forEach(st => { if (st.mark === 'dec') doneRows.push({ st, top: true, where: '功能', say: '要有這個功能', name: featureText(st), href: `#/feature/feature-${st.id}`, code: st.id, why: String(st.tag || ''), rec: st, dec: true }); });
J.principles.forEach(p => { if (p.mark === 'dec') doneRows.push({ st: featureOf(p), d: p.data ? byId(J.data, p.data) : null, where: '原則', name: p.text, href: `#/rule/rule-${p.id}`, code: p.id, why: String(p.tag || ''), rec: p, dec: true }); });
// 工程決定：AI 先做、標出來，人去看、去驗、去記
const ENG = J.principles.filter(p => p.mark === 'eng');
J.principles.forEach(p => { if (p.mark === 'ai') todoRows.push(tRow(p, { d: p.data ? byId(J.data, p.data) : null, where: '原則', name: p.text, href: `#/rule/rule-${p.id}`, code: p.id })); });
// 排法：有功能就照功能的順序，功能本身排在它的原則前面；沒有就照資料的順序（還沒做的排前面）
const urgency = r => { const i = r.d ? J.data.indexOf(r.d) : 999; return (r.d && dataBuilt(r.d) ? 1000 : 0) + i; };
const stIdx = r => r.st ? ST.indexOf(r.st) : 999;
const byUrgency = HAS_ST ? (a, b) => (stIdx(a) - stIdx(b)) || ((b.top ? 1 : 0) - (a.top ? 1 : 0)) || ((b.heavy ? 1 : 0) - (a.heavy ? 1 : 0)) : (a, b) => urgency(a) - urgency(b);
let todoSecs;
{ const live = todoRows.filter(r => !r.defer), defer = todoRows.filter(r => r.defer);
  const first = live.filter(r => r.heavy && r.unsure).sort(byUrgency);
  const rest = HAS_ST ? live.filter(r => !(r.heavy && r.unsure)).sort(byUrgency) : [...live.filter(r => r.heavy && !r.unsure).sort(byUrgency), ...live.filter(r => !r.heavy).sort((a, b) => (b.unsure - a.unsure) || byUrgency(a, b))];
  defer.forEach(r => { r.chip = '先不決定'; });
  todoSecs = [
    { key: 'todo', title: '請你確認', ask: '這一頁拿來問：這一項為什麼這樣推論？另一個做法會怎樣？', note: '影響很大、AI 又拿不定主意的推論，和它不編的數字。實作前它會在對話裡問你。', hint: '想先回：按那一項的「複製」，貼給 AI，接著說「照你的」或你要怎麼改。', items: [...first, ...todoNums.slice().sort((a, b) => urgency(a) - urgency(b))] },
    { key: 'todo-rest', title: '照 AI 的推論做', ask: '這一頁不用讀完。用到覺得不對再來找那一條，按「複製」拿去問。', note: 'AI 照它推論的做，不先問你。', hint: '覺得哪一項不對：按「複製」，貼給 AI，接著說要怎麼改。', items: [...rest, ...defer.sort(byUrgency)] },
    { key: 'todo-done', title: '你決定的', ask: '這一頁拿來問：這一條當初為什麼這樣決定？點「來龍去脈」先看。', note: '你決定過的，每一條留著來龍去脈。你確定的越多，系統越穩。', hint: '想改：按「複製」，貼給 AI，接著說要怎麼改。', items: doneRows.sort(byUrgency) },
  ];
  // 推論的編號跟著功能走：功能 3 的第 2 項是「3-2」。三頁連著算，一項從「請你確認」搬到「你決定的」編號不變的機會比較大
  const cnt = {}; todoSecs.forEach(sec => sec.items.forEach(r => { const k = r.num ? '數值' : r.st ? String(r.st.n) : '其他'; cnt[k] = (cnt[k] || 0) + 1; r.no = `${k}-${cnt[k]}`; })); }
const todoMust = todoSecs[0].items.filter(r => !r.num).length;
// ── 兩種狀態（2026-10-13 使用者定，取代 10-08 的三種）：誰定的
//   AI 推論的：人沒講過、也還沒回答過，AI 自己定的。包括工程決定、它不編的數值
//     其中沒有人的話可依據的業務邏輯（unsure），做那條功能前 AI 拿來問，影響大的先問；其餘照做，人用了覺得不對再講
//   人決定的：人講的（src）、人回答過的（dec）。只有人開口才會變；驗收過不會變，驗收驗的是程式有沒有照做
//   狀態不存 json，從 mark 算出來。有沒有根據、影響大小只管問的順序，不是狀態 ──
const STATE = { ask: 'AI 推論的', ok: '人決定的' };
const ORIGIN = { src: '人講的', dec: '人回答的' };
const INF = [];
// 功能、原則沒寫 basis 就當沒根據（skill 定的）；資料、欄位、頁、按鈕是跟著功能的東西，不單獨問
const SENT = ['功能', '業務邏輯', '工程做法', '權限'];
// 資料、欄位、頁是功能的連帶物：有標記、看得到為什麼這樣推，但不單獨答、不算進數字
const OBJ_KINDS = ['資料', '欄位', '頁'];
const unsureOf = (x, kind) => OBJ_KINDS.includes(kind) ? false : isUnsure(x);
const stateOf = (x, st, num) => num ? 'ask' : (!x.mark || x.mark === 'src' || x.mark === 'dec') ? 'ok' : 'ask';
const originOf = x => (!x.mark || x.mark === 'src') ? 'src' : 'dec';
const KIND_ORD = ['功能', '資料', '欄位', '頁', '頁面動作', '權限', '業務邏輯', '工程做法', '數值'];
// 一列：kind（哪一種東西）、d（哪種資料底下）、st（哪個功能的路徑）、name（東西的名字）、text（AI 怎麼推／人怎麼講）、code、href（它在系統架構上的位置）
const pushInf = (x, o) => { const st = o.st !== undefined ? o.st : featureOf(x); const state = stateOf(x, st, o.num, o.kind);
  INF.push({ ...o, obj: x, st, state, ans: !OBJ_KINDS.includes(o.kind), origin: state === 'ok' ? originOf(x) : null, eng: x.mark === 'eng', heavy: isHeavy(x), unsure: unsureOf(x, o.kind), why: o.num ? x.text : whyOf(x), alt: altOf(x), defer: isDeferTag(x), guard: ['業務邏輯', '工程做法', '權限', '動作'].includes(o.kind) ? guardOf(x) : null }); };
const isMarked = x => x && typeof x === 'object' && x.mark && x.mark !== 'src';
J.features.forEach(st => { if (isMarked(st)) pushInf(st, { kind: '功能', st, d: featureData(st), name: st.name || '', text: featureText(st), code: st.id, href: '#/feature' }); });
J.data.forEach(d => {
  if (isMarked(d)) pushInf(d, { kind: '資料', d, name: d.name, text: `要管「${d.name}」這種資料`, code: d.id, href: `#/data/${d.id}` });
  d.fields.forEach(f => { const c = cell(f); if (isMarked(c) && c.id) pushInf(c, { kind: '欄位', d, st: featureOf(c) || featureOf(d), name: c.text, text: fieldSay(d, c), code: `${d.id}.${c.id}`, href: `#/data/${d.id}` }); }); });
J.pages.forEach(p => { const d = dataById(p.data);
  if (isMarked(p)) pushInf(p, { kind: '頁', d, name: p.name, text: `要有「${p.name}」這一頁`, code: p.id, href: `#/page/${p.id}` });
  (p.actions || []).forEach(a => { if (typeof a !== 'object' || !a.id || !((a.turns || []).length || (a.makes || []).length)) return;
    const stName = (did, id) => { const x = dataById(did); const o = x && (x.states || []).find(o => o.id === id); return o ? o.text : id || ''; };
    const text = [...(a.turns || []).map(t => { const did = t.data || p.data, dn = did === p.data ? '' : dataById(did).name; return `${dn}${t.from ? stName(did, t.from) : '（新的）'}→${stName(did, t.to)}${t.lock ? `，之後${t.lock}` : ''}`; }), ...(a.makes || []).map(x => `記一筆${dataById(x).name}`)].join('；');
    pushInf(a, { kind: '頁面動作', d, st: byId(J.features, a.feature || ''), name: a.label, text: `按「${a.label}」：${text}`, code: a.id, href: `#/page/${p.id}` }); }); });
J.principles.forEach(p => pushInf(p, { kind: ruleKind(p), d: p.data ? byId(J.data, p.data) : null, name: '', text: p.text, code: p.id, href: p.data ? `#/data/${p.data}` : '#/mod' }));
(J.numbers || []).forEach(x => { const d = x.data ? byId(J.data, x.data) : null, st = (x.feature && byId(J.features, x.feature)) || J.features.find(s => J.principles.some(p => p.feature === s.id && p.data === x.data)) || null;
  pushInf(x, { kind: '數值', st, d, name: '', text: x.text, code: x.id, href: d ? `#/data/${d.id}` : '#/mod', num: true }); });
// 照功能分段（功能是人的概念層），段裡 AI 推論的在前，再照東西的種類；沒掛功能的最後一段「整套系統」。編號「功能序-項」
const STATE_ORD = { ask: 0, ok: 1 };
const INF_BY_ST = [...ST, null].map(st => ({ st, rows: INF.filter(r => (r.st || null) === st).sort((a, b) => (STATE_ORD[a.state] - STATE_ORD[b.state]) || (KIND_ORD.indexOf(a.kind) - KIND_ORD.indexOf(b.kind)) || ((b.heavy ? 1 : 0) - (a.heavy ? 1 : 0))) })).filter(g => g.st || g.rows.length);
const INF_ORDER = INF_BY_ST.flatMap(g => g.rows).filter(r => r.ans); INF_ORDER.forEach((r, i) => { r.no = String(i + 1); });
const nState = k => INF.filter(r => r.ans && r.state === k).length;
// 最需要人看的是 AI 要問的：功能頁那一列和頁籤上的數字就是它（側欄不掛數字）
const WAITF = INF.filter(askQ).length;
const CERT = { ok: nState('ok'), ask: nState('ask') };
// 網頁上不出現 AI 用的分類（資料輕重、種類、頁型、影響大小），不放說明小字。
// 功能名是平常的動詞（新增、修改、刪除），單獨講不出是哪個；指一條功能時前面帶資料名
const fnLabel = st => st.name ? `${featureData(st).name}：${st.name}` : featureText(st);
// 驗收（已驗收、待驗收、先不上）：功能頁那一欄、功能對話框都用這一個
// 已驗收寫成「10/12 已驗收」：月/日在前，看得出是日期
const mdOf = d => { const [, m, dd] = String(d).split('-'); return `${+m}/${+dd}`; };
const fnStage = st => { const c = chkOf(st); return c.show === 'ok' ? `${mdOf(c.date)} 已驗收` : CHK[c.show]; };
const fnStageKey = st => chkOf(st).show;
const stageTag = st => `<span class="ovst ovst-${fnStageKey(st)}"${st.hold ? ` title="${esc(st.hold)}"` : !chkOf(st).built ? ` title="${esc(stuckPages(st))}"` : ''}>${esc(fnStage(st))}</span>`;
const kidsOf = d => J.data.filter(x => parentOf(x) === d);
// 總覽上點的東西在總覽上開對話框（#/mod/<程式名>），關掉還在總覽，不跳到功能頁
const ovLink = (code, text) => code ? `<a class="ovlk" href="#/mod/${esc(code)}">${esc(text)}</a>` : esc(text);
const fnLink = st => `<a class="ovlk" href="#/mod/${esc(st.id)}">功能 ${st.n}〈${esc(fnLabel(st))}〉</a>`;
// life 裡的狀態名標出來：不另外列一排狀態，讀這一句就看得到它會停在哪些階段（資料頁上面那排卡）
const lifeHtml = d => { let t = esc(d.life || ''); (d.states || []).slice().sort((a, b) => b.text.length - a.text.length).forEach(o => { t = t.split(esc(o.text)).join(`<b class="ovstate">${esc(o.text)}</b>`); }); return t; };
// ── 決策、版本兩頁（2026-10-15 使用者定，原本是一頁「進度」）：只放人要看了才能做決定的
//   （還有幾項要決定、幾條已驗收、能不能上線）。歷史、細節都問 AI（git tag、驗收紀錄都查得到）
//   版本：線上是哪一版、上線之後改了幾條功能、要上線還有幾條待驗收、改了什麼（照改動列，一句後面寫影響到哪幾條功能）
const UNVER = ST.filter(st => !st.hold && chkOf(st).k !== 'ok');
const HOLDS = ST.filter(st => st.hold);
// 進度面板（2026-10-12 使用者定）：一個面板＝標題、幾／幾的大數字、進度條、圖例。
//   推論：幾項是人決定的（兩種狀態各幾項）。驗收：功能幾條已驗收（待驗收、只有頁面、尚無頁面、先不上各幾條）。兩個面板並排放在進度頁最上面；總數只在這裡，功能頁只放每條功能自己的數字
const pgPanel = (title, big, total, unit, parts) => { const sum = parts.reduce((s, p) => s + p.n, 0) || 1;
  return `<div class="pg"><div class="pgh"><span class="pgt">${title}</span><span class="pgn"><b>${big}</b><span class="pgs">/ ${total} ${unit}</span></span><span class="pgp">${Math.round(big / (total || 1) * 100)}%</span></div>
<div class="pbar">${parts.filter(p => p.n).map(p => `<i class="pseg pseg-${p.k}" style="width:${(p.n / sum * 100).toFixed(1)}%" title="${p.l} ${p.n}"></i>`).join('')}</div>
<div class="pgleg">${parts.filter(p => p.n || p.keep).map(p => `<span class="pgi${p.n ? '' : ' dim'}"><i class="pdot pseg-${p.k}"></i>${p.l}<b>${p.n}</b></span>`).join('')}</div></div>`; };
const PG_CHECK = (() => { const ok = ST.filter(st => !st.hold && chkOf(st).k === 'ok').length, ui = UNVER.filter(st => ['ui', 'btn'].includes(chkOf(st).show)).length, todo = UNVER.filter(st => chkOf(st).show === 'todo').length, nb = UNVER.filter(st => chkOf(st).show === 'noback').length;
  return pgPanel('驗收', ok, ST.length, '條功能已驗收', [{ k: 'ok', l: '已驗收', n: ok, keep: true }, { k: 'need', l: '待驗收', n: UNVER.length - ui - todo - nb, keep: true }, { k: 'ui', l: STAGE.ui, n: ui }, { k: 'todo', l: STAGE.todo, n: todo }, { k: 'noback', l: STAGE.noback, n: nb }, { k: 'hold', l: '先不上', n: HOLDS.length }]); })();
const PG_INFER = pgPanel('推論', CERT.ok, CERT.ask + CERT.ok, '項是人決定的', [{ k: 'okc', l: STATE.ok, n: CERT.ok, keep: true }, { k: 'ask', l: STATE.ask, n: CERT.ask, keep: true }]).replace(/<\/div>$/, '<p class="pgnote">算的是功能、按鈕、業務邏輯、權限、工程做法、數值；資料、欄位、頁跟著功能，不另外算</p></div>');
const pgCard = panel => `<article class="card ovbox pgcard"><div class="pgone">${panel}</div></article>`;
// 先不上是暫時的：上一版 tag 時就標著、這一版還標著，提醒人做好、驗收，或拿掉
const STALE_HOLD = BASEP ? HOLDS.filter(st => ((BASEP.json.features || []).find(x => x.id === st.id) || {}).hold) : [];
const CHANGED = BASEP ? ST.filter(st => sinceLive(st).length) : [];
const SKELETON_VIEWS = CODE.skip;
// 案例驗的那一條，寫成人看得懂的一句：功能寫「資料：功能名」、規則寫那一句、按鈕寫「頁：按「…」」
const itemLabel = id => { const st = byId(J.features, id); if (st) return `功能 ${st.n}〈${fnLabel(st)}〉`; const p = byId(J.principles, id); if (p) return p.text;
  for (const pg of J.pages) for (const a of (pg.actions || [])) if (typeof a === 'object' && a.id === id) return `${pg.name}：按「${a.label}」`; return id; };
// 用誰的帳號驗：功能的角色；系統自己做的，用看得到那一頁的人。請誰來驗也看這個
const verifier = st => { if (!st) return ''; if (st.role && st.role !== 'system') return roleName(st.role); const rs = [...new Set(featurePages(st).filter(p => p.kind !== 'widget').flatMap(p => p.roles || dataRoles(dataById(p.data))))]; return roleName(rs[0] || ''); };
const pageUrl = pg => { const r = pg ? pagePath(pg) : null; return r ? APP_URL + r : ''; };
const verLink = id => INF.some(r => r.code === id && r.kind !== '功能') ? `<a class="lnk" href="#" data-open="${esc(id)}">${esc(itemLabel(id))}</a>` : esc(itemLabel(id));
const stepVer = s => (s.verifies || []).map(verLink).join('、');
// 一個檔管好幾個網址的頁（新增、看一張、改一張同一頁），網址印第一個不帶參數的（/quotes/new）不一定是案例要的那一張：改成從同一種資料的列表頁點進去（2026-10-22 代走撞到）
const caseVia = pg => pageFiles(pg).some(f => (APP.nurl || {})[f] > 1) && J.pages.find(q => q.kind === 'list' && q.data === pg.data && pageUrl(q)) || null;
const caseWhere = pg => { const lst = caseVia(pg); return lst ? `${pg.name}（從${lst.name} ${pageUrl(lst)} 點進去）` : `${pg.name}${pageUrl(pg) ? ' ' + pageUrl(pg) : ''}`; };
const caseHtml = (c, k) => { const pg = pageById(c.page), lst = caseVia(pg), go = lst || pg;
  return `<li class="case"><div class="caseh"><span class="caseno">${k + 1}</span><b>${esc(c.title)}</b><span class="crev">${tOf(c)}</span></div>
<dl class="idl"><dt>用誰的帳號</dt><dd>${esc(verifier(byId(J.features, c.feature)))}</dd><dt>去哪一頁</dt><dd>${esc(pg.name)}${lst ? `（從${esc(lst.name)}點進去）` : ''}${openLink(go) ? `　${openLink(go, '打開')}` : ''}</dd><dt>先準備</dt><dd>${esc(c.given)}</dd></dl>
<table class="csteps"><colgroup><col class="c-sno"><col class="c-sdo"><col class="c-ssee"><col></colgroup><thead><tr><th></th><th>做什麼</th><th>應該看到</th><th>驗的是</th></tr></thead><tbody>${c.steps.map((s, i) => `<tr><td class="c-no">${i + 1}</td><td>${esc(s.do)}</td><td>${esc(s.see)}</td><td>${stepVer(s) || '<span class="dim2">這條功能</span>'}</td></tr>`).join('')}</tbody></table></li>`; };
// 複製出去的驗收案例：人照著做、一步一個結果，貼回對話；也可以直接傳給要驗的那個人
const caseText = (c, k) => { const pg = pageById(c.page);
  return [`${k + 1}. ${c.title}（${tOf(c)}）`, `   用誰的帳號：${verifier(byId(J.features, c.feature))}`, `   去哪一頁：${caseWhere(pg)}`, `   先準備：${c.given}`, ...c.steps.map((s, i) => `   (${i + 1}) ${s.do}\n       應該看到：${s.see}\n       結果：`)].join('\n'); };
const fnCasesText = st => `功能 ${st.n}〈${fnLabel(st)}〉\n${casesOf(st).map(caseText).join('\n')}`;
const VERIFY_TEXT = `驗收（每一步的結果寫「對」，或「不對：哪裡不對」；驗完一條功能、驗下一條前請 AI 重建 seed）：\n\n${UNVER.filter(st => casesOf(st).length).map(fnCasesText).join('\n\n')}`;
// 改了什麼分兩張表（使用者 2026-10-12 定）：
//   功能上的改動：已驗收、又被改到的功能（原本會過、現在可能不會過）。照改動列，同一句只寫一次，後面條列要重走的驗收案例和影響的頁面。
//     比的起點是人驗收那時（驗收紀錄），不是上一版。只動到待驗收的功能的不列：它們本來就在「還要驗 N 條」裡。
//     要重走哪幾則：改的是某條規則，就是有驗那條規則的案例；某一頁的按鈕、誰能用，就是在那一頁或驗那一頁按鈕的案例；都沒有，就是那條功能的全部案例
//   畫面上的改動：照頁列，告訴人哪些畫面要去重看一下（頁的程式改了、頁用的共用元件改了），附「打開」真的系統那一頁。上線之後的、已驗收又改到的都算
//   畫面的改動照樣讓功能變回待驗收（共用元件除外）：前端程式裡也有邏輯，產生器分不出改的是長相還是邏輯
//   頁面怎麼算：改的是某一頁的按鈕、誰能用就是那一頁；某種資料的欄位、規則、數值就是受影響功能裡顯示那種資料的頁；其他的是受影響功能的列表頁、詳細頁、報表頁
const CHG_ORD = ['功能的說法改了', '多了', '少了', '不再', '新的', '拿掉', /^(業務邏輯|權限|工程做法)改了/, '數值', '後端改了'];
const chgRank = s => { const i = CHG_ORD.findIndex(p => p instanceof RegExp ? p.test(s) : s.startsWith(p)); return i < 0 ? 0.5 : i; };
const stPgs = st => featurePages(st), stMain = st => featurePages(st).filter(p => p.kind !== 'widget');
const pgsOfData = (st, did) => { const ps = stPgs(st).filter(p => p.data === did); return ps.length ? ps : stMain(st); };
const dataOfItem = it => { const from = R => it.pre === '規則' ? ((R.principles || []).find(p => p.id === it.id) || {}).data : ((R.numbers || []).find(x => x.id === it.id) || {}).data; return from(J) || (BASEP ? from(BASEP.json) : null); };
const pagesOfItem = (it, st) => { if (it.pre === '頁') return [pageById(it.id)].filter(Boolean);
  if (it.pre === '欄位' || it.pre === '資料') return pgsOfData(st, it.id.split('.')[0]);
  if (it.pre === '規則' || it.pre === '數值') { const d = dataOfItem(it); return d ? pgsOfData(st, d) : stMain(st); }
  return stMain(st); };
const casesFor = (it, st) => { const cs = casesOf(st), pg = it.pre === '頁' ? pageById(it.id) : null, ver = (c, f) => c.steps.some(s => (s.verifies || []).some(f));
  const hit = it.pre === '規則' ? cs.filter(c => ver(c, v => v === it.id)) : pg ? cs.filter(c => c.page === pg.id || ver(c, v => (pg.actions || []).some(a => typeof a === 'object' && a.id === v))) : it.pre === '畫面' ? cs.filter(c => pagesOfItem(it, st).some(p => p.id === c.page)) : [];
  return hit.length ? hit : cs; };
// 已驗收、又被改到的（先不上的這一版不上，不用現在重走）
const REDO = ST.filter(st => !st.hold && REC[st.id] && chkOf(st).since.length);
const CHG = (() => { const m = new Map(), add = (s, cs, pgs) => { if (!m.has(s)) m.set(s, { cs: new Set(), pgs: new Set() }); const x = m.get(s); cs.forEach(c => x.cs.add(c)); pgs.forEach(p => x.pgs.add(p)); };
  // 畫面改了也列（2026-10-21：畫面改了一樣變回待驗收，這裡就要說重走哪幾則），重走在那幾頁上的案例
  REDO.forEach(st => { diffItems(REC[st.id].parts, NOWP.S[st.id]).forEach(it => add(it.s, casesFor(it, st), pagesOfItem(it, st)));
    caseDiff(st, REC[st.id]).forEach(x => add(x.s, [x.c].filter(Boolean), x.c ? [pageById(x.c.page)].filter(Boolean) : [])); });
  return [...m.entries()].map(([s, x]) => ({ s, cs: CASES.filter(c => x.cs.has(c)), pgs: J.pages.filter(p => x.pgs.has(p)) })).sort((a, b) => chgRank(a.s) - chgRank(b.s)); })();
const SHARED_CHG = BASEP ? [...new Set([...Object.keys(BASEP.shared), ...Object.keys(NOWP.shared)])].filter(f => BASEP.shared[f] !== NOWP.shared[f]) : [];
// 已驗收又改到的頁，功能上的改動那張卡已經寫了「〈頁〉的畫面改了」、也列了要重走的案例：畫面上的改動不再列一次（2026-10-22 代走看到同一個改動列兩遍；那張卡又寫「不擋」，列在這裡會讓人以為不用重走）
const SCR_PIDS = (P0, P1, from) => diffItems(P0, P1).filter(it => it.pre === '畫面').flatMap(it => [...(NOWP.filePages[it.id] || []), ...((from && from.filePages[it.id]) || [])]);
const REDO_PIDS = new Set(REDO.flatMap(st => SCR_PIDS(REC[st.id].parts, NOWP.S[st.id], null)));
const SCREENS = (() => { const m = new Map(), add = (pid, why) => { const p = pageById(pid); if (!p) return; if (!m.has(p)) m.set(p, new Set()); m.get(p).add(why); };
  CHANGED.forEach(st => SCR_PIDS(BASEP.S[st.id], NOWP.S[st.id], BASEP).filter(pid => !REDO_PIDS.has(pid)).forEach(pid => add(pid, '這一頁的畫面改了')));
  SHARED_CHG.filter(f => inFront(f) && !regionFile(f)).forEach(f => (NOWP.usedBy[f] || []).forEach(pid => add(pid, `共用元件〈${path.posix.basename(f).replace(/\.(vue|js)$/, '')}〉改了`)));
  return J.pages.filter(p => m.has(p)).map(p => ({ p, why: [...m.get(p)] })); })();
const SCR_WHY = (() => { const m = new Map(); SCREENS.forEach(x => x.why.forEach(w => { if (!m.has(w)) m.set(w, []); m.get(w).push(x.p); })); return [...m.entries()].map(([why, pgs]) => ({ why, pgs })).sort((a, b) => (a.why.startsWith('共用') ? 1 : 0) - (b.why.startsWith('共用') ? 1 : 0)); })();
const ulOf = items => items.length ? `<ul class="vul">${items.map(x => `<li>${x}</li>`).join('')}</ul>` : '<span class="none">—</span>';
const chgCases = cs => ulOf(cs.map(c => { const st = byId(J.features, c.feature); return `<a class="ovlk" href="#/ver/${esc(c.feature)}/check">${esc(c.title)}</a><span class="crev">${tOf(c)}</span><span class="dim2">功能 ${st ? st.n : ''}</span>`; }));
const chgPgs = pgs => ulOf(pgs.map(p => `<a class="ovlk" href="#/ver/${esc(p.id)}">${esc(p.name)}</a>`));
// 分了模組的表：卡片裡上面一排模組頁籤（全部＋每一塊，頁籤上的數字各頁自己定），選一塊時表上面多一行那一塊的數字；表在卡片裡捲、表頭固定
const modGroups = (xs, mOf) => MODS.length ? [...MODS.map(m => ({ m, xs: xs.filter(x => mOf(x) === m) })), { m: null, xs: xs.filter(x => !mOf(x)) }].filter(g => g.xs.length) : [{ m: null, xs }];
const tabCard = o => { const all = o.groups.flatMap(g => g.xs); let n = 0;
  const rows = o.groups.map(g => { const mid = g.m ? g.m.id : '_';
    const head = MODS.length ? `<tr class="mh mod" data-m="${mid}"><td colspan="${o.cols.length}">${g.m ? esc(g.m.name) : '整套系統'}${g.m && g.m.owner ? `<small>負責：${esc(ownerName(g.m))}</small>` : ''}</td></tr>` : '';
    let gk; return head + g.xs.map(x => { let h = ''; if (o.gh) { const gg = o.gh(x); if (gg.key !== gk) { gk = gg.key; h = `<tr class="mh fg" data-m="${mid}" data-g="${esc(gg.key)}"><td colspan="${o.cols.length}">${gg.html}</td></tr>`; } } return h + o.row(x, ++n, mid); }).join(''); }).join('');
  const tabs = MODS.length && all.length ? `<div class="tabs otabs" role="tablist">${[{ id: '', name: '全部', p: o.pill(all) }, ...o.groups.map(g => ({ id: g.m ? g.m.id : '_', name: g.m ? g.m.name : '整套系統', p: o.pill(g.xs) }))].map((t, i) => `<button type="button" role="tab" class="tab${i ? '' : ' on'}" data-om="${t.id}">${esc(t.name)}<span class="pill">${t.p}</span></button>`).join('')}</div>` : '';
  const sums = MODS.length && o.sum ? o.groups.filter(g => g.m).map(g => `<p class="osum" data-sm="${g.m.id}" hidden>${o.sum(g)}</p>`).join('') : '';
  if (o.bare) return `${o.top || ''}${o.notabs ? '' : tabs + sums}${all.length ? `<div class="otw ovscroll"><table class="dtbl"><colgroup>${o.cols.map(c => `<col${c ? ` class="${c}"` : ''}>`).join('')}</colgroup><thead><tr>${o.head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>` : `<p class="oempty">${o.empty}</p>`}`;
  return `<article class="card ovbox ocard"><h3>${o.h3}</h3>${o.top || ''}${tabs}${sums}${all.length ? `<div class="otw ovscroll"><table class="dtbl"><colgroup>${o.cols.map(c => `<col${c ? ` class="${c}"` : ''}>`).join('')}</colgroup><thead><tr>${o.head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>` : `<p class="oempty">${o.empty}</p>`}</article>`; };
// 版本頁（2026-10-15 使用者定）：講的是下一版，不是線上那一版。還沒上線過（v0），全部功能都在 v1 裡；上線之後是改過的、新的、先不上的
//   一條功能一列：驗收了沒有（還沒接好後端的寫尚無頁面或只有頁面）、上線之後改了什麼、驗收案例幾則（附複製）
const NEXT = ST.filter(st => !LIVE || st.hold || sinceLive(st).length || chkOf(st).k !== 'ok');
const nextStage = st => { const c = chkOf(st); if (st.hold) return `<span class="ovst ovst-hold" title="${esc(st.hold)}">先不上</span>`;
  if (!c.built) return `<span class="ovst ovst-${c.show}" title="${esc(stuckPages(st))}">${STAGE[c.show]}</span>`; if (c.k === 'ok') return `<span class="ovst ovst-ok">${esc(mdOf(c.date))} 已驗收</span>`;
  return `<span class="ovst ovst-no"${c.since.length ? ` title="${esc('驗收之後改了：' + c.since.join('；'))}"` : ''}>待驗收</span>`; };
const okOf = xs => xs.filter(st => !st.hold && chkOf(st).k === 'ok').length;
const verTitle = v => v.title && v.title !== v.name ? `<span>${esc(v.title.startsWith(v.name + ' ') ? v.title.slice(v.name.length).trim() : v.title)}</span>` : '';
const liveLine = LIVE_ONLINE ? `線上：<b>${esc(LIVE.name)}</b>${verTitle(LIVE)}<small>${esc(LIVE.date)} 上線</small>` : LIVE ? `已定版本 <b>${esc(LIVE.name)}</b>${verTitle(LIVE)}<small>${esc(LIVE.date)} 定版本，還沒上線</small>　線上：<b>${ONLINE ? esc(ONLINE.name) : 'v0'}</b>` : '線上：<b>v0</b>';
// 版本號：線上是 vN，下一版是 vN+1；還沒上線過算 v0（2026-10-15 使用者定）
const NEXT_V = `v${(LIVE ? parseInt(String(LIVE.name).replace(/^v/, ''), 10) || 0 : 0) + 1}`;
// 頂上一行只放線上是哪一版和複製鈕；還差幾條看上面的面板和下面的表，不另外寫一句（2026-10-15 使用者定）
const verTop = `<div class="vtop"><p class="vline">${liveLine}</p>${UNVER.some(st => casesOf(st).length) ? `<button type="button" class="ib vcopy" data-copy="${esc(VERIFY_TEXT)}">複製待驗收的驗收案例</button>` : ''}</div>`;
// v1（還沒上線過）全部功能都在裡面，逐條列就跟功能頁一樣：只放各模組的驗收進度，一塊一列（2026-10-15 使用者定）。上線之後才逐條列這一版要上的功能
const fnList = sts => sts.map(st => `<a class="ovlk" href="#/ver/${esc(st.id)}/check"${st.hold ? ` title="${esc(st.hold)}"` : ''}>功能 ${st.n}〈${esc(fnLabel(st))}〉</a>`).join('、');
const byShow = (xs, k) => xs.filter(st => chkOf(st).show === k);
const firstCard = !MODS.length ? (() => { const ui = [...byShow(ST, 'ui'), ...byShow(ST, 'btn')], todo = byShow(ST, 'todo'), nb = byShow(ST, 'noback'), line = (l, xs) => xs.length ? `<p><b>${l}</b>${fnList(xs)}</p>` : '';
  return `<article class="card ovbox"><h3>下一版 ${NEXT_V}<small>${ST.length} 條功能</small></h3>${verTop}${ui.length || todo.length || nb.length || HOLDS.length ? `<div class="vnotes">${line(STAGE.todo, todo)}${line(STAGE.ui, ui)}${line(STAGE.noback, nb)}${line('先不上', HOLDS)}</div>` : ''}</article>`; })() : (() => { const gs = modGroups(ST, st => modOf(featureData(st)));
  // 欄：待驗收一定有；只有頁面、尚無頁面、尚無後端、先不上整欄都是 0 就不出
  const cols = [['no', '待驗收'], ['ui', STAGE.ui], ['btn', STAGE.btn], ['todo', STAGE.todo], ['noback', STAGE.noback], ['hold', '先不上']].filter(([k], i) => !i || byShow(ST, k).length);
  const rows = gs.map(g => { const ok = okOf(g.xs);
    return `<tr><td class="key">${g.m ? esc(g.m.name) : '整套系統'}</td><td>${g.m ? esc(ownerName(g.m)) || '<span class="none">—</span>' : '<span class="none">—</span>'}</td><td><span class="mprog"><span class="mpbar"><i style="width:${(ok / (g.xs.length || 1) * 100).toFixed(1)}%"></i></span><b>${ok}</b> / ${g.xs.length}</span></td>${cols.map(([k]) => { const n = byShow(g.xs, k).length; return `<td${n ? '' : ' class="z"'}>${n}</td>`; }).join('')}</tr>`; }).join('');
  return `<article class="card ovbox ocard"><h3>下一版 ${NEXT_V}<small>${ST.length} 條功能</small></h3>${verTop}<div class="otw ovscroll"><table class="dtbl vfirst"><colgroup><col class="c-vmod"><col class="c-vown"><col class="c-vok">${cols.map(() => '<col>').join('')}</colgroup><thead><tr><th>模組</th><th>負責</th><th>已驗收</th>${cols.map(([, l]) => `<th>${l}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div></article>`; })();
const verCard = !LIVE ? firstCard : tabCard({ h3: `下一版 ${NEXT_V}<small>${NEXT.length} 條功能</small>`,
  top: verTop,
  groups: modGroups(NEXT, st => modOf(featureData(st))), pill: xs => `${okOf(xs)} / ${xs.length}`,
  sum: g => { const sts = ST.filter(st => modOf(featureData(st)) === g.m); return `<span>負責：<b>${esc(ownerName(g.m)) || '—'}</b></span><span>下一版 <b>${g.xs.length}</b> 條功能</span><span>已驗收 <b>${okOf(g.xs)}</b> 條</span>${LIVE ? `<span>這一塊共 <b>${sts.length}</b> 條</span>` : ''}`; },
  cols: ['c-no', '', 'c-vwho', 'c-vst', ...(LIVE ? ['c-vchg'] : []), 'c-vcs'], head: ['#', '功能', '誰', '驗收', ...(LIVE ? ['上線之後改了什麼'] : []), '驗收案例'],
  row: (st, n, mid) => { const cs = casesOf(st);
    return `<tr data-m="${mid}"><td class="dim2">${st.n}</td><td><a class="ovlk" href="#/ver/${esc(st.id)}/check">${esc(fnLabel(st))}</a></td><td>${esc(roleName(st.role))}</td><td>${nextStage(st)}</td>${LIVE ? `<td>${esc(sinceLive(st).join('；')) || '<span class="none">—</span>'}</td>` : ''}<td class="c-ops">${cs.length ? `<span class="dim2">${cs.length} 則</span><button type="button" class="ib" data-copy="${esc(fnCasesText(st))}">複製</button>` : '<span class="none">還沒有</span>'}</td></tr>`; },
  empty: '上線之後還沒改過' });
// 功能上的改動、畫面上的改動：上線前要重走、重看的，有才出現
const chgCard = CHG.length ? `<article class="card ovbox"><h3>功能上的改動<small>已驗收又改到的，上線前重走</small></h3><div class="ovbody"><div class="vtw"><table class="dtbl vchg"><colgroup><col class="c-vwhat"><col><col class="c-vpg"></colgroup><thead><tr><th>改了什麼</th><th>要重走的驗收案例</th><th>影響的頁面</th></tr></thead><tbody>${CHG.map(x => `<tr><td>${esc(x.s)}</td><td>${chgCases(x.cs)}</td><td>${chgPgs(x.pgs)}</td></tr>`).join('')}</tbody></table></div></div></article>` : '';
const scrCard = SCR_WHY.length ? `<article class="card ovbox"><h3>畫面上的改動<small>上線前重看</small></h3><div class="ovbody"><div class="vtw"><table class="dtbl vchg"><colgroup><col><col class="c-vsc"></colgroup><thead><tr><th>改了什麼</th><th>要重看的頁面</th></tr></thead><tbody>${SCR_WHY.map(x => `<tr><td>${esc(x.why)}</td><td>${ulOf(x.pgs.map(p => `<a class="ovlk" href="#/ver/${esc(p.id)}">${esc(p.name)}</a>${openLink(p, '打開') ? `　${openLink(p, '打開')}` : ''}`))}</td></tr>`).join('')}</tbody></table></div></div></article>` : '';
// --gate：上線關卡。每條功能都已驗收，或標了先不上；待驗收的擋下來。不出頁
// --notes：這一版的版本說明（./ops deploy 寫進 tag）：上線之後改到、這一版真的上線的功能（先不上的不算）。不出頁
const SHIP = ST.filter(st => !st.hold && (!LIVE || sinceLive(st).length));
// 權限有沒有照做（2026-10-22 使用者：權限檢查不該跟框架綁）：每條權限（about: roles）一個同名測試，用各角色的帳號打一次、看擋得住。
//   測試名照規則 id，python、js 都認，跟用 ninja 還是 DRF 無關。lean-stack 的 ninja 另外把 require_role、路由、側欄跟 roles 靜態比一次，是多的一道
const PERM_RULES = (J.principles || []).filter(p => p.about === 'roles'), PERM_UNTESTED = TEST_NAMES ? PERM_RULES.filter(p => !guardOf(p)) : [];
// 測試寫了、但標 expectedFailure：測出程式沒照做（已知的 bug），不算守著
const PERM_BROKEN = PERM_RULES.filter(p => guardOf(p) && /expectedFailure/.test((TEST_BODIES.get(`test_${p.id}`) || {}).text || ''));
if (OPT.gate) {
  if (PERM_UNTESTED.length || PERM_BROKEN.length) { console.log('上線關卡沒過：這幾條權限程式沒照做，或沒人驗過：'); PERM_BROKEN.forEach(p => console.log(`- ${p.id}：${p.text}（同名測試標了 expectedFailure：程式沒照做，修好拿掉標記）`)); PERM_UNTESTED.forEach(p => console.log(`- ${p.id}：${p.text}（寫 test_${p.id}：每個角色的帳號各打一次）`)); process.exit(3); }
  if (UNVER.length) { console.log('上線關卡沒過：'); UNVER.forEach(st => { const c = chkOf(st); console.log(`- 功能 ${st.n}〈${fnLabel(st)}〉${!c.built ? `${STAGE[c.show]}：${stuckPages(st)}，做好再驗，或標成先不上` : '待驗收：' + (!casesOf(st).length ? '還沒有驗收案例' : c.since.length ? '驗收之後改了：' + c.since.join('；') : '還沒驗收')}`); }); process.exit(3); }   // 3＝關卡沒過（人要去驗）；1＝系統架構本身有錯（AI 修）
  console.log(`上線關卡過了：這一版上線 ${SHIP.length} 條功能${HOLDS.length ? `，先不上 ${HOLDS.length} 條` : ''}`); process.exit(0); }
if (OPT.notes) { console.log(SHIP.length ? `上線的功能：\n${SHIP.map(st => `- 功能 ${st.n}〈${fnLabel(st)}〉${LIVE ? '：' + sinceLive(st).join('；') : ''}`).join('\n')}` : '沒有改到功能');
  const shared = [...new Set(SCREENS.flatMap(x => x.why.filter(w => w.startsWith('共用'))))]; if (shared.length) console.log(shared.join('\n'));
  console.log(`功能：${SHIP.map(st => st.id).join(' ')}`); process.exit(0); }
// 待決定（獨立一張卡；2026-10-15 使用者定，原本叫還沒回答的）：意圖.md 沒討論好的裡該進系統架構的題、手冊和程式對不上要人決定的。答了 AI 寫回系統架構，那一題就拿掉。
//   每題的 about 指到它牽涉的功能、業務邏輯或按鈕，點了打開那一條；分了模組就照模組分段、上面可以只看一塊，問誰預設是那一塊的負責人。表在卡片裡捲、表頭固定
const askName = w => w === 'pm' ? '產品經理' : roleName(w);
const OPEN = (J.system && J.system.open) || [];
const aboutOf = id => { { const d0 = byId(J.data, id); if (d0) return { d: d0, label: d0.name, title: `資料：${d0.name}`, full: `資料：${d0.name}`, href: `#/data/${id}`, open: id }; } const st = byId(J.features, id); if (st) return { d: featureData(st), label: `功能 ${st.n}`, title: fnLabel(st), full: `功能 ${st.n}〈${fnLabel(st)}〉`, href: `#/infer/${id}` };
  const r = byId(J.principles, id); if (r) { const st2 = r.feature && byId(J.features, r.feature); return { d: dataById(r.data) || (st2 && featureData(st2)), label: r.text.length > 16 ? r.text.slice(0, 16) + '…' : r.text, title: r.text, href: `#/rule/${id}` }; }
  for (const pg of J.pages) for (const a of (pg.actions || [])) if (typeof a === 'object' && a.id === id) return { d: dataById(pg.data), open: a.feature || pg.id, label: `${pg.name}：${a.label}`, title: `${pg.name}按「${a.label}」`, href: a.feature ? `#/infer/${a.feature}` : `#/page/${pg.id}` };
  return null; };
const openMod = x => { for (const id of (x.about || [])) { const a = aboutOf(id), m = a && modOf(a.d); if (m) return m; } return null; };
const openAsk = x => x.ask || (openMod(x) || {}).owner || 'pm';
// 一題一列：問題（底下小字寫答了會決定什麼）、問誰、複製問 AI。點一列開這一題的對話框，牽涉到的功能、業務邏輯在對話框裡（2026-10-15 使用者定，表上不放「關於」）
const openNo = new Map(); modGroups(OPEN, openMod).flatMap(g => g.xs).forEach((x, i) => openNo.set(x, i + 1));
const openCopy = (x, abs) => `待決定第 ${openNo.get(x)} 題：${x.text}${x.for ? `\n答了會決定：${x.for}` : ''}${abs.length ? `\n關於：${abs.map(a => a.title).join('；')}` : ''}\n我的回答：`;
const openSum = g => { const sts = ST.filter(st => modOf(featureData(st)) === g.m), rs = INF.filter(r => r.ans && r.st && sts.includes(r.st)), ok = rs.filter(r => r.state === 'ok').length;
    return `<span>負責：<b>${esc(ownerName(g.m)) || '—'}</b></span><span>人決定的 <b>${ok} / ${rs.length}</b> 項</span><span>待決定 <b>${g.xs.length}</b> 題</span>`; };
const openCard = tabCard({ bare: true, notabs: true, h3: `待決定<small>${OPEN.length} 題</small>`, groups: modGroups(OPEN, openMod), pill: xs => xs.length, sum: openSum,
  cols: ['c-no', '', 'c-ask', 'c-ocp'], head: ['#', '問題', '問誰', ''],
  row: (x, n, mid) => { const abs = (x.about || []).map(aboutOf).filter(Boolean);
    return `<tr class="oq orow" data-m="${mid}" data-code="q${n}"><td class="dim2">${n}</td><td>${esc(x.text)}${x.for ? `<small class="ofor">${esc(x.for)}</small>` : ''}</td><td>${esc(askName(openAsk(x)))}</td><td class="c-ops"><button type="button" class="ib" data-copy="${esc(openCopy(x, abs))}">複製問 AI</button></td></tr>`; },
  empty: '都決定了' });
// 一題的對話框：問題、問誰、答了會決定什麼、關於（點了在上面再彈一層那一條）
const openDlgs = () => OPEN.map(x => { const n = openNo.get(x), abs = (x.about || []).map(id => ({ id, a: aboutOf(id) })).filter(o => o.a), m = openMod(x);
  return `<template id="dlg-q${n}" data-head="待決定第 ${n} 題"><h2 class="ds">${esc(x.text)}</h2>
<dl class="dmeta"><dt>編號</dt><dd>待決定第 ${n} 題</dd><dt>問誰</dt><dd>${esc(askName(openAsk(x)))}</dd>${m ? `<dt>模組</dt><dd>${esc(m.name)}</dd>` : ''}</dl>
${dSec('答了會決定', x.for ? `<p>${esc(x.for)}</p>` : '')}
${dSec('關於', abs.length ? `<ul class="dlist">${abs.map(({ id, a }) => `<li><a class="lnk" href="#" data-open="${esc(a.open || id)}">${esc(a.full || a.title)}</a></li>`).join('')}</ul>` : '')}
</template><template id="btn-q${n}"><button type="button" class="ib" data-copy="${esc(openCopy(x, abs.map(o => o.a)))}">複製問 AI</button></template>`; }).join('\n');
const pgHref = p => `#/page/${p.id}`;
const stRoles = [...new Set(ST.map(st => st.role))];
// 功能頁的兩個下拉：先「資料」再「誰」，跟表格分段的層次一樣（2026-10-08 使用者定）
const stDatas = DATA_ORDER.filter(d => ST.some(st => featureData(st) === d));
const selBox = (id, label, opts) => `<div class="sel" id="${id}"><button type="button" class="selbtn"><span class="lbl">${esc(label)}</span><b class="seltxt">全部</b><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></button>
  <div class="menu" hidden>${opts.map(([v, t], k) => `<a data-v="${esc(v)}"${k ? '' : ' class="on"'}>${esc(t)}</a>`).join('')}</div></div>`;

// ── 關係頁：一個模組一張資料關係圖（這個模組的資料＋它引用到的別模組資料）。
//    線各走各的軌道：出口、入口高度錯開；欄與欄之間每條線一條直軌；跨欄的線走圖上方的通道。線會交叉，不會重疊。
function relMapAll(own = J.data.slice()) {
  if (!own.length) return '';
  const ghosts = [];
  for (const d of own) for (const r of (d.refs || [])) { const t = byId(J.data, r.to); if (t && !own.includes(t) && !ghosts.includes(t)) ghosts.push(t); }
  const N = {}; own.forEach(d => N[d.id] = { d, ghost: false }); ghosts.forEach(d => N[d.id] = { d, ghost: true });
  const edges = [];
  for (const d of own) for (const r of (d.refs || [])) if (N[r.to] && r.to !== d.id) edges.push({ from: d.id, to: r.to, text: r.text, part: !!r.part && !N[r.to].ghost });
  const small = edges.length <= 8;
  const W = 220, LH = 18, HEAD = 32, PAD = 10;
  const hOf = id => N[id].ghost ? HEAD + 8 : HEAD + PAD + Math.max(N[id].d.fields.length, 1) * LH;
  // 欄：別模組的在最左；自己的照引用深度往右；從屬的跟母資料同欄
  const parentOf = {}; edges.forEach(e => { if (e.part && !parentOf[e.from]) parentOf[e.from] = e.to; });
  const dep = {}, vis = new Set();
  const depth = id => {
    if (dep[id] != null) return dep[id];
    if (N[id].ghost) return (dep[id] = 0);
    if (vis.has(id)) return 1;
    vis.add(id);
    const outs = edges.filter(e => e.from === id && !e.part);
    let v = outs.length ? 1 + Math.max(...outs.map(e => depth(e.to))) : (ghosts.length ? 1 : 0);
    if (parentOf[id]) v = Math.max(v, depth(parentOf[id]));
    vis.delete(id); return (dep[id] = v);
  };
  Object.keys(N).forEach(depth);
  Object.keys(parentOf).forEach(id => { dep[id] = dep[parentOf[id]]; });
  const ncol = Math.max(...Object.values(dep)) + 1;
  const cols = Array.from({ length: ncol }, () => []);
  // 每欄排序：照它引用的對象在左欄的位置平均（重心法），子資料緊跟母資料
  const order = {};
  for (let c = 0; c < ncol; c++) {
    const ids = Object.keys(N).filter(id => dep[id] === c && !(parentOf[id] && dep[parentOf[id]] === c));
    const bc = id => { const t = edges.filter(e => e.from === id && order[e.to] != null).map(e => order[e.to]); return t.length ? t.reduce((x, y) => x + y, 0) / t.length : 1e6 + ids.indexOf(id); };
    ids.sort((x, y) => bc(x) - bc(y));
    const out = [];
    const push = id => { out.push(id); Object.keys(parentOf).filter(k => parentOf[k] === id && dep[k] === c).forEach(push); };
    ids.forEach(push);
    out.forEach((id, i) => order[id] = i + c * 1000);
    cols[c] = out;
  }
  const col = id => dep[id];
  // 路線種類與每個縫的軌道數（縫 g 在第 g-1 欄與第 g 欄之間；縫 0 在最左）
  edges.forEach(e => {
    if (e.part && col(e.from) === col(e.to)) { e.kind = 'part'; e.gaps = [col(e.to)]; }
    else if (col(e.from) === col(e.to) + 1) { e.kind = 'adj'; e.gaps = [col(e.from)]; }
    else { e.kind = 'long'; e.gaps = [col(e.from), col(e.to) + 1]; }
  });
  const gapTracks = {}; edges.forEach(e => e.gaps.forEach(g => (gapTracks[g] = gapTracks[g] || []).push(e)));
  const TR = 12, BASE = small ? 300 : 90;
  const gapW = g => BASE + (gapTracks[g] || []).length * TR;
  const colX = []; let x = gapW(0);
  for (let c = 0; c < ncol; c++) { colX[c] = x; x += W + gapW(c + 1); }
  const longs = edges.filter(e => e.kind === 'long');
  const TOP = 30 + longs.length * 10;
  const RG = small ? 60 : 26;
  const box = {};
  let VH = 0;
  cols.forEach((ids, c) => { let y = TOP; ids.forEach(id => { box[id] = { x: colX[c], y, w: W, h: hOf(id) }; y += hOf(id) + RG; }); VH = Math.max(VH, y - RG); });
  const VW = x - gapW(ncol) + 40;
  // 軌道 x：每個縫從右往左一條一條分
  const trackX = new Map();
  for (const [g, list] of Object.entries(gapTracks)) {
    const right = g < ncol ? colX[g] : x;
    list.forEach((e, i) => trackX.set(e.id = e.id || Symbol(), trackX.get(e.id) || {}) );
    list.forEach((e, i) => { const t = trackX.get(e.id); t[g] = right - 16 - i * TR; });
  }
  // 出口、入口的高度：同一個方塊同一側錯開
  const SP = small ? 26 : 12;
  const slot = (id, list) => { const b = box[id]; const n = list.length; const sp = Math.min(SP, (b.h - 20) / Math.max(n, 1)); return list.map((e, i) => b.y + 14 + i * Math.max(sp, 6)); };
  const outL = {}, inR = {}, inL = {}, partOut = {};
  edges.forEach(e => {
    if (e.kind === 'part') { (partOut[e.from] = partOut[e.from] || []).push(e); (inL[e.to] = inL[e.to] || []).push(e); }
    else { (outL[e.from] = outL[e.from] || []).push(e); (inR[e.to] = inR[e.to] || []).push(e); }
  });
  for (const [id, list] of Object.entries(outL)) { list.sort((p, q) => box[p.to].y - box[q.to].y); slot(id, list).forEach((y, i) => list[i].y1 = y); }
  for (const [id, list] of Object.entries(inR)) { list.sort((p, q) => box[p.from].y - box[q.from].y); slot(id, list).forEach((y, i) => list[i].y2 = y); }
  for (const [id, list] of Object.entries(inL)) { slot(id, list).forEach((y, i) => list[i].y2 = box[id].y + box[id].h - 10 - i * 8); }
  for (const [id, list] of Object.entries(partOut)) list.forEach((e, i) => e.y1 = box[id].y + 14 + i * 6);
  let lane = 0, el = '', lb = '';
  const mk = 'rm' + (++MK);
  for (const e of edges) {
    const a = box[e.from], b = box[e.to], t = trackX.get(e.id);
    let d;
    if (e.kind === 'part') { const tx = t[col(e.to)]; d = `M${a.x} ${e.y1} H${tx} V${e.y2} H${b.x - 2}`; }
    else if (e.kind === 'adj') { const tx = t[col(e.from)]; d = `M${a.x} ${e.y1} H${tx} V${e.y2} H${b.x + b.w + 2}`; }
    else { const t1 = t[col(e.from)], t2 = t[col(e.to) + 1], cy = TOP - 20 - (lane++) * 10; d = `M${a.x} ${e.y1} H${t1} V${cy} H${t2} V${e.y2} H${b.x + b.w + 2}`; }
    el += `<path class="ed" data-f="${e.from}" data-t="${e.to}" d="${d}" fill="none" stroke="#94a3b8" stroke-width="1.4" stroke-linejoin="round" marker-end="url(#${mk})"/>`;
    if (small) {
      const tw = cjkW(e.text, 12) + 14;
      const lx = e.kind === 'part' ? b.x + 8 : b.x + b.w + 12, ly = e.kind === 'part' ? (b.y + b.h + a.y) / 2 : e.y2 - 13;
      lb += `<g class="el" data-f="${e.from}" data-t="${e.to}"><rect x="${lx}" y="${ly - 10}" width="${tw}" height="20" rx="4" fill="#fff" stroke="#cbd5e1"/><text x="${lx + tw / 2}" y="${ly + 4}" text-anchor="middle" font-size="12" fill="#0f172a">${esc(e.text)}</text></g>`;
    }
  }
  let bx = '';
  for (const id of Object.keys(N)) {
    const b = box[id], d = N[id].d;
    if (N[id].ghost) { bx += `<g class="bx" data-id="${id}"><rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="6" fill="#fff" stroke="#94a3b8" stroke-width="1.2" stroke-dasharray="5 4"/><text x="${b.x + 10}" y="${b.y + 24}" font-size="14" font-weight="700" fill="#64748b">${esc(d.name)}${modOf(d) ? `<tspan font-size="11" font-weight="400" dx="6">${esc(modOf(d).name)}</tspan>` : ''}</text></g>`; continue; }
    bx += `<g class="bx" data-id="${id}"><rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="6" fill="#fff" stroke="#059669" stroke-width="1.5"/><text x="${b.x + 10}" y="${b.y + 21}" font-size="14" font-weight="700" fill="#059669">${esc(d.name)}</text><text x="${b.x + b.w - 10}" y="${b.y + 21}" text-anchor="end" font-size="10" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" fill="#64748b">${esc(id)}</text><line x1="${b.x}" y1="${b.y + HEAD}" x2="${b.x + b.w}" y2="${b.y + HEAD}" stroke="#e2e8f0"/>`;
    d.fields.forEach((f, i) => { const c = cell(f); const cc = c.mark === 'ai' ? '#8a94a6' : c.mark === 'dec' ? '#c2410c' : '#0f172a'; bx += `<text x="${b.x + 10}" y="${b.y + HEAD + PAD + i * LH + 4}" font-size="12" fill="${cc}">${esc(c.text)}</text>`; });
    bx += `</g>`;
  }
  const svg = `<svg class="relsvg" data-w="${VW}" data-h="${VH + 20}" data-small="${small ? 1 : 0}" xmlns="http://www.w3.org/2000/svg"><defs><marker id="${mk}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="context-stroke"/></marker></defs><g class="eds">${el}</g><g class="bxs">${bx}</g><g class="els">${lb}</g></svg>`;
  const allE = J.data.flatMap(d => (d.refs || []).filter(r => byId(J.data, r.to) && r.to !== d.id).map(r => ({ from: d.id, to: r.to, text: r.text })));
  const info = Object.keys(N).map(id => {
    const d = N[id].d, outs = allE.filter(e => e.from === id), ins = allE.filter(e => e.to === id), self = (d.refs || []).filter(r => r.to === id);
    const li = e => { const o = e.from === id ? e.to : e.from; return `<li><a data-go="${o}">${esc(byId(J.data, o).name)}</a>：${esc(e.text)}</li>`; };
    return `<div class="info" data-info="${id}" hidden><h4>${esc(d.name)}<code>${esc(id)}</code></h4><p class="note"><a href="#/data/${id}">看欄位</a></p>${outs.length ? `<h5>它引用</h5><ul>${outs.map(li).join('')}</ul>` : ''}${ins.length ? `<h5>引用它的</h5><ul>${ins.map(li).join('')}</ul>` : ''}${self.length ? `<h5>引用自己</h5><ul>${self.map(r => `<li>${esc(r.text)}</li>`).join('')}</ul>` : ''}${(d.rels || []).length ? `<h5>其他約束</h5><ul>${d.rels.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</div>`;
  }).join('');
  return `<div class="relwrap">${svg}
<div class="zoom"><button type="button" data-z="in" title="放大">＋</button><button type="button" data-z="out" title="縮小">－</button><button type="button" data-z="fit" title="符合畫面">⤢</button></div>
<div class="relpanel" hidden>${info}</div></div>`;
}
// 整體圖（2026-10-22 使用者定，借 C4 第一層）：關係頁打開先看這張，答「誰在用、這套系統做什麼、接了哪些外面的」。
//   上面一排角色（有功能的才列，管理員、系統不列），線連到他們的功能動的那一塊、線上寫動到哪幾種資料；
//   中間分了模組是一塊一個框、線是交接，沒分模組就一個框（這套系統）；底下一排外部系統。點進一塊（或「資料關係」）看資料怎麼引用。
const BLKS = MODS.length ? MODS : [{ id: 'sys', name: (J.system || {}).name || '這套系統', sys: true }];
const blkOf = st => MODS.length ? modOf(featureData(st)) : BLKS[0];
function modMap() {
  const W = 250, LH = 19, HEAD = 58, PAD = 14, MAXL = 7;
  const own = m => m.sys ? MAIN : MAIN.filter(d => modOf(d) === m), stsOf = m => ST.filter(st => blkOf(st) === m);
  const RL = J.roles.filter(r => r.id !== 'system' && ST.some(st => st.role === r.id)), RH = 44, RGAP = 130;
  const E = []; HANDOFFS.forEach(h => { let e = E.find(x => x.f === h.from.id && x.t === h.to.id); if (!e) E.push(e = { f: h.from.id, t: h.to.id, acts: [] }); if (!e.acts.includes(h.a.label)) e.acts.push(h.a.label); });
  const hOf = m => HEAD + Math.min(own(m).length, MAXL + 1) * LH + PAD;
  // 排成格子：照模組的順序一列排滿再換列（四塊以上一列四個），線照兩塊的相對位置從側邊或上下接
  const nc = BLKS.length <= 3 ? BLKS.length : BLKS.length <= 6 ? 3 : 4, GX = 130, GY = 110;
  const rows = []; BLKS.forEach((m, i) => { (rows[Math.floor(i / nc)] = rows[Math.floor(i / nc)] || []).push(m); });
  // 角色那一排和格子哪個寬，另一個就在它底下置中
  const RW = r => Math.max(120, cjkW(r.name, 14) + 84), rtot = RL.reduce((t, r) => t + RW(r), 0) + Math.max(RL.length - 1, 0) * 40, gridW = nc * (W + GX) - GX;
  const X0 = 40 + Math.max(0, (rtot - gridW) / 2);
  const box = {}; let y = 40 + (RL.length ? RH + RGAP : 0) + 40 + Math.max(0, nc - 2) * 26;
  rows.forEach(r => { const rh = Math.max(...r.map(hOf)); r.forEach((m, c) => { box[m.id] = { x: X0 + c * (W + GX), y, w: W, h: hOf(m) }; }); y += rh + GY; });
  let VH = y - GY + 40, VW = 80 + Math.max(gridW, rtot); const mk = 'rm' + (++MK);
  const mid = (p0, p1, p2, p3) => (p0 + 3 * p1 + 3 * p2 + p3) / 8;
  let el = '', lb = '';
  E.forEach((e, i) => { const a = box[e.f], b = box[e.t], k = (i % 3) * 12; let P;
    // 同一列、隔壁：從側邊接；同一列、中間隔著別塊：從上面繞過去（越遠繞越高），不穿過中間的框
    const gap = Math.round(Math.abs(b.x - a.x) / (W + GX));
    if (Math.abs(a.y - b.y) < 1 && gap === 1) { const r = b.x > a.x, x1 = r ? a.x + a.w : a.x, y1 = a.y + (r ? 26 : 50) + k, x2 = r ? b.x : b.x + b.w, y2 = b.y + (r ? 26 : 50) + k; P = [x1, y1, x1 + (r ? 45 : -45), y1, x2 + (r ? -45 : 45), y2, x2 + (r ? -2 : 2), y2]; }
    else if (Math.abs(a.y - b.y) < 1) { const x1 = a.x + a.w / 2 + (b.x > a.x ? 20 : -20) + k, y1 = a.y, x2 = b.x + b.w / 2 + (b.x > a.x ? -20 : 20) + k, y2 = b.y, top = a.y - 40 - gap * 26 - k; P = [x1, y1, x1, top, x2, top, x2, y2 - 2]; }
    else if (b.y > a.y) { const x1 = a.x + a.w / 2 + k, y1 = a.y + a.h, x2 = b.x + b.w / 2 - k, y2 = b.y; P = [x1, y1, x1, y1 + 60, x2, y2 - 60, x2, y2 - 2]; }
    else { const x1 = a.x + a.w / 2 - k, y1 = a.y, x2 = b.x + b.w / 2 + k, y2 = b.y + b.h; P = [x1, y1, x1, y1 - 60, x2, y2 + 60, x2, y2 + 2]; }
    const d = `M${P[0]} ${P[1]} C${P[2]} ${P[3]} ${P[4]} ${P[5]} ${P[6]} ${P[7]}`, mx = mid(P[0], P[2], P[4], P[6]), my = mid(P[1], P[3], P[5], P[7]);
    el += `<path class="ed" data-f="${e.f}" data-t="${e.t}" d="${d}" fill="none" stroke="#64748b" stroke-width="1.6" marker-end="url(#${mk})"/>`;
    const t = e.acts.slice(0, 3).join('、') + (e.acts.length > 3 ? ` 等 ${e.acts.length} 個` : ''), tw = cjkW(t, 12) + 16;
    lb += `<g class="el" data-f="${e.f}" data-t="${e.t}"><rect x="${mx - tw / 2}" y="${my - 11}" width="${tw}" height="22" rx="11" fill="#fff" stroke="#cbd5e1"/><text x="${mx}" y="${my + 4}" text-anchor="middle" font-size="12" fill="#0f172a">${esc(t)}</text></g>`; });
  // 角色：一排置中在最上面；一個角色連到每一塊一條線，線上寫他在那一塊動哪幾種資料（線多時點了角色才出字）
  const rbox = {}; { let rx = 40 + Math.max(0, (gridW - rtot) / 2); RL.forEach(r => { rbox[r.id] = { x: rx, y: 40, w: RW(r), h: RH }; rx += RW(r) + 40; }); }
  const RE = []; RL.forEach(r => BLKS.forEach(m => { const sts = stsOf(m).filter(st => st.role === r.id); if (sts.length) RE.push({ r, m, sts }); }));
  const showRL = RE.length <= 6;   // 線少就全畫、都寫字；線多（大系統）平常每個角色只畫他功能最多的那一塊，點了角色或那一塊才出其他的線和字
  RL.forEach(r => { const mine = RE.filter(e => e.r === r); mine.sort((p, q) => q.sts.length - p.sts.length); mine.forEach((e, i) => { e.side = !showRL && i > 0; }); });
  RE.forEach(e => { const a = rbox[e.r.id], b = box[e.m.id], into = RE.filter(x => x.m === e.m), k = into.indexOf(e);
    const x1 = a.x + a.w / 2, y1 = a.y + a.h, x2 = b.x + b.w / 2 + (k - (into.length - 1) / 2) * Math.min(28, (b.w - 40) / Math.max(into.length, 1)), y2 = b.y, P = [x1, y1, x1, y1 + 60, x2, y2 - 60, x2, y2 - 2];
    el += `<path class="ed${e.side ? ' rx' : ''}" data-f="r:${esc(e.r.id)}" data-t="${esc(e.m.id)}" d="M${P[0]} ${P[1]} C${P[2]} ${P[3]} ${P[4]} ${P[5]} ${P[6]} ${P[7]}" fill="none" stroke="#64748b" stroke-width="1.6" marker-end="url(#${mk})"/>`;
    const ds = [...new Set(e.sts.map(st => featureData(st)))].sort((p, q) => MAIN.indexOf(p) - MAIN.indexOf(q)), t = ds.slice(0, 3).map(d => d.name).join('、') + (ds.length > 3 ? ` 等 ${ds.length} 種` : ''), tw = cjkW(t, 12) + 16;
    const mx = mid(P[0], P[2], P[4], P[6]), my = mid(P[1], P[3], P[5], P[7]);
    lb += `<g class="el${showRL ? '' : ' rl'}" data-f="r:${esc(e.r.id)}" data-t="${esc(e.m.id)}"><rect x="${mx - tw / 2}" y="${my - 11}" width="${tw}" height="22" rx="11" fill="#fff" stroke="#cbd5e1"/><text x="${mx}" y="${my + 4}" text-anchor="middle" font-size="12" fill="#0f172a">${esc(t)}</text></g>`; });
  let bx = '';
  RL.forEach(r => { const b = rbox[r.id], n = ST.filter(st => st.role === r.id).length;
    bx += `<g class="bx" data-id="r:${esc(r.id)}"><rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="22" fill="#f1f5f9" stroke="#0f172a" stroke-width="1.5"/><text x="${b.x + 18}" y="${b.y + 27}" font-size="15" font-weight="700" fill="#0f172a">${esc(r.name)}</text><text x="${b.x + b.w - 16}" y="${b.y + 27}" text-anchor="end" font-size="12" fill="#64748b">${n} 條功能</text></g>`; });
  BLKS.forEach(m => { const b = box[m.id], ds = own(m), n = stsOf(m).length;
    bx += `<g class="bx" data-id="${m.id}"><rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="8" fill="#fff" stroke="#0f172a" stroke-width="1.5"/><text x="${b.x + 14}" y="${b.y + 24}" font-size="16" font-weight="700" fill="#0f172a">${esc(m.name)}</text><text x="${b.x + 14}" y="${b.y + 44}" font-size="12" fill="#64748b">${esc([m.owner ? '負責：' + ownerName(m) : '', `${ds.length} 種資料`, `${n} 條功能`].filter(Boolean).join('　'))}</text>`;
    ds.slice(0, MAXL).forEach((d, i) => { bx += `<text x="${b.x + 14}" y="${b.y + HEAD + 12 + i * LH}" font-size="13" fill="#0f172a">${esc(d.name)}</text>`; });
    if (ds.length > MAXL) bx += `<text x="${b.x + 14}" y="${b.y + HEAD + 12 + MAXL * LH}" font-size="12" fill="#64748b">還有 ${ds.length - MAXL} 種</text>`;
    bx += `</g>`; });
  // 外部系統（C4 最上面那層）：虛線框排在模組底下一列，虛線連到用它的功能所屬的模組；滑過看它不通時怎麼辦
  let ex = ''; if (EXTS.length) { const EW = 200, EH = 56, EGX = 40, y0 = VH - 40 + 70; let x = Math.max(40, (VW - (EXTS.length * (EW + EGX) - EGX)) / 2);
    EXTS.forEach(e => { const b = { x, y: y0, w: EW, h: EH }; x += EW + EGX;
      const mods = [...new Set(ST.filter(st => (e.features || []).includes(st.id)).map(blkOf).filter(Boolean))];
      mods.forEach(m => { const a = box[m.id]; if (!a) return; const x1 = a.x + a.w / 2, y1 = a.y + a.h, x2 = b.x + b.w / 2, y2 = b.y; ex += `<path d="M${x1} ${y1} C${x1} ${y1 + 40} ${x2} ${y2 - 40} ${x2} ${y2 - 2}" fill="none" stroke="#94a3b8" stroke-width="1.4" stroke-dasharray="5 4"/>`; });
      const does = String(e.does || ''), does2 = does.length > 15 ? does.slice(0, 14) + '…' : does;
      ex += `<g class="bx ext" data-id="${esc(e.id)}"><title>${esc(e.name)}：${esc(does)}。不通時：${esc(e.down || '')}</title><rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="8" fill="#f8fafc" stroke="#64748b" stroke-width="1.4" stroke-dasharray="6 4"/><text x="${b.x + 14}" y="${b.y + 23}" font-size="14" font-weight="700" fill="#0f172a">${esc(e.name)}</text><text x="${b.x + 14}" y="${b.y + 42}" font-size="12" fill="#64748b">${esc(does2)}</text></g>`; });
    VH = y0 + EH + 40; VW = Math.max(VW, x - EGX + 40); }
  const svg = `<svg class="relsvg" data-w="${VW}" data-h="${VH}" data-small="1" xmlns="http://www.w3.org/2000/svg"><defs><marker id="${mk}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="#64748b"/></marker></defs>${el}${ex}${bx}${lb}</svg>`;
  const xref = m => { const ids = new Set(J.data.filter(d => modOf(d) === m).map(d => d.id)), out = new Map();
    J.data.filter(d => ids.has(d.id)).forEach(d => [...(d.refs || []).filter(r => !r.part).map(r => r.to), ...(d.fields || []).filter(f => f && f.ref).map(f => f.ref)].forEach(t => { const td = dataById(t); if (td && !ids.has(t) && modOf(td)) out.set(t, td); })); return [...out.values()]; };
  const fli = st => `<li><a href="#/feature/${esc(st.id)}">${esc(featureShort(st))}</a></li>`;
  const rinfo = RL.map(r => `<div class="info" data-info="r:${esc(r.id)}" hidden><h4>${esc(r.name)}<code>${esc(r.id)}</code></h4>${BLKS.map(m => { const sts = stsOf(m).filter(st => st.role === r.id); return sts.length ? `${MODS.length ? `<h5>${esc(m.name)}</h5>` : ''}<ul>${sts.map(fli).join('')}</ul>` : ''; }).join('')}</div>`).join('');
  const xinfo = EXTS.map(x => { const sts = ST.filter(st => (x.features || []).includes(st.id)); return `<div class="info" data-info="${esc(x.id)}" hidden><h4>${esc(x.name)}<code>${esc(x.id)}</code></h4><p class="note">${esc(x.does || '')}</p>${x.down ? `<h5>不通時</h5><p class="note">${esc(x.down)}</p>` : ''}${sts.length ? `<h5>用到它的功能</h5><ul>${sts.map(fli).join('')}</ul>` : ''}</div>`; }).join('');
  const hli = (h, dir) => `<li>${esc(h.p.name)}按「${esc(h.a.label)}」${dir === 'out' ? `→ ${esc(h.to.name)}的${esc(h.data.name)}` : `（${esc(h.from.name)}）→ ${esc(h.data.name)}`}</li>`;
  const info = rinfo + xinfo + BLKS.map(m => { if (m.sys) return `<div class="info" data-info="sys" hidden><h4>${esc(m.name)}</h4><p class="note"><a data-mod="sys">看資料關係</a></p><h5>資料</h5><ul>${own(m).map(d => `<li><a href="#/data/${esc(d.id)}">${esc(d.name)}</a></li>`).join('')}</ul></div>`;
    const outs = HANDOFFS.filter(h => h.from === m), ins = HANDOFFS.filter(h => h.to === m), xr = xref(m);
    return `<div class="info" data-info="${m.id}" hidden><h4>${esc(m.name)}<code>${esc(m.id)}</code></h4>${m.owner ? `<p class="note">負責：${esc(ownerName(m))}</p>` : ''}<p class="note"><a data-mod="${m.id}">看這一塊的資料關係</a></p><h5>資料</h5><ul>${own(m).map(d => `<li><a href="#/data/${esc(d.id)}">${esc(d.name)}</a></li>`).join('')}</ul>${outs.length ? `<h5>交給別塊（${outs.length}）</h5><ul>${outs.map(h => hli(h, 'out')).join('')}</ul>` : ''}${ins.length ? `<h5>別塊交進來（${ins.length}）</h5><ul>${ins.map(h => hli(h, 'in')).join('')}</ul>` : ''}${xr.length ? `<h5>引用別塊的資料</h5><ul>${xr.map(d => `<li>${esc(d.name)}（${esc(modOf(d).name)}）</li>`).join('')}</ul>` : ''}</div>`; }).join('');
  return `<div class="relwrap" data-mp="all">${svg}
<div class="zoom"><button type="button" data-z="in" title="放大">＋</button><button type="button" data-z="out" title="縮小">－</button><button type="button" data-z="fit" title="符合畫面">⤢</button></div>
<div class="relpanel" hidden>${info}</div></div>`;
}
// 關係頁：分了模組，先看模組圖（一塊一個框、線是交接），點進一塊再看它的資料；沒分模組照舊一張圖
// 關係頁兩層：先看整體圖（角色、模組或這套系統、外部系統），點進一塊再看它的資料；沒分模組的第二層就是整套的「資料關係」
const relPane = () => `<div class="relbox" data-pane="rel" hidden><div class="mchips"><a href="#/data/rel" data-mc="all">整體</a>${MODS.length ? MODS.map(m => `<a href="#/data/rel/${esc(m.id)}" data-mc="${esc(m.id)}">${esc(m.name)}</a>`).join('') : '<a href="#/data/rel/sys" data-mc="sys">資料關係</a>'}</div>
${modMap()}
${MODS.length ? MODS.map(m => relMapAll(J.data.filter(d => modOf(d) === m)).replace('<div class="relwrap">', `<div class="relwrap" data-mp="${esc(m.id)}" hidden>`)).join('\n') : relMapAll().replace('<div class="relwrap">', '<div class="relwrap" data-mp="sys" hidden>')}</div>`;
// ── 五頁同一個版型：一列一項，照資料分段，點列開對話框 ──
const secRow = (name, id, n) => `<tr class="mh"><td colspan="${n}">${esc(name)}${id ? `<code>${esc(id)}</code>` : ''}</td></tr>`;
const byData = (items, keyOf, rowFn, ncol) => { let lastM = null; return [...DATA_ORDER, null].map(d => { const its = items.filter(x => keyOf(x) === d); if (!its.length) return '';
  const m = d ? modOf(d) : null, mr = m && m !== lastM ? modRow(m, ncol) + '\n' : ''; if (m) lastM = m;
  return mr + secRow(d ? d.name : '整套系統', d ? d.id : '', ncol) + '\n' + its.map(rowFn).join('\n'); }).filter(Boolean).join('\n'); };
const listCard = (head, rows, ncol) => `<div class="card tbl"><table class="olist"><tr>${head}</tr>\n${rows || `<tr class="emptyrow"><td colspan="${ncol}">沒有資料</td></tr>`}</table></div>`;
// 資料頁分兩個頁籤（2026-10-08 使用者定）：列表（預設）／關係圖。兩個都填滿畫面：
// 列表在表格裡捲、表頭固定；關係圖整塊撐滿。網址 #/data＝列表、#/data/rel＝關係圖（舊的 #/rel 也進關係圖）。
// 頁籤和兩個 pane 都是 .view 的直接子元素——.view.fill>.tbl／.view.fill>.relwrap 的填滿規則才吃得到。
// 資料頁（使用者 2026-10-12 定）：兩個頁籤，資料（表，預設，#/data）／關係（圖，#/data/rel）。
//   表跟功能頁同一個形狀、視角換成資料：一列一種資料，看它的生命週期、哪些功能動它、在哪幾頁、幾條規則守它。從屬的資料不另列（在主資料的對話框裡）。
//   主要資料在上、其他資料在下。點一列開那種資料的對話框（欄位、引用、規則）。資料多了也就是列多，表會捲、表頭固定
const statesOf = d => (d.states && d.states.length) ? d.states : (((d.fields || []).find(f => f && f.state) || {}).options || []);
const lifeChain = d => { const ss = statesOf(d); return ss.length ? ss.map(o => `<b class="ovstate${o.off ? ' off' : ''}">${esc(o.text)}</b>`).join('<span class="dim2 arr">→</span>') : '<span class="none">—</span>'; };
// 動到這種資料的功能：跟 --feature、重驗同一個範圍（scopeOf）。資料頁那一欄、資料對話框、--impact 都用它
const touchesData = (st, d) => scopeOf(J, st).base.has(d.id);
const dataRow = d => { const kids = kidsOf(d), nst = ST.filter(st => touchesData(st, d)).length, pgs = pagesOfData(d).filter(p => p.kind !== 'widget'), ws = pagesOfData(d).filter(p => p.kind === 'widget'), rs = prinOfData(d).filter(p => ruleKind(p) === '業務邏輯'), tested = rs.filter(guardOf).length, nf = (d.fields || []).length + kids.reduce((s, k) => s + (k.fields || []).length, 0);
  return `<tr class="orow" id="data-${esc(d.id)}" data-code="${esc(d.id)}"><td class="key">${esc(d.name)}</td><td class="lc">${lifeChain(d)}</td><td class="pgs">${[...pgs, ...ws].length ? [...pgs, ...ws].map(p => `<a class="lnk" href="#/data/${esc(p.id)}">${esc(p.name)}</a>`).join('、') : '<span class="none">—</span>'}</td><td class="nowrap">${nst || '<span class="none">—</span>'}</td><td class="nowrap">${rs.length ? `${rs.length}${tested ? `<span class="dim2">${tested} 有測試</span>` : ''}` : '<span class="none">—</span>'}</td><td class="nowrap">${nf}</td></tr>`; };
const dataRows = () => { if (MODS.length) return MODS.map(m => { const ds = MAIN.filter(d => modOf(d) === m); return ds.length ? modRow(m, 6) + '\n' + ds.map(dataRow).join('\n') : ''; }).filter(Boolean).join('\n');
  const main = MAIN.filter(d => DCLASS[d.id] === 'main'), other = MAIN.filter(d => DCLASS[d.id] !== 'main');
  return [main.length ? secRow('主要資料', '', 6) + '\n' + main.map(dataRow).join('\n') : '', other.length ? secRow('其他資料', '', 6) + '\n' + other.map(dataRow).join('\n') : ''].filter(Boolean).join('\n'); };
// ── 詞彙（2026-10-15 使用者定）：資料、狀態、角色、模組的名字自動收；terms 只補不是任何東西名字的詞（牌價、才數）和別名（員工、手冊、舊畫面的說法）
const TERMS = J.terms || [];
const GLOSS = (() => { const m = new Map(), get = w => { if (!m.has(w)) m.set(w, { w, kinds: [], means: [], aliases: [], mod: null, href: '', basis: [], term: null }); return m.get(w); };
  J.data.forEach(d => { const g = get(d.name), fs_ = (d.fields || []).map(cell); g.kinds.push('資料'); g.means.push(d.life || `${({ main: '主要資料', made: '過程中產生的資料', pick: '被選來用的資料' })[DCLASS[d.id]] || '從屬的資料'}；欄位：${fs_.slice(0, 6).map(f => f.text).join('、')}${fs_.length > 6 ? '…' : ''}`); g.mod = g.mod || modOf(d); g.href = g.href || `#/data/${d.id}`; });
  const S = new Map(); J.data.forEach(d => statesOf(d).forEach(o => { if (!S.has(o.text)) S.set(o.text, []); S.get(o.text).push(d); }));
  S.forEach((ds, w) => { const g = get(w); g.kinds.push('狀態'); g.means.push(`${ds.map(d => d.name).join('、')}的狀態`); g.mod = g.mod || modOf(ds[0]); });
  MODS.forEach(mo => { const g = get(mo.name); g.kinds.push('模組'); g.means.push(`${mo.owner ? `${ownerName(mo)}負責；` : ''}資料：${J.data.filter(d => modOf(d) === mo).map(d => d.name).join('、')}`); g.mod = g.mod || mo; });
  J.roles.forEach(r => { const g = get(r.name), n = J.features.filter(st => st.role === r.id).length; g.kinds.push('角色'); g.means.push(n ? `做 ${n} 條功能` : '系統的使用者'); });
  TERMS.forEach(t => { const g = get(t.text); if (!g.kinds.length) g.kinds.push('詞'); if (t.means) g.means.push(t.means); g.aliases.push(...(t.aliases || [])); g.basis.push(...(Array.isArray(t.basis) ? t.basis : t.basis ? [t.basis] : [])); if (t.data && !g.mod) g.mod = modOf(dataById(t.data)); g.term = t; });
  const KO = ['資料', '詞', '狀態', '模組', '角色'];
  return [...m.values()].sort((a, b) => ((a.mod ? MODS.indexOf(a.mod) : 999) - (b.mod ? MODS.indexOf(b.mod) : 999)) || (KO.indexOf(a.kinds[0]) - KO.indexOf(b.kinds[0])) || a.w.localeCompare(b.w, 'zh-Hant')); })();
const ALIAS_OF = new Map(GLOSS.flatMap(g => g.aliases.map(a => [a, g.w])));
// 一段文字裡用了哪些別名（別名是正式詞的一部分時不算：「應收」在「應收帳款」裡、「本色」在「鋁本色」裡，先遮掉包含它的正式詞再找）
const ALIAS_LONGER = (() => { const words = [...new Set([...GLOSS.map(g => g.w), ...ALIAS_OF.keys(), ...J.data.flatMap(d => (d.fields || []).map(cell).map(f => f.text)).filter(Boolean), ...J.pages.flatMap(p => [p.name, ...(p.actions || []).map(a => typeof a === 'object' ? a.label : a)]).filter(Boolean)])];   // 別名也遮：「自備玻璃」在「客自備玻璃」裡；按鈕名、頁名也遮：「留停」在「開始留停」裡
  // 也遮跟它重疊的詞：「下訂」不該在「底下訂單」裡算到（先遮掉「訂單」）。不遮它自己的一部分（「退貨訂單」裡的「訂單」）
  return new Map([...ALIAS_OF.keys()].map(a => [a, words.filter(w => w !== a && !a.includes(w) && [...w].some(ch => a.includes(ch))).sort((x, y) => y.length - x.length)])); })();
const aliasesIn = txt => { const out = []; if (!txt) return out; const base = String(txt).replace(/「[^」]*」/g, '□');   // 「」裡是照抄手冊或畫面的字，不算
  ALIAS_OF.forEach((w, a) => { let t2 = base; ALIAS_LONGER.get(a).forEach(x => { t2 = t2.split(x).join('□'); }); const n = t2.split(a).length - 1; if (n) out.push({ a, w, n }); }); return out; };
const glossRow = g => `<tr><td class="key">${g.href ? `<a class="lnk" href="${g.href}">${esc(g.w)}</a>` : esc(g.w)}</td><td>${esc(g.kinds.join('、'))}</td><td>${esc(g.means.join('；'))}${g.basis.length ? `<small class="dim2 gbasis">依據：${esc(g.basis.join('；'))}</small>` : ''}</td><td>${g.aliases.length ? esc(g.aliases.join('、')) : '<span class="none">—</span>'}</td></tr>`;
const glossRows = () => { if (!MODS.length) return GLOSS.map(glossRow).join('\n'); let cur; return GLOSS.map(g => { const k = g.mod ? g.mod.id : '_', head = k !== cur ? `<tr class="mh mod"><td colspan="4">${g.mod ? esc(g.mod.name) : '整套系統'}${g.mod && g.mod.owner ? `<small>負責：${esc(ownerName(g.mod))}</small>` : ''}</td></tr>` : ''; cur = k; return head + glossRow(g); }).join('\n'); };
const dataView = `<section class="view fill" data-view="data" data-title="資料" hidden>
<div class="tabs dtabs" role="tablist"><button type="button" role="tab" class="tab on" data-dtab="list">資料</button><button type="button" role="tab" class="tab" data-dtab="rel">關係</button><button type="button" role="tab" class="tab" data-dtab="term">詞彙</button></div>
${listCard('<th>資料</th><th>生命週期</th><th>頁面</th><th>功能</th><th>業務邏輯</th><th>欄位</th>', dataRows(), 6).replace('<div class="card tbl">', '<div class="card tbl" data-pane="list">')}
${relPane()}
${listCard('<th>詞</th><th>種類</th><th>是什麼</th><th>別名（不要說成）</th>', glossRows(), 4).replace('<div class="card tbl">', '<div class="card tbl" data-pane="term" hidden>')}
</section>`;
const pageView = `<section class="view" data-view="page" data-title="頁面" hidden>
${listCard('<th>狀態</th><th>頁面</th><th>做到哪</th><th>打開</th><th>程式</th>', byData(J.pages, p => dataById(p.data), pageRow, 5), 5)}
</section>`;
// ── 規則不另外一頁（2026-10-13 使用者定）：它是功能的規格，看功能對話框的業務邏輯、權限、工程做法；照資料看在資料的對話框 ──

// ── 權限：一個動作一列，每個角色一欄；照資料分段 ──
const permRows = [];
// 對話框裡的按鈕也列（商品對話框的儲存、刪除；客戶對話框的儲存、刪除），排在打開它的那一頁後面；沒有按鈕的對話框不另列
const PERM_PAGES = PAGES.flatMap(p => [p, ...J.pages.filter(w => w.kind === 'widget' && (w.used_by || [])[0] === p.id && actsOf(w).length)]);
for (const p of PERM_PAGES) { const d = dataById(p.data), host = p.kind === 'widget' ? pageById((p.used_by || [])[0]) : null, viewRoles = p.roles || (host && host.roles) || dataRoles(d);
  permRows.push({ d, p, label: '查看', roles: viewRoles, scope: p.scope || {} });
  for (const a of actsOf(p)) permRows.push({ d, p, label: a.label, roles: a.roles || viewRoles }); }
const permView = `<section class="view" data-view="perm" data-title="權限" hidden>
<div class="card tbl"><table>
<tr><th>頁面</th><th>動作</th>${J.roles.map((r, i) => `<th class="c" style="color:${roleColor(i)}">${esc(r.name)}</th>`).join('')}</tr>
${(() => { const cntP = {}; permRows.forEach(r => { cntP[r.p.id] = (cntP[r.p.id] || 0) + 1; }); const sp = new Set(); let lastD = null, lastM = null; const NC = 2 + J.roles.length;
  return DATA_ORDER.flatMap(d => permRows.filter(r => r.d === d)).map(r => { const fp = !sp.has(r.p.id); sp.add(r.p.id); const m = r.d !== lastD ? modOf(r.d) : null, mr = m && m !== lastM ? modRow(m, NC) : ''; if (m) lastM = m; const sec = r.d !== lastD ? mr + `<tr class="mh"><td colspan="${NC}">${esc(r.d.name)}<code>${esc(r.d.id)}</code>${aboutRule(r.d, 'roles') ? `<span class="mhr">${ruleChip(aboutRule(r.d, 'roles').id)}<a class="ovlk" href="#/infer/${esc(aboutRule(r.d, 'roles').id)}">${esc(aboutRule(r.d, 'roles').text)}</a></span>` : ''}</td></tr>\n` : ''; lastD = r.d;
    return sec + `<tr>${fp ? `<td rowspan="${cntP[r.p.id]}" class="key">${esc(r.p.name)}</td>` : ''}<td>${esc(r.label)}</td>${J.roles.map(ro => `<td class="c">${r.roles.includes(ro.id) ? '✓' : ''}${r.scope && r.scope[ro.id] ? `<div class="scope">${esc(r.scope[ro.id])}</div>` : ''}</td>`).join('')}</tr>`; }).join('\n'); })()}
</table></div>
</section>`;

// ── 推論管理：照功能分段的一張表。推論是東西身上的標記：一列一樣東西（功能、資料、欄位、頁、動作、權限、業務邏輯、工程做法、數值），
//    功能那一列是段落頭（句子、頁面、做出來了沒、錯誤／正確一次翻整個功能）。表上只有概念：編號、狀態、種類、一句話、在哪、回答鈕；細節在對話框。
//    網頁是靜態的，回答不改 json：先收進「你的回答」，一次複製給 AI ──
const iHead = r => `${r.kind}${r.no ? ' ' + r.no : ''}：${r.text}（${r.code}）`;
const dSec = (h, body) => body ? `<section class="dsec"><h3>${h}</h3>${body}</section>` : '';
// 細節隨時問：一項的對話框底下一顆問 AI（段落不再各有一顆）
const dAsk = (head, h, body) => dSec(h, body);
// 一項的例子＝驗它的那幾步（案例的先準備、做什麼、應該看到），不另外存；人看例子比看規則準
const exStepsOf = code => CASES.flatMap(c => (c.steps || []).map((s, i) => ({ c, s, i })).filter(x => (x.s.verifies || []).includes(code)));
const exHtml = code => { const xs = exStepsOf(code); return xs.length ? `<ol class="exl">${xs.map(({ c, s, i }) => `<li><dl class="idl"><dt>情況</dt><dd>${esc(c.given)}</dd><dt>做什麼</dt><dd>${esc(s.do)}</dd><dt>應該看到</dt><dd>${esc(s.see)}</dd></dl><small class="dim2"><a class="ovlk" href="#/mod/${esc(c.feature)}/check">案例〈${esc(c.title)}〉第 ${i + 1} 步</a></small></li>`).join('')}</ol>` : ''; };
const tryPages = st => featurePages(st).filter(p => p.kind !== 'widget').map(p => `<a class="lnk" href="${pgHref(p)}">${esc(p.name)}</a>`).join('、');
const fnHead = st => `功能 ${st.n}：${featureText(st)}（${st.id}）`;
// 問 AI：複製這一項，人貼到對話裡、接著寫想問或想改的（AI 判斷是問題還是決定）
const askOf = r => `關於${r.kind}：${r.text}（${r.code}）`;
const askRow = r => `<button type="button" class="ib" data-copy="${esc(askOf(r))}">複製問 AI</button>`;
// AI 推論的（2026-10-21 使用者：狀態只有人決定的、AI 推論的兩種，不另外分一類）：決策頁第二個頁籤列上面面板那個「AI 推論的」的每一項，數字一樣。
//   照功能收在一起（2026-10-22 使用者：同功能的收在一起），一條功能一列標題；一條功能裡影響大、AI 沒依據的在前（做那條功能前 AI 會先問），其餘字淡一點（看過說對就好，工程做法是 AI 定的）。還沒定的數值也是 AI 推論的，一起列
const AINF = (() => { const ord = new Map(ST.map((st, i) => [st, i])), all = INF.filter(r => r.ans && r.state === 'ask');
  return all.map((r, i) => ({ r, i })).sort((a, b) => ((a.r.st ? ord.get(a.r.st) : 1e9) - (b.r.st ? ord.get(b.r.st) : 1e9)) || ((askQ(a.r) ? 0 : 1) - (askQ(b.r) ? 0 : 1)) || (a.i - b.i)).map(x => x.r); })();
const ASKS = AINF.filter(askQ);
const askWhoOf = r => { if (r.num && r.obj.ask) return askName(r.obj.ask); const m = r.st ? modOf(featureData(r.st)) : null; return askName((m && m.owner) || 'pm'); };
const ainfTool = AINF.length ? `<div class="qtool dtool">${selBox('d-data', '資料', [['', '全部'], ...DATA_ORDER.filter(d => AINF.some(r => r.d === d)).map(d => [d.id, d.name])])}${selBox('d-fn', '功能', [['', '全部'], ...ST.filter(st => AINF.some(r => r.st === st)).map(st => [st.id, featureShort(st)])])}${selBox('d-kind', '種類', [['', '全部'], ...KIND_ORD.filter(k => AINF.some(r => r.kind === k)).map(k => [k, k])])}</div>` : '';
const ainfCard = tabCard({ bare: true, notabs: true, h3: `AI 推論的<small>${AINF.length} 項</small>`, groups: modGroups(AINF, r => r.st ? modOf(featureData(r.st)) : null), pill: xs => xs.length,
  top: ainfTool + (AINF.length ? `<p class="onote">還沒有人決定、照 AI 推論的在做的每一項，照功能收在一起。一條功能裡影響大、AI 沒依據的在前（共 ${ASKS.length} 項），做那條功能前 AI 會先問；字淡的看過說對就好（工程做法是 AI 定的）。想改哪一項，按「複製問 AI」貼到對話裡，後面寫要怎麼做。</p><p class="oempty dempty" hidden>沒有符合的</p>` : ''),
  cols: ['c-no', 'c-kind', '', 'c-alt', 'c-ask', 'c-ocp'], head: ['#', '種類', 'AI 的推論', '另一個做法', '問誰', ''],
  gh: r => ({ key: r.st ? r.st.id : '', html: r.st ? `<a class="lnk" href="#/infer/${esc(r.st.id)}">${esc(featureShort(r.st))}</a><small>${AINF.filter(x => x.st === r.st).length} 項</small>` : `整套系統<small>${AINF.filter(x => !x.st).length} 項</small>` }),
  row: (r, n, mid) => `<tr class="orow${askQ(r) ? '' : ' orest'}" data-m="${mid}" data-d="${r.d ? esc(r.d.id) : ''}" data-f="${r.st ? esc(r.st.id) : ''}" data-k="${esc(r.kind)}"><td class="dim2">${n}</td><td class="c-kind">${esc(r.kind)}</td><td>${esc(r.text)}</td><td>${r.alt && (r.alt.text || r.alt.effect) ? `${esc(r.alt.text || '')}${r.alt.effect ? `<small class="ofor">選它會：${esc(r.alt.effect)}</small>` : ''}` : '<span class="none">—</span>'}</td><td>${esc(askWhoOf(r))}</td><td class="c-ops">${askRow(r)}</td></tr>`,
  empty: '都是人決定的' });
// 決策頁一張卡（2026-10-21 使用者：算好高度用內部捲軸；不要兩層頁籤，切換放在頁籤右邊）：
//   一排模組頁籤（分了模組才有），右邊切換「待決定／AI 推論的」；切換時頁籤上的數字跟著換。表用剩下的高度、在卡裡捲、表頭固定。開頁停在有東西的那一種
const DSECS = [{ t: '待決定', xs: OPEN, mOf: openMod, html: openCard }, { t: 'AI 推論的', xs: AINF, mOf: r => r.st ? modOf(featureData(r.st)) : null, html: ainfCard }];
const dDef = OPEN.length ? 0 : 1;
const decCard = (() => { const noMod = DSECS.some(sc => sc.xs.some(x => !sc.mOf(x))), mids = MODS.length ? [{ id: '', name: '全部' }, ...MODS.map(m => ({ id: m.id, name: m.name })), ...(noMod ? [{ id: '_', name: '整套系統' }] : [])] : [];
  const cnt = (sc, id) => !id ? sc.xs.length : sc.xs.filter(x => { const m = sc.mOf(x); return id === '_' ? !m : m && m.id === id; }).length;
  const tabs = mids.map((t, i) => `<button type="button" role="tab" class="tab${i ? '' : ' on'}" data-om="${t.id}">${esc(t.name)}<span class="pill" data-p0="${cnt(DSECS[0], t.id)}" data-p1="${cnt(DSECS[1], t.id)}">${cnt(DSECS[dDef], t.id)}</span></button>`).join('');
  const seg = `<div class="fseg" role="group" aria-label="看哪一種">${DSECS.map((sc, i) => `<button type="button" class="${i === dDef ? 'on' : ''}" data-dsec="${i}">${sc.t} ${sc.xs.length}</button>`).join('')}</div>`;
  const sums = MODS.length ? MODS.map(m => `<p class="osum" data-sm="${m.id}" hidden>${openSum({ m, xs: OPEN.filter(x => openMod(x) === m) })}</p>`).join('') : '';
  return `<article class="card ovbox ocard dcard"><div class="tabs otabs dcbar" role="tablist"><div class="dcmods">${tabs}</div><div class="fright">${seg}</div></div>${sums}${DSECS.map((sc, i) => `<div class="dpane" data-dspane="${i}"${i === dDef ? '' : ' hidden'}>${sc.html}</div>`).join('')}</article>`; })();
// 兩頁（2026-10-15 使用者定）：人的兩件事各一頁，版本是首頁（打開先問的是現在做到哪）。決策＝還有什麼要決定（推論、待決答的）；版本＝下一版有什麼、能不能上線（驗收、改動）
const modView = `<section class="view fill" data-view="ver" data-title="版本">
<div class="ovwrap">
${pgCard(PG_CHECK)}
${verCard}
${chgCard}
${scrCard}
</div>
</section>
<section class="view fill" data-view="mod" data-title="決策">
<div class="ovwrap">
${pgCard(PG_INFER)}
${decCard}
</div>
${(J.system.out || []).length ? `<article class="card ovbox"><details class="idet"><summary>先不做 ${J.system.out.length} 項</summary><ul class="olist">${J.system.out.map(o => `<li>${esc(o.text)}${o.why ? `<small>${esc(o.why)}</small>` : ''}</li>`).join('')}</ul></details></article>` : ''}
</section>
`;
const askBtn = (head, q) => `<button type="button" class="ib" data-copy="${esc(`${head}\n${q}`)}">複製問 AI</button>`;
// 一項的對話框：功能、在哪、影響、測試；例子、原因、另一個做法、來龍去脈、對到的觀念、演變，各能問 AI。鈕在底下
const iDialog = r => { const o = r.obj, st = r.st, head = iHead(r), basis = Array.isArray(o.basis) ? o.basis : o.basis ? [o.basis] : [], dec = o.mark === 'dec' && o.decided ? o.decided : null;
  return `<template id="dlg-${esc(r.code)}" data-head="${esc(head)}">
<h2 class="ds">${esc(r.text)}</h2>
<dl class="dmeta"><dt>狀態</dt><dd><span class="qst st-${r.state}">${STATE[r.state]}</span>${r.origin ? `<small class="dim2">${r.origin === 'dec' && o.decided && o.decided.who ? esc(whoName(o.decided.who)) + '決定的' : ORIGIN[r.origin]}</small>` : ''}${r.defer ? '<small class="dim2">先不決定</small>' : ''}</dd><dt>種類</dt><dd>${r.kind}${r.name ? `：${esc(r.name)}` : ''}</dd>${st ? `<dt>功能</dt><dd><a class="lnk" href="#/infer/${esc(st.id)}">${esc(featureShort(st))}</a><small class="dim2">${esc(featureText(st))}</small></dd>` : ''}${['業務邏輯', '工程做法', '權限', '頁面動作'].includes(r.kind) ? `<dt>測試</dt><dd>${r.guard ? `<code>${esc(r.guard)}</code>` : '<span class="none">還沒有</span>'}</dd>` : ''}</dl>
${dSec('例子', exHtml(r.code))}
${basis.length ? dSec('根據', `<ul class="dlist">${basis.map(q => `<li>${/^(原型|畫面)[：:]/.test(q) ? esc(q) : `「${esc(q)}」`}</li>`).join('')}</ul>`) : ''}
${dec ? dSec('決定', `<dl class="idl"><dt>誰定的</dt><dd>${esc(whoName(dec.who))}</dd><dt>哪天</dt><dd>${esc(dec.date || '')}</dd><dt>理由</dt><dd>${esc(dec.reason || '')}</dd></dl>`) : ''}
${r.num ? dSec('要定什麼', `<p>${esc(r.text)}</p>`) : !basis.length && !dec && o.reason ? dSec('AI 的理由', `<p>${esc(o.reason)}</p>`) : ''}
${r.alt && (r.alt.text || r.alt.effect) ? dSec(dec ? '沒選的做法' : '另一個做法', `<p>${esc(r.alt.text || '')}</p>${r.alt.effect ? `<p class="dim">選它會怎樣：${esc(r.alt.effect)}</p>` : ''}`) : ''}
${o.kp ? dSec('對到的觀念', `<p>${esc(o.kp)}</p>`) : ''}
</template>
<template id="btn-${esc(r.code)}">${askRow(r)}</template>`; };
// 功能的對話框：頁面、做出來了沒、它路徑上的每一樣東西（點了開那一項）、演變。鈕：錯誤／正確（一次翻整個功能）
// 功能的對話框＝這條功能展開的全部：資料、頁面是好幾條功能共用的，規格是這條功能自己的：業務邏輯、工程做法、權限、驗收案例（2026-10-21 使用者定，跟投影片同一個分法）。
// 按鈕、原則、數值每一列帶狀態；AI 推的那一列有鈕能答、點了開那一項。你講的那一列是人決定的，沒有鈕。資料、欄位、頁不單獨答，跟著功能
const srcChip = '<span class="qst st-ok">' + STATE.ok + '</span>';
const fnDatas = st => { const ids = new Set(); featurePages(st).forEach(p => { ids.add(p.data); actsOf(p).filter(a => !a.feature || a.feature === st.id).forEach(a => { (a.turns || []).forEach(t => { if (t.data) ids.add(t.data); }); (a.makes || []).forEach(x => ids.add(x)); }); }); return DATA_ORDER.filter(d => ids.has(d.id)); };
const fnRoles = st => { const rs = new Set(); featurePages(st).filter(p => p.kind !== 'widget').forEach(p => (p.roles || dataRoles(dataById(p.data))).forEach(r => rs.add(r))); return [...rs]; };
// 業務邏輯、權限、工程做法的頁籤多一欄測試（2026-10-13：規則頁拿掉，測試看這裡）
const testTd = r => `<td class="nowrap">${r && r.guard ? `<code>${esc(r.guard)}</code>` : r && !r.num && !OBJ_KINDS.includes(r.kind) ? '<span class="none">還沒有</span>' : ''}</td>`;
const infRow = (r, text, tc, cls) => `<tr${cls ? ` class="${cls}"` : ''} data-open="${esc(r.code)}" data-code="${esc(r.code)}" data-say="${esc(r.text)}"><td><span class="qst st-${r.state}">${STATE[r.state]}</span></td><td>${text}</td>${tc ? testTd(r) : ''}<td class="c-ops">${r.ans ? askRow(r) : ''}</td></tr>`;
const srcRow = (text, say, cls, tc) => `<tr${cls ? ` class="${cls}"` : ''} data-say="${esc(say || '')}"><td>${srcChip}<small class="dim2">${ORIGIN.src}</small></td><td>${text}</td>${tc ? '<td></td>' : ''}<td class="c-ops"></td></tr>`;
const TEST_TABS = ['業務邏輯', '權限', '工程做法'];
const specTbl = (rows, tc) => `<table class="dtbl"><colgroup><col class="c-st"><col>${tc ? '<col class="c-test">' : ''}<col class="c-ans2"></colgroup><thead><tr><th>狀態</th><th>內容</th>${tc ? '<th>測試</th>' : ''}<th></th></tr></thead><tbody>${rows.join('')}</tbody></table>`;
// 功能對話框的頁籤：資料、頁面，再來是規格（業務邏輯、工程做法、權限、驗收案例）；數字是那一頁 AI 要問你幾件（資料、欄位、頁不單獨答，不算）。數值放在業務邏輯
const SPEC_TABS = ['業務邏輯', '工程做法', '驗收案例'];
const fnTabItems = (st, own) => ({ '頁面': INF.filter(r => r.st === st && r.kind === '頁面動作'), '業務邏輯': [own, ...INF.filter(r => r.st === st && (r.kind === '業務邏輯' || r.num))].filter(Boolean), '工程做法': INF.filter(r => r.st === st && r.kind === '工程做法'), '權限': INF.filter(r => r.kind === '權限' && r.st === st) });
// 這一頁的事問誰：頁面動作問做這個功能的人（功能的 role）；業務邏輯問做這件事的人，最後拍板的人定；權限問拍板的人；數值問寫了 ask 的人；工程做法是 AI 定的
const askWho = (st, t) => { const doers = st.role && st.role !== 'system' ? [roleName(st.role)] : fnRoles(st).map(roleName), dec = DECIDER.map(r => r.name), u = a => [...new Set(a)].join('、');
  if (t === '工程做法') return 'AI。你讀一次，學那個觀念';
  if (t === '頁面動作') return u(doers);
  if (t === '業務邏輯') return u([...doers, ...dec]);
  if (t === '數值') { const w = INF.filter(r => r.st === st && r.num && r.obj.ask).map(r => whoName(r.obj.ask)); return u(w.length ? w : dec.length ? dec : doers); }
  return u(dec.length ? dec : doers); };
// 頁籤的英文代號：網址帶它就開那一頁（首頁點一列，開那條功能的「驗收」）
const TAB_KEY = { '資料': 'data', '頁面': 'pages', '權限': 'perm', '業務邏輯': 'biz', '工程做法': 'eng', '驗收案例': 'check' };
// 驗收案例頁籤：先不上的寫原因，和這條功能的驗收案例（可以重複用的劇本）
const checkPane = st => { const c = chkOf(st), cs = casesOf(st);
  return `<div class="fcheck">${st.hold ? `<p class="fhold">先不上：${esc(st.hold)}</p>` : ''}
${cs.length ? `<ol class="cases">${cs.map(caseHtml).join('')}</ol>` : '<p class="none">還沒有驗收案例</p>'}</div>`; };
const fnTabs = (st, own, secs) => { const items = fnTabItems(st, own), list = [...secs.filter(([, rows]) => rows.length), ['驗收案例', null]].map(([t, rows]) => [t, rows, (items[t] || []).filter(askQ).length]);
  const def = Math.max(0, list.findIndex(([, , n]) => n > 0)), ck = list.length - 1, sp = list.findIndex(([t]) => SPEC_TABS.includes(t));
  const fcopy = (t, i) => t === '驗收案例' ? (casesOf(st).length ? `<button type="button" class="ib fcopy" data-fcopy="${i}" data-copy="${esc(fnCasesText(st))}"${i === def ? '' : ' hidden'}>複製問 AI</button>` : '') : `<button type="button" class="ib fcopy" data-fcopy="${i}" data-copytab="${i}" data-tab="${esc(t)}"${i === def ? '' : ' hidden'}>複製問 AI</button>`;
  return `<div class="fcard" data-fn="功能 ${st.n}〈${esc(fnLabel(st))}〉"><div class="tabs ftabs" role="tablist">${list.map(([t, , n], i) => `${i === sp ? '<span class="tgrp">規格</span>' : ''}<button type="button" role="tab" class="tab${i === def ? ' on' : ''}" data-ftab="${i}" data-tabkey="${TAB_KEY[t]}">${t}${n ? `<span class="pill">${n}</span>` : ''}</button>`).join('')}<div class="fright"><div class="fseg" role="group" aria-label="顯示哪些"${def === ck ? ' hidden' : ''}><button type="button" data-fshow="all" class="on">全部</button><button type="button" data-fshow="open">只看 AI 推論的</button></div>${list.map(([t], i) => fcopy(t, i)).join('')}</div></div>
${list.map(([t, rows], i) => `<div class="fpane" data-fpane="${i}"${i === def ? '' : ' hidden'}>${rows ? `${specTbl(rows, TEST_TABS.includes(t))}<p class="fdone" hidden>這一頁都是人決定的。</p>` : checkPane(st)}</div>`).join('')}</div>`; };
const fnDialog = st => { const head = fnHead(st), own = INF.find(r => r.code === st.id);
  // 每個頁籤照狀態排：AI 推論的在上，人決定的在下；同一種照原本的順序
  const byState = (x, y) => STATE_ORD[x.state] - STATE_ORD[y.state];
  const infOf = (kind, code) => INF.find(i => i.kind === kind && i.code === code);
  // 資料：這條功能用到的每種資料一列，底下是 AI 替這條功能加的欄位
  const sc = scopeOf(J, st), fields = INF.filter(r => r.kind === '欄位' && r.st === st), dset = new Set([...DATA_ORDER.filter(d => sc.base.has(d.id)), ...fields.map(r => r.d)]);
  const datas = DATA_ORDER.filter(d => dset.has(d)).flatMap(d => { const r = infOf('資料', d.id), txt = `<a class="lnk" href="#/data/${esc(d.id)}">${esc(d.name)}</a>`;
    return [r ? infRow(r, txt, false, 'fgrp') : srcRow(txt, `「${d.name}」這種資料`, 'fgrp'), ...fields.filter(x => x.d === d).sort(byState).map(x => infRow(x, esc(x.text), false, 'fsub'))]; });
  // 頁面：這條功能用到的每一頁一列，底下是這條功能自己的按鈕（帶 turns 或 makes 的：按了狀態怎麼轉、產生什麼）
  const pages = featurePages(st).flatMap(p => { const r = infOf('頁', p.id), roles = rs => rs.map(roleName).join('、'), pr = p.roles || dataRoles(dataById(p.data));
    const txt = `<a class="lnk" href="#/page/${esc(p.id)}">${esc(p.name)}</a><small class="dim2">${esc(roles(pr))}看得到</small>`;
    const acts = actsOf(p).filter(a => a.id && a.feature === st.id).map(a => ({ a, r: infOf('頁面動作', a.id) })).sort((x, y) => STATE_ORD[x.r ? x.r.state : 'ok'] - STATE_ORD[y.r ? y.r.state : 'ok']).map(({ a, r: ar }) => { const t = `${ar ? esc(ar.text) : esc(a.label)}<small class="dim2">${esc(roles(a.roles || pr))}能按${a.opens ? `・開${esc((pageById(a.opens) || {}).name || a.opens)}` : ''}</small>`; return ar ? infRow(ar, t, false, 'fsub') : srcRow(t, a.label, 'fsub'); });
    return [r ? infRow(r, txt, false, 'fgrp') : srcRow(txt, `「${p.name}」這一頁`, 'fgrp'), ...acts]; });
  const ruleRows = k => INF.filter(r => r.st === st && r.kind === k).sort(byState).map(r => infRow(r, `${esc(r.text)}`, true));
  const ownRow = own ? `<tr data-code="${esc(own.code)}" data-say="要有這個功能"><td><span class="qst st-${own.state}">${STATE[own.state]}</span></td><td>要有這個功能<small class="dim2">${own.why ? esc(own.why) : ''}</small></td>${testTd(null)}<td class="c-ops">${askRow(own)}</td></tr>` : '';
  const bizItems = [own, ...INF.filter(r => r.st === st && (r.kind === '業務邏輯' || r.num))].filter(Boolean).sort(byState);
  const biz = bizItems.map(r => r === own ? ownRow : infRow(r, `${esc(r.text)}`, true)), eng = ruleRows('工程做法');
  // 權限：這條功能用到的每種資料一列（誰能用），底下是只給某些角色看的欄位、管這種資料的權限規則（不管掛在哪條功能）。頁、按鈕誰能看能按在頁面頁籤
  const perm = DATA_ORDER.filter(d => sc.base.has(d.id)).flatMap(d => { const r = infOf('資料', d.id), who = dataRoles(d).map(roleName).join('、');
    const txt = `<a class="lnk" href="#/data/${esc(d.id)}">${esc(d.name)}</a><small class="dim2">${esc(who)}能用</small>`;
    const fr = (d.fields || []).map(cell).filter(f => f.roles).map(f => { const t = `欄位〈${esc(f.text)}〉只有${esc(f.roles.map(roleName).join('、'))}看得到`, fi = f.id && infOf('欄位', `${d.id}.${f.id}`); return fi ? infRow(fi, t, true, 'fsub') : srcRow(t, `欄位〈${f.text}〉只有${f.roles.map(roleName).join('、')}看得到`, 'fsub', true); });
    const rr = INF.filter(x => x.kind === '權限' && x.obj.data === d.id && sc.rules.includes(x.obj)).sort(byState).map(x => infRow(x, esc(x.text), true, 'fsub'));
    return [r ? infRow(r, txt, true, 'fgrp') : srcRow(txt, `「${d.name}」${who}能用`, 'fgrp', true), ...fr, ...rr]; });
  return `<template id="dlg-${esc(st.id)}" data-head="${esc(head)}">
<h2 class="ds">功能 ${st.n}</h2>
<dl class="dmeta"><dt>功能</dt><dd class="ddrow"><span>${st.name ? `<b>${esc(st.name)}</b>　` : ''}${esc(featureText(st))}</span><button type="button" class="ib" data-copyfn="1">複製問 AI</button></dd><dt>誰做</dt><dd>${esc(roleName(st.role))}</dd>${extsOf(st).length ? `<dt>外部系統</dt><dd>${extsOf(st).map(x => `<b>${esc(x.name)}</b>　${esc(x.does)}<small class="dim2">不通時：${esc(x.down)}</small>`).join('<br>')}</dd>` : ''}</dl>
${fnTabs(st, own, [['資料', datas], ['頁面', pages], ['權限', perm], ['業務邏輯', biz], ['工程做法', eng]])}
</template>
<template id="btn-${esc(st.id)}"></template>`; };
const iQ = r => esc([r.no, r.kind, r.name, r.text, r.code, r.d ? r.d.name : '', r.st ? (r.st.name || '') + ' ' + featureText(r.st) : ''].join(' ').toLowerCase());
const iRow = r => `<tr class="qi st-${r.state}" data-code="${esc(r.code)}" data-st="${r.st ? esc(r.st.id) : ''}" data-d="${r.d ? esc(r.d.id) : ''}" data-head="${esc(iHead(r))}" data-q="${iQ(r)}">
<td class="c-no">${esc(r.no)}</td><td class="c-st"><span class="qst st-${r.state}">${STATE[r.state]}</span></td>
<td class="c-kind">${r.kind}</td>
<td class="c-say"><span class="qt">${esc(r.text)}</span></td>
<td class="c-fn">${r.st ? `<a class="lnk" href="#/infer/${esc(r.st.id)}">${esc(r.st.name || featureShort(r.st))}</a>` : '<span class="none">—</span>'}</td>
<td class="c-dat">${r.d ? `<a class="lnk" href="#/data/${esc(r.d.id)}">${esc(r.d.name)}</a>` : '<span class="none">—</span>'}</td>
<td class="c-ops">${askRow(r)}</td></tr>`;
// 功能那一列：編號、狀態（它路徑上東西裡最差的）、功能、做什麼、底下各幾項、頁面、回答（做出來了的有錯誤／正確）
// 功能那一列（2026-10-21 使用者定：表要有該有的欄位、照資料分段、能用下拉分類）：編號、功能（AI 推論要有的標在名字旁；要問幾件不標在列上，右邊「AI 推論的」那欄已經是紅數字，兩個紅數字講同一件事會被問「為啥」）、誰、做什麼、頁面、驗收、底下各幾項
const fnRow = (st, span) => { const rs = INF.filter(r => r.st === st && r.ans), k = fnState(st), d = featureData(st), pgs = featurePages(st).filter(p => p.kind !== 'widget');
  return `<tr class="qi st-${k}${span ? ' gfirst' : ''}" data-d="${esc(d.id)}" data-m="${esc((modOf(d) || {}).id || '')}" data-role="${esc(st.role || '')}" data-stage="${esc(fnStageKey(st))}" data-code="${esc(st.id)}" data-head="${esc(fnHead(st))}" data-q="${esc([st.n, st.name || '', featureText(st), st.id, ...rs.map(r => r.text + ' ' + r.code)].join(' ').toLowerCase())}">
<td class="c-no">${st.n}</td><td class="c-fn2"><b>${esc(st.name || '')}</b>${st.mark === 'ai' ? `<span class="qst st-ai fnai">${STATE.ask}</span>` : ''}</td><td class="c-role">${esc(roleName(st.role))}</td><td class="c-say"><span class="qt" title="${esc(featureText(st))}">${esc(featureText(st))}</span></td><td class="c-pg"${pgs.length ? ` title="${esc(pgs.map(p => p.name).join('、'))}"` : ''}>${pgs.length ? esc(pgs.map(p => p.name).join('、')) : '<span class="none">—</span>'}</td><td class="c-stage">${stageTag(st)}</td>${['ask', 'ok'].map(k => { const n = rs.filter(r => r.state === k).length; return `<td class="c-num">${n ? `<b class="n-${k}">${n}</b>` : '<span class="none">—</span>'}</td>`; }).join('')}</tr>`; };
const ORPH = INF.filter(r => !r.st);
const orphState = ORPH.some(r => r.state === 'ask') ? 'ask' : 'ok';
const orphRow = ORPH.length ? `<tr class="qi gfirst st-${orphState}" data-d="_sys" data-code="_sys" data-head="整套系統（_sys）" data-q="${esc(['整套系統', ...ORPH.map(r => r.text + ' ' + r.code)].join(' ').toLowerCase())}"><td class="c-no">—</td><td class="c-fn2"><b>整套系統</b></td><td class="c-role"><span class="none">—</span></td><td class="c-say"><span class="qt">不屬於哪一個功能的原則和工程決定</span></td><td class="c-pg"><span class="none">—</span></td><td class="c-stage"><span class="none">—</span></td>${['ask', 'ok'].map(k => { const n = ORPH.filter(r => r.state === k).length; return `<td class="c-num">${n ? `<b class="n-${k}">${n}</b>` : '<span class="none">—</span>'}</td>`; }).join('')}</tr>` : '';
const orphDialog = ORPH.length ? `<template id="dlg-_sys" data-head="整套系統（_sys）"><h2 class="ds">整套系統</h2>
${dSec('不屬於哪一個功能的', `<table class="dtbl"><colgroup><col class="c-no"><col class="c-st"><col class="c-kind"><col><col class="c-ans2"></colgroup><thead><tr><th>編號</th><th>狀態</th><th>種類</th><th>內容</th><th></th></tr></thead><tbody>${ORPH.slice().sort((a, b) => Number(a.no) - Number(b.no)).map(x => `<tr data-open="${esc(x.code)}" data-code="${esc(x.code)}"><td class="c-no">${esc(x.no)}</td><td><span class="qst st-${x.state}">${STATE[x.state]}</span></td><td class="c-kind">${x.kind}</td><td>${esc(x.text)}</td><td class="c-ops">${askRow(x)}</td></tr>`).join('')}</tbody></table>`)}
</template>` : '';
const cntOf = (st, k) => INF.filter(r => r.st === st && r.ans && r.state === k).length;
// 排法跟系統總覽一樣（ST 的順序）：分了模組先一列模組標題，再照資料分段，一段一列標題（資料名、主要資料／被選來用的、幾條）
const iRows = ST.map((st, i) => { const d = featureData(st), m = MODS.length ? modOf(d) : null;
  const mr = m && (!i || modOf(featureData(ST[i - 1])) !== m) ? `<tr class="qmod" data-m="${esc(m.id)}"><td colspan="8">${esc(m.name)}${m.owner ? `<small>負責：${esc(ownerName(m))}</small>` : ''}</td></tr>` : '';
  const first = !i || featureData(ST[i - 1]) !== d; let n = 0; if (first) while (ST[i + n] && featureData(ST[i + n]) === d) n++;
  const dr = first ? `<tr class="qdat" data-d="${esc(d.id)}" data-m="${esc(m ? m.id : '')}"><td colspan="8"><a class="lnk" href="#/data/${esc(d.id)}">${esc(d.name)}</a><small>${esc(DCLASS_NAME[DCLASS[d.id]] || '從屬')}　${n} 條</small></td></tr>` : '';
  return mr + dr + fnRow(st, first ? n : 0); }).join('\n') + '\n' + orphRow;
// 意圖（2026-10-21）：功能從意圖長出來，功能頁最上面先講這套系統為誰、交出什麼、一定不能錯的、先不做的（json 的 system.purpose、musts、out）
const SYS = J.system || {};
//   那一句永遠看得到；一定不能錯、先不做收在底下，項目多（大系統）就先收起來，點開在卡片裡捲，不擠掉功能表
const nMust = (SYS.musts || []).length, nOut = (SYS.out || []).length;
// 有 system.intents（意圖收斂 v1.3 起）就一件一列：誰｜工作，底下想解決的痛點、明確的產出；沒有就照舊放那一句 purpose
const INTENTS = SYS.intents || [];
const intentRows = INTENTS.length ? `<div class="irows">${INTENTS.map(x => `<div class="irow"><b>${esc(roleName(x.who))}｜${esc(x.job)}</b><dl><dt>想解決的痛點</dt><dd>${x.pain ? esc(x.pain) : '<span class="none">說不出，驗收只對著產出</span>'}</dd><dt>明確的產出</dt><dd>${esc(x.output)}</dd></dl></div>`).join('')}</div>` : '';
const intentCard = INTENTS.length || SYS.purpose || nMust || nOut ? `<article class="card ovbox icard"><h3>意圖</h3><div class="ibody">${intentRows || (SYS.purpose ? `<p class="ipur">${esc(SYS.purpose)}</p>` : '')}
${nMust || nOut ? `<details class="idet"${nMust + nOut <= 8 ? ' open' : ''}><summary>${[nMust ? `一定不能錯 ${nMust} 條` : '', nOut ? `先不做 ${nOut} 項` : ''].filter(Boolean).join('、')}</summary>` : ''}<div class="icols">${(SYS.musts || []).length ? `<div><b>一定不能錯</b><ul>${SYS.musts.map(m => `<li>${esc(m.text)}${m.happened ? `<small>${esc(m.happened)}</small>` : ''}</li>`).join('')}</ul></div>` : ''}${(SYS.out || []).length ? `<div><b>先不做</b><ul>${SYS.out.map(o => `<li>${esc(o.text)}${o.why ? `<small>${esc(o.why)}</small>` : ''}</li>`).join('')}</ul></div>` : ''}</div>${nMust || nOut ? '</details>' : ''}</div></article>` : '';
// 意圖三樣在 意圖.md，網頁不放意圖卡（2026-10-21 使用者定）：標題下只留一句這套系統為誰、做什麼、交出什麼；一定不能錯是規則上的標記，先不做在決策頁
const stageKeys = ['no', 'ok', 'hold', 'ui', 'btn', 'todo', 'noback'].filter(k => ST.some(st => fnStageKey(st) === k));
const inferView = `<section class="view fill" data-view="infer" data-title="功能">
${SYS.purpose ? `<p class="ilead">${esc(SYS.purpose)}</p>` : ''}
<div class="card qcard" data-ver="${esc(LIVE ? LIVE.name : '')}" data-sys="${esc(J.system.name)}">
<div class="qtool"><div class="srch"><input type="search" id="qsearch" placeholder="功能、一句話或程式名" aria-label="搜尋"><span aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg></span></div>${selBox('q-data', '資料', [['', '全部'], ...stDatas.map(d => [d.id, d.name])])}${selBox('q-role', '誰', [['', '全部'], ...stRoles.map(r => [r, roleName(r)])])}${selBox('q-stage', '驗收', [['', '全部'], ...stageKeys.map(k => [k, CHK[k]])])}</div>
<div class="qtw"><table class="qtbl"><colgroup><col class="c-no"><col class="c-fn2"><col class="c-role"><col class="c-say"><col class="c-pg"><col class="c-stage"><col class="c-num"><col class="c-num"></colgroup>
<thead><tr><th>編號</th><th>功能</th><th>誰</th><th>做什麼</th><th>頁面</th><th>驗收</th><th class="c">${STATE.ask}</th><th class="c">${STATE.ok}</th></tr></thead>
<tbody>${iRows}
<tr class="qempty" hidden><td colspan="8">找不到符合的。</td></tr></tbody></table></div>
</div>
</section>
<div class="dlg" id="dlg" hidden><div class="dlgbox" role="dialog" aria-modal="true" aria-labelledby="dlgt"><div class="dlgh"><h2 id="dlgt"></h2><button type="button" class="dlgx" id="dlgx" aria-label="關閉">✕</button></div><div class="dlgc" id="dlgc"></div>
<div class="dlgf"><div class="dlgb" id="dlgb"></div></div></div></div>
<div class="dlg dlg2" id="dlg2" hidden><div class="dlgbox" role="dialog" aria-modal="true" aria-labelledby="dlgt2"><div class="dlgh"><h2 id="dlgt2"></h2><button type="button" class="dlgx" id="dlgx2" aria-label="關閉">✕</button></div><div class="dlgc" id="dlgc2"></div><div class="dlgf"><div class="dlgb" id="dlgb2"></div></div></div></div>
${INF.filter(r => r.kind !== '功能').map(iDialog).join('\n')}
${ST.map(fnDialog).join('\n')}
${orphDialog}
`;

// ── 功能頁：一條功能一列。它同時是「走一遍流程」和「驗收」的清單 ──



// ── 計數：AI 推論的、人決定的各幾條 ──
const marked = [];
J.data.forEach(d => { if (d.mark && d.mark !== 'src') marked.push({ mark: d.mark, href: `#/data/d-row-${d.id}` }); d.fields.forEach(f => { const c = cell(f); if (c.mark && c.mark !== 'src') marked.push({ mark: c.mark, href: `#/data/d-row-${d.id}` }); }); });
J.principles.forEach(p => { if (p.mark && p.mark !== 'src') marked.push({ mark: p.mark, href: `#/rule/rule-${p.id}` }); });
J.features.forEach(st => { if (st.mark && st.mark !== 'src') marked.push({ mark: st.mark, href: `#/feature/feature-${st.id}` }); });
J.pages.forEach(p => { if (p.mark && p.mark !== 'src') marked.push({ mark: p.mark, href: `#/page/page-${p.id}` }); });
const firstOf = mk => { const x = marked.find(y => y.mark === mk); return x ? x.href : '#/data'; };
const nAi = marked.filter(x => x.mark === 'ai').length, nDec = marked.filter(x => x.mark === 'dec').length;
const nPages = PAGES.length;

// ── 版面：照 lean-admin 的 AppShell（側欄 w-44 白底、品牌列 h-14、選單 p-2 rounded-md text-sm、頂 bar h-14、內容 p-5）與設計 token ──
const CSS = `
:root{--radius:.375rem;--background:#f0f4f9;--foreground:#17191f;--card:#fff;--muted:#f4f6fa;--muted-foreground:#5f646c;--primary:#17191f;--primary-foreground:#f5f5f1;--border:#e3e8ef;--card-border:#e1e7ef;--input:#d5dbe3;--destructive:#a03a2e;
--table-head:#f7f9fc;--nav-active:#f0f4f9;--nav-active-foreground:#1d3a5c;--nav-active-bar:#3a6596;--nav-hover:#f6f8fb;--spacing-card:24px;
--blue:#3a6596;--green:#2e6b4e;--orange:#8a6418;--gray:#858b94;--violet:#5a4f8c;--ask:#806000;--ask-bg:#fcefb4;--ai:#ad4a1c;--ai-bg:#fadbc8;--ok:#3a6596;--ok-bg:#e4ecf6;--r-sm:calc(var(--radius) - 4px);--r-md:calc(var(--radius) - 2px);--r-lg:var(--radius);--shadow-sm:0 1px 2px rgb(16 24 40/.04),0 2px 8px -2px rgb(16 24 40/.06)}
*{box-sizing:border-box}
html,body{height:100%}
body{margin:0;background:var(--background);color:var(--foreground);font:14px/1.55 Inter,"Noto Sans TC",-apple-system,"PingFang TC",sans-serif;-webkit-font-smoothing:antialiased;font-feature-settings:"tnum"}
code,.code,td.code{font-family:"JetBrains Mono",ui-monospace,SFMono-Regular,Menlo,monospace!important}
a{color:inherit;text-decoration:none}
.shell{display:flex;height:100vh;width:100vw;overflow:hidden}
aside{width:200px;transition:width .2s;flex:none;display:flex;flex-direction:column;overflow:hidden;border-right:1px solid var(--border);background:var(--card)}
.brand{height:56px;flex:none;display:flex;align-items:center;gap:12px;padding:0 20px 0 28px;border-bottom:1px solid var(--border)}
.brand i{width:28px;height:28px;border-radius:6px;background:var(--primary);color:var(--primary-foreground);display:grid;place-items:center;font-size:13px;font-weight:700;font-style:normal;flex:none}
.brand i.logo{width:36px;height:36px;margin:0 -4px;background:none;border-radius:0}.brand i.logo img{width:36px;height:36px;object-fit:contain}.brand i.logo.fit{width:28px;height:28px;margin:0;overflow:visible;display:block;position:relative}.brand i.logo.fit img{display:block}
.brand b{font-size:15px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
nav{flex:1;display:flex;flex-direction:column;gap:2px;overflow:auto;padding:8px}
nav .navg{display:flex;flex-direction:column;gap:2px}
nav .navh{display:flex;align-items:center;gap:12px;width:100%;padding:8px 12px;border:0;background:none;border-radius:var(--r-md);font:inherit;font-size:14px;color:var(--muted-foreground);white-space:nowrap;cursor:pointer;text-align:left;transition:background .15s,color .15s}
nav .navh:hover{background:var(--nav-hover);color:var(--foreground)}
nav .navg.has-on .navh{color:var(--foreground);font-weight:600}
nav .navh svg{width:18px;height:18px;flex:none}nav .navh span{flex:1}
nav .navh .chev{width:16px;height:16px;transition:transform .2s}nav .navg.open .navh .chev{transform:rotate(180deg)}
nav .navc{display:none;flex-direction:column;gap:2px}nav .navg.open .navc{display:flex}
nav a{position:relative;display:flex;align-items:center;gap:8px;padding:8px 12px 8px 44px;border-radius:var(--r-md);font-size:14px;color:var(--muted-foreground);white-space:nowrap;transition:background .15s,color .15s}
nav a:hover{background:var(--nav-hover);color:var(--foreground)}
nav a.navtop{padding:8px 12px 8px 20px;gap:12px}nav a.navtop svg{width:18px;height:18px;flex:none}nav a.navtop>span:first-of-type{flex:1}nav a.navtop.on::before{left:0;height:18px}
.todo{max-width:860px;display:flex;flex-direction:column;gap:12px}.tlead{margin:0 0 4px;font-size:14px;color:var(--foreground)}.tlead small{display:block;margin-top:2px;font-size:12px;color:var(--muted-foreground)}
.th{margin:14px 0 0;font-size:15px;font-weight:600;display:flex;align-items:baseline;gap:8px}.th span{font-size:12px;font-weight:400;color:var(--muted-foreground)}.tnote{margin:-6px 0 0;font-size:13px;color:var(--muted-foreground)}
.q{display:flex;flex-direction:column;gap:10px;padding:14px 16px;background:var(--card);border:1px solid var(--border);border-radius:var(--r-lg);box-shadow:var(--shadow-sm)}
.qh{display:flex;align-items:center;gap:10px;font-size:12px;color:var(--muted-foreground)}.qh code{margin-left:auto;font:12px ui-monospace,SFMono-Regular,Menlo,monospace}
.qn{display:inline-flex;align-items:center;justify-content:center;min-width:22px;height:22px;padding:0 6px;border-radius:999px;background:var(--muted);color:var(--foreground);font-weight:600}
.qs{margin:0;font-size:14px;font-weight:500;line-height:1.6}.qy{margin:-4px 0 0;font-size:13px;line-height:1.6;color:var(--muted-foreground)}
.st{display:inline-block;margin-left:8px;padding:0 8px;border-radius:999px;font-size:12px;font-weight:400;line-height:20px;white-space:nowrap;vertical-align:1px}.st.todo{background:var(--muted);color:var(--muted-foreground)}.st.built{background:#f7f1e3;color:var(--orange)}.st.done{background:#e9f2ed;color:var(--green)}td .st{margin-left:0}
.musts .must{margin:0 0 8px}.musts .must:last-child{margin:0}.musts .must b{font-weight:500}.musts ul{margin:4px 0 0;padding:0;list-style:none}.musts li{display:flex;align-items:center;gap:8px;margin:2px 0;font-size:13px;color:var(--muted-foreground)}.musts li .qst{flex:none}
.who{display:grid;grid-template-columns:auto 1fr;gap:12px 24px;font-size:14px}.who b{font-weight:600;white-space:nowrap}.who ul{margin:0;padding:0;list-style:none}.who li{margin:0 0 4px}.who a:hover{text-decoration:underline;text-underline-offset:3px}
table.features td.say{min-width:240px;font-weight:500}tr.orow{cursor:pointer}tr.orow:hover td{background:var(--nav-hover)}table.olist td.say{min-width:280px}table.olist td.lc{white-space:nowrap}table.olist td.pgs{min-width:140px}
.extstrip{flex:none;padding:6px 0 10px;font-size:13px;color:var(--muted-foreground)}.extstrip b{color:var(--foreground);font-weight:600;margin-right:4px}.extstrip small.dim2{margin-left:4px}.gbasis{display:block;margin-top:2px}.dtabs{flex:none}.dtabs .tab{padding:10px 0;margin-right:28px}.dtabs .tab:first-child{padding-left:0}.view [data-pane][hidden]{display:none!important}nav a .ext{margin-left:4px;font-size:11px;color:var(--muted-foreground)}.ds small.dim2{display:block;margin:2px 0 0;font-size:13px;font-weight:400}
.life{padding:14px 0;border-top:1px solid var(--border)}.life h5{margin:12px 0 6px;font-size:12px;font-weight:600;color:var(--muted-foreground)}.lifel{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px;font-size:13px}.lifel b{font-weight:600}.lifel small.dim2,.lifefn small.dim2{margin-left:8px}.lifeg{margin:18px 0 0;font-size:12px;font-weight:600;color:var(--muted-foreground)}.lifeg:first-of-type{margin-top:0}.musts .happened{margin:2px 0 0;font-size:13px;color:var(--muted-foreground)}.sidel small.dim2{display:block}.fask{flex:none;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 16px;border-bottom:1px solid var(--border);font-size:13px;color:var(--muted-foreground)}.fask[hidden]{display:none}.pst{font-size:13px}.ps-todo{color:var(--muted-foreground)}.ps-ui{color:var(--orange)}.ps-done{color:var(--foreground)}.life:first-of-type{border-top:0;padding-top:4px}.life h4{display:flex;flex-wrap:wrap;align-items:baseline;gap:8px;margin:0 0 6px;font-size:15px}.life h4 .lnk{font-weight:600}.lifest{font-size:12px;font-weight:400;color:var(--muted-foreground)}.life p{margin:0 0 8px;font-size:14px;line-height:1.7}ul.lifefn{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}ul.lifefn li{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:14px}ul.lifefn .sn{font-style:normal;min-width:20px;color:var(--muted-foreground);font-size:12px}.side2{display:grid;grid-template-columns:1fr 1fr;gap:24px}@media (max-width:767px){.side2{grid-template-columns:1fr}}ul.sidel{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:12px}ul.sidel>li>ul.lifefn{margin-top:6px}col.c-pg2{width:190px}col.c-act2{width:220px}col.c-fld{width:120px}col.c-typ{width:64px}col.c-ck{width:44px}col.c-rng{width:84px}col.c-code2{width:120px}col.c-stn{width:110px}col.c-pg2{width:150px}col.c-who{width:120px}td.c-no{font-size:13px;color:var(--muted-foreground);white-space:nowrap}tr.mh td{background:var(--muted);font-size:13px;font-weight:600;color:var(--foreground);padding:6px 12px}
tr.mh.mod td,tr.qmod td{background:var(--card);border-top:2px solid var(--foreground);font-size:15px;font-weight:700;padding:14px 12px 8px}tr.mh.mod td small,tr.qmod td small{margin-left:10px;font-size:12px;font-weight:400;color:var(--muted-foreground)}.sub{display:block;margin-top:2px;font-size:12px;font-weight:400;color:var(--muted-foreground)}a.hot{display:block;margin-top:4px;font-size:12px;font-weight:400;color:var(--orange);text-decoration:underline;text-underline-offset:3px}
.th a:hover{text-decoration:underline;text-underline-offset:3px}.tcon{margin:-4px 0 0;padding:0 2px;font-size:13px;color:var(--muted-foreground)}
details summary{cursor:pointer;color:var(--foreground)}details summary .ai{color:var(--gray)}ul.rl{margin:6px 0 0;padding-left:18px;font-size:13px;white-space:normal;min-width:320px}ul.rl li{margin:2px 0}ul.rl a:hover{text-decoration:underline;text-underline-offset:3px}
.cp{white-space:nowrap;padding:2px 10px;border:1px solid var(--border);border-radius:var(--r-md);background:var(--card);font:inherit;font-size:12px;color:var(--foreground);cursor:pointer}.cp:hover{background:var(--muted)}
.sn{display:inline-block;min-width:20px;margin-right:8px;font-style:normal;font-size:12px;font-weight:400;color:var(--muted-foreground);text-align:right}.th .sn{font-size:13px}td.say .chip{margin-left:8px;font-size:12px;font-weight:400;color:var(--muted-foreground)}
.chip{padding:1px 8px;border:1px solid var(--border);border-radius:999px;color:var(--foreground);white-space:nowrap}
.qa{margin:0;padding-top:8px;border-top:1px dashed var(--border);font-size:13px;line-height:1.6;color:var(--muted-foreground)}
.ptitle{flex:none;margin:0 0 16px}.ovwrap{display:flex;flex-direction:column;gap:16px}
.ovpurpose{margin:0;font-size:15px;font-weight:600;line-height:1.7}.ovpurpose+.ovhap{margin-top:12px}
.ovgrid3{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(0,1fr) minmax(0,1fr);gap:16px}
.ovgrid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;align-items:start}
.ovgrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;align-items:start}
.ovbox,.ovdc{overflow:hidden}
.ovbox>h3,.ovdc>header{height:auto;justify-content:flex-start;margin:0;padding:10px 16px;border-bottom:1px solid var(--border);background:var(--table-head);font-size:14px;font-weight:600;display:flex;align-items:baseline;gap:8px}
.ovbox>h3 small,.ovdc>header small{font-size:12px;font-weight:400;color:var(--muted-foreground)}
.ovbody{padding:14px 16px}
.otw{overflow-x:auto}.otw>table{min-width:720px}col.c-oab{width:24%}.ovbox>h3 .oqsel{margin-left:auto}.ocard td small.ofor{display:block;margin-top:2px;font-size:12px;color:var(--muted-foreground)}a.oab{display:block;font-size:13px;line-height:1.6}
.ovscroll{max-height:min(560px,70vh);overflow:auto}.ocard .otabs{margin:0 var(--spacing-card) 16px;overflow-x:auto;scrollbar-width:none}.ocard .otabs .tab{font-size:14px;padding:12px 16px 10px}.ocard .otabs .pill{margin-left:2px}.ocard>.ovscroll{margin:0 var(--spacing-card) var(--spacing-card);border:1px solid var(--border);border-radius:var(--r-lg)}.ocard>h3{margin-bottom:4px}.osum[hidden]{display:none}.view.fill>.ovwrap{flex:1;min-height:0}.ovwrap>.card{flex:none}.ovwrap>.ocard{flex:0 1 auto;display:flex;flex-direction:column}.vnotes{margin:0 var(--spacing-card) var(--spacing-card);font-size:14px}.vnotes p{margin:0 0 4px}.vnotes b{font-weight:600;margin-right:12px}.ovwrap>.ocard>*{flex:none}.ovwrap>.ocard>.ovscroll{flex:0 1 auto;min-height:min(240px,var(--tbh,240px));max-height:none}@media (max-width:767px){.ovwrap>.ocard>.ovscroll{max-height:70vh}}col.c-vmod{width:180px}col.c-vown{width:120px}col.c-vok{width:200px}col.c-vneed{width:90px}table.vfirst{table-layout:fixed}.vfirst td{vertical-align:top;text-align:left!important}.vfirst td.z{color:var(--muted-foreground)}.mprog{display:flex;align-items:center;gap:4px;line-height:1;font-variant-numeric:tabular-nums}.mprog b{font-weight:600}.mpbar{flex:none;display:block;width:80px;height:6px;border-radius:3px;background:var(--muted);overflow:hidden;margin-right:6px}.mpbar i{display:block;height:100%;background:var(--nav-active-foreground)}.ocard .ovscroll table{min-width:680px}.ocard tbody>tr.mod:first-child td{border-top:0;padding-top:10px}.osum{margin:0 var(--spacing-card) 12px;display:flex;flex-wrap:wrap;gap:6px 24px;font-size:13.5px;color:var(--muted-foreground)}.osum b{color:var(--foreground);font-weight:600}.oempty{margin:0 var(--spacing-card) var(--spacing-card);font-size:14px;color:var(--muted-foreground)}.vtop{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin:6px var(--spacing-card) 14px}.vtop .vline{margin:0}.vtop .vcopy{margin-left:auto}col.c-vwho{width:88px}col.c-vst{width:120px}col.c-vchg{width:32%}col.c-vcs{width:150px}.ocard .c-ops{white-space:nowrap}.ocard .c-ops .dim2{margin-right:8px}.ocard .otabs .tab{padding-left:12px;padding-right:12px}.ovscroll.split{display:flex;flex-direction:column;overflow:hidden}
.oqsel{appearance:none;-webkit-appearance:none;height:30px;padding:0 30px 0 10px;border:1px solid var(--border);border-radius:var(--r-md);background:var(--card) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2364748b' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E") no-repeat right 10px center/14px;font:inherit;font-size:13px;font-weight:400;color:var(--foreground);cursor:pointer}.oqsel:focus-visible{outline:2px solid var(--primary);outline-offset:1px}col.c-ask{width:96px}col.c-ocp{width:112px}
.ovsec{margin:12px 0 0;font-size:16px;font-weight:600;display:flex;align-items:baseline;gap:10px}.ovsec small{font-size:12px;font-weight:400;color:var(--muted-foreground)}
.ovlk{color:inherit;text-decoration:none}.ovlk:hover{text-decoration:underline;text-underline-offset:3px}
.ovtag{font-size:12px;font-weight:500;padding:1px 8px;border-radius:999px;background:var(--muted);color:var(--muted-foreground);white-space:nowrap}
.ovmust>b{font-weight:600;font-size:14px}
.ovmust+.ovmust{margin-top:14px;padding-top:14px;border-top:1px solid var(--border)}
.ovhap{margin:0;padding:8px 12px;border-radius:var(--r-md);background:var(--muted);font-size:13px;line-height:1.6;color:var(--muted-foreground)}.ovhap span{display:block;margin-bottom:2px;font-weight:600;color:var(--foreground)}.mhr{margin-left:16px;display:inline-flex;align-items:center;gap:8px;font-weight:400}.relpanel[hidden]{display:none}
.ovmust ul{list-style:none;margin:8px 0 0;padding:0;display:flex;flex-direction:column;gap:6px;font-size:13px}.ovmust li{display:flex;align-items:center;gap:8px}.ovmust li .qst{flex:none}
.ovroles{list-style:none;margin:0;padding:0}.ovroles li{display:flex;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid var(--border)}.ovroles li:first-child{padding-top:0}.ovroles li:last-child{border-bottom:0;padding-bottom:0}.ovroles li.idle b{font-weight:500;color:var(--muted-foreground)}
.ovcnt{margin-left:auto;font-size:13px;color:var(--muted-foreground)}
.ovnums{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.ovnums div{display:flex;flex-direction:column}.ovnums b{font-size:28px;font-weight:700;line-height:1.2}.ovnums span{font-size:12px;color:var(--muted-foreground)}
.ovnext{margin:14px 0 0;padding-top:12px;border-top:1px solid var(--border);font-size:13px;line-height:1.8}.ovnext>span{margin-right:8px;font-weight:600}.ovnext a{font-weight:600}.ovnext em{display:block;font-style:normal;font-size:12px;color:var(--ask)}
.ovdc>header .ovlk{font-size:15px}.ovdc>header .ovtag{margin-left:auto;align-self:center}
.ovlife{margin:0;padding:12px 16px;border-bottom:1px solid var(--border);font-size:14px;line-height:1.8}
.ovstate{font-weight:600;padding:1px 5px;border-radius:4px;background:var(--nav-active);color:var(--nav-active-foreground)}.ovstate.off{background:var(--muted);color:var(--muted-foreground);font-weight:500}.arr{display:inline;margin:0 4px}
.ovcols{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.25fr) minmax(0,1.25fr)}
.ovcol{padding:12px 16px;min-width:0}.ovcol+.ovcol{border-left:1px solid var(--border)}
.ovcol h5{margin:0 0 8px;font-size:12px;font-weight:600;color:var(--muted-foreground);display:flex;gap:6px}.ovcol h5 span{font-weight:400}
.ovcol ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px;font-size:13px;line-height:1.6}
.ovcol li small{display:block;margin-top:1px;font-size:12px;color:var(--muted-foreground)}.ovcol li>b{display:block;font-weight:600}
.ovfn{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 8px}.ovno{min-width:16px;font-size:12px;color:var(--muted-foreground)}.ovname{font-weight:600}
.ovmeta,.ovst{font-size:12px;color:var(--muted-foreground)}.ovst-ok{color:var(--ok)}.ovst-ui,.ovst-btn{color:var(--muted-foreground)}.ovask{font-size:12px;color:var(--ask);white-space:nowrap}
.ovcols3{grid-template-columns:repeat(3,minmax(0,1fr))}.ovcol h5 span{margin-left:2px}.ovlist li .ovask{margin-left:8px}
.ovwork+.ovwork{margin-top:14px;padding-top:14px;border-top:1px solid var(--border)}.ovworkh{display:flex;align-items:baseline;gap:8px;font-size:13px}.ovworkh span{margin-left:auto;font-weight:600;font-variant-numeric:tabular-nums}.ovwork .ovlist{margin-top:8px}
.ovnums{grid-template-columns:repeat(4,1fr)!important}
.ovrels{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:14px;font-size:13px;line-height:1.7}.ovrels li+li{padding-top:14px;border-top:1px solid var(--border)}.ovrelh{display:flex;gap:10px;align-items:baseline;font-size:12px;color:var(--muted-foreground)}.ovrelh b{color:var(--foreground);font-size:13px}.ovrels p{margin:2px 0 0}.ovrels small{display:block;color:var(--muted-foreground)}
.relcard>h3,.relcard>summary{display:flex;align-items:baseline;gap:10px}.relcard>summary{list-style:none;cursor:pointer;padding:10px 16px;font-size:14px}.relcard>summary::-webkit-details-marker{display:none}.relcard[open]>summary{border-bottom:1px solid var(--border);background:var(--table-head)}.relsum{display:flex;align-items:baseline;gap:10px;min-width:0;width:100%}.relsum span,.relcard>h3 span{font-size:12px;font-weight:400;color:var(--muted-foreground)}.relcard .ovtag{align-self:center}.relwho{margin-left:auto;white-space:nowrap}.relshort{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px!important;color:var(--foreground)!important;order:3}.relsum .relwho{order:4}
.relcard .ovbody{font-size:14px;line-height:1.75}.relcard .ovbody>p{margin:0}.relwhat{font-weight:500}.relwhy{margin-top:6px!important;color:var(--muted-foreground);font-size:13px}.relcard h5{margin:18px 0 8px;font-size:13px;font-weight:600;display:flex;align-items:center;gap:8px}.relcard h5>span{font-weight:400;color:var(--muted-foreground)}.relcard h5 .ib{margin-left:auto}
.cases{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px}.case{border:1px solid var(--border);border-radius:var(--r-lg);overflow:hidden}.crev{margin-left:8px;padding:1px 8px;border-radius:999px;background:var(--muted);color:var(--muted-foreground);font-size:12px;font-weight:600;white-space:nowrap}.caseh{display:flex;align-items:center;gap:10px;padding:8px 12px;background:var(--table-head);border-bottom:1px solid var(--border)}.caseno{min-width:20px;font-size:12px;color:var(--muted-foreground)}.cst{margin-left:auto;font-size:12px;padding:1px 8px;border-radius:999px;background:var(--muted);color:var(--muted-foreground);white-space:nowrap}.cst-pass{background:#e6f2ec;color:var(--green)}.cst-fail{background:#f6e7e5;color:var(--destructive)}.case .idl{margin:0;padding:10px 12px;display:grid;grid-template-columns:72px 1fr;gap:6px 12px;font-size:13px}.case .idl dt{color:var(--muted-foreground)}.case .idl dd{margin:0}.steps{margin:0;padding-left:18px}
.relnow{margin-top:10px;border:1px solid var(--border);border-radius:var(--r-lg)}
.ovbody h5{margin:18px 0 8px;font-size:13px;font-weight:600}
.vline{margin:0 0 14px;display:flex;align-items:baseline;gap:0;font-size:15px}.vline span,.vline small{margin-left:12px}.vline b{font-size:18px;font-weight:700}.vline span{font-weight:600}.vline small{font-size:13px;color:var(--muted-foreground)}
.vstat{margin:0 0 12px;font-size:14px}.vstat b{font-size:16px}
.vgo{display:flex;align-items:center;gap:12px;flex-wrap:wrap}.vgo .ib{margin-left:auto}
.vhint{margin:0;padding:8px 14px;border-radius:var(--r-md);font-size:14px;font-weight:600}.vhint small{margin-left:10px;font-size:13px;font-weight:400;color:var(--muted-foreground)}.vhint-need{background:var(--muted);color:var(--foreground)}.vhint-ok{background:#e6f2ec;color:var(--green)}
.vtw{border:1px solid var(--border);border-radius:var(--r-lg);overflow:hidden}.vchg{border:0;min-width:0}.vchg tr:last-child td{border-bottom:0}.vchg td{font-size:13.5px}.vchg td:last-child{border-right:0;color:var(--muted-foreground)}col.c-vwhat{width:240px}col.c-vpg{width:200px}col.c-vsc{width:260px}.vul{margin:0;padding-left:16px}.vul li{margin:0 0 2px}.vchg td{color:var(--foreground)!important;vertical-align:top!important}
.ovst{font-size:13px}.ovst-no{color:var(--muted-foreground);font-weight:600}.ovst-hold{color:#a3a9b2}.ovst-todo,.ovst-noback{color:#a3a9b2}
.fseg[hidden]{display:none!important}.fcheck{padding:14px 16px}.fcheck>.idl{margin:0 0 14px;display:grid;grid-template-columns:auto 1fr;gap:6px 16px;font-size:13.5px;line-height:1.65}.fcheck>.idl dt{color:var(--muted-foreground);white-space:nowrap}.fcheck>.idl dd{margin:0}
.lifegrid{flex:none;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;margin:0 0 16px}.lifegrid .ovlife{border-bottom:0}
.ovgrid .ovcols{grid-template-columns:1fr}.ovgrid .ovcol+.ovcol{border-left:0;border-top:1px solid var(--border)}
.ovlist{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px;font-size:13px;line-height:1.6}.ovlist b{font-weight:600}.ovlist small{display:block;font-size:12px;color:var(--muted-foreground)}
.ovwho{margin:14px 0 6px;font-size:12px;font-weight:600;color:var(--muted-foreground)}.ovwho:first-child{margin-top:0}
@media (max-width:1180px){.ovgrid3{grid-template-columns:repeat(2,minmax(0,1fr))}.ovgrid3>:first-child{grid-column:1/-1}.ovgrid{grid-template-columns:repeat(2,minmax(0,1fr))}.ovcols{grid-template-columns:1fr}.ovcol+.ovcol{border-left:0;border-top:1px solid var(--border)}}
/* 方法：給人讀的一頁。卡片一欄，圖用 svg，字少 */
.hp{display:flex;flex-direction:column;gap:16px}.hpcard{padding:18px 22px 20px}.hpcard h3{display:block;margin:0 0 12px;font-size:16px;font-weight:700}
.hp-two{display:grid;grid-template-columns:1fr 1fr;gap:16px}.hp-lead h4{margin:0 0 8px;font-size:12.5px;font-weight:600;letter-spacing:.06em;color:var(--muted-foreground)}.hp-lead ul{margin:0;padding:0;list-style:none}.hp-lead li{margin:0 0 6px;font-size:14.5px;line-height:1.7}.hp-lead li b{display:inline-block;min-width:4.5em;margin-right:6px;color:var(--blue)}.hp-states{display:grid;grid-template-columns:1fr 24px 1fr;align-items:stretch;gap:10px;margin:4px 0 14px}.hp-states>div{padding:14px 16px;align-self:stretch;border:1px solid var(--border);border-radius:var(--r-lg)}.hp-states .qst{font-size:13px}.hp-states>.hp-arr{align-self:center}.hp-states p{margin:8px 0 0;font-size:13.5px;line-height:1.7;color:var(--muted-foreground)}.hp-arr{display:block;height:2px;background:var(--gray);position:relative}.hp-arr::after{content:"";position:absolute;right:-1px;top:-4px;border:5px solid transparent;border-left:7px solid var(--gray)}.hp-note1{margin:0;font-size:14px;line-height:1.75}.hp-all{max-width:1200px;margin:6px auto 14px}.hpn.hp-w rect{fill:var(--card);stroke:#c6d4e6}.hpn.hp-g2 rect{fill:var(--card);stroke:var(--border)}.hpn.hp-n rect{fill:var(--card);stroke:var(--gray)}.hpn.hp-top rect{fill:var(--table-head);stroke:var(--border)}.hp-all{margin-bottom:4px}.hpn.hp-code rect{fill:#f1f3f6;stroke:#d9dee6}.hpn.hp-ai rect{fill:#fff7e6;stroke:#e6cf9a}.hplayer{font-size:12px;font-weight:700;fill:var(--muted-foreground);letter-spacing:.08em}.hpi{color:var(--gray)}.hpi-b{color:var(--blue)}.hpi-f{color:var(--foreground)}.hpi-g{color:var(--gray)}.hpnum{fill:var(--blue)}.hpnumt{font-size:12px;font-weight:700;fill:#fff}.hpchip{stroke:none}.hpchip-ask{fill:var(--ask-bg)}.hpchip-ai{fill:var(--ai-bg)}.hpchip-ok{fill:var(--ok-bg)}.hpchipt{font-size:11.5px;font-weight:600;fill:var(--foreground)}.hp-under{fill:var(--muted-foreground)}.hp-word{display:flex;flex-direction:column;gap:10px;margin:4px 0 14px}.hp-wrow{display:grid;grid-template-columns:auto 1fr auto 1fr auto 1fr;align-items:center;gap:0 10px;padding:10px 14px;border:1px solid var(--border);border-radius:var(--r-lg)}.hp-wk{font-size:12px;color:var(--muted-foreground);white-space:nowrap}.hp-wv{font-size:14px;font-weight:600;padding:6px 10px;border-radius:var(--r-md);background:var(--muted)}.hp-intro h2{margin:0 0 14px;font-size:19px;font-weight:700;line-height:1.5}.hp-intro .hp-three{margin:0}.hp-judgewrap{display:grid;grid-template-columns:minmax(0,646px) minmax(240px,1fr);gap:12px 32px;align-items:center}.hp-judge{max-width:none;margin:0}.hp-judgewrap .hp-rule{margin:0}.hp-say th{font-weight:500;color:var(--muted-foreground);background:var(--table-head)}
.hpsvg{display:block;width:100%;max-width:1100px;height:auto;margin:4px auto 10px;font-family:inherit}.hpn rect{fill:var(--muted);stroke:var(--border)}.hpn.hp-c rect{fill:#e8eef6;stroke:#c6d4e6}.hpn.hp-g rect{fill:#e6f2ec;stroke:#bcdccb}.hpt{font-size:15px;font-weight:700;fill:var(--foreground)}.hps{font-size:12.5px;fill:var(--muted-foreground)}.hpl{stroke:var(--gray);stroke-width:1.5}.hpl.hpd{stroke-dasharray:4 4}.hpl.hpw{stroke-width:2.5}.hpband{fill:var(--muted);stroke:var(--border)}.hpdot{fill:var(--blue)}.hpdot.hp-g{fill:var(--green)}.hpdot2{fill:var(--card);stroke:var(--orange);stroke-width:2.5}
.hp-note p,.hp-ex{margin:0 0 6px;font-size:14px;line-height:1.75}.hp-two>.hpcard{min-width:0}.hp-ex{color:var(--muted-foreground)}.hp-ex .ovlk{color:var(--foreground);font-weight:600}.hp-ex b{color:var(--foreground)}
.hp-three{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:4px 0 14px}.hp-three>div,.hp-gate>div{padding:12px 14px;border:1px solid var(--border);border-radius:var(--r-lg);background:var(--card)}.hp-three b,.hp-gate b{font-size:15px}.hp-three p,.hp-gate p{margin:4px 0 0;font-size:13.5px;line-height:1.7;color:var(--muted-foreground)}
.hp-say{min-width:0;border:1px solid var(--border);border-radius:var(--r-lg);overflow:hidden}.hp-say td{font-size:13.5px}.hp-say td:first-child{font-weight:600;color:var(--blue)}.hp-say tr:last-child td{border-bottom:0}col.c-say{width:46%}
.hp-gate{margin:4px 0 14px}.hp-tag{display:inline-block;margin-left:8px;padding:0 8px;border-radius:999px;font-size:12px;font-weight:600;background:var(--muted);color:var(--muted-foreground);vertical-align:2px}.hp-tag.hp-stop{background:#f7f1e3;color:var(--orange)}
.hp-steps{margin:0;padding:0;list-style:none;counter-reset:hp;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}.hp-steps li{position:relative;padding:10px 12px 10px 40px;border:1px solid var(--border);border-radius:var(--r-lg);font-size:13.5px;line-height:1.65;color:var(--muted-foreground)}.hp-steps li::before{counter-increment:hp;content:counter(hp);position:absolute;left:12px;top:11px;width:20px;height:20px;border-radius:50%;background:var(--blue);color:#fff;font-size:12px;font-weight:600;line-height:20px;text-align:center}.hp-steps b{display:block;color:var(--foreground);font-size:14.5px}
.hp-rule{margin:0;padding:10px 14px;border-left:3px solid var(--destructive);background:var(--muted);border-radius:0 var(--r-lg) var(--r-lg) 0;font-size:14px;line-height:1.7}
.hp-lines{margin:0;padding-left:20px;font-size:14.5px;line-height:1.9;display:grid;grid-template-columns:1fr 1fr;gap:0 40px}
.hp-why{margin:14px 0 0}.hp-why>div{padding:14px 16px}.hp-why b{font-size:15px}.hp-why p+p{margin-top:10px}.hp-one{grid-template-columns:1fr}.hp-twoc{grid-template-columns:1fr 1fr}.hp-lead2{margin:4px 0 0}.hp-lead2>.hp-lead{padding:14px 16px;border:1px solid var(--border);border-radius:var(--r-lg)}
.hp-st{border:1px solid var(--border);border-radius:var(--r-lg);overflow:hidden;margin:4px 0 12px;table-layout:fixed}.hp-st th{font-weight:500;color:var(--muted-foreground);background:var(--table-head)}.hp-st td{font-size:13.5px;line-height:1.7;vertical-align:top;white-space:normal}.hp-st td b{font-size:14.5px;color:var(--foreground);white-space:nowrap}.hp-st tr:last-child td{border-bottom:0}.hp-st col.c-step{width:118px}.hp-st col.c-you{width:22%}.hp-st col.c-ai{width:38%}.hp-st col.c-left{width:14%}.hp-st col.c-say2{width:17%}
.hp-q{display:inline-block;margin:2px 6px 2px 0;padding:2px 9px;border-radius:999px;background:var(--muted);color:var(--blue);font-size:13px;font-weight:600;line-height:1.6}.hp-sayc{color:var(--muted-foreground)}
.hp-next{margin:0;padding:10px 14px;border-left:3px solid var(--blue);background:var(--muted);border-radius:0 var(--r-lg) var(--r-lg) 0;font-size:14px;line-height:1.7}.hp-next b{display:inline-block;margin-right:8px;color:var(--blue)}
.hp-ul{margin:0;padding-left:20px;font-size:14px;line-height:1.8}.hp-ver b{margin-right:6px}
.hp-stuck{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.hp-stuck>div{padding:12px 14px;border:1px solid var(--border);border-radius:var(--r-lg);background:var(--card)}.hp-stuck b{font-size:15px}.hp-stuck p{margin:4px 0 0;font-size:13.5px;line-height:1.7;color:var(--muted-foreground)}
.hp-pg,.hp-gl{border:1px solid var(--border);border-radius:var(--r-lg);overflow:hidden;margin:4px 0 12px;table-layout:fixed}.hp-pg th,.hp-gl th{font-weight:500;color:var(--muted-foreground);background:var(--table-head)}.hp-pg td,.hp-gl td{font-size:13.5px;line-height:1.7;vertical-align:top;white-space:normal}.hp-pg tr:last-child td,.hp-gl tr:last-child td{border-bottom:0}.hp-pg col.c-pgn{width:120px}.hp-pg col.c-pgw{width:24%}.hp-gl col.c-glw{width:200px}.hp-gl col.c-gla{width:22%}.hp-gl td b,.hp-pg td b{color:var(--foreground)}
.hp-three>div .hp-q{margin-top:8px}
.hp-road{max-width:1000px;margin:0 auto 8px}.hpq1{fill:var(--blue)}.hpq2{fill:var(--orange)}.hpb1{fill:none;stroke:var(--blue);stroke-width:2}.hpb2{fill:none;stroke:var(--orange);stroke-width:2}.hpah2{fill:var(--orange)}.hprn{fill:var(--card);stroke:var(--blue);stroke-width:3}
.hp-three .hp-segk{margin:0 0 2px;font-size:12.5px;color:var(--muted-foreground)}.hp-segs b{display:block;margin-bottom:4px}.hp-k{display:inline-block;min-width:3.4em;margin-right:4px;font-weight:600;color:var(--foreground)}
.csteps{width:100%;table-layout:fixed;border-collapse:separate;border-spacing:0;margin-top:10px;border:1px solid var(--border);border-radius:var(--r-md);overflow:hidden}.csteps th{text-align:left;font-weight:500;color:var(--muted-foreground);background:var(--table-head);padding:6px 10px;border-bottom:1px solid var(--border)}.csteps td{padding:7px 10px;border-bottom:1px solid var(--border)}.csteps tr:last-child td{border-bottom:0}.csteps td{vertical-align:top;font-size:13px;line-height:1.6}.csteps th{position:static!important;font-size:12px}.csteps td:last-child{font-size:12.5px;color:var(--muted-foreground)}col.c-sno{width:34px}col.c-sdo{width:31%}col.c-ssee{width:33%}.exl{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px}.exl li{margin:0}.exl small{display:block;margin-top:4px}
@media (max-width:767px){.hp-two,.hp-three,.hp-steps,.hp-stuck{grid-template-columns:1fr}.hp-st,.hp-pg,.hp-gl{display:block}.hp-st colgroup,.hp-st thead,.hp-pg colgroup,.hp-pg thead,.hp-gl colgroup,.hp-gl thead{display:none}.hp-st tbody,.hp-st tr,.hp-st td,.hp-pg tbody,.hp-pg tr,.hp-pg td,.hp-gl tbody,.hp-gl tr,.hp-gl td{display:block;width:100%;box-sizing:border-box}.hp-st tr,.hp-pg tr,.hp-gl tr{padding:10px 12px;border-bottom:1px solid var(--border)}.hp-st td,.hp-pg td,.hp-gl td{padding:4px 0;border:0}.hp-st td[data-h]::before,.hp-pg td[data-h]::before,.hp-gl td[data-h]::before{content:attr(data-h);display:block;font-size:11.5px;color:var(--muted-foreground);margin-bottom:2px}.hp-gl td[data-h]:empty{display:none}.hp-states{grid-template-columns:1fr}.hp-arr{display:none}.hp-wrow{grid-template-columns:auto 1fr}.hp-judgewrap{grid-template-columns:1fr}.hp-lines{grid-template-columns:1fr}}

@media (max-width:767px){.ovgrid3,.ovgrid2,.ovgrid,.ovcols3,.lifegrid{grid-template-columns:1fr}.ovcols3 .ovcol+.ovcol{border-left:0;border-top:1px solid var(--border)}}.ptitle h1{margin:0;font-size:24px;line-height:36px;font-weight:700;letter-spacing:-.01em}
.kp{display:inline-block;margin-left:8px;padding:0 8px;border-radius:999px;border:1px solid var(--border);background:var(--card);color:var(--muted-foreground);font-size:12px;font-weight:400;white-space:nowrap;vertical-align:1px}
details.why{margin-top:4px;font-size:12px}details.why summary{color:var(--muted-foreground);cursor:pointer}details.why dl,.whyd{margin:6px 0 0;display:grid;grid-template-columns:auto 1fr;gap:3px 12px;font-size:13px;line-height:1.6}details.why dt,.whyd dt{color:var(--muted-foreground);white-space:nowrap}details.why dd,.whyd dd{margin:0;white-space:normal}
.whyd{padding-top:8px;border-top:1px dashed var(--border)}
ul.declist{margin:0 0 10px;padding:0;list-style:none}ul.declist li{margin:0 0 6px}ul.declist a{font-weight:500}ul.declist a:hover{text-decoration:underline;text-underline-offset:3px}
.dim2{color:var(--muted-foreground);font-weight:400;margin-left:6px}
.eng{color:var(--violet)}.eng .tag{color:var(--violet)}
nav a .nb{margin-left:auto;min-width:18px;height:18px;padding:0 6px;border-radius:999px;background:var(--muted);color:var(--foreground);font-size:11px;font-weight:600;line-height:18px;text-align:center}nav a .nb.hot{background:var(--ask-bg);color:var(--ask)}
nav a.on{background:var(--nav-active);color:var(--nav-active-foreground);font-weight:600}
nav a.on::before{content:"";position:absolute;left:32px;top:50%;width:3px;height:16px;transform:translateY(-50%);border-radius:999px;background:var(--nav-active-bar)}
.foot{padding:16px;font:11px "JetBrains Mono",ui-monospace,monospace;letter-spacing:.04em;color:var(--muted-foreground);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.right{flex:1;min-width:0;display:flex;flex-direction:column;overflow:hidden}
header{height:56px;flex:none;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:0 24px;border-bottom:1px solid var(--border);background:var(--card)}
.coll{display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;margin-left:-8px;border:0;border-radius:8px;background:none;color:var(--muted-foreground);cursor:pointer}.coll:hover{background:var(--muted);color:var(--foreground)}.coll svg{width:20px;height:20px;transition:transform .2s}.collapsed .coll svg{transform:rotate(180deg)}
.hr{display:flex;align-items:center;gap:16px;font-size:13px;color:var(--muted-foreground)}.hbtn{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border:1px solid var(--input);border-radius:var(--r-md);background:var(--card);color:var(--foreground)}.hbtn:hover{background:var(--muted)}.hbtn svg{width:15px;height:15px}
.collapsed aside{width:64px}.collapsed .brand{justify-content:center;padding:0}.collapsed .brand b,.collapsed nav span,.collapsed .navh .chev,.collapsed .navc,.collapsed .foot{display:none!important}.collapsed nav .navh,.collapsed nav a.navtop{justify-content:center;padding:10px 0}.collapsed nav a.navtop.on::before{display:none}
header h1{font-size:18px;margin:0;line-height:1;font-weight:600;letter-spacing:-.01em}
header .sub{margin-left:12px;font-size:13px;color:var(--muted-foreground)}
.sel{position:relative}
.selbtn{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 10px 0 12px;border:1px solid var(--border);border-radius:var(--r-md);background:var(--card);color:var(--foreground);font:inherit;font-size:13px;cursor:pointer;box-shadow:var(--shadow-sm)}
.selbtn:hover{background:var(--muted)}.selbtn svg{width:14px;height:14px;color:var(--muted-foreground)}
.sel .menu{position:absolute;top:calc(100% + 6px);left:0;z-index:20;min-width:140px;padding:4px;border:1px solid var(--border);border-radius:var(--r-md);background:var(--card);box-shadow:0 10px 15px -3px rgb(0 0 0/.1),0 4px 6px -4px rgb(0 0 0/.1)}
.sel .menu a{display:block;padding:7px 10px;border-radius:var(--r-sm);font-size:13px;cursor:pointer;white-space:nowrap}
.sel .menu a:hover{background:var(--muted)}.sel .menu a.on{font-weight:500;background:var(--muted)}
[data-m].dim{display:none}svg [data-m].dim{display:block;opacity:.12}
.count{display:flex;gap:8px;flex:none;flex-wrap:wrap}
.count a{border:1px solid var(--border);border-radius:999px;padding:3px 12px;font-size:13px;white-space:nowrap;color:var(--muted-foreground);background:var(--card)}
.count b{font-weight:600;color:var(--foreground)}
.count a.ai{color:var(--gray);border-color:var(--gray)}.count a.ai b{color:var(--gray)}
.count a.dec{color:var(--orange);border-color:var(--orange)}.count a.dec b{color:var(--orange)}
main{flex:1;min-width:0;overflow:auto;padding:28px;background:var(--background);display:flex;flex-direction:column}
.emptyrow td{color:var(--muted-foreground);text-align:center;padding:28px 12px}.empty{color:var(--muted-foreground);font-size:14px;text-align:center;padding:28px 0;margin:0}
.view{flex:none}.view.fill{flex:1;min-height:0;display:flex;flex-direction:column}
.view[hidden]{display:none!important}
.view.fill>.tbl{flex:1;min-height:0;overflow:auto}

.tbl th{position:sticky;top:0;z-index:3;background:var(--table-head)}
.tbl td .stk{position:sticky;top:calc(var(--thh, 40px) + 9px)}
.view.fill>.relwrap{height:auto}.view.fill>.relwrap:not(.dim){flex:1;min-height:0}
.view.fill>.card.blk{flex:none}.view.fill>.card.pgcard{flex:none;margin-bottom:16px}
.pgone>.pg{padding:18px 24px}.pg2{display:grid;grid-template-columns:1fr 1fr}.pg2>.pg{padding:18px 24px}.pg2>.pg+.pg{border-left:1px solid var(--border)}
.pg1{margin:0 0 16px;padding:0 0 16px;border-bottom:1px solid var(--border)}
.pgh{display:flex;align-items:baseline;gap:12px;margin:0 0 10px}.pgt{font-size:13px;font-weight:600;color:var(--muted-foreground)}.pgn b{font-size:26px;font-weight:700;line-height:1}.pgs{margin-left:6px;font-size:13px;color:var(--muted-foreground)}.pgp{margin-left:auto;font-size:13px;font-weight:600;color:var(--muted-foreground)}
.pbar{display:flex;height:12px;border-radius:999px;overflow:hidden;background:var(--muted)}.pseg{display:block;height:100%}.pseg+.pseg{box-shadow:-1px 0 0 var(--card)}
.pseg-ok,.pseg-okc{background:var(--ok)}.pseg-need{background:#a3a9b2}.pseg-ui{background:#c9ced6}.pseg-todo{background:#dfe3e8}.pseg-noback{background:#d3d8df}.pseg-hold{background:#eceef1}.pseg-ai{background:#d9824a}.pseg-ask{background:#d9a514}
.pgleg{display:flex;flex-wrap:wrap;gap:6px 22px;margin:12px 0 0;font-size:13px}.pgi{display:inline-flex;align-items:center;gap:7px}.pgi b{font-weight:700}.pgi.dim{color:var(--muted-foreground)}.pdot{width:10px;height:10px;border-radius:50%;flex:none}
@media (max-width:900px){.pg2{grid-template-columns:1fr}.pg2>.pg+.pg{border-left:0;border-top:1px solid var(--border)}}
.view{width:100%}
.h{font-size:12px;color:var(--muted-foreground);font-weight:600;letter-spacing:.12em;text-transform:uppercase;margin:24px 0 6px}.view>.h:first-child{margin-top:0}
.card{border:1px solid var(--card-border);border-radius:var(--r-lg);background:var(--card);box-shadow:var(--shadow-sm)}
.tbl{overflow:hidden}
.tabs{display:flex;gap:2px;border-bottom:1px solid var(--border);margin:0 0 16px}
.mbar{flex:none;display:flex;gap:8px;margin:0 0 12px}
.mbar[hidden]{display:none}
.relwrap{position:relative;height:calc(100vh - 110px);border:1px solid var(--border);border-radius:var(--r-lg);background:#fff;box-shadow:var(--shadow-sm);overflow:hidden}
svg.relsvg{width:100%;height:100%;display:block;cursor:grab;user-select:none}svg.relsvg.drag{cursor:grabbing}
.relwrap.dim{display:none}
.view.fill>.relbox{flex:1;min-height:0;display:flex;flex-direction:column;gap:12px}.relbox[hidden]{display:none!important}.relbox>.relwrap{flex:1;min-height:0;height:auto}.relbox>.relwrap[hidden]{display:none}
.mchips{flex:none;display:flex;flex-wrap:wrap;gap:6px}.mchips a{padding:5px 12px;border:1px solid var(--border);border-radius:999px;background:var(--card);font-size:13px;color:var(--foreground);text-decoration:none}.mchips a:hover{background:var(--nav-hover)}.mchips a.on{background:var(--primary);border-color:var(--primary);color:var(--primary-foreground)}
svg.relsvg .bx{cursor:pointer}svg.relsvg .el.rl,svg.relsvg .ed.rx{display:none}svg.relsvg.focus .el.rl.on,svg.relsvg.focus .ed.rx.on{display:inline}
svg.relsvg[data-small="0"] .el{display:none}
svg.relsvg.focus .bx,svg.relsvg.focus .cl{opacity:.18}svg.relsvg.focus .ed{opacity:.06}
svg.relsvg.focus .bx.on,svg.relsvg.focus .ed.on{opacity:1}svg.relsvg.focus .ed.on{stroke:#0f172a;stroke-width:2}
svg.relsvg.focus .el:not(.on){opacity:.1}
svg.relsvg .bx.sel rect{stroke-width:3}
.zoom{position:absolute;left:12px;top:12px;display:flex;flex-direction:column;gap:4px}
.zoom button{width:32px;height:32px;border:1px solid var(--border);border-radius:var(--r-md);background:var(--card);box-shadow:var(--shadow-sm);cursor:pointer;font-size:16px;color:var(--foreground)}
.zoom button:hover{background:var(--muted)}
.relpanel{position:absolute;right:12px;top:12px;width:300px;max-height:calc(100% - 24px);overflow:auto;background:var(--card);border:1px solid var(--border);border-radius:var(--r-lg);box-shadow:var(--shadow-sm);padding:12px 14px;font-size:13px}
.relpanel .note{margin:0}.relpanel h4{margin:0 0 4px;font-size:15px}.relpanel h4 code{margin-left:8px;font:12px ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--muted-foreground);font-weight:400}
.relpanel h5{margin:12px 0 4px;font-size:12px;color:var(--muted-foreground);font-weight:600}.relpanel ul{padding-left:16px}.relpanel li{margin:3px 0}
.relpanel a{text-decoration:underline;text-decoration-color:var(--border);text-underline-offset:3px;cursor:pointer}
.selbtn .lbl{color:var(--muted-foreground)}.selbtn b{font-weight:600}
th.mcol,td.grp,.blk>h3{display:none}
.tab{display:inline-flex;align-items:center;gap:6px;padding:14px 20px 12px;border:0;border-bottom:2px solid transparent;margin-bottom:-1px;background:none;font:inherit;font-size:15px;color:var(--muted-foreground);white-space:nowrap;cursor:pointer}
.tab:first-child{padding-left:var(--spacing-card)}.tab:hover{color:var(--foreground);border-bottom-color:var(--border)}.tab.on{color:var(--nav-active-foreground);font-weight:600;border-bottom-color:var(--nav-active-bar)}
td.grp{font-weight:500;color:var(--muted-foreground);vertical-align:top}

.blk{padding:16px 20px 18px;margin-bottom:12px}
.blk h3{margin:0 0 12px;font-size:15px;font-weight:600}
.ov{padding:22px 24px 18px}
.ov{margin:0 0 12px}.ovp{margin:0 0 14px;font-size:17px;font-weight:600;line-height:1.6}.ovd{margin:0;display:grid;grid-template-columns:auto 1fr;gap:10px 20px;font-size:14px;line-height:1.7}.ovd dt{color:var(--muted-foreground);white-space:nowrap}.ovd dd{margin:0}.ovd b{font-weight:600}.ovh{margin:0 0 14px;font-size:14px;font-weight:600;color:var(--muted-foreground);display:flex;justify-content:space-between;align-items:baseline;gap:16px}.ovh small{font-size:12px;font-weight:400}.mmap{overflow:auto}.mmap svg{display:block;max-width:100%;height:auto}
.dmap{overflow-x:auto}.dmap svg{display:block;max-width:none}
ol.rels{margin:12px 0 0;padding-left:26px;font-size:13px;columns:2;column-gap:32px}ol.rels li{break-inside:avoid;margin:2px 0}ol.rels b{font-weight:600}
.legend{display:flex;gap:18px;justify-content:center;color:var(--muted-foreground);font-size:12px;flex-wrap:wrap}
.legend i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:6px;vertical-align:middle}
ul{margin:0;padding-left:18px}li{margin:4px 0}
.src{color:var(--foreground)}.ai{color:var(--gray)}.dec{color:var(--orange)}.none{color:var(--muted-foreground)}
.tag{font-size:12px;color:var(--muted-foreground);margin-left:6px;white-space:nowrap}.ai .tag{color:var(--gray)}.dec .tag{color:var(--orange)}
.note{font-size:13px;color:var(--muted-foreground);margin:8px 0 12px}
.ent{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}
.obj{border:1px solid var(--green);border-radius:var(--r-lg);background:#f8fafc;padding:10px 12px}
.obj h4{margin:0 0 6px;font-size:14px;color:var(--green);display:flex;gap:8px;align-items:baseline}.obj h4 small{color:var(--muted-foreground);font-weight:400;font-size:12px}
.obj ul{padding-left:16px;font-size:13px}
.rel{grid-column:1/-1;font-size:13px;color:var(--muted-foreground)}.rel b{color:var(--foreground);font-weight:600}
.ent.linked{grid-template-columns:1fr 130px 1fr}
.link{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;font-size:12px;color:var(--foreground);text-align:center}
.link i{display:block;width:100%;height:1px;background:var(--muted-foreground);position:relative}
.link i::after{content:"";position:absolute;right:-1px;top:-4px;border:4px solid transparent;border-left:6px solid var(--muted-foreground)}
.lane{margin:0 0 20px;overflow:auto}
.ftitle{margin:4px 0 8px;font-size:14px;font-weight:600}.ftitle code{margin-left:8px;font:12px ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--muted-foreground);font-weight:400}.lane svg{display:block;height:auto;max-width:100%}
a.act{cursor:pointer;}
td.chgs a.act{margin:2px 6px 2px 0}
.scope{font-size:12px;color:var(--muted-foreground)}
a.act{display:inline-block;padding:0 8px;margin:-1px 0;border:1px solid var(--border);border-radius:var(--r-md);background:var(--card);line-height:22px}a.act:hover{background:var(--muted);border-color:oklch(.87 .02 255)}
a.lnk{text-decoration:underline;text-decoration-color:var(--border);text-underline-offset:3px}a.lnk:hover{text-decoration-color:currentColor}
table{width:100%;margin:0;border-collapse:separate;border-spacing:0;font-size:14px;clip-path:inset(0 1px 0 0)}
.view:not(.fill) .tbl table{clip-path:inset(0 1px 1px 0)}
th,td{padding:9px 12px;text-align:left;vertical-align:top;border:0;border-right:1px solid var(--border);border-bottom:1px solid var(--border)}
th{white-space:nowrap;color:var(--muted-foreground);font-weight:500;font-size:13px;height:40px;background:var(--table-head)}

td.key{white-space:nowrap;font-weight:500}td.code{font:12px/1.9 ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--muted-foreground);white-space:nowrap}td.grp{white-space:nowrap}td.c,th.c{text-align:center}td code{margin-left:8px;font:12px ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--muted-foreground);font-weight:400;white-space:nowrap}td.nowrap{white-space:nowrap}a.proto,span.built{margin-left:8px;font-size:12px;font-weight:400;color:var(--muted-foreground);white-space:nowrap}a.proto{text-decoration:underline;text-underline-offset:3px}a.proto:hover{color:var(--foreground)}td.say{font-weight:500;min-width:220px}.alt{margin-top:6px;padding-top:6px;border-top:1px dashed var(--border)}
tr.hit td{background:#fff7ed}
@media (max-width:767px){.shell{flex-direction:column;height:auto;overflow:visible}aside{width:auto;border-right:0;border-bottom:1px solid var(--border)}nav{flex-direction:row;flex-wrap:wrap}nav .navg,nav .navc,nav .navg.open .navc{display:contents}nav .navh{display:none}nav a{padding:8px 12px}nav a.on::before{display:none}main{overflow:visible}.ent.linked{grid-template-columns:1fr}header .sub{display:none}}
.card.certc{flex:none;padding:18px var(--spacing-card);margin:0 0 12px}
.certrow{display:flex;align-items:center;gap:32px;flex-wrap:wrap}
.certp{flex:1;min-width:280px}.certp h3{margin:10px 0 2px;font-size:16px;font-weight:600}.certp small{font-size:13px;color:var(--muted-foreground)}
.certn2{display:flex}.cn{display:flex;flex-direction:column;align-items:flex-end;padding:0 28px;border-left:1px solid var(--border)}.cn:last-child{padding-right:4px}.cn b{font-size:13px;font-weight:600;color:var(--muted-foreground)}.cn h2{margin:2px 0 0;font-size:28px;line-height:1.1;font-weight:700}.cn h2.hot{color:var(--ask)}.cn small{font-size:12px;color:var(--muted-foreground);white-space:nowrap}
.card.qcard{flex:1;min-height:0;display:flex;flex-direction:column;overflow:hidden}.qcard>.tabs{flex:none;margin:0;gap:0;overflow-x:auto;scrollbar-width:none}
.tab .pill{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 6px;border-radius:999px;background:var(--ask-bg);color:var(--ask);font-size:11px;font-weight:600;line-height:1}.tab.on .pill{background:var(--ask);color:#fff}
.tab .cnt{font-size:13px;font-weight:400;color:var(--muted-foreground)}
.qtool{flex:none;display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:16px var(--spacing-card) 12px}
.srch{display:flex;width:320px}.srch input{flex:1;min-width:0;height:36px;padding:0 12px;border:1px solid var(--input);border-right:0;border-radius:var(--r-md) 0 0 var(--r-md);background:var(--card);font:inherit;font-size:14px;color:var(--foreground);outline:none}.srch input:focus-visible{border-color:#777d85;box-shadow:0 0 0 3px rgb(119 125 133/.2)}
.srch span{display:grid;place-items:center;width:36px;height:36px;border-radius:0 var(--r-md) var(--r-md) 0;background:var(--primary);color:var(--primary-foreground)}.srch svg{width:16px;height:16px}
.bout{height:36px;padding:0 14px;border:1px solid var(--input);border-radius:var(--r-md);background:var(--card);font:inherit;font-size:14px;color:var(--foreground);cursor:pointer;white-space:nowrap}.bout:hover{background:var(--muted)}
.bpri{height:36px;padding:0 16px;border:1px solid var(--primary);border-radius:var(--r-md);background:var(--primary);color:var(--primary-foreground);font:inherit;font-size:14px;font-weight:500;cursor:pointer;white-space:nowrap}.bpri:hover{opacity:.9}.bpri:disabled{opacity:.4;cursor:default}
.qtw{flex:1;min-height:0;overflow:auto;margin:0 var(--spacing-card) var(--spacing-card);border:1px solid var(--border);border-radius:var(--r-lg)}
.qtw.split,.view.fill>.tbl.split,.fpane.split{display:flex;flex-direction:column;overflow:hidden}.split>.thw{flex:none;overflow-x:hidden;overflow-y:scroll;background:var(--table-head);box-shadow:inset 0 -1px 0 var(--border)}.split>.tbw{flex:1;min-height:0;overflow:auto;overflow-y:scroll}:root{--sb-thumb:rgb(100 116 139/.28);--sb-thumb-hover:rgb(100 116 139/.5);--sb-thumb-active:rgb(71 85 105/.62)}*::-webkit-scrollbar{width:10px;height:10px}*::-webkit-scrollbar-track,*::-webkit-scrollbar-corner{background:transparent}*::-webkit-scrollbar-thumb{min-height:32px;min-width:32px;border:3px solid transparent;border-radius:99px;background:var(--sb-thumb) padding-box}*::-webkit-scrollbar-thumb:hover{background:var(--sb-thumb-hover) padding-box}*::-webkit-scrollbar-thumb:active{background:var(--sb-thumb-active) padding-box}@supports not selector(::-webkit-scrollbar){*{scrollbar-width:thin;scrollbar-color:var(--sb-thumb) transparent}}.split>.thw::-webkit-scrollbar-thumb,.split>.thw::-webkit-scrollbar-thumb:hover{background:transparent}.split>.thw table{border-bottom:0}
table.qtbl{table-layout:fixed;clip-path:none;min-width:1180px}col.c-stage{width:130px}td.c-stage{white-space:nowrap}col.c-dat{width:110px}table.qtbl td.c-dat{font-size:13px;color:var(--muted-foreground)}table.qtbl td.c-dat span{visibility:hidden}table.qtbl tr.gfirst td.c-dat span{visibility:visible}tr.qi{cursor:pointer}tr.qi:hover td{background:var(--nav-hover)}table.qtbl th,table.qtbl td{border-right:0;vertical-align:middle}table.qtbl th{position:sticky;top:0;z-index:2}table.qtbl tr:last-child td{border-bottom:0}
col.c-test{width:260px}col.c-no{width:56px}col.c-st{width:112px}col.c-kind{width:84px}col.c-fn2{width:170px}col.c-say{width:340px}col.c-num{width:96px}col.c-ans2{width:96px}col.c-role{width:72px}col.c-pg{width:220px}table.qtbl col.c-fn2{width:250px}table.qtbl td.c-fn2{white-space:normal;line-height:1.7}table.qtbl td.c-fn2 .fnai{vertical-align:middle}table.qtbl td.c-pg{font-size:13px;color:var(--muted-foreground);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}tr.qdat td{background:var(--table-head);font-weight:600;font-size:13px;padding:8px 12px;border-top:1px solid var(--border)}tr.qdat td small{margin-left:8px;font-weight:400;color:var(--muted-foreground)}tr.qdat td a.lnk:hover{text-decoration:underline}.fnai{margin-left:8px}.ilead{margin:-4px 0 12px;font-size:14px;color:var(--muted-foreground)}.olist{margin:8px 0 0;padding-left:20px;font-size:13px}.olist li{margin:4px 0}.olist small{display:block;color:var(--muted-foreground)}.dlgc.fflex{display:flex;flex-direction:column;overflow:hidden}.dlgc.fflex>*{flex:none}.dlgc.fflex>.fcard{flex:1 1 auto;min-height:120px}.fcard{display:flex;flex-direction:column;margin:0 var(--spacing-card) 8px;border:1px solid var(--card-border);border-radius:var(--r-lg);overflow:hidden;background:var(--card)}.fcard>.ftabs{flex:none;margin:0;padding:0 12px 0 4px}.fpane{flex:1 1 auto;min-height:0;overflow:auto}.fpane[hidden]{display:none!important}.fpane table.dtbl{min-width:0;border:0}.fpane p.fdone{margin:16px}.ftabs{align-items:center}.icard{margin-bottom:16px}.irows{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:10px 24px}.irow>b{font-size:14px}.irow dl{display:grid;grid-template-columns:max-content 1fr;gap:2px 12px;margin:4px 0 0;font-size:13.5px;line-height:1.55}.irow dt{color:var(--muted-foreground)}.irow dd{margin:0}.dcard{flex:1 1 auto!important;min-height:0}.dcard>.dcbar{flex:none;margin:0;padding:0 8px;align-items:center;min-height:48px}.dcbar>.dcmods{flex:1;min-width:0;display:flex;overflow-x:auto;scrollbar-width:none}.dcbar>.dcmods::-webkit-scrollbar{display:none}.dcbar>.fright{flex:none;padding:6px 8px 6px 16px}.dcard>.osum{margin:12px var(--spacing-card) 0}.dcbar .tab{flex:none;font-size:14px;padding:12px 14px 10px}.dcbar .pill{margin-left:4px}.ovwrap>.dcard>.dpane[hidden]{display:none}.ovwrap>.dcard>.dpane{flex:1 1 auto;min-height:0;display:flex;flex-direction:column;padding-top:12px}.dpane[hidden]{display:none}.dpane>*{flex:none}.dpane>.ovscroll{flex:1 1 auto;min-height:0;max-height:none;margin:0 var(--spacing-card) var(--spacing-card);border:1px solid var(--border);border-radius:var(--r-lg)}.dpane>.otabs{margin:0 var(--spacing-card) 12px;overflow-x:auto;scrollbar-width:none}.dpane>.oempty{margin-top:4px}tr.orest>td{color:var(--muted-foreground)}tr.orest a.lnk{color:inherit}.idet>summary{cursor:pointer;width:max-content;font-size:12.5px;color:var(--muted-foreground)}.idet[open]>summary{margin-bottom:8px}.idet .icols{max-height:40vh;overflow:auto}.icard .ibody{padding:12px 16px 14px;display:flex;flex-direction:column;gap:10px}.ipur{margin:0;font-size:14px;line-height:1.6}.icols{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px 24px}.icols b{font-size:12.5px;font-weight:600;color:var(--muted-foreground)}.icols ul{margin:4px 0 0;padding-left:18px;font-size:13.5px;line-height:1.6}.icols small{display:block;font-size:12px;line-height:1.5;color:var(--muted-foreground)}.onote{margin:8px var(--spacing-card) 8px;font-size:12.5px;color:var(--muted-foreground)}.pgnote{margin:8px 0 0;font-size:12px;color:var(--muted-foreground)}col.c-afn{width:236px}col.c-alt{width:260px}.dpane table.dtbl{min-width:1100px}.dtool{padding:0 var(--spacing-card) 12px}.dtool .selbtn{height:30px}tr.fo{display:none!important}tr.mh.fg td{background:var(--table-head);padding:8px 12px;border-top:1px solid var(--border)}tr.mh.fg td a.lnk{color:inherit}tr.mh.fg td a.lnk:hover{text-decoration:underline}tr.mh.fg td small{margin-left:8px;font-weight:400;color:var(--muted-foreground)}.ftabs .tgrp{flex:none;align-self:stretch;display:flex;align-items:center;margin:12px 0 12px 10px;padding-left:14px;border-left:1px solid var(--border);font-size:12px;color:var(--muted-foreground);opacity:.75}.fpane tr.fgrp>td:nth-child(2){font-weight:600}.fpane tr.fsub>td:nth-child(2){padding-left:32px}.fright{margin-left:auto;display:inline-flex;align-items:center;gap:8px;padding-right:4px}.dmeta dd.ddrow{display:flex;align-items:center;gap:12px}.ddrow>span{flex:1;min-width:0}.ddrow .ib{flex:none;margin-left:auto;height:28px}.fhold{margin:0 0 12px;font-size:13.5px}.fright .fcopy{height:28px;margin:0}.fseg{display:inline-flex;border:1px solid var(--border);border-radius:var(--r-md);overflow:hidden;flex:none}.fseg button{border:0;background:var(--card);font:inherit;font-size:13px;padding:5px 12px;color:var(--muted-foreground);cursor:pointer}.fseg button+button{border-left:1px solid var(--border)}.fseg button.on{background:var(--nav-hover);color:var(--foreground);font-weight:600}p.fdone{margin:12px 0;font-size:14px;color:var(--muted-foreground)}.fpane>table.dtbl{border-top:0}.fpane{margin-bottom:8px}p.chk{margin:0 0 8px;font-size:13px;font-weight:600;color:var(--green)}td.c-fn2{white-space:nowrap}td.c-fn2 b{font-weight:600}table.qtbl td.c-say .qt{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}td.c-num{text-align:center;font-size:15px}td.c-num b{font-weight:600}td.c-num .n-ask{color:var(--ask)}td.c-num .n-ai{color:var(--ai)}td.c-num .n-ok{color:var(--ok)}table.qtbl th.c{text-align:center}.dtbl col.c-ans2{width:150px}.dtbl td.c-ops .ib{height:26px;min-width:56px;font-size:12.5px}.dtbl col.c-kind{width:84px}.dlist li .kd{display:inline-block;margin-right:6px;font-size:12px;color:var(--muted-foreground)}.dlgf .qansw{margin:0 0 12px}.dsec h3{display:flex;align-items:center;gap:8px}.dlist li[data-open]{cursor:pointer}.dlist li .sn{display:inline-block;min-width:28px;margin-right:6px;font-size:12px;color:var(--muted-foreground)}.dsec h3 .ib{margin-left:auto;height:22px;min-width:0;padding:0 8px;font-size:12px;font-weight:400}.certp small{display:block;margin-top:4px}.lg small{margin-left:4px}

.dback{height:26px;padding:0 10px 0 6px;border:1px solid var(--border);border-radius:var(--r-md);background:var(--card);font:inherit;font-size:12.5px;color:var(--foreground);cursor:pointer}.dback:hover{background:var(--muted)}.dtbl col.c-ans{width:96px}
td.c-no{font-size:13px;color:var(--muted-foreground);white-space:nowrap}
.qst{display:inline-flex;align-items:center;justify-content:center;width:88px;height:22px;font-size:12px;white-space:nowrap;border-radius:999px}.qst.st-ask{background:var(--ask-bg);color:var(--ask)}.qst.st-ai{background:var(--ai-bg);color:var(--ai)}.qst.st-ok{background:var(--ok-bg);color:var(--ok)}

.qt{display:block;font-size:14px;font-weight:500;line-height:1.55}.qt.top{font-weight:600}tr.st-ok .qt{font-weight:400}tr.done .qt{color:var(--muted-foreground)}
.fnn{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:13px}
td.c-say .sub{margin-top:1px}td.c-kind{font-size:13px;color:var(--muted-foreground);white-space:nowrap}
.gd{display:inline-block;margin-right:8px;font-size:13px;color:var(--green);white-space:nowrap}.gd::before{content:"✓ "}
td.c-ops{white-space:normal;line-height:1;text-align:right}td.c-ops .ib{min-width:64px;height:28px;margin:2px 0 2px 6px}
.qa{display:inline-block;margin-right:8px;padding:2px 8px;border-radius:999px;background:#e9f2ed;color:var(--green);font-size:12px;white-space:nowrap}.qa[hidden]{display:none}
.ib{height:28px;padding:0 10px;border:1px solid var(--input);border-radius:var(--r-md);background:var(--card);font:inherit;font-size:13px;color:var(--foreground);cursor:pointer;white-space:nowrap}.ib:hover{background:var(--muted)}.ib.pri{border-color:var(--primary);background:var(--primary);color:var(--primary-foreground)}.ib.pri:hover{opacity:.9}
.ib.on,.ib.pri.on{border-color:var(--green);background:#e9f2ed;color:var(--green);box-shadow:inset 0 0 0 1px var(--green)}.ib.on::before{content:"✓ "}
tr.qempty td{padding:40px 12px;text-align:center;color:var(--muted-foreground)}
body.noscroll{overflow:hidden}
.dlg{position:fixed;inset:0;z-index:70;display:flex;align-items:flex-start;justify-content:center;padding:56px 16px;background:rgb(23 25 31/.45);overflow:auto}.dlg[hidden]{display:none}.dlg2{z-index:80;background:rgb(23 25 31/.28);padding-top:88px}.dlg2 .dlgbox{width:min(960px,100%);max-height:calc(100vh - 144px)}
.dlgbox{position:relative;width:min(1320px,100%);max-height:calc(100vh - 112px);display:flex;flex-direction:column;border-radius:10px;background:var(--card);box-shadow:0 24px 64px -12px rgb(16 24 40/.4);overflow:hidden}
.dlgh{flex:none;display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:60px;padding:0 16px 0 var(--spacing-card);border-bottom:1px solid var(--border)}.dlgh h2{margin:0;font-size:16px;font-weight:600;line-height:1.5}.dlgx{flex:none;width:30px;height:30px;border:0;border-radius:6px;background:none;color:var(--muted-foreground);cursor:pointer;font-size:14px}.dlgx:hover{background:var(--muted);color:var(--foreground)}.dlgx:hover{background:var(--muted);color:var(--foreground)}
.dlgc{flex:1;min-height:0;overflow:auto;padding:20px 0 8px}
.dno{font-weight:600;color:var(--foreground)}.dk{padding:1px 8px;border-radius:999px;border:1px solid var(--border);background:var(--card);font-size:12px}
.ds{display:none}
.dmeta{margin:0 var(--spacing-card) 16px;display:grid;grid-template-columns:96px 1fr;border:1px solid var(--card-border);border-radius:var(--r-lg);overflow:hidden;font-size:13.5px;line-height:1.6}.dmeta dt,.dmeta dd{padding:8px 12px;border-bottom:1px solid var(--border)}.dmeta dt:nth-last-of-type(1),.dmeta dd:last-of-type{border-bottom:0}.dmeta dt{background:var(--muted);color:var(--muted-foreground);border-right:1px solid var(--border)}.dmeta dd{margin:0}.dmeta code{font-size:12px}.dmeta .dim2{display:block;margin:0}
.dsec{margin:0 var(--spacing-card) 12px;border:1px solid var(--card-border);border-radius:var(--r-lg);overflow:auto}.dsec>table.dtbl{min-width:760px}.dsec h3{margin:0;padding:8px 12px;border-bottom:1px solid var(--border);background:var(--table-head);font-size:12.5px;font-weight:600;color:var(--muted-foreground)}.dsec>p,.dsec>ol,.dsec>dl{margin:0;padding:10px 12px}.dsec p{font-size:14px;line-height:1.7}.dsec>p+p{padding-top:0}.dsec .dim{font-size:13px;color:var(--muted-foreground)}
.dsec .idl{display:grid;grid-template-columns:auto 1fr;gap:4px 14px;font-size:13.5px;line-height:1.65}.dsec .idl dt{color:var(--muted-foreground);white-space:nowrap}.dsec .idl dd{margin:0}
.dpg{display:flex;align-items:center;gap:12px;padding:10px 12px}.dpg p{flex:1;margin:0;padding:0;font-size:14px}.dact{display:flex;gap:8px}.dact .ib{min-width:72px;height:32px;padding:0 14px;font-size:14px}.dact .ib:last-child{margin-left:8px}
.dsec>table.dtbl{margin:0;clip-path:none;table-layout:fixed;font-size:13.5px}.dtbl th,.dtbl td{border-right:0;vertical-align:middle;padding:7px 12px}.dtbl th{height:34px;font-size:12.5px}.dtbl tr:last-child td{border-bottom:0}.dtbl tbody tr[data-open]{cursor:pointer}.dtbl tbody tr[data-open]:hover td{background:var(--nav-hover)}.dtbl col.c-no{width:64px}.dtbl col.c-st{width:112px}.dtbl col.c-kind{width:84px}.dtbl col.c-gd{width:110px}.dtbl col.c-dt{width:110px}
.dlist{padding-left:32px!important;font-size:14px;line-height:1.7}.dlist li{margin:3px 0}.dlist .qst{margin-right:8px;vertical-align:1px}.dlist .gd{margin-left:8px;font-size:12px}
.dver{list-style:none;padding-left:12px!important}.dver li{display:grid;grid-template-columns:auto auto 1fr;gap:4px 10px;margin:0 0 6px;font-size:13px}.dver b{font-weight:600}.dver span{color:var(--muted-foreground)}.dver p{margin:0;padding:0;font-size:13px}.dver small{display:block;color:var(--muted-foreground)}
.dft{display:flex;align-items:center;gap:12px;margin:4px var(--spacing-card) 0;padding:6px 0 0;font-size:12px;color:var(--muted-foreground)}.dft .ib{margin-left:auto}
.dlgf{flex:none;padding:12px var(--spacing-card);border-top:1px solid var(--border)}
.dlgb{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:8px}.dlgb .ib{min-width:88px;height:34px;padding:0 14px;font-size:14px}.dlgb .bout{margin-left:auto;height:34px}.qcur{flex-basis:100%;font-size:13px;color:var(--green)}
.qansw{margin:0 0 12px}.qansw[hidden]{display:none}.qansw label{display:block;margin-bottom:6px;font-size:12px;font-weight:600;color:var(--muted-foreground)}
.qansw textarea{display:block;width:100%;min-height:56px;padding:8px 10px;border:1px solid var(--input);border-radius:var(--r-md);background:var(--card);font:inherit;font-size:14px;line-height:1.6;color:var(--foreground);resize:vertical;outline:none}.qansw textarea:focus-visible{border-color:#777d85;box-shadow:0 0 0 3px rgb(119 125 133/.2)}.qansw textarea.need{border-color:var(--destructive);box-shadow:0 0 0 3px rgb(160 58 46/.12)}
.qbtns{display:flex;gap:8px;margin-top:8px}.qbtns .bpri,.qbtns .bout{height:32px;font-size:13px}
.tray{position:relative;display:flex;align-items:center;gap:8px;margin-left:auto}.tray[hidden]{display:none}
.trn{display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 10px 0 14px;border:1px solid #cfe0d6;border-radius:var(--r-md);background:#eef6f1;color:var(--green);font:inherit;font-size:14px;cursor:pointer;white-space:nowrap}.trn b{font-weight:600}.trn svg{width:14px;height:14px}.trn[aria-expanded="true"] svg{transform:rotate(180deg)}
.trpop{position:absolute;top:calc(100% + 6px);right:0;z-index:30;width:min(520px,calc(100vw - 32px));padding:14px;border:1px solid var(--card-border);border-radius:var(--r-lg);background:var(--card);box-shadow:0 12px 32px -8px rgb(16 24 40/.28)}.trpop[hidden]{display:none}
.trpop ol{margin:0;padding:0 0 0 20px;max-height:50vh;overflow:auto;font-size:13px}.trpop li{position:relative;margin:0 0 10px;padding-right:28px}.trpop li b{font-weight:500}.trpop li p{margin:2px 0 0;color:var(--green)}
.trx{position:absolute;right:0;top:0;width:22px;height:22px;border:0;border-radius:99px;background:none;color:var(--muted-foreground);cursor:pointer}.trx:hover{background:var(--muted)}
.trf{display:flex;align-items:center;gap:12px;margin-top:4px;padding-top:10px;border-top:1px solid var(--border)}.trf p{flex:1;margin:0;font-size:12px;color:var(--muted-foreground)}.trf .bout{height:30px;font-size:13px}

.toast{bottom:auto;top:72px}
@media (max-width:767px){main{padding:16px}.card.certc{padding:16px}.certrow{gap:16px}.certn2{width:100%;justify-content:space-between}.cn{padding:0 12px;align-items:flex-start;border-left:0}.cn small{white-space:normal}.srch{width:100%}.srch input,.qansw textarea{font-size:16px}.qtool{padding:12px 16px}.qtw{margin:0 16px 16px}.tray{margin-left:0}.dlg{padding:0}.dlgbox{max-height:100vh;height:100vh;border-radius:0}.dlgc{padding:20px 16px 8px}.dlgf{padding:12px 16px 16px;border-radius:0}header{display:none}}
`;

// ── 方法：這套做法怎麼用，給人讀的（側欄最後一項）。文字是通用的，例子從這份系統架構取 ──
const HP_ST = ST.find(st => casesOf(st).length) || ST[0];
const hpEx = (() => { if (!HP_ST) return ''; const st = HP_ST, sc = scopeOf(J, st), pgs = sc.pages, ds = [...sc.base];
  const rules = INF.filter(r => sc.rules.includes(r.obj)), perm = rules.filter(r => r.kind === '權限'), tests = rules.filter(r => r.guard).length, c = chkOf(st);
  return `<p class="hp-ex">例：${fnLink(st)}用到 ${pgs.length} 頁、${ds.length} 種資料、${perm.length} 條權限、${rules.length - perm.length} 條業務邏輯和工程做法（${tests} 條有測試）、${casesOf(st).length} 則案例，現在<b class="${c.show === 'ok' ? '' : 'ovst-no'}">${esc(fnStage(st))}</b>。</p>`; })();
const hpBox = (x, y, w, h, t, sub, cls = '') => `<g class="hpn ${cls}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8"/><text x="${x + w / 2}" y="${y + (sub ? h / 2 - 6 : h / 2 + 5)}" text-anchor="middle" class="hpt">${t}</text>${sub ? `<text x="${x + w / 2}" y="${y + h / 2 + 14}" text-anchor="middle" class="hps">${sub}</text>` : ''}</g>`;
const hpArrow = (x1, y1, x2, y2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="hpl" marker-end="url(#hpa)"/>`;
const HP_DEFS = `<defs><marker id="hpa" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5 0 10z" fill="var(--gray)"/></marker></defs>`;
// 圖一：功能是唯一的單位。中間一條功能，六樣東西掛在它的名字上
const hpHub = `<svg class="hpsvg" viewBox="0 0 900 290" role="img" aria-label="一條功能綁著頁面、資料、業務邏輯、權限、程式、驗收案例、驗收">${HP_DEFS}
<line x1="340" y1="145" x2="190" y2="40" class="hpl"/><line x1="340" y1="145" x2="190" y2="145" class="hpl"/><line x1="340" y1="145" x2="190" y2="250" class="hpl"/><line x1="560" y1="145" x2="710" y2="60" class="hpl"/><line x1="560" y1="145" x2="710" y2="230" class="hpl"/><line x1="450" y1="110" x2="450" y2="52" class="hpl"/><line x1="450" y1="180" x2="450" y2="238" class="hpl"/>
${hpBox(340, 110, 220, 70, '一條功能', '誰、對哪種資料、做什麼', 'hp-c')}
${hpBox(40, 10, 150, 60, '頁面', '列表、對話框')}${hpBox(40, 115, 150, 60, '資料', '欄位、狀態')}${hpBox(40, 220, 150, 60, '業務邏輯', '每條一個同名測試')}
${hpBox(710, 30, 150, 60, '權限', '誰能按哪顆按鈕')}${hpBox(710, 200, 150, 60, '程式', 'AI 照系統架構寫')}
${hpBox(370, 0, 160, 52, '驗收案例', '人照著走')}${hpBox(370, 238, 160, 52, '驗收', '已驗收、待驗收、先不上')}
</svg>`;
// 圖二：兩種狀態。每一項不是 AI 推論的，就是人決定的；人開口了才變
// 總圖：分層。最上層是使用者（人和 AI 助理）；中間是系統架構（功能、頁面、資料、業務邏輯、權限、案例，兩種狀態）；下面是寫程式的 AI；最底層是程式（畫面、後端、測試、版本）。①②③④ 標出每一次修改走的迴圈
const HP_ICON = {
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
  bot: '<rect x="4" y="8" width="16" height="12" rx="3"/><circle cx="9" cy="14" r="1.3" fill="currentColor" stroke="none"/><circle cx="15" cy="14" r="1.3" fill="currentColor" stroke="none"/><path d="M12 8V4"/><circle cx="12" cy="3" r="1"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1" fill="currentColor" stroke="none"/><circle cx="4" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="4" cy="18" r="1" fill="currentColor" stroke="none"/>',
  window: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/><circle cx="6.5" cy="6.5" r=".9" fill="currentColor" stroke="none"/>',
  db: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z"/><path d="M9 12l2 2 4-4"/>',
  perm: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.5 3-5.5 6.5-5.5s6.5 2 6.5 5.5"/><circle cx="17" cy="9" r="2.5"/><path d="M16.5 14.5c2.8.2 5 1.9 5 4.5"/>',
  clip: '<rect x="5" y="4" width="14" height="17" rx="2"/><rect x="9" y="2" width="6" height="4" rx="1"/><path d="M9 11h6M9 15h4"/>',
  code: '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5"/>',
  server: '<rect x="3" y="4" width="18" height="6" rx="2"/><rect x="3" y="14" width="18" height="6" rx="2"/><circle cx="7" cy="7" r="1" fill="currentColor" stroke="none"/><circle cx="7" cy="17" r="1" fill="currentColor" stroke="none"/>',
  test: '<circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/>',
  tag: '<path d="M3 12l9-9h9v9l-9 9z"/><circle cx="16" cy="8" r="1.5"/>',
  spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
};
const hpIco = (k, x, y, s = 1.2, cls = '') => `<g class="hpi ${cls}" transform="translate(${x} ${y}) scale(${s})" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${HP_ICON[k]}</g>`;
const hpNum = (n, x, y) => `<circle cx="${x}" cy="${y}" r="11" class="hpnum"/><text x="${x}" y="${y + 4}" text-anchor="middle" class="hpnumt">${n}</text>`;
const hpTile = (x, y, w, h, ico, title, sub, cls = 'hp-w') => `<g class="hpn ${cls}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10"/></g>${hpIco(ico, x + 16, y + (h - 29) / 2, 1.2, cls === 'hp-w' ? 'hpi-b' : cls === 'hp-n' ? 'hpi-f' : 'hpi-g')}<text x="${x + 54}" y="${y + h / 2 - (sub ? 4 : -5)}" class="hpt">${title}</text>${sub ? `<text x="${x + 54}" y="${y + h / 2 + 15}" class="hps">${sub}</text>` : ''}`;
const hpAll = `<svg class="hpsvg hp-all" viewBox="0 0 1200 520" role="img" aria-label="最上層是使用者：人和 AI 助理；中間是系統架構；底層是程式">${HP_DEFS}
<g class="hpn hp-top"><rect x="40" y="10" width="1120" height="110" rx="12"/></g><text x="60" y="36" class="hplayer">使用者</text>
${hpTile(330, 46, 250, 56, 'user', '人', '決定、驗收', 'hp-n')}${hpTile(620, 46, 250, 56, 'bot', 'AI 助理', '照線上版本回答員工', 'hp-n')}
${hpArrow(400, 120, 400, 168)}<text x="412" y="148" class="hps">決定</text>${hpArrow(520, 168, 520, 120)}<text x="532" y="148" class="hps">看、問</text>${hpArrow(745, 168, 745, 120)}<text x="757" y="148" class="hps">回答</text>
<g class="hpn hp-c"><rect x="40" y="170" width="1120" height="128" rx="12"/></g><text x="60" y="196" class="hplayer">系統架構</text>
${hpTile(60, 212, 168, 64, 'list', '功能', '誰、做什麼')}${hpTile(242, 212, 168, 64, 'window', '頁面', '列表、對話框')}${hpTile(424, 212, 168, 64, 'db', '資料', '欄位、狀態')}${hpTile(606, 212, 168, 64, 'shield', '業務邏輯', '每條一個測試')}${hpTile(788, 212, 168, 64, 'perm', '權限', '誰能按什麼')}${hpTile(970, 212, 170, 64, 'clip', '驗收案例', '人照著走')}
${hpArrow(380, 298, 380, 356)}<text x="392" y="332" class="hps">照著寫</text>${hpArrow(820, 356, 820, 298)}<text x="832" y="332" class="hps">改了什麼</text>
<g class="hpn hp-ai"><rect x="470" y="304" width="260" height="46" rx="23"/></g>${hpIco('spark', 492, 313, 1.2, 'hpi-f')}<text x="528" y="333" class="hpt">Claude Code／Codex</text>
<g class="hpn hp-code"><rect x="40" y="358" width="1120" height="128" rx="12"/></g><text x="60" y="384" class="hplayer">程式</text>
${hpTile(60, 400, 250, 64, 'code', '前端', '一頁一個檔', 'hp-g2')}${hpTile(330, 400, 250, 64, 'server', '後端', '照功能分段', 'hp-g2')}${hpTile(600, 400, 250, 64, 'test', '測試', '每條業務邏輯一個', 'hp-g2')}${hpTile(870, 400, 270, 64, 'tag', '版本', '一次上線一個', 'hp-g2')}
</svg>`;
// 一件事一個詞：同一句話在規則、畫面、助理三處
const hpWord = `<div class="hp-word">
<div class="hp-wrow"><span class="hp-wk">業務邏輯</span><span class="hp-wv">收過錢的報價單不能刪</span><span class="hp-wk">畫面上的錯誤訊息</span><span class="hp-wv">收過錢的報價單不能刪</span><span class="hp-wk">AI 助理答員工</span><span class="hp-wv">收過錢的報價單不能刪</span></div>
<div class="hp-wrow"><span class="hp-wk">功能</span><span class="hp-wv">停售</span><span class="hp-wk">按鈕</span><span class="hp-wv">停售</span><span class="hp-wk">狀態</span><span class="hp-wv">停售</span></div>
</div>`;
const hpStates = `<div class="hp-states">
<div><span class="qst st-ask">${STATE.ask}</span><p>人沒講過，AI 自己定的。沒有人的話可依據的，做那條功能前 AI 會拿來問；其餘先照做，用了覺得不對再講</p></div><i class="hp-arr"></i>
<div><span class="qst st-ok">${STATE.ok}</span><p>人講過的、人回答過的，記著誰、哪天、為什麼</p></div>
</div>`;
// 圖三：三個動作一個迴圈，驗收全過之後上線
const hpLoop = `<svg class="hpsvg" viewBox="0 0 1000 200" role="img" aria-label="改系統架構、改程式、驗收，驗收全過就上線">${HP_DEFS}
${hpBox(40, 50, 200, 70, '改系統架構', '人說，AI 改', 'hp-c')}${hpArrow(240, 85, 300, 85)}
${hpBox(300, 50, 200, 70, '改程式', 'AI 寫，每條業務邏輯一個測試')}${hpArrow(500, 85, 560, 85)}
${hpBox(560, 50, 200, 70, '驗收', '人走案例，AI 記')}${hpArrow(760, 85, 820, 85)}
${hpBox(820, 50, 150, 70, '上線', '都已驗收才過關卡', 'hp-g')}
<path d="M660 120 L660 165 L140 165 L140 126" fill="none" class="hpl" marker-end="url(#hpa)"/><text x="400" y="158" text-anchor="middle" class="hps">新需求和回饋都從改系統架構開始</text>
<path d="M895 120 L895 165 L660 165" fill="none" class="hpl hpd"/><text x="800" y="186" text-anchor="middle" class="hps">上線後的修改走同一個迴圈</text>
</svg>`;
// 圖四：平常照常改，要定版本時再驗收；一次上線就是一個版本（使用者 2026-10-13 定）
const hpLine = `<svg class="hpsvg" viewBox="0 0 900 130" role="img" aria-label="平常照常改，要定版本時再驗收這一批，都已驗收才上線，這一次上線就是下一版">
<line x1="60" y1="70" x2="840" y2="70" class="hpl hpw"/>
<circle cx="90" cy="70" r="9" class="hpdot"/><text x="90" y="104" text-anchor="middle" class="hpt">線上 v1</text>
${[190, 260, 330, 400].map(x => `<line x1="${x}" y1="58" x2="${x}" y2="82" class="hpl hpw"/><text x="${x}" y="46" text-anchor="middle" class="hps">改</text>`).join('')}
<rect x="490" y="60" width="260" height="20" rx="4" class="hpband"/>
<text x="620" y="46" text-anchor="middle" class="hps">定版本：驗收這一批</text><text x="620" y="104" text-anchor="middle" class="hps">只修驗收找到的問題</text>
<circle cx="800" cy="70" r="9" class="hpdot hp-g"/><text x="800" y="104" text-anchor="middle" class="hpt">上線 v2</text>
<text x="450" y="20" text-anchor="middle" class="hps">平常照常改，要定版本時再驗收。每一次上線，就是一個新版本</text>
</svg>`;
// 圖五：驗收沒過怎麼判。一個問題分三條路
// 三個框各 206 寬：最長的那句「AI 修程式、補測試，案例補一步」要放得進去（2026-10-15 使用者：字跑出框）
const hpJudge = `<svg class="hpsvg hp-judge" viewBox="0 0 646 196" role="img" aria-label="驗收沒過：系統架構沒改是程式壞了；這次改的就是這件事是案例過時；人覺得新做法不對就改系統架構">${HP_DEFS}
${hpBox(213, 10, 220, 46, '走案例，結果不對', '', 'hp-c')}
<path d="M323 56 L323 80 L109 80 L109 122" fill="none" class="hpl" marker-end="url(#hpa)"/><path d="M323 56 L323 122" fill="none" class="hpl" marker-end="url(#hpa)"/><path d="M323 56 L323 80 L537 80 L537 122" fill="none" class="hpl" marker-end="url(#hpa)"/>
<text x="109" y="108" text-anchor="middle" class="hps">系統架構沒改</text><text x="323" y="108" text-anchor="middle" class="hps">這次改的就是這件事</text><text x="537" y="108" text-anchor="middle" class="hps">人覺得新做法不對</text>
${hpBox(6, 124, 206, 62, '程式壞了', 'AI 修程式、補測試，案例補一步')}${hpBox(220, 124, 206, 62, '案例過時', 'AI 漏改，改了再走一次')}${hpBox(434, 124, 206, 62, '改系統架構', '寫決定，再改程式和案例', 'hp-c')}
</svg>`;
const hpCard = (title, body) => `<article class="card hpcard"><h3>${title}</h3>${body}</article>`;
const hpSay = s => `<span class="hp-q">${s}</span>`;
// 圖〇：一條路三段，跟投影片〈AI coding 怎麼走完這條路〉同一張。上面兩個括號是兩個問題，下面一圈是加功能繞回功能
const HP_RN = [[70, '想法'], [260, '功能'], [450, '系統架構'], [640, 'MVP'], [920, '定版本']];
const hpRoad = `<svg class="hpsvg hp-road" viewBox="0 0 1000 186" role="img" aria-label="想法、功能、系統架構、MVP、定版本；想法到 MVP 是第一個問題，MVP 到定版本是第二個問題；加功能繞回功能">
<text x="351" y="18" text-anchor="middle" class="hpt hpq1">一、想法怎麼收斂成 MVP</text><path d="M70 42 V30 H632 V42" class="hpb1"/>
<text x="780" y="18" text-anchor="middle" class="hpt hpq2">二、MVP 怎麼穩定加功能</text><path d="M648 42 V30 H920 V42" class="hpb2"/>
<line x1="70" y1="66" x2="920" y2="66" class="hpl hpw"/>
${HP_RN.map(([x, t]) => `<circle cx="${x}" cy="66" r="9" class="hprn"/><text x="${x}" y="100" text-anchor="middle" class="hpt">${t}</text>`).join('')}
<text x="450" y="122" text-anchor="middle" class="hps">資料、頁面、權限、規格</text>
<path d="M920 110 V150 H260 V116" class="hpb2"/><path d="M260 108 l-6 10 h12 z" class="hpah2"/><text x="590" y="172" text-anchor="middle" class="hpt hpq2">加功能</text>
</svg>`;
// 三段各一格：路段、驅動、AI 做、留下、人說。跟 skill 開頭那張表、AGENTS.md、投影片同一組話
const hpSegs = `<div class="hp-three hp-segs">${[
  ['想法 → 功能', '設計由意圖驅動', '問出意圖三樣：誰來使用、想解決的痛點、明確的產出；推論出功能，人確認清單', '意圖.md、原話', ['我要做一個〔…〕']],
  ['功能 → 系統架構 → MVP', '開發由架構驅動', '每條功能展開成資料、頁面、權限、規格；拿不定主意的列在決策頁問人；一次做一條，寫程式和同名測試', '系統架構、程式、同名測試', ['現在做到哪？', '這裡不對']],
  ['MVP → 定版本', '進版由驗收驅動', '貼驗收案例，過上線關卡，打版本號', '已驗收的功能、v1、v2…', ['定版本', '上線']],
].map(([seg, drive, ai, left, say]) => `<div><p class="hp-segk">${seg}</p><b>${drive}</b><p><span class="hp-k">AI 做</span>${ai}</p><p><span class="hp-k">留下</span>${left}</p>${say.map(hpSay).join('')}</div>`).join('')}</div>`;
// 每段一張表：步、人做什麼、AI 做什麼、留下什麼、照著說。照著說那幾句是方法的脊椎，AGENTS.md、intents/README.md、課程只認同一組
const hpSt = rows => `<table class="dtbl hp-st"><colgroup><col class="c-step"><col class="c-you"><col class="c-ai"><col class="c-left"><col class="c-say2"></colgroup><thead><tr><th>步</th><th>人做什麼</th><th>AI 做什麼</th><th>留下什麼</th><th>照著說</th></tr></thead><tbody>
${rows.map(r => `<tr><td><b>${r[0]}</b></td><td data-h="人做什麼">${r[1]}</td><td data-h="AI 做什麼">${r[2]}</td><td data-h="留下什麼">${r[3]}</td><td class="hp-sayc" data-h="照著說">${r[4]}</td></tr>`).join('\n')}
</tbody></table>`;
const hpNext = t => `<p class="hp-next"><b>什麼時候往下走</b>${t}</p>`;
const hpUl = xs => `<ul class="hp-ul">${xs.map(x => `<li>${x}</li>`).join('')}</ul>`;
// 網頁七頁各答什麼
const hpPages = `<table class="dtbl hp-pg"><colgroup><col class="c-pgn"><col><col class="c-pgw"></colgroup><thead><tr><th>頁</th><th>答什麼</th><th>什麼時候看</th></tr></thead><tbody>
<tr><td><b>版本</b>（首頁）</td><td data-h="答什麼">線上是哪一版；下一版有哪些功能、還差幾條驗收；上線之後改到了哪幾條、要重走哪幾則案例</td><td data-h="什麼時候看">想知道能不能上線</td></tr>
<tr><td><b>決策</b></td><td data-h="答什麼">還有什麼要人決定：AI 推論的、待決定的題、沒定的數值</td><td data-h="什麼時候看">有空的時候</td></tr>
<tr><td><b>功能</b></td><td data-h="答什麼">誰做什麼，一條一列。點開是這條功能展開的資料、頁面、權限，和它的規格：業務邏輯、工程做法、驗收案例</td><td data-h="什麼時候看">要記得的；要做、要驗、要問哪一條</td></tr>
<tr><td><b>資料</b></td><td data-h="答什麼">每種資料的欄位、停在哪些階段；關係圖；詞彙</td><td data-h="什麼時候看">要記得的；新需求先想動到哪種資料</td></tr>
<tr><td><b>頁面</b></td><td data-h="答什麼">每一頁做到哪：尚無頁面、只有頁面、接好後端</td><td data-h="什麼時候看">做到哪</td></tr>
<tr><td><b>權限</b></td><td data-h="答什麼">每個角色能按哪些按鈕、看得到哪幾筆</td><td data-h="什麼時候看">加角色、改權限</td></tr>
<tr><td><b>方法</b></td><td data-h="答什麼">這一頁</td><td data-h="什麼時候看">卡住的時候</td></tr>
</tbody></table>`;
// 卡住時翻
const hpStuck = `<div class="hp-stuck">
<div><b>AI 問歪了</b><p>回它：「這個你決定就好」「先不決定」「我講一次上次實際怎麼發生的」「先回到〔哪件事〕」。它問的應該只有這個人才知道的事：生意怎麼運作；系統該怎麼做不用問人。</p></div>
<div><b>畫面做到什麼程度</b><p>畫面是做在後台裡的頁，資料寫死、後端還沒接；接上後端就是真的頁，同一個檔。沒有另外一份原型。頁做到哪，產生器從程式算，不用標。</p></div>
<div><b>哪些會問人</b><p>人沒講過、沒有依據的業務邏輯，做那條功能前全部會問，影響大的先問，三題一批。工程做法不問，列給人看一遍。AI 推論時選之後好改的那一邊：多記不少記、標記不真刪、發出去的存一份當時的樣子。</p></div>
<div><b>兩種狀態</b><p>每一項不是 ${STATE.ask} 就是 ${STATE.ok}。人開口了才變。驗收驗的是程式有沒有照做，不改是誰定的。</p></div>
<div><b>AI 怎麼讀系統架構</b><p>不整份讀。全貌一頁：模組、每條功能一行、每種資料一行；做一條功能只讀那一條的切片：頁、資料、業務邏輯、案例、還差什麼。大系統幾十萬字，整份讀進去會被細節淹沒。</p></div>
<div><b>系統變大了</b><p>主要資料超過五種就分模組：一個模組是同一群人決定業務邏輯的範圍，有負責人。跟外面接的（寄信、檔案空間、AI 模型）寫成外部系統：拿它做什麼、哪幾條功能用到、不通時怎麼辦。</p></div>
</div>`;
// 方法的詞彙表：這個詞是什麼、不要說成什麼
const hpGloss = `<table class="dtbl hp-gl"><colgroup><col class="c-glw"><col><col class="c-gla"></colgroup><thead><tr><th>詞</th><th>是什麼</th><th>不要說成</th></tr></thead><tbody>
<tr><td><b>意圖</b></td><td data-h="是什麼">人講的那一段：誰來使用（主要做這件事的人和他要做的工作）、想解決的痛點（發生過、具體到一次的事）、明確的產出（最後拿到手的那份資料）。一件事一段，一套系統可以有好幾件；寫在意圖.md</td><td data-h="不要說成">需求文件、PRD、意圖清單</td></tr>
<tr><td><b>MVP</b></td><td data-h="是什麼">最小可行產品（Minimum Viable Product）。意圖推論出的功能全部做完，就是 MVP</td><td data-h="不要說成"></td></tr>
<tr><td><b>原話</b></td><td data-h="是什麼">人講過的句子，照抄、不整理。人講過的東西都指得回一句</td><td data-h="不要說成"></td></tr>
<tr><td><b>畫面</b></td><td data-h="是什麼">做那條功能時在後台做出來的頁；資料寫死、後端還沒接的叫只有頁面，接上後端就是真的頁</td><td data-h="不要說成">原型、mockup、只有頁面的頁</td></tr>

<tr><td><b>系統架構</b></td><td data-h="是什麼">這套系統做哪些功能；每條功能展開成用到的資料、頁面、權限，和它自己的規格。AI 改正本，人看網頁</td><td data-h="不要說成">架構管理、系統總覽、地圖</td></tr>
<tr><td><b>功能</b></td><td data-h="是什麼">一句話：誰、做什麼。唯一的單位：頁、資料、業務邏輯、權限、程式、案例、驗收都掛在它上面</td><td data-h="不要說成">story、需求、任務</td></tr>
<tr><td><b>業務邏輯、工程做法</b></td><td data-h="是什麼">一條功能的規格裡要守的事：業務邏輯是這一行的規矩，工程做法是 AI 定的技術決定（標出來給人看）</td><td data-h="不要說成">規則、原則</td></tr>
<tr><td><b>權限</b></td><td data-h="是什麼">誰能用哪種資料、看哪一欄、進哪一頁、按哪顆按鈕。跟資料、頁面一樣是好幾條功能共用的；程式照它擋，對不上產生器就不出頁</td><td data-h="不要說成">—</td></tr>
<tr><td><b>${STATE.ask}、${STATE.ok}</b></td><td data-h="是什麼">每一項的兩種狀態。人講過的、人回答過的是${STATE.ok}，記著誰、哪天、為什麼</td><td data-h="不要說成">你確認的、AI 定的、待確認</td></tr>
<tr><td><b>決策</b></td><td data-h="是什麼">還要人決定的事：推論、待決定的題、沒定的數值</td><td data-h="不要說成"></td></tr>
<tr><td><b>驗收案例</b></td><td data-h="是什麼">用誰的帳號、去哪一頁、先準備什麼、一步一步做什麼、應該看到什麼、驗哪條。AI 寫，人走過說對才算定</td><td data-h="不要說成">測試案例、checklist</td></tr>
<tr><td><b>待驗收、已驗收、先不上</b></td><td data-h="是什麼">一條功能的驗收狀態。它用到的東西改了就變回待驗收；先不上只給還沒好的新功能</td><td data-h="不要說成"></td></tr>
<tr><td><b>版本、進版</b></td><td data-h="是什麼">一次上線就是一版；進版是定版本、把這一批驗收完、上線。commit 不是版本</td><td data-h="不要說成">release、sprint</td></tr>
<tr><td><b>還差什麼</b></td><td data-h="是什麼">一條功能的工單，產生器從程式算：哪幾頁沒接後端、哪條業務邏輯沒同名測試、沒案例、數值沒定</td><td data-h="不要說成">待辦、backlog</td></tr>
<tr><td><b>切片</b></td><td data-h="是什麼">AI 做一條功能時讀的那一塊，不整份讀</td><td data-h="不要說成"></td></tr>
<tr><td><b>詞彙、別名</b></td><td data-h="是什麼">一件事一個詞：資料、狀態、按鈕、訊息、功能用同一個詞；別名是不用的說法，畫面、訊息、測試都不准用</td><td data-h="不要說成"></td></tr>
<tr><td><b>模組</b></td><td data-h="是什麼">同一群人決定業務邏輯的範圍，有負責人。主要資料超過五種才分</td><td data-h="不要說成">基本資料、其他、設定</td></tr>
<tr><td><b>外部系統</b></td><td data-h="是什麼">跟外面接的：寄信、檔案空間、AI 模型。測試只能把它換成假的</td><td data-h="不要說成"></td></tr>
</tbody></table>`;
const helpView = `<section class="view" data-view="help" data-title="方法" hidden>
<div class="hp">
<article class="card hpcard hp-intro"><h2>一套系統留下來的不只是程式，還有這份系統架構。人用它管理系統，Claude Code 照它寫程式，公司的 AI 助理靠它回答員工。整套方法只有一條規矩：系統架構先改，程式後改。</h2>${hpAll}
<p class="hp-lead"><b>一條路，兩個問題。</b>用 AI 做一套系統，走的是同一條路：一個想法，展開成功能，功能展開成系統架構，做成 MVP，之後一版一版定下來；加功能就繞回功能，再走一次。第一版 AI 一天做得出來，所以難的不在做出來。最容易遇到的問題有兩個：想法怎麼收斂成 MVP；MVP 怎麼穩定加功能。人當產品經理，其他角色交給 AI。產品經理定義問題、評估決策、驗收功能；系統分析師問出意圖、設計功能，寫成系統架構；UI/UX 設計師規劃頁面、實作畫面；工程師實作功能、撰寫測試；專案經理追蹤進度、管理版本。</p>
<div class="hp-three hp-why hp-one">
<div><b>一、想法怎麼收斂成 MVP：設計由意圖驅動</b><p>從想法到功能：人講清楚意圖，AI 推論出功能。</p><p>寫一份產品需求文件（PRD）太重，寫一句 Prompt「我要一個報價系統」又太輕。寫 PRD，是還沒看到畫面，就要先想完每一頁、每條業務邏輯，人的認知負擔太重；只寫一句 Prompt，是 AI 不知道你怎麼做，每一頁、每條業務邏輯只能用猜的。所以讓 AI 當系統分析師，一步一步問出意圖；人不用先想完，AI 也不用亂猜。</p><p>所以不要人做設計，也不要人預測。做好會怎樣、什麼會出錯，這些答案只有用了才有，問了只會得到想像；第一版 AI 一天做得出來，用了再改就好。</p><p>意圖只問三樣，都是 AI 推不出來、只有人知道的，問到明確的產出就停。PRD 的四樣，意圖只留一樣：目標和成效換成明確的產出，只問拿到手的是什麼，不問做好會怎樣；未來流程、每一頁、每條業務邏輯，交給 AI 推論，人一條一條說對不對。</p><p><b>誰來使用</b>：寫主要做這件事的人，和他要做的工作（業務｜管理報價單）。設身處地，從使用者的角度，才能完整掌握全貌。一件事只寫一個人，其他也會做的人交給權限。<b>想解決的痛點</b>：寫發生過、具體到一次的事。對症下藥，從真正發生過的痛點出發，才能解決對的問題。<b>明確的產出</b>：使用者最後拿到手的那份資料。以終為始，產出最為重要；頁面、業務邏輯、權限，系統的一切都是為產出服務。</p><p>舉例：做一個報價單系統。不好的意圖：「我要做一個報價單系統，讓報價單更好管理。」三樣都沒講，AI 只能猜每套報價系統都有的：新增、修改、刪除報價單，匯出 PDF。好的意圖：「我要做一個報價單系統，給業務管理報價單。上個月報了 20 台 27 吋螢幕、二十萬，客戶沒回就放著，三週後才知道他跟別家買了。我要一份要跟進的報價清單，看哪幾張傳出去還沒回。」AI 多推論出送出、到期提醒、成交、沒成交。不同的意圖，AI 會展開完全不一樣的功能路線。</p><p>功能一句一條：誰｜資料：動作。人只確認清單：對嗎、少了哪條。跟進期限是幾天這種，做那條功能前 AI 會請人定。第一個問題到這裡。</p></div>
</div>

<p class="hp-lead"><b>二、MVP 怎麼穩定加功能。</b>第一版之後每一天都在改，改 A 不能壞 B，半年後要記得為什麼這樣做，換一個視窗 AI 不能重猜一次。照以前的流程改太慢，只靠 Prompt 一直改又不穩。以前改一條功能，PM 要先溝通需求，工程師讀懂程式再改，QA 測試，維運部署，一條要幾天，所以改要攢成一批再上。sprint 就是這一批。AI 做一條功能一小時，改壞了重來也是一小時，改不用再攢，隨時可以改。改的成本降到接近零，第一版之後才會每一天都在改。可是只靠 Prompt 一直改，換一個視窗 AI 就重猜一次，改壞了哪裡，上線前沒人發現。AI 照系統架構改，改完重走驗收案例，改得快也改得穩。要記得為什麼、AI 不能重猜，是開發由架構驅動；改 A 不能壞 B，是進版由驗收驅動。</p>
<div class="hp-three hp-why hp-twoc">
<div><b>開發由架構驅動</b><p>設計大半是 AI 推的，推出來的通常也有機會做得跟人一樣好，所以問題不在推得對不對，在產品經理不知道它推了什麼。改得快、推得多，三個月後沒人記得哪些是人說的、哪些是 AI 猜的。</p><p>所以 AI 推論了什麼、人決定了什麼，要有一個地方放、標出來、能問、能改，程式照它長，那就是系統架構。它寫的是這套系統做哪些功能，每條功能用到哪些資料、頁面，誰能用，和它自己的業務邏輯、工程做法、驗收案例。每一項只有兩種狀態，AI 推論的、人決定的；人決定的越多，系統越穩。人決定過的，換一個視窗 AI 也不會重猜一次；穩是不會被改掉，跟推得對不對是兩件事。</p><p>改在程式裡的東西三個月後沒人找得到，改在系統架構裡的東西每一條都標著誰、哪天、為什麼。改得多，所以更要先改它。系統架構先改，程式後改，方向只有一個。一次一條功能：AI 只讀一條、只做一條、只驗一條。一套一百一十一條功能的系統，系統架構九萬多字，一百五十七項是 AI 推的，每一項都標出來；整份讀進去會被細節淹沒，所以讀的時候只讀全貌和那一條的切片。</p><p>做一條功能之前，AI 先把這條上面影響大、它又拿不定主意的推論拿出來，三題一批，請人決定。人不決定，就照推論做，之後隨時可以改。決定不是文件，是對話裡的一句話，寫回系統架構時記下誰、哪天、為什麼。</p></div>
<div><b>進版由驗收驅動</b><p>改得多，就會改到已經好的東西；以前改得慢，靠人記就夠，現在靠人記不住，上線又跟以前一樣貴。AI 讓改幾乎免費，改和上線才真的分得開，平常想怎麼改就怎麼改，上線另外算；版本不先規劃，是驗收算出來的。對一個不看程式的人，走一遍案例是他唯一能守的關卡，所以上線的關卡是驗收。</p><p>驗收有兩種：AI 驗的是每條業務邏輯的同名測試，人驗的是案例。驗收案例是基準：AI 寫，用誰的帳號、去哪一頁、一步一步做什麼、應該看到什麼；人照著在本機用 seed 走過說對，那條功能才算已驗收。走案例時人看到推論做出來的樣子，覺得不對就走回饋，那一條改成人決定的。</p><p>一批驗收完定一版，之後改了什麼碰到哪幾條，產生器算，那幾條變回待驗收，對著基準重走才能上。一批功能做好了，或有要上線的日子，才停下來把這一批驗收完，它們的案例和測試就是這一版的基準，一次上線就是一版；改了再對著基準重走，這就是回歸測試，不靠人記。新需求、回饋都走同一條路：先回到系統架構，再改程式，再驗收，再進版。第二個問題到這裡。</p></div>
</div>
<p class="hp-lead"><b>為什麼叫意圖驅動設計。</b>產品經理在整條路上只做三個動作：定義問題、評估決策、驗收功能。三個動作各對一個驅動。系統的設計由人的意圖驅動、AI 推出來，這是整套的前提；後兩段是讓這個前提站得住的做法：推論有地方管，改了有基準驗。所以叫意圖驅動設計。三樣做法各自都有人做過，不是發明；新的是把它們組給一種人用：一個懂業務、不看程式的人，做自己的系統。</p></article>
${hpCard('一條路，三段', `${hpRoad}${hpSegs}<p class="hp-note1">每一段人說的那幾句，就是叫 AI 往下走的話。每一段的每一步，人做什麼、AI 做什麼、留下什麼，在下面三張表。</p>`)}
${hpCard('第一段・想法 → 功能：設計由意圖驅動', `${hpSt([
  ['① 意圖', '講一段想做什麼。AI 對著三樣聽，沒講到的一樣一樣追問：誰來使用、想解決的痛點、明確的產出。一件事一段，改到點頭。', '只問三樣，都是 AI 推不出來、只有人知道的，問到明確的產出就停。誰來使用：主要做這件事的人和他要做的工作（業務｜管理報價單），一件事只寫一個人，其他人交給權限；講到兩個人或兩件事就拆成兩件。想解決的痛點：發生過、具體到一次的事；說不出不擋，驗收只對著產出。明確的產出：使用者最後拿到手的那份資料，一件事一個。不問以後怎麼做、每一頁、每條業務邏輯，也不問預測。每輪把人講的話照抄存進原話。', '意圖.md 的意圖、原話', hpSay('我要做一個〔…〕')],
  ['② 功能', '看清單對不對、少了哪條；不要的拿掉，之後再做的說一聲。', '從意圖推論出功能，一句一條「誰｜資料：動作」：先列每套都有的（新增、修改、刪除、匯出），再列這件意圖才有的（從痛點和產出推）。一種資料的新增、修改、刪除一條，改狀態、產生別的資料、系統自己做的各一條；期限、提醒天數是那條功能的業務邏輯。好幾件意圖一起整合：同一種資料只列一次，被選來用的資料要有人維護，算出來的產出要有系統做的那條。不分第一版：清單上的全部做完就是 MVP。', '意圖.md 討論好的：功能、先不做；沒討論好的：還沒答的、記著的數字', hpSay('對') + hpSay('加〔…〕') + hpSay('〔…〕先不做：原因')],
])}${hpNext('意圖每一件三樣都講到、功能人說對。清單說對，AI 接著建系統架構、出網頁，不用再說一句。沒討論好的不用問完，留著，下一段 AI 推論、標出來。')}`)}
${hpCard('第二段・功能 → 系統架構 → MVP：開發由架構驅動', `${hpSt([
  ['③ 建立系統架構', '功能清單說對，AI 就建。打開網頁，讀功能頁和資料頁，十分鐘。還有什麼要決定，看決策頁。', '從意圖.md 的功能找出資料：被處理的是主要資料，被選取的是引用的資料，排出每種主要資料經過哪些動作；每種資料答六題定出它的頁面，每條功能是頁上的一顆按鈕。每條功能展開成資料、頁面、權限、規格：業務邏輯、工程做法、驗收案例。人沒講的推論、標出來；數字不編。工程做法只收後端，標出來、寫為什麼和另一種做法。', '系統架構：正本給 AI，網頁給人', hpSay('對')],
  ['④ 確認關鍵決定', '做一條功能前，看 AI 拿出來的題。一題一答：照你的、選另一個做法、我要的是…、先不決定。用得到的數字也在這時候定。', '把這條功能上人沒講過、沒有依據的業務邏輯拿出來問，影響大的先，三題一批。每題講推論、原因、另一個做法，附驗它的那一步。人答了寫回系統架構，記誰、哪天、為什麼；人說先做就照推論做，那一項還是' + STATE.ask + '。', '決定紀錄；那一項從' + STATE.ask + '變成' + STATE.ok, 'AI 問要不要現在做時答' + hpSay('做') + '，或指定哪一條' + hpSay('做功能 N') + '；它拿出要決定的，答' + hpSay('照你的') + hpSay('選另一個做法') + hpSay('先不決定') + hpSay('先做')],
  ['⑤ 程式實作', '看實作計畫，同意再讓 AI 動手。', '先算這條功能還差什麼：哪幾頁還沒接後端、哪條業務邏輯還沒有同名測試、還沒有驗收案例、哪個數值還沒定。照它排成計畫：資料、業務邏輯和它的測試、接頁；計畫裡不准有清單以外的項目。一次做一項。同名測試要真的走到那條業務邏輯，不准把被測的換成假的；只有外部系統和時間、亂數可以換。做完再算一次，清空才算做完；每次改完跑全部測試。', '做好的功能、每條業務邏輯的測試', hpSay('好，動手')],
])}${hpNext('人讀資料頁、功能頁答得出三題：誰做什麼、每種資料停在哪些階段、新需求會動到哪種資料。主要資料二到五種；超過五種就分模組。人沒指定先做哪條時，AI 建議：別的功能要用到的資料，它的新增、修改、刪除那條先做。清單上的功能都做完，就是 MVP。')}`)}
${hpCard('功能是唯一的單位', `${hpHub}<div class="hp-note"><p>業務邏輯有同名的<b>自動測試</b>，AI 每次改完就跑。功能有<b>驗收案例</b>，人在定版本時走。兩個都掛在功能的名字上，所以改了什麼，就知道該重跑哪些。跟外面接的東西（寄信、檔案空間、AI 模型）也掛在用它的功能上，關係圖底下看得到它不通時怎麼辦。</p>${hpEx}</div>`)}
${hpCard('一件事一個詞', `${hpWord}<p class="hp-note1">功能、按鈕、狀態、業務邏輯、畫面上的字、錯誤訊息，同一件事用同一個詞。所以畫面上出現的那句話，就找得到是哪一條業務邏輯、誰定的、為什麼。</p>`)}
${hpCard('兩種狀態', `${hpStates}<p class="hp-note1">每一項都掛在它的功能底下，功能表的兩欄就是各有幾項。做那條功能前，AI 把要問人的拿出來，三題一批。人回「照你的」或「改成…」，那一項就變成${STATE.ok}。驗收驗的是程式有沒有照做，不改是誰定的。人決定的越多，系統越穩。</p>`)}
${hpCard('第三段・MVP → 定版本：進版由驗收驅動', `${hpLine}${hpSt([
  ['⑥ 驗收', 'AI 遞案例時（定版本，或你問那一條做到哪、它做好了），在本機照案例走，一步一回「對」或「不對：…」。案例是 AI 寫的，人走過說對才算定；人不自己改案例。', '貼出那條功能的驗收案例：用誰的帳號、去哪一頁、先準備什麼、一步一步做什麼、應該看到什麼、驗哪條。數字打在業務邏輯的邊界上。都對，記下已驗收；之後它用到的東西改了，自動變回待驗收。不對，先判是哪一種（見下面），再動手。', '驗收紀錄', hpSay('對') + hpSay('不對：〔哪裡〕')],
  ['⑦ 定版本', '一批功能做好了，或有要上線的日子，說「定版本」。走完這一批的案例；給版本一個名字；最後花 20 分鐘照探索題亂用一遍，怪的記下來。', '貼出所有待驗收的案例。這一版改到的功能上還沒問過的推論、跟它們有關的待決定，一起問。看改到的功能提一個版本名請人改。案例都走完，出一句探索題：一個目標、三個試法（數量 0、1、很多；順序打亂；做到一半離開）。從這時起只修驗收找到的問題；新需求先寫進系統架構，程式等上線後再做。案例都走完，打版本號 vN（./ops release）；沒有伺服器也能定版本。', '這一版 vN：驗收案例和自動測試是它的基準', hpSay('定版本') + hpSay('先不上')],
  ['⑧ 上線', '說「上線」。正式環境出錯，走同一條路：修好、驗那幾條、再上線。', '再過一次上線關卡當保險，部署定版本那一版；沒過就停下來，不繞過。部署成功把它標成線上，重出系統架構網頁。第一次要先開機器（./ops launch）。', '線上那一版', hpSay('上線')],
])}<div class="hp-two hp-gate">
<div><b>功能上的改動</b><span class="hp-tag hp-stop">擋上線</span><p>已驗收、又被改到的功能變回待驗收，列出要重走的案例。對著基準重新驗收，這就是回歸測試。</p></div>
<div><b>畫面上的改動</b><span class="hp-tag">不擋</span><p>畫面或共用元件改了，按「打開」看一眼。</p></div>
</div>
<ol class="hp-steps">
<li><b>定版本</b>先停下新需求，把這一批驗收完；它們的驗收案例和自動測試就是這一版的基準。</li>
<li><b>先不上</b>還沒好的新功能可以先不上，入口藏起來。上線過的功能被改壞不能藏，要修好或撤回。</li>
<li><b>上線</b>每條功能都已驗收或先不上，後端測試全過，才部署。一次上線一個版本，AI 助理照這一版回答。</li>
<li><b>出錯</b>正式環境出錯，走同一條路：修好、驗收那幾條、上線。跳過關卡只有人能做。</li>
</ol>`)}
${hpCard('驗收沒過，只有三種', `<div class="hp-judgewrap">${hpJudge}<p class="hp-rule">案例的預期結果是人決定過的事：要改它，系統架構裡它驗的那幾條一定先有改動。為了讓它過去改案例，產生器擋。</p></div>`)}
${hpCard('之後每一次修改：三條路都回到系統架構', `${hpLoop}<div class="hp-three">
<div><b>新需求</b><p>一句話講功能。AI 先說它用到哪種資料、哪一頁、撞到哪條業務邏輯；新的頁先做只有頁面的給人看；人同意，先改系統架構，再回到確認關鍵決定。新的資料、頁、角色、狀態、外部系統、詞，一定先進系統架構。</p>${hpSay('我要加一個功能：〔…〕')}</div>
<div><b>回饋</b><p>驗收說不對、用了覺得不對、bug，三種同一句話。AI 先判：程式沒照做，修程式；系統架構寫錯或漏了，先改系統架構、寫決定，再改程式；人說「找不到那一頁」，是側欄排錯。</p>${hpSay('這裡不對：〔什麼〕')}</div>
<div><b>問狀況</b><p>AI 就是這套系統的專案經理：記得全貌、記得每個決定為什麼、知道做到哪。網頁上每一條都有「問 AI」，貼過去就是那一條。</p>${hpSay('現在做到哪？') + hpSay('這一條當初為什麼這樣決定？') + hpSay('加這個會撞到什麼？')}</div>
</div>`)}
${hpCard('網頁怎麼看：七頁', `${hpPages}<p class="hp-note1">首頁是版本。人要記得的是資料頁和功能頁，十分鐘讀完；其他的都問 AI。</p>`)}
${hpCard('卡住時翻', hpStuck)}
${hpCard('紅線', `<ul class="hp-lines">
<li>系統架構先改，程式後改。程式是對的也一樣。</li>
<li>畫面可以先做，後端一定等系統架構。</li>
<li>不准為了讓案例過去改案例。</li>
<li>同名測試要真的走到那條業務邏輯；只有外部系統和時間、亂數可以換成假的。</li>
<li>先不上只給新功能。</li>
<li>待驗收的功能不能上線。跳過關卡只有人能做。</li>
<li>部署和還原只有人能跑。工具停下來等人時，AI 不繞過。</li>
<li>不用真實資料。機密不進對話。</li>
</ul>`)}
${hpCard('方法的詞彙表', hpGloss)}
${hpCard('版本紀錄', `<ul class="hp-ul hp-ver">
<li><b>v1.4（2026-10-21）</b>地圖常駐：產生器每次出頁把地圖寫進專案的 AGENTS.md，AI 打開專案就是這套系統的 PM，不用先跑 --map。意圖.md 分兩段：討論好的（意圖、功能、先不做）、沒討論好的（講過還沒想清楚的、還沒答的、記著的數字），任何一句話進來先落沒討論好的，不會丟。AI 的動作併成兩個：改系統架構（想法、新功能、決定、回饋都走這裡，一個圈四步：接、問到夠、寫進系統架構、出頁回報）和做（照系統架構寫程式、驗收、上線）；人走的三段路沒變。人會講的收成五句：現在做到哪、我要做一個…、這裡不對、定版本、上線；建立系統架構、做功能 N、驗收功能 N 不用人開口。定版本就打版本號（./ops release），上線只部署，沒有伺服器也能定版本；線上是哪一版另外標。</li>
<li><b>v1.3（2026-10-21）</b>照投影片：意圖只問三樣，誰來使用、想解決的痛點、明確的產出，問到產出就停；AI 從意圖推論出功能，人確認清單，交出意圖.md（意圖和功能）。以後的做法不再一步一步問、不先做畫面和頁面清單：資料、頁面、權限、規格在建立系統架構時推論，業務邏輯 AI 拿不定主意的列在決策頁，頁在做那條功能時才做出來。不分第一版，全部做完就是 MVP。功能展開成資料、頁面、權限、規格；權限是共用的一層，程式的角色檢查跟系統架構對不上就不出頁。方法頁照路上三段排，取代四站：想法 → 功能、功能 → 系統架構 → MVP、MVP → 定版本，八步照段分。</li>
<li><b>v1.2（2026-10-16）</b>人唯一要講清楚的是意圖：一個人一件事，一句一個，一套系統可以有幾個。情境併進來：AI 從意圖排出以後的做法，一步一步問現在怎麼做、出過錯嗎，業務邏輯從這裡問出來，出過什麼錯不單獨問，釘在它發生的那一步上；走完問「然後呢」「現在還有哪一步沒講到」。第一版是以後的做法從頭走到交出東西最少要的幾條。方法頁開頭的故事照兩個問題排：根是人當產品經理、AI 扮演系統分析師、UI/UX 設計師、工程師和專案經理，放在兩個問題前面；想法怎麼收斂成 MVP 由設計由意圖驅動解，MVP 之後每一天都在改，要記得為什麼由開發由架構驅動解，改 A 不能壞 B 由進版由驗收驅動解；名字的理由改成「設計由意圖驅動是前提，後兩段是讓前提站得住的做法」。</li>
<li><b>v1.1（2026-10-15）</b>站一改四步：一句意圖、情境（特殊規則和一定不能錯併成「出過什麼錯」）、功能清單與第一版（主流程走得完的最少幾條）、資料與畫面（每種資料六題定頁）。意圖清單改名功能清單；只有頁面的頁改叫畫面；加「已經有系統」的入口和「沒做過先手做一次」。</li>
<li><b>v1.0（2026-10-15）</b>四站九步加一圈。只有頁面的頁取代原型；兩種狀態取代三種標記；驗收改成案例一步一回、定版本時驗；加第四站（定版本、先不上、上線關卡、一次上線一版）；加還差什麼、同名測試不換假、外部系統、模組、詞彙表、AI 讀切片。</li>
<li><b>v0.9（2026-10-05）</b>七步：問清楚、做原型、走一遍、建立、確認、實作、驗收。</li>
</ul>`)}
</div>
</section>
`.replace(/<svg class="hpsvg([^"]*)" viewBox="0 0 (\d+) (\d+)"/g, (m, c, w, h) => `<svg class="hpsvg${c}" viewBox="0 0 ${w} ${h}" style="max-width:${w}px"`);   // 圖最多放到原尺寸：寬螢幕上不放大（2026-10-15 使用者：字太大、跑版）

const ICON = {
  tag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.5"/></svg>',
  help: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
  todo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3 8-8"/><path d="M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9"/></svg>',
  overview: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>',
  data: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 1.7 4 3 9 3s9-1.3 9-3V5"/><path d="M3 12c0 1.7 4 3 9 3s9-1.3 9-3"/></svg>',
  page: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/></svg>',
  flow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="6" height="6" rx="1"/><rect x="15" y="14" width="6" height="6" rx="1"/><path d="M9 7h4a2 2 0 0 1 2 2v5"/></svg>',
  perm: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="4"/><path d="M2 21v-1a6 6 0 0 1 12 0v1"/><rect x="15" y="12" width="7" height="6" rx="1"/><path d="M16.5 12v-2a2 2 0 0 1 4 0v2"/></svg>',
  rel: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="6" height="6" rx="1"/><rect x="15" y="15" width="6" height="6" rx="1"/><rect x="15" y="3" width="6" height="6" rx="1"/><path d="M9 6h6M18 9v6"/></svg>',
  rule: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z"/><path d="M9 12l2 2 4-4"/></svg>',
  proto: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="14" rx="2"/><path d="M8 21h8M12 18v3"/></svg>',
  progress: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h16M7 16v-4M12 16V7M17 16v-6"/></svg>',
  releases: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h8"/></svg>'
};
// 選單照 lean-admin 的側欄（AppShell.vue）：群組（icon＋名字＋箭頭）底下是子項（縮排、沒有 icon）。
// 選單七項，一層，都不掛數字（2026-10-15 使用者定：數字在各頁裡看）：版本（首頁）看線上哪一版、下一版有什麼、還差幾條驗收、能不能上線；決策看還有什麼要決定（推論、待決定）（2026-10-15 進度拆成這兩頁）；功能看規格（業務邏輯、權限、工程做法收在功能對話框，2026-10-13 拿掉規則頁）；資料看結構；頁面、權限各管各的（2026-10-12 使用者定）
const NAV = [['ver', '版本', 'tag'], ['mod', '決策', 'todo'], ['infer', '功能', 'flow'], ['data', '資料', 'data'], ['page', '頁面', 'page'], ['perm', '權限', 'perm'], ['help', '方法', 'help']];
const CHEV = '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';

const html = `<!doctype html>
<html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(J.system.name)}｜系統架構</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Noto+Sans+TC:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">
<style>${CSS}</style></head>
<body>
<!-- 由 build.cjs 從 系統架構.json 產生；正本是 json，不手改這個檔 -->
<div class="shell">
<aside>
  <a class="brand" href="#/ver">${LOGO ? `<i class="logo${LOGO_BOX ? ' fit' : ''}"><img src="${LOGO}" alt=""${logoImgStyle()}></i>` : '<i>架</i>'}<b>${esc(J.system.name)}${/[A-Za-z0-9]$/.test(J.system.name) ? ' ' : ''}架構</b></a>
  <nav>
${NAV.map(([id, name, icon]) => `    <a class="navtop" href="#/${id}" data-nav="${id}">${ICON[icon]}<span>${name}</span></a>`).join('\n')}
  </nav>
  <div class="foot">系統架構</div>
</aside>
<div class="right">
  <header><button type="button" class="coll" id="coll" aria-label="收合側邊欄" title="收合側邊欄"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 17l-5-5 5-5M18 17l-5-5 5-5"/></svg></button>
  <div class="hr"></div></header>
  <main>
<div class="ptitle"><h1 id="ptitle"></h1></div>
${modView}
${dataView}
${pageView}
${permView}
${inferView}
${helpView}
${J.data.map(dataDialog).join('\n')}
${J.pages.map(pageDialog).join('\n')}
${openDlgs()}

  </main>
</div>
</div>
<div class="toast" id="toast" role="status" hidden></div>
<script>
(function(){
  const views=[...document.querySelectorAll('.view[data-view]')], navs=[...document.querySelectorAll('nav a')], main=document.querySelector('main');
  const ptitle=document.getElementById('ptitle');
  // 舊網址：模組頁併進意圖、關係和流程併進資料、推論管理舊的頁籤
  const ALIAS={releases:'ver',mods:'mod',rel:'data',flow:'data',todo:'infer',try:'infer','todo-rest':'infer','todo-done':'infer',eng:'infer',feature:'infer'};
  document.querySelectorAll('nav .navh').forEach(b=>b.addEventListener('click',()=>b.parentNode.classList.toggle('open')));
  let route=function(){
    let p=(location.hash.replace(/^#\\/?/,'')||'ver').split('/');
    const relHash=p[0]==='rel'||(p[0]==='data'&&p[1]==='rel'), termHash=p[0]==='data'&&p[1]==='term';
    if(ALIAS[p[0]]) p[0]=ALIAS[p[0]];
    // 功能和原則沒有自己的對話框：帶程式名就到帳本那一列（功能＝篩那個功能）
    if(p[0]==='rule'){ const c=(p[1]||'').replace(/^rule-/,''); history.replaceState(null,'','#/infer'+(c?'/'+c:'')); p=['infer',c]; }
    if(p[0]==='infer'&&p[1]) p[1]=p[1].replace(/^feature-/,'');
    const relMod=p[0]==='data'&&relHash?(p[2]||'all'):'';
    if(p[0]==='data'&&(relHash||termHash)) p[1]='';   // #/data 表、#/data/rel 圖；帶程式名的網址（#/data/quote）開那種資料的對話框
    let v=views.find(x=>x.dataset.view===p[0]); if(!v)v=views[0];
    ptitle.textContent=v.dataset.title||'';
    views.forEach(x=>x.hidden=x!==v);
    if(v.dataset.view==='data'){ const k=relHash?'rel':termHash?'term':'list'; v.querySelectorAll('[data-pane]').forEach(x=>x.hidden=x.dataset.pane!==k); v.querySelectorAll('[data-dtab]').forEach(b=>b.classList.toggle('on',b.dataset.dtab===k)); if(relMod){ v.querySelectorAll('.relbox>.relwrap').forEach(w=>w.hidden=w.dataset.mp!==relMod); v.querySelectorAll('[data-mc]').forEach(a=>a.classList.toggle('on',a.dataset.mc===relMod)); } }
    if(v.dataset.view==='infer'){ if(window.inferRoute) window.inferRoute(p[1],p[2]); } else if(window.openByCode) window.openByCode(p[1],p[2]);
    navs.forEach(a=>a.classList.toggle('on',a.dataset.nav===v.dataset.view));
    document.querySelectorAll('nav .navg').forEach(g=>{const on=!!g.querySelector('a.on'); g.classList.toggle('has-on',on); if(on) g.classList.add('open');});
    document.querySelectorAll('.hit').forEach(t=>t.classList.remove('hit'));
    main.scrollTop=0;
    if(p[1]){const t=document.getElementById(p[1])||document.querySelector('[data-anchor="'+p[1]+'"]'); if(t){t.classList.add('hit'); t.scrollIntoView({block:'center'});}}
  }
  const relInits=[];
  document.querySelectorAll('.relwrap').forEach(wrap=>{
    const svg=wrap.querySelector('svg.relsvg'); const W=+svg.dataset.w, H=+svg.dataset.h; let vb=null;
    const set=()=>svg.setAttribute('viewBox',vb.join(' '));
    const fit=()=>{const r=svg.getBoundingClientRect(); if(!r.width) return false; const pad=30, side=wrap.dataset.mp==='all'?0:330, aw=Math.max(200,r.width-side), s=Math.max((W+pad*2)/aw,(H+pad*2)/r.height,0.6); vb=[-pad,-pad,r.width*s,r.height*s]; set(); return true;};
    const zoomAt=(k,cx,cy)=>{const r=svg.getBoundingClientRect(); const px=vb[0]+(cx-r.left)/r.width*vb[2], py=vb[1]+(cy-r.top)/r.height*vb[3]; vb=[px-(px-vb[0])*k,py-(py-vb[1])*k,vb[2]*k,vb[3]*k]; set();};
    svg.addEventListener('wheel',e=>{e.preventDefault(); if(!vb&&!fit())return; zoomAt(e.deltaY>0?1.12:1/1.12,e.clientX,e.clientY);},{passive:false});
    let drag=null, moved=false;
    svg.addEventListener('mousedown',e=>{if(!vb&&!fit())return; drag={x:e.clientX,y:e.clientY,vb:vb.slice()};moved=false;svg.classList.add('drag');});
    window.addEventListener('mousemove',e=>{if(!drag)return; const r=svg.getBoundingClientRect(); const dx=(e.clientX-drag.x)/r.width*vb[2], dy=(e.clientY-drag.y)/r.height*vb[3]; if(Math.abs(e.clientX-drag.x)+Math.abs(e.clientY-drag.y)>3)moved=true; vb=[drag.vb[0]-dx,drag.vb[1]-dy,vb[2],vb[3]]; set();});
    window.addEventListener('mouseup',()=>{if(drag){drag=null;svg.classList.remove('drag');}});
    wrap.querySelectorAll('.zoom button').forEach(b=>b.addEventListener('click',()=>{if(!vb&&!fit())return; const r=svg.getBoundingClientRect(); if(b.dataset.z==='fit')fit(); else zoomAt(b.dataset.z==='in'?1/1.3:1.3,r.left+r.width/2,r.top+r.height/2);}));
    const panel=wrap.querySelector('.relpanel');
    function focus(id){
      svg.classList.toggle('focus',!!id);
      svg.querySelectorAll('.on,.sel').forEach(x=>x.classList.remove('on','sel'));
      panel.querySelectorAll('.info').forEach(x=>x.hidden=x.dataset.info!==id); panel.hidden=!id;
      if(!id) return;
      const nb=new Set([id]);
      svg.querySelectorAll('.ed,.el').forEach(x=>{if(x.dataset.f===id||x.dataset.t===id){x.classList.add('on');nb.add(x.dataset.f);nb.add(x.dataset.t);}});
      svg.querySelectorAll('.bx').forEach(x=>{if(nb.has(x.dataset.id))x.classList.add('on'); if(x.dataset.id===id)x.classList.add('sel');});
    }
    svg.addEventListener('click',e=>{if(moved)return; const b=e.target.closest('.bx'); focus(b?b.dataset.id:null);});
    if(wrap.dataset.mp==='all') svg.addEventListener('dblclick',e=>{const b=e.target.closest('.bx'); if(b&&wrap.parentNode.querySelector('[data-mc="'+b.dataset.id+'"]')) location.hash='#/data/rel/'+b.dataset.id;});
    panel.addEventListener('click',e=>{const mo=e.target.closest('[data-mod]'); if(mo){location.hash='#/data/rel/'+mo.dataset.mod; return;} const a=e.target.closest('[data-go]'); if(!a)return; const id=a.dataset.go; if(svg.querySelector('.bx[data-id="'+id+'"]')) focus(id); else location.hash='#/data/d-row-'+id;});
    relInits.push(()=>{ if(!wrap.classList.contains('dim') && !vb) requestAnimationFrame(fit); });
  });
  window.relFit=()=>relInits.forEach(f=>f());
  { const r1=route; route=function(){r1(); const v=views.find(x=>!x.hidden); if(v.dataset.view==='data'&&!v.querySelector('[data-pane="rel"]').hidden) window.relFit();}; }
  document.querySelectorAll('[data-dtab]').forEach(b=>b.addEventListener('click',()=>{ location.hash=b.dataset.dtab==='rel'?'#/data/rel':b.dataset.dtab==='term'?'#/data/term':'#/data'; }));
  const setThh=()=>document.querySelectorAll('.view:not([hidden]) .tbl').forEach(t=>{const th=t.querySelector('th'); if(th&&th.offsetHeight)t.style.setProperty('--thh',th.offsetHeight+'px');});
  { const r2=route; route=function(){r2(); requestAnimationFrame(setThh);}; }
  // 框裡自己捲的表：表頭、表身拆成兩張表，共用欄寬；捲軸只在表身，表頭留一樣寬的空位，橫向跟著表身捲（照 top-admin 的表格）
  const splitHead=w=>{ if(w.dataset.split||!w.offsetWidth) return; const t=w.querySelector('table'); if(!t||!(t.classList.contains('dtbl')||t.classList.contains('olist'))) return;
    const hr=t.tHead&&t.tHead.rows.length?t.tHead.rows[0]:[...t.rows].find(r=>r.querySelector('th')); if(!hr) return;
    let cg=t.querySelector('colgroup');
    if(!cg){ const ws=[...hr.cells].map(c=>c.getBoundingClientRect().width), tot=ws.reduce((a,b)=>a+b,0)||1; cg=document.createElement('colgroup'); ws.forEach(x=>{const c=document.createElement('col'); c.style.width=(x/tot*100)+'%'; cg.appendChild(c);}); t.insertBefore(cg,t.firstChild); Object.assign(t.style,{tableLayout:'fixed',width:'100%',minWidth:Math.round(tot)+'px'}); }
    const ht=document.createElement('table'); ht.className=t.className; ht.style.cssText=t.style.cssText; ht.appendChild(cg.cloneNode(true)); const hd=document.createElement('thead'); hd.appendChild(hr); ht.appendChild(hd); if(t.tHead&&!t.tHead.rows.length) t.tHead.remove();
    const hw=document.createElement('div'), bw=document.createElement('div'); hw.className='thw'; bw.className='tbw'; hw.appendChild(ht); while(w.firstChild) bw.appendChild(w.firstChild); w.append(hw,bw); w.classList.add('split'); w.dataset.split='1'; bw.style.setProperty('--thh','0px');
    bw.addEventListener('scroll',()=>{hw.scrollLeft=bw.scrollLeft;}); tbh(w); };
  const tbh=w=>{ const h=w.querySelector('.thw'), b=w.querySelector('.tbw'); if(h&&b) w.style.setProperty('--tbh',(h.offsetHeight+b.firstElementChild.offsetHeight+2)+'px'); };
  window.ovSplit=splitHead;
  // 決策頁 AI 推論的：三個下拉（資料、功能、種類）過濾。上面的模組頁籤用 hidden、下拉用 fo，各管各的
  document.querySelectorAll('.dtool').forEach(function(tool){ const pane=tool.closest('.dpane')||tool.parentElement, sels={}; const rows=function(){ return [...pane.querySelectorAll('tbody tr[data-k]')]; };
    function filter(){ const fd=sels['d-data']||'', ff=sels['d-fn']||'', fk=sels['d-kind']||''; let n=0; rows().forEach(function(tr){ const ok=(!fd||tr.dataset.d===fd)&&(!ff||tr.dataset.f===ff)&&(!fk||tr.dataset.k===fk); tr.classList.toggle('fo',!ok); if(ok&&!tr.hidden) n++; }); pane.querySelectorAll('tr.mh').forEach(function(m){ const g=m.dataset.g; m.classList.toggle('fo',!rows().some(function(tr){ return !tr.hidden&&!tr.classList.contains('fo')&&tr.dataset.m===m.dataset.m&&(g===undefined||tr.dataset.f===g); })); }); const e=pane.querySelector('.dempty'); if(e) e.hidden=!!n; const w=pane.querySelector('.ovscroll.split'); if(w) tbh(w); }
    tool.querySelectorAll('.sel').forEach(function(s){ sels[s.id]=''; const btn=s.querySelector('.selbtn'), menu=s.querySelector('.menu'), txt=s.querySelector('.seltxt'); btn.addEventListener('click',function(e){ e.stopPropagation(); const open=!menu.hidden; document.querySelectorAll('.sel .menu').forEach(function(m){ m.hidden=true; }); menu.hidden=open; }); menu.querySelectorAll('a').forEach(function(a){ a.addEventListener('click',function(e){ e.stopPropagation(); sels[s.id]=a.dataset.v; menu.querySelectorAll('a').forEach(function(x){ x.classList.toggle('on',x===a); }); txt.textContent=a.textContent; menu.hidden=true; filter(); }); }); });
    document.addEventListener('click',function(){ tool.querySelectorAll('.sel .menu').forEach(function(m){ m.hidden=true; }); }); });
  // 換頁時直接拆看得到的表；之後才出現的（頁籤切過去）等它有寬度再拆
  { const r3=route; route=function(){r3(); document.querySelectorAll('.view:not([hidden]) .qtw, .view.fill:not([hidden])>.tbl, .view:not([hidden]) .ovscroll').forEach(splitHead);}; }
  { const ro=new ResizeObserver(es=>es.forEach(e=>{ if(e.contentRect.width) splitHead(e.target); })); document.querySelectorAll('.qtw, .view.fill>.tbl, .ovscroll').forEach(w=>ro.observe(w)); }
  // 照模組分頁籤的卡（待決定、下一版）：只看一塊
  document.querySelectorAll('.dcard').forEach(card=>card.addEventListener('click',e=>{ const b=e.target.closest('[data-dsec]'); if(!b) return; card.querySelectorAll('[data-dsec]').forEach(x=>x.classList.toggle('on',x===b)); card.querySelectorAll('.pill[data-p0]').forEach(p=>{ p.textContent=p.dataset['p'+b.dataset.dsec]; }); card.querySelectorAll('[data-dspane]').forEach(p=>{ p.hidden=p.dataset.dspane!==b.dataset.dsec; const w=p.querySelector('.ovscroll'); if(!p.hidden&&w&&window.ovSplit) window.ovSplit(w); }); }));
  document.querySelectorAll('.ocard .otabs').forEach(tb=>{ const card=tb.closest('.dpane')||tb.closest('.ocard'); tb.addEventListener('click',e=>{ const b=e.target.closest('[data-om]'); if(!b) return; const v=b.dataset.om; tb.querySelectorAll('.tab').forEach(x=>x.classList.toggle('on',x===b)); card.querySelectorAll('tr[data-m]').forEach(tr=>tr.hidden=!!v&&(tr.dataset.m!==v||tr.classList.contains('mod'))); card.querySelectorAll('.osum').forEach(p=>p.hidden=p.dataset.sm!==v); const sw=card.querySelector('.ovscroll.split'); if(sw) tbh(sw); const sc=card.querySelector('.tbw'); if(sc) sc.scrollTop=0; }); });
  // 跳過來的那一列會反白；點其他地方就清掉（點同一個連結再亮一次）
  document.addEventListener('click',e=>{
    const a=e.target.closest('a[href^="#/"]');
    if(a){ if(a.getAttribute('href')===location.hash) route(); return; }
    document.querySelectorAll('.hit').forEach(t=>t.classList.remove('hit'));
  });
  // 複製：把要跟 AI 講的那句話放進剪貼簿，右下角浮一句「已複製」（按鈕上的字不換，才不會跳）
  const toast=document.getElementById('toast'); let tt=null;
  function copyText(t,msg){ t=t+String.fromCharCode(10);
    const done=()=>{toast.textContent=msg||'已複製，貼給 AI'; toast.hidden=false; clearTimeout(tt); tt=setTimeout(()=>{toast.hidden=true;},2200);};
    const old=()=>{const a=document.createElement('textarea'); a.value=t; document.body.appendChild(a); a.select(); try{document.execCommand('copy');done();}catch(x){} a.remove();};
    if(navigator.clipboard&&navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done,old); else old(); }
  document.addEventListener('click',function(e){var b=e.target.closest('[data-copy]'); if(!b) return; e.stopPropagation(); copyText(b.dataset.copy);});
  // ── 推論管理：照功能分段的表。點列開那一項（或那個功能）的對話框；鈕在列上也在對話框底下。回答收進「你的回答」，一次複製給 AI ──
  (function(){
    const root=document.querySelector('.view[data-view="infer"]'); if(!root){window.inferRoute=function(){};return;}
    const qcard=root.querySelector('.qcard'), NL=String.fromCharCode(10), VER=qcard.dataset.ver, KEY='ovAnswers:'+qcard.dataset.sys;
    const rows=[...qcard.querySelectorAll('tr.qi')], search=document.getElementById('qsearch'), qempty=qcard.querySelector('tr.qempty');
    const dlg=document.getElementById('dlg'), dlgc=document.getElementById('dlgc'), dlgb=document.getElementById('dlgb'), dlgt=document.getElementById('dlgt');
    let cur=null;
    try{ localStorage.removeItem(KEY); }catch(e){}   // 以前的「你的回答」不用了
    function mark(){}
    // 表上永遠是全部功能，照裡面沒確定的項數排；只有搜尋（功能和它底下的東西都搜）
    // 同一種資料只有第一個看得到的列顯示資料名（不合併儲存格，橫線、滑過才不會斷）
    function regroup(){ const seen=new Set(); rows.forEach(tr=>{ const k=tr.dataset.d; const f=!tr.hidden&&!seen.has(k); if(!tr.hidden) seen.add(k); tr.classList.toggle('gfirst',f); }); }
    // 三個下拉（資料、誰、驗收）跟搜尋一起過濾；分段標題底下沒有看得到的列就一起藏
    const sels={}; qcard.querySelectorAll('.sel').forEach(s=>{ sels[s.id]=''; const btn=s.querySelector('.selbtn'), menu=s.querySelector('.menu'), txt=s.querySelector('.seltxt'); btn.addEventListener('click',e=>{ e.stopPropagation(); const open=!menu.hidden; qcard.querySelectorAll('.sel .menu').forEach(m=>m.hidden=true); menu.hidden=open; }); menu.querySelectorAll('a').forEach(a=>a.addEventListener('click',e=>{ e.stopPropagation(); sels[s.id]=a.dataset.v; menu.querySelectorAll('a').forEach(x=>x.classList.toggle('on',x===a)); txt.textContent=a.textContent; menu.hidden=true; filter(); })); });
    document.addEventListener('click',()=>qcard.querySelectorAll('.sel .menu').forEach(m=>m.hidden=true));
    function filter(){ const q=(search.value||'').trim().toLowerCase(), fd=sels['q-data']||'', fr=sels['q-role']||'', fs=sels['q-stage']||''; let n=0; rows.forEach(tr=>{ const ok=(!q||tr.dataset.q.indexOf(q)>=0)&&(!fd||tr.dataset.d===fd)&&(!fr||tr.dataset.role===fr)&&(!fs||tr.dataset.stage===fs); tr.hidden=!ok; if(ok)n++; }); qempty.hidden=!!n; qcard.querySelectorAll('tr.qmod').forEach(m=>{ m.hidden=!rows.some(tr=>!tr.hidden&&tr.dataset.m===m.dataset.m); }); qcard.querySelectorAll('tr.qdat').forEach(m=>{ m.hidden=!rows.some(tr=>!tr.hidden&&tr.dataset.d===m.dataset.d); }); regroup(); }
    search.addEventListener('input',filter);
    // 對話框（照 top-admin：標題固定、中間捲、底下鈕）：一項的、功能的、資料的、頁的，都用程式名開
    const onInfer=()=>!root.hidden;
    const curView=()=>{ const v=document.querySelector('.view[data-view]:not([hidden])'); return v?v.dataset.view:null; };
    function openDlg(code,tab){ const t=document.getElementById('dlg-'+code); if(!t) return; document.getElementById('dlg2').hidden=true; cur=code; dlgc.innerHTML=''; dlgc.appendChild(t.content.cloneNode(true)); const h=dlgc.querySelector('h2.ds'); dlgt.textContent=h?h.textContent:''; if(h) h.remove();
      dlgb.innerHTML=''; const x=document.createElement('button'); x.type='button'; x.className='bout'; x.textContent='關閉'; x.onclick=closeDlg; dlgb.appendChild(x); const bt=document.getElementById('btn-'+code); if(bt) dlgb.appendChild(bt.content.cloneNode(true));
      mark(); applyShow(); dlgc.classList.toggle('fflex',!!dlgc.querySelector('.fcard')); dlg.hidden=false; dlgc.querySelectorAll('.fpane:not([hidden])').forEach(p=>window.ovSplit&&window.ovSplit(p)); document.body.classList.add('noscroll'); dlgc.scrollTop=0; if(tab){ const b=dlgc.querySelector('[data-tabkey="'+tab+'"]'); if(b) b.click(); } if(onInfer()) history.replaceState(null,'','#/infer/'+code); else { const v=curView(); if(v) history.replaceState(null,'','#/'+v+'/'+code); } }
    function closeDlg(){ dlg.hidden=true; document.getElementById('dlg2').hidden=true; cur=null; document.body.classList.remove('noscroll'); if(onInfer()) history.replaceState(null,'','#/infer'); else { const v=curView(); if(v) history.replaceState(null,'','#/'+v); } }
    document.querySelectorAll('tr.orow').forEach(tr=>tr.addEventListener('click',e=>{ if(e.target.closest('a,button')) return; openDlg(tr.dataset.code,tr.dataset.tab); }));
    window.openByCode=function(c,tab){ if(!c){ if(!dlg.hidden) closeDlg(); return; } c=c.replace(/^(feature|rule|page|d-row)-/,''); if(document.getElementById('dlg-'+c)) openDlg(c,tab); else if(!dlg.hidden) closeDlg(); };
    qcard.addEventListener('click',e=>{ if(e.target.closest('button,a,input,textarea,label')) return; const tr=e.target.closest('tr.qi'); if(tr) openDlg(tr.dataset.code); });
    document.getElementById('dlgx').onclick=closeDlg; dlg.addEventListener('click',e=>{if(e.target===dlg) closeDlg();});
    // 第二層對話框：功能對話框裡點一列、一項裡點連到另一項，都在上面彈；關掉回到底下那一層
    const dlg2=document.getElementById('dlg2'), dlgc2=document.getElementById('dlgc2'), dlgb2=document.getElementById('dlgb2'), dlgt2=document.getElementById('dlgt2');
    function openDlg2(code){ const t=document.getElementById('dlg-'+code); if(!t) return; dlgc2.innerHTML=''; dlgc2.appendChild(t.content.cloneNode(true)); const h=dlgc2.querySelector('h2.ds'); dlgt2.textContent=h?h.textContent:''; if(h) h.remove();
      dlgb2.innerHTML=''; const x=document.createElement('button'); x.type='button'; x.className='bout'; x.textContent='關閉'; x.onclick=closeDlg2; dlgb2.appendChild(x); const bt=document.getElementById('btn-'+code); if(bt) dlgb2.appendChild(bt.content.cloneNode(true)); dlg2.hidden=false; dlgc2.scrollTop=0; }
    function closeDlg2(){ dlg2.hidden=true; }
    document.getElementById('dlgx2').onclick=closeDlg2; dlg2.addEventListener('click',e=>{ if(e.target===dlg2) closeDlg2(); });
    dlgc2.addEventListener('click',e=>{ if(e.target.closest('button[data-copy]')) return; const o=e.target.closest('[data-open]'); if(o){ e.preventDefault(); openDlg2(o.dataset.open); return; } const a=e.target.closest('a[href^="#/"]'); if(a) closeDlg(); });
    document.addEventListener('keydown',e=>{ if(e.key!=='Escape') return; if(!dlg2.hidden) closeDlg2(); else if(!dlg.hidden) closeDlg(); });
    // 對話框裡：點一列→在上面彈第二層；其他 #/ 連結→關掉再跳
    // 功能對話框：全部／只看 AI 推論的（藏起人決定的列；一頁都是人決定的就寫一句）。選了記在這個瀏覽器
    let onlyOpen=false; try{ onlyOpen=localStorage.getItem('ovOnlyOpen')==='1'; }catch(e){}
    function applyShow(){ dlgc.querySelectorAll('[data-fshow]').forEach(b=>b.classList.toggle('on',(b.dataset.fshow==='open')===onlyOpen)); dlgc.querySelectorAll('.fpane').forEach(p=>{ const trs=[...p.querySelectorAll('tbody tr')]; trs.forEach(tr=>{ tr.hidden=onlyOpen&&!!tr.querySelector('.qst.st-ok'); }); trs.forEach((tr,i)=>{ if(!tr.hidden||!tr.classList.contains('fgrp')) return; for(let j=i+1;j<trs.length&&!trs[j].classList.contains('fgrp');j++) if(!trs[j].hidden){ tr.hidden=false; break; } }); const n=trs.filter(tr=>!tr.hidden).length; p.querySelectorAll('table').forEach(t=>{ t.hidden=!n; }); const d=p.querySelector('.fdone'); if(d) d.hidden=!!n; }); }
    dlgc.addEventListener('click',e=>{ const b=e.target.closest('[data-fshow]'); if(!b) return; onlyOpen=b.dataset.fshow==='open'; try{ localStorage.setItem('ovOnlyOpen',onlyOpen?'1':'0'); }catch(err){} applyShow(); });
    // 功能對話框的頁籤（問誰那一行跟著換）
    dlgc.addEventListener('click',e=>{ const t=e.target.closest('[data-ftab]'); if(!t) return; dlgc.querySelectorAll('[data-ftab]').forEach(x=>x.classList.toggle('on',x===t)); const sg=dlgc.querySelector('.fseg'); if(sg) sg.hidden=t.dataset.tabkey==='check'; dlgc.querySelectorAll('[data-fask]').forEach(x=>{ x.hidden=x.dataset.fask!==t.dataset.ftab; }); dlgc.querySelectorAll('[data-fcopy]').forEach(x=>{ x.hidden=x.dataset.fcopy!==t.dataset.ftab; }); dlgc.querySelectorAll('[data-fpane]').forEach(p=>{ p.hidden=p.dataset.fpane!==t.dataset.ftab; if(!p.hidden&&window.ovSplit) window.ovSplit(p); }); });
    dlgc.addEventListener('click',e=>{ if(e.target.closest('button[data-copy],textarea,[data-ftab],[data-fshow]')) return; const o=e.target.closest('[data-open]'); if(o){ e.preventDefault(); openDlg2(o.dataset.open); return; }
      const a=e.target.closest('a[href^="#/"]'); if(a) closeDlg(); });
    // 複製這一頁：看得到的列編號排好，一次貼給 AI，或傳給這一頁要問的人
    dlgc.addEventListener('click',e=>{ const b=e.target.closest('[data-copytab]'); if(!b) return; e.stopPropagation(); const p=dlgc.querySelector('[data-fpane="'+b.dataset.copytab+'"]'), fc=dlgc.querySelector('.fcard'); if(!p) return;
      const lines=[...p.querySelectorAll('tbody tr')].filter(tr=>!tr.hidden&&tr.dataset.say).map((tr,i)=>(i+1)+'. '+tr.dataset.say+(tr.dataset.code?'（'+tr.dataset.code+'）':''));
      copyText('關於'+(fc?fc.dataset.fn:'')+'的'+b.dataset.tab+(onlyOpen?'（AI 推論的）':'')+'：'+NL+lines.join(NL),'已複製這一頁'); });
    // 複製整個功能：每個頁籤的列加驗收案例，一次貼給 AI
    document.addEventListener('click',e=>{ const b=e.target.closest('[data-copyfn]'); if(!b) return; e.stopPropagation(); const box=b.closest('.dlgbox'), fc=box&&box.querySelector('.fcard'); if(!fc) return;
      const parts=[...fc.querySelectorAll('[data-fpane]')].map(p=>{ const i=p.dataset.fpane, tb=fc.querySelector('[data-copytab="'+i+'"]');
        if(tb){ const lines=[...p.querySelectorAll('tbody tr')].filter(tr=>tr.dataset.say).map((tr,k)=>(k+1)+'. '+tr.dataset.say+(tr.dataset.code?'（'+tr.dataset.code+'）':'')); return lines.length?'【'+tb.dataset.tab+'】'+NL+lines.join(NL):''; }
        const cb=fc.querySelector('[data-fcopy="'+i+'"][data-copy]'); return cb?'【驗收案例】'+NL+cb.dataset.copy:''; }).filter(Boolean);
      copyText('關於'+fc.dataset.fn+'的全部：'+NL+parts.join(NL+NL),'已複製整個功能'); });
    // 路由：#/infer、#/infer/<程式名>（舊的 #/infer/<頁籤>/<程式名> 也認）
    window.inferRoute=function(a,b){ const ks=['all','wait','ask','ai','ok']; const code=ks.includes(a)?b:a;
      if(code&&document.getElementById('dlg-'+code)) openDlg(code); else if(!dlg.hidden) closeDlg(); };
    filter();
  })();
  // 側欄收合（照 lean-admin：記在 localStorage）
  const shell=document.querySelector('.shell'), coll=document.getElementById('coll');
  const setColl=c=>{shell.classList.toggle('collapsed',c); coll.setAttribute('aria-label',c?'展開側邊欄':'收合側邊欄'); coll.title=coll.getAttribute('aria-label');};
  try{ setColl(localStorage.getItem('ovSidebar')==='0'); }catch(e){}
  coll.addEventListener('click',()=>{const c=!shell.classList.contains('collapsed'); setColl(c); try{localStorage.setItem('ovSidebar',c?'0':'1');}catch(e){}});
  window.addEventListener('hashchange',route); route();
})();
</script>
</body></html>
`;
const htmlOut = html.replace(/<td rowspan="(\d+)"([^>]*)>([\s\S]*?)<\/td>/g, (m0, n, attrs, inner) => +n > 1 ? `<td rowspan="${n}"${attrs}><div class="stk">${inner}</div></td>` : m0);
// ── 給 AI 讀的（2026-10-15 使用者定）：整份系統架構太大（ns-erp 約 35 萬字），AI 一次讀進來會被細節淹沒、失焦。
//   --map：全貌，一頁讀完（模組、每條功能一行、每種資料一行）。--feature <功能 id 或編號>：做一條功能要的那一塊，照寫程式的順序。
//   只印文字、不出頁。網頁的功能對話框是給人看的同一個單位；這裡多帶同資料上一定不能錯的業務邏輯和權限，改那種資料就會碰到
// --impact <id>：改這一項會影響哪幾條功能、要重走哪幾則案例（跟重驗同一個算法：拿每條功能的指紋看裡面有沒有它）。
//   id 可以是規則、資料、資料.欄位、頁、按鈕、後端函式名、程式檔（路徑的一段）
if (OPT.impact !== undefined) { const id = String(OPT.impact).trim(), hit = k => { const [pre, ...rest] = k.split(':'), v = rest.join(':');
    if (pre === '規則' || pre === '頁' || pre === '資料' || pre === '數值') return v === id; if (pre === '欄位') return v === id || v.startsWith(id + '.');
    if (pre === '程式') return v.endsWith(':def:' + id) || v.split(':')[0].includes(id); if (pre === '畫面') return v.includes(id); return false; };
  const act = (J.pages || []).flatMap(p => (p.actions || []).filter(a => typeof a === 'object' && a.id === id).map(a => ({ p, a })))[0];
  const fs_ = ST.filter(st => act ? (st.pages || []).includes(act.p.id) && (!act.a.feature || act.a.feature === st.id) : Object.keys(NOWP.S[st.id] || {}).some(hit));
  if (!id) { console.error('--impact 要給一項：規則、資料、資料.欄位、頁、按鈕的 id，或後端函式名、程式檔'); process.exit(1); }
  console.log(`# 改 ${id} 會影響的功能（${fs_.length} 條）`); fs_.forEach(st => console.log(`- 功能 ${st.n}〈${fnLabel(st)}〉 ${st.id}｜${fnStage(st)}`));
  const vs = x => x === id || x.startsWith(id + '.'), steps = fs_.flatMap(st => casesOf(st).flatMap(c => (c.steps || []).map((s, i) => ({ st, c, i, s })).filter(x => (x.s.verifies || []).some(vs))));
  console.log('\n## 要重走的驗收案例'); fs_.forEach(st => casesOf(st).forEach(c => { const own = steps.filter(x => x.c === c); console.log(`- ${c.title} ${c.id}（功能 ${st.n}）${own.length ? `：直接驗它的是第 ${own.map(x => x.i + 1).join('、')} 步` : ''}`); }));
  if (!fs_.length) console.log('（沒有功能用到它）'); process.exit(0); }
// --ask（2026-10-21 實測：定版本時要把沒問過人的 AI 推論一起問，但沒有指令列得出來，AI 自己 jq 數出來的數跟整份出頁印的不一樣）：
//   要問人的每一項，跟整份出頁「要問人 N 項」、功能頁「AI 會問 N 件」同一個算法（askQ），照功能分段、影響大的在前；再列待決定的題和還沒定的數值。
//   做那條功能前看它那一段；定版本時只看待驗收的那幾條。
// --cases（2026-10-21 實測：定版本要「把待驗收的案例一次貼出來」，17 條要跑 17 次 --feature 再剪）：印貼給人走的案例文字，
//   不帶功能就是全部待驗收的，跟版本頁「複製待驗收的驗收案例」同一份；帶功能 id 或編號就那幾條。
if (OPT.cases) {
  if (!OPT.cases.length) { console.log(VERIFY_TEXT); process.exit(0); }
  const stOf = q => { q = String(q).trim(); return byId(J.features, q) || ST.find(st => String(st.n) === q.replace(/^功能\s*/, '')) || null; };
  const bad = OPT.cases.filter(q => !stOf(q)); if (bad.length) { console.error(`找不到這條功能：${bad.join('、')}。功能 id 或編號，跑 --map 看全部`); process.exit(1); }
  console.log(OPT.cases.map(stOf).map(st => casesOf(st).length ? fnCasesText(st) : `功能 ${st.n}〈${fnLabel(st)}〉\n（還沒有驗收案例）`).join('\n\n')); process.exit(0); }
if (OPT.ask) {
  const L = [], put = (...xs) => L.push(...xs);
  put('# 要問人的（給 AI 讀；做那條功能前三題一批問，人說「先做」就照推論做）', '');
  put(`要問人 ${ASKS.length} 項${ASKS.some(r => r.defer) ? `（其中人說過先不決定的 ${ASKS.filter(r => r.defer).length} 項，不再問）` : ''}；待決定 ${OPEN.length} 題；還沒定的數值 ${todoNums.length} 個`);
  const byF = new Map(); ASKS.forEach(r => { const k = r.st || null; if (!byF.has(k)) byF.set(k, []); byF.get(k).push(r); });
  [...ST, null].forEach(st => { const rs = byF.get(st); if (!rs || !rs.length) return;
    put('', st ? `## 功能 ${st.n}〈${fnLabel(st)}〉 ${st.id}｜${fnStage(st)}` : '## 整套系統（沒掛在功能上的）');
    rs.sort((a, b) => ((b.heavy ? 1 : 0) - (a.heavy ? 1 : 0))).forEach(r => { put(`- [${r.kind}｜${r.heavy ? '重' : '輕'}] ${r.code}：${r.text}｜問誰：${askWhoOf(r)}`);
      if (r.why) put(`  AI 的理由：${r.why}`);
      if (r.alt && (r.alt.text || r.alt.effect)) put(`  另一個做法：${[r.alt.text, r.alt.effect].filter(Boolean).join('；選它會：')}`);
      if (r.defer) put('  （人說過先不決定：照推論做，不再問）'); }); });
  if (OPEN.length) { put('', '## 待決定'); OPEN.forEach(x => put(`- 第 ${openNo.get(x)} 題：${x.text}${x.for ? `（答了會決定：${x.for}）` : ''}｜問誰：${askName(openAsk(x))}`)); }
  if (todoNums.length) { put('', '## 還沒定的數值（先用暫用的值做，那一筆留著）'); todoNums.forEach(x => { const n = (J.numbers || []).find(o => o.id === x.code) || {}; put(`- ${x.code}：${x.name}｜問誰：${askName(n.ask || 'pm')}`); }); }
  console.log(L.join('\n')); process.exit(0); }
// 地圖：--map 印的那份，也是每次出頁寫進 AGENTS.md 的那段（2026-10-21 使用者定：系統架構的地圖常駐在專案裡，AI 打開就看到，不用先跑 --map）
const mapLines = () => { const L = [], put = (...xs) => L.push(...xs);
  const stLine = st => `功能 ${st.n} ${st.id}｜${roleName(st.role)}｜${fnLabel(st)}｜${fnStage(st)}${st.mark === 'ai' ? '｜AI 推論要有的' : ''}`;
  put(`# ${J.system.name} 系統架構全貌（給 AI 讀；一條功能的細節跑 --feature <功能 id 或編號>）`, '', J.system.purpose || '');
  (J.system.intents || []).forEach(x => put(`意圖：${roleName(x.who)}｜${x.job}｜痛點：${x.pain || '（說不出）'}｜產出：${x.output}`));
  if (J.system.problem) put(`現在的痛：${J.system.problem}`);
  put('', `角色：${J.roles.map(r => `${r.name} ${r.id}`).join('、')}`);
  put(`版本：線上 ${ONLINE ? ONLINE.name : 'v0'}${LIVE && !LIVE_ONLINE ? `；已定版本 ${LIVE.name}（${LIVE.date}）還沒上線` : ''}；下一版 ${NEXT_V}；已驗收 ${okOf(ST)} / ${ST.length} 條${HOLDS.length ? `；先不上 ${HOLDS.length} 條` : ''}`);
  put(`待決定 ${OPEN.length} 題；AI 推論的 ${nState('ask')} 項、人決定的 ${nState('ok')} 項；沒討論好的 ${UNSETTLED} 件（intents/意圖.md）`);
  if (PERM_RULES.length && TEST_NAMES) put(`權限 ${PERM_RULES.length} 條：同名測試過了 ${PERM_RULES.length - PERM_UNTESTED.length - PERM_BROKEN.length} 條${PERM_BROKEN.length ? `，測出程式沒照做 ${PERM_BROKEN.length} 條（${PERM_BROKEN.map(p => p.id).join('、')}）` : ''}${PERM_UNTESTED.length ? `，沒有測試 ${PERM_UNTESTED.length} 條` : ''}`);
  const groups = MODS.length ? [...MODS.map(m => ({ m, sts: ST.filter(st => modOf(featureData(st)) === m), ds: J.data.filter(d => modOf(d) === m) })), { m: null, sts: ST.filter(st => !modOf(featureData(st))), ds: J.data.filter(d => !modOf(d)) }].filter(g => g.sts.length || g.ds.length) : [{ m: null, sts: ST, ds: J.data }];
  groups.forEach(g => { put('', g.m ? `## ${g.m.name} ${g.m.id}${g.m.owner ? `（負責：${ownerName(g.m)}）` : ''}` : (MODS.length ? '## 不屬於模組的' : '## 資料與功能'));
    put('資料：');
    g.ds.forEach(d => put(`- ${d.name} ${d.id}（${DCLASS_NAME[DCLASS[d.id]] || '從屬'}）${d.life ? `：${d.life}` : ''}`));
    if (g.sts.length) { put('功能：'); g.sts.forEach(st => put(`- ${stLine(st)}`)); } });
  if (EXTS.length) { put('', '## 外部系統（這套系統跟外面接的）'); EXTS.forEach(x => put(`- ${x.name} ${x.id}：${x.does}｜用到它的功能：${(x.features || []).map(id => { const f = byId(J.features, id); return f ? `功能 ${f.n}` : id; }).join('、')}｜不通時：${x.down}｜程式：${(x.code || []).join('、')}`)); }
  const tg = GLOSS.filter(g => g.term || g.aliases.length);
  if (tg.length) { put('', '## 詞彙（資料、狀態、角色、模組的名字見上面；這裡是另外的詞和別名）'); tg.forEach(g => put(`- ${g.w}${g.term && g.term.means ? `：${g.term.means}` : ''}${g.aliases.length ? `（別名，不要說成：${g.aliases.join('、')}）` : ''}`)); }
  return L; };
if (OPT.map || OPT.feature) {
  const L = [], put = (...xs) => L.push(...xs);
  const cnt = xs => xs.length;
  const stOf = q => { q = String(q).trim(); return byId(J.features, q) || ST.find(st => String(st.n) === q.replace(/^功能\s*/, '')) || null; };
  const sName = (d, id) => { const o = d ? statesOf(d).find(o => o.id === id) : null; return o ? o.text : (id || ''); };
  const userOf = id => byId(J.roles, id) ? roleName(id) : id;
  if (OPT.map) { console.log(mapLines().join('\n')); process.exit(0); }
  const bad = OPT.feature.filter(q => !stOf(q)); if (!OPT.feature.length || bad.length) { console.error(`找不到這條功能：${bad.join('、') || '（沒給）'}。功能 id 或編號，跑 --map 看全部`); process.exit(1); }
  OPT.feature.map(stOf).forEach((st, k) => { if (k) put('', '---', '');
    const c = chkOf(st), m = modOf(featureData(st)), pgs = featurePages(st);
    put(`# 功能 ${st.n}〈${fnLabel(st)}〉 ${st.id}`);
    put(`誰：${roleName(st.role)} ${st.role}${m ? `｜模組：${m.name}${m.owner ? `（負責：${ownerName(m)}）` : ''}` : ''}`);
    put(`做什麼：${st.text}`);
    put(`驗收：${fnStage(st)}${!c.built ? `（卡在：${stuckPages(st)}）` : c.since.length ? `（驗收之後改了：${c.since.join('；')}）` : ''}`);
    if (st.hold) put(`先不上：${st.hold}`);
    extsOf(st).forEach(x => put(`外部系統：${x.name} ${x.id}：${x.does}｜不通時：${x.down}｜程式：${(x.code || []).join('、')}（測試可以把它換成假的，別的不行）`));
    if (st.mark && st.mark !== 'src') put(`要不要有這條功能：${STATE[stateOf(st)]}${st.reason ? `；理由：${st.reason}` : ''}`);
    // 頁：這條功能的按鈕全列；同頁別條功能的按鈕只列名字，提醒別改壞
    const actLine = (p, a) => { const t = (a.turns || []).map(x => { const did = x.data || p.data, d = dataById(did); return `${did === p.data ? '' : (d ? d.name : did)}${x.from ? sName(d, x.from) : '（新的）'}→${sName(d, x.to)}`; }), mk = (a.makes || []).map(x => `產生${(dataById(x) || {}).name || x}`);
      return `「${a.label}」${a.id ? ` ${a.id}` : ''}（${(a.roles || []).map(roleName).join('、') || '—'}）${[...t, ...mk].length ? `：${[...t, ...mk].join('；')}` : ''}`; };
    put('', '## 頁');
    pgs.forEach(p => { const fs_ = pageFiles(p), r = pagePath(p);
      put(`### ${p.name} ${p.id}（${{ list: '列表頁', detail: '詳細頁', widget: '互動元件', report: '報表頁' }[p.kind] || p.kind}）`);
      put(`做到哪：${STAGE[pageStage(p)]}${r ? `｜網址：${r}` : ''}${fs_.length ? `｜程式：${fs_.map(shortFile).join('、')}` : ''}`);
      if (p.used_by) put(`在哪幾頁打開：${p.used_by.map(id => (pageById(id) || {}).name || id).join('、')}`);
      if (p.roles) put(`誰看得到：${p.roles.map(roleName).join('、')}`);
      if (p.scope) put(`只看得到：${Object.entries(p.scope).map(([r, t]) => `${roleName(r)}${t}`).join('；')}`);
      const acts = (p.actions || []).filter(a => typeof a === 'object'), mine = acts.filter(a => !a.feature || a.feature === st.id), others = acts.filter(a => a.feature && a.feature !== st.id);
      if (mine.length) { put('這條功能的按鈕：'); mine.forEach(a => put(`- ${actLine(p, a)}`)); }
      if (others.length) put(`同頁別條功能的按鈕（別改壞）：${others.map(a => `「${a.label}」（功能 ${(byId(J.features, a.feature) || {}).n || a.feature}）`).join('、')}`); });
    // 資料：用到的全列欄位（跟重驗同一個範圍，見 scopeOf）；引用到的列算出來的欄位
    const sc = scopeOf(J, st), own = DATA_ORDER.filter(d => sc.base.has(d.id)), refd = DATA_ORDER.filter(d => sc.refd.has(d.id));
    put('', '## 資料');
    own.forEach(d => { put(`### ${d.name} ${d.id}（${DCLASS_NAME[DCLASS[d.id]] || '從屬'}${modOf(d) ? `，${modOf(d).name}` : ''}）`);
      if (d.life) put(`生命週期：${d.life}`);
      if (d.roles) put(`誰能用：${d.roles.map(roleName).join('、')}`);
      put('欄位：'); (d.fields || []).map(cell).forEach(f => { const opts = (f.options || []).map(o => `${o.text} ${o.id}`).join('、');
        put(`- ${f.text} ${f.id || ''}：${f.type || ''}${f.state ? '（狀態）' : ''}${f.required ? '，必填' : ''}${f.unique ? '，不重複' : ''}${f.ref ? `，引用 ${(dataById(f.ref) || {}).name || f.ref}` : ''}${opts ? `：${opts}` : ''}${f.calc ? `；算法：${f.calc}` : ''}${[f.min != null ? `最小 ${f.min}` : '', f.max != null ? `最大 ${f.max}` : '', f.decimals != null ? `${f.decimals} 位小數` : ''].filter(Boolean).map(x => '；' + x).join('')}`); });
      (d.auto || []).forEach(a => put(`系統自己轉：${a.label || ''} ${sName(d, a.from)}→${sName(d, a.to)}（${a.when}）`));
      (d.refs || []).forEach(r => put(`引用：${(dataById(r.to) || {}).name || r.to} ${r.to}${r.part ? '（從屬）' : ''}${r.text ? `：${r.text}` : ''}`)); });
    refd.forEach(d => { const cf = (d.fields || []).map(cell).filter(f => f.calc); put(`### ${d.name} ${d.id}（引用到的，不改）`); cf.forEach(f => put(`- ${f.text} ${f.id || ''}：${f.type || ''}；算法：${f.calc}`)); });
    // 業務邏輯、權限、工程做法
    const rLine = p => { const r = INF.find(x => x.code === p.id) || {}, alt = altOf(p), dec = p.decided, basis = Array.isArray(p.basis) ? p.basis : p.basis ? [p.basis] : [];
      const sub = [basis.length ? `依據：${basis.join('；')}` : '', !basis.length && p.reason ? `AI 的理由：${p.reason}` : '', alt ? `另一個做法：${[alt.text, alt.effect].filter(Boolean).join('；選它會：')}` : '', dec ? `決定：${whoName(dec.who)} ${dec.date || ''} ${dec.reason || ''}`.trim() : '', p.kp ? `觀念：${p.kp}` : '', `測試：test_${p.id}${guardOf(p) ? '（有）' : '（還沒有）'}`].filter(Boolean);
      return [`- [${STATE[r.state] || ''}｜${ruleKind(p)}${p.core ? '｜一定不能錯' : ''}] ${p.id}：${p.text}`, ...sub.map(x => `  ${x}`)]; };
    // 權限（2026-10-21：跟資料、頁面一樣是共用的一層）：這條功能用到的資料、欄位、頁、按鈕誰能用，和管這些資料的權限規則（不管掛在哪條功能）
    const ownIds = new Set(own.map(d => d.id)), isRole = p => p.about === 'roles';
    const mineR = J.principles.filter(p => p.feature === st.id && !isRole(p)), permR = sc.rules.filter(isRole), otherR = sc.rules.filter(p => p.feature !== st.id && !isRole(p));
    put('', '## 權限'); own.forEach(d => { put(`- ${d.name}：${dataRoles(d).map(roleName).join('、')}能用`); (d.fields || []).map(cell).filter(f => f.roles).forEach(f => put(`  - 欄位〈${f.text}〉只有${f.roles.map(roleName).join('、')}看得到`)); });
    pgs.forEach(p => { const pr = p.roles || dataRoles(dataById(p.data)), mine = (p.actions || []).filter(a => typeof a === 'object' && (!a.feature || a.feature === st.id));
      put(`- 頁〈${p.name}〉：${pr.map(roleName).join('、')}看得到${mine.length ? `；${mine.map(a => `「${a.label}」${(a.roles || pr).map(roleName).join('、')}能按`).join('；')}` : ''}`); });
    permR.forEach(p => put(...rLine(p)));
    put('', '## 業務邏輯、工程做法', '### 這條功能的'); mineR.length ? mineR.forEach(p => put(...rLine(p))) : put('（沒有）');
    if (otherR.length) { put('### 用到的資料上別條功能的（一樣要守，改這些資料時別改壞）'); otherR.forEach(p => put(`- [${ruleKind(p)}${p.core ? '｜一定不能錯' : ''}] ${p.id}（功能 ${(byId(J.features, p.feature) || {}).n || '—'}）：${p.text}`)); }
    const nums = sc.nums;
    if (nums.length) { put('', '## 還沒定的數值'); nums.forEach(x => put(`- ${x.id}：${x.text}`)); }
    // 驗收案例
    put('', '## 驗收案例'); const cs = casesOf(st); if (!cs.length) put('（還沒有）');
    cs.forEach((c2, i) => { const pg = pageById(c2.page);
      put(`### ${i + 1}. ${c2.title} ${c2.id}（${tOf(c2)}）`, `用誰的帳號：${verifier(st)}｜去哪一頁：${pg ? pg.name : c2.page}｜先準備：${c2.given}`);
      c2.steps.forEach((s2, j) => put(`${j + 1}. 做：${s2.do} → 應該看到：${s2.see}${(s2.verifies || []).length ? `（驗：${s2.verifies.join('、')}）` : ''}`)); });
    // 待決定
    const myIds = new Set([st.id, ...mineR.map(p => p.id), ...pgs.flatMap(p => (p.actions || []).filter(a => typeof a === 'object' && a.feature === st.id && a.id).map(a => a.id))]);
    const opens = OPEN.filter(x => (x.about || []).some(id => myIds.has(id)));
    if (opens.length) { put('', '## 待決定（牽涉這條功能）'); opens.forEach(x => put(`- 第 ${openNo.get(x)} 題：${x.text}${x.for ? `（答了會決定：${x.for}）` : ''}｜問誰：${askName(openAsk(x))}`)); }
    // 程式在哪：後端和 api 的區段（功能的、它的資料的）、頁的檔
    const regsAt = []; Object.entries(NOWS.files).forEach(([f, t]) => { if (!regionFile(f)) return; regionsOf(t).regions.forEach(g => { if (g.kind === '功能' ? g.ids.includes(st.id) : g.ids.some(x => ownIds.has(x))) regsAt.push(`${shortFile(f)}:${g.from + 1}（${g.kind} ${g.ids.join('、')}）`); }); });
    put('', '## 程式在哪');
    put(`區段：${regsAt.length ? regsAt.join('；') : '（找不到「系統架構・功能 ' + st.id + '」的區段）'}`);
    put(`頁的檔：${[...new Set(pgs.flatMap(pageFiles))].map(shortFile).join('、') || '（沒有）'}`);
    // 前後手：同資料的其他功能；這條功能轉到某狀態之後，接手的按鈕
    const myActs = pgs.flatMap(p => (p.actions || []).filter(a => typeof a === 'object' && (a.feature || st.id) === st.id).map(a => ({ p, a })));
    const allActs = J.pages.flatMap(p => (p.actions || []).filter(a => typeof a === 'object' && a.feature).map(a => ({ p, a })));
    const tos = myActs.flatMap(({ p, a }) => (a.turns || []).map(t => ({ d: t.data || p.data, s: t.to }))), froms = myActs.flatMap(({ p, a }) => (a.turns || []).filter(t => t.from).map(t => ({ d: t.data || p.data, s: t.from })));
    const next = allActs.filter(({ p, a }) => a.feature !== st.id && (a.turns || []).some(t => t.from && tos.some(x => x.d === (t.data || p.data) && x.s === t.from)));
    const prev = allActs.filter(({ p, a }) => a.feature !== st.id && (a.turns || []).some(t => froms.some(x => x.d === (t.data || p.data) && x.s === t.to)));
    const fnRef = id => { const f = byId(J.features, id); return f ? `功能 ${f.n}〈${fnLabel(f)}〉 ${f.id}` : id; };
    put('', '## 前後手');
    if (prev.length) put(`前手（轉到這條功能起點的按鈕）：${[...new Set(prev.map(({ a }) => `「${a.label}」→ ${fnRef(a.feature)}`))].join('；')}`);
    if (next.length) put(`後手（接這條功能轉出的狀態）：${[...new Set(next.map(({ a }) => `「${a.label}」→ ${fnRef(a.feature)}`))].join('；')}`);
    const sib = ST.filter(o => o !== st && featureData(o) === featureData(st));
    if (sib.length) put(`同一種資料的其他功能：${sib.map(o => `功能 ${o.n} ${o.id}〈${o.name || fnLabel(o)}〉`).join('、')}`);
    if (!prev.length && !next.length && !sib.length) put('（沒有）');
    // 這條功能用到的詞：寫在 terms 的詞和有別名的詞，出現在上面的就列
    { const txt = L.join('\n'), used = GLOSS.filter(g => (g.term || g.aliases.length) && (txt.includes(g.w) || g.aliases.some(a => txt.includes(a))));
      const bad = aliasesIn(txt);
      if (used.length) { put('', '## 用到的詞（照這裡的說法寫畫面、訊息、測試）'); used.forEach(g => put(`- ${g.w}${g.term && g.term.means ? `：${g.term.means}` : ''}${g.aliases.length ? `（別名，不要說成：${g.aliases.join('、')}）` : ''}`)); }
      if (bad.length) put('', `這條功能的句子裡用了別名，改系統架構時順手換成正式的詞：${bad.map(x => `「${x.a}」→ ${x.w}（${x.n} 處）`).join('、')}`); }
    // 還差什麼（2026-10-15 使用者定：工單是算出來的，不是人開的）：這條功能該有的東西哪些還沒有。動手前照它排實作計畫，做完跑一次、清空了才算做完
    { const gaps = [];
      pgs.forEach(p => { const k = pageStage(p); if (k === 'todo') gaps.push(`頁「${p.name}」${p.id}：尚無頁面。在前端做出來，檔開頭寫「系統架構・頁面 ${p.id}」`); else if (k === 'ui') gaps.push(`頁「${p.name}」${p.id}：只有頁面。接後端（import api 的檔）`); });
      if (!regsAt.length) gaps.push(`後端、api 還沒有這條功能的區段：加「# 系統架構・功能 ${st.id}」（管這種資料的共用程式放「系統架構・資料 ${(featureData(st) || {}).id}」）`);
      if (API_ON) { const mine = a => typeof a === 'object' && (!a.feature || a.feature === st.id);
        pgs.forEach(p => { if (p.api === undefined) gaps.push(`頁「${p.name}」${p.id} 沒寫 api：它讀後端哪幾支端點（只在畫面寫 []）`); (p.api || []).forEach(fn => { if (!ENDPOINTS[fn]) gaps.push(`頁「${p.name}」要讀的 ${fn} 後端還沒有`); });
          (p.actions || []).filter(mine).forEach(a => { if (a.api === undefined) return gaps.push(`按鈕「${a.label}」（${p.name}）沒寫 api：它打後端哪一支（只在畫面寫 []）`);
            a.api.forEach(fn => { const e = (ENDPOINTS[fn] || [])[0]; if (!e) return gaps.push(`按鈕「${a.label}」（${p.name}）要打的 ${fn} 後端還沒有`);
              if (a.feature === st.id && !(e.region && e.region.kind === '功能' && e.region.ids.includes(st.id))) gaps.push(`後端 ${fn}（${shortCode(e.f)}:${e.line}）不在「系統架構・功能 ${st.id}」的區段：按鈕「${a.label}」是這條功能的`); });
            if (APP && !labelOnScreen(p, a.label)) gaps.push(`畫面上找不到按鈕「${a.label}」（${p.name}）：照系統架構的名字做出來`); }); });
        Object.values(ENDPOINTS).flat().filter(e => e.region && e.region.kind === '功能' && e.region.ids.includes(st.id) && !API_USED.has(e.fn)).forEach(e => gaps.push(`後端 ${e.fn}（${shortCode(e.f)}:${e.line}）沒對到系統架構的頁或按鈕：在用它的頁或按鈕寫 api`)); }
      [...mineR, ...permR.filter(p => p.feature === st.id)].filter(p => !guardOf(p)).forEach(p => gaps.push(`${ruleKind(p)} ${p.id} 還沒有同名測試 test_${p.id}${TEST_EMPTY.has(`test_${p.id}`) ? '（有這個名字，但它沒有檢查任何東西）' : ''}`));
      if (!cs.length) gaps.push('還沒寫驗收案例');
      nums.forEach(x => gaps.push(`數值 ${x.id} 還沒定：先用畫面上暫用的值做，那一筆留著`));
      put('', '## 還差什麼'); if (gaps.length) gaps.forEach(g => put(`- ${g}`)); else put('（程式都齊了：跑全部測試，再驗收）'); } });
  console.log(L.join('\n')); process.exit(0); }
// --method：方法頁單獨出成一頁〈意圖驅動設計〉，放到任何地方給人讀。內容跟側欄「方法」同一份（一份文字，兩個出口）；拿掉連回這份系統架構的連結
if (OPT.method) { const mo = POS[1] || path.join(path.dirname(src), '意圖驅動設計.html');
  const body = helpView.replace(/^<section[^>]*>/, '').replace(/<\/section>\s*$/, '').replace(/<a class="ovlk"[^>]*>([\s\S]*?)<\/a>/g, '$1');
  fs.writeFileSync(mo, `<!doctype html>
<html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>意圖驅動設計 v1.4</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Noto+Sans+TC:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">
<style>${CSS}.doc main{max-width:1240px;margin:0 auto;width:100%}.doc .ptitle p{margin:6px 0 0;font-size:14px;color:var(--muted-foreground)}</style></head>
<body class="doc">
<!-- 由 build.cjs --method 產生；正本是產生器裡的方法頁，不手改這個檔 -->
<div class="shell"><div class="right"><main>
<div class="ptitle"><h1>意圖驅動設計</h1><p>v1.4・2026-10-21。帶 AI 做出第一版商業系統，上線，再每一天讓它更穩、更好用。照著做的參考：每個用這套方法的專案，系統架構網頁側欄最後一項「方法」就是這一頁。</p></div>
${body}
</main></div></div>
</body></html>
`); console.log(`出 ${mo}`); process.exit(0); }
fs.writeFileSync(out, htmlOut);
const nCls = k => J.data.filter(d => DCLASS[d.id] === k).length;
console.log(`出 ${out}：主要資料 ${nCls('main')} 種、被選來用的 ${nCls('pick')} 種、過程中產生的 ${nCls('made')} 種，${J.features.length} 個功能、${J.data.length} 種資料、${nPages} 頁（不含互動元件）\nAI 推論的：${CERT.ask} 項（要問人 ${WAITF} 項${INF.some(r => askQ(r) && r.defer) ? `（其中先不決定 ${INF.filter(r => askQ(r) && r.defer).length} 項，不再問）` : ''}、工程決定 ${INF.filter(r => r.eng).length} 項、數值 ${todoNums.length} 個）；人決定的：${CERT.ok} 項`);
console.log(`線上：${ONLINE ? ONLINE.name + ' ' + ONLINE.date : 'v0'}${LIVE && !LIVE_ONLINE ? `；已定版本 ${LIVE.name}（${LIVE.date}）還沒上線` : ''}${LIVE ? `；定版本之後改了 ${CHANGED.length} 條功能` : ''}；已驗收 ${ST.filter(st => !st.hold && chkOf(st).k === 'ok').length} / ${ST.length} 條${HOLDS.length ? `（先不上 ${HOLDS.length} 條）` : ''}`);
if (PERM_RULES.length && TEST_NAMES) console.log(`權限：${PERM_RULES.length} 條，同名測試過了 ${PERM_RULES.length - PERM_UNTESTED.length - PERM_BROKEN.length} 條${PERM_BROKEN.length ? `、測出程式沒照做 ${PERM_BROKEN.length} 條（${PERM_BROKEN.map(p => p.id).join('、')}）` : ''}${PERM_UNTESTED.length ? `、沒有測試 ${PERM_UNTESTED.length} 條` : ''}${PERM_UNTESTED.length || PERM_BROKEN.length ? '；上線關卡擋' : ''}`);
STALE_HOLD.forEach(st => console.log(`先不上已經跨了一版：功能 ${st.n}〈${fnLabel(st)}〉，做好、驗收，或拿掉`));
// 地圖寫進 AGENTS.md（2026-10-21 使用者定：系統架構常駐在專案裡）：AGENTS.md 每次都載入，AI 打開專案就是這套系統的 PM，不用先跑 --map。
//   只動兩個標記之間，標記外的不碰；沒有標記就接在檔尾。找不到 AGENTS.md（ROOT 沒有 apps/，或沒這個檔）就不寫，印一句。地圖的標題降成 ###，不跟 AGENTS.md 自己的段搶。
{ const ag = ROOT ? path.join(ROOT, 'AGENTS.md') : null, S = '<!-- 地圖：產生器寫的，不手改 -->', E = '<!-- /地圖 -->';
  if (!ag || !fs.existsSync(ag)) console.log(`地圖沒寫進 AGENTS.md：${ag ? '沒有這個檔' : '找不到專案根（有 apps/ 的那一層）'}。要常駐就加一個 AGENTS.md，裡面放 ${S} 和 ${E}`);
  else { const body = `${S}\n## 這套系統的地圖（產生器寫的，不手改；改了 json 重出頁就會更新）\n\n${mapLines().map(l => /^#{1,2} /.test(l) ? '### ' + l.replace(/^#+ /, '') : l).join('\n')}\n${E}`, old = fs.readFileSync(ag, 'utf8');
    const i = old.indexOf(S), j = old.indexOf(E);
    const next = i >= 0 && j > i ? old.slice(0, i) + body + old.slice(j + E.length) : old.replace(/\s*$/, '\n\n') + body + '\n';
    if (next !== old) { fs.writeFileSync(ag, next); console.log(`地圖寫進 ${path.relative(process.cwd(), ag) || 'AGENTS.md'}（跟 json、html 一起 commit）`); } } }
// 頁對到程式：路由載入、沒寫頁 id 的檔（code.skip 的骨架不用寫）；程式一個標記都還沒有，就提醒從哪裡開始
// 別名用在句子裡：業務邏輯、功能、按鈕、欄位、驗收案例（待決定不掃，題目常常就是在問用詞）。總數印一行；
//   不整批替換（換了可能變意思），做到那條功能時照 --feature 的「用到的詞」改那條功能的句子
{ const tot = new Map(), add = txt => aliasesIn(txt).forEach(({ a, w, n }) => { const k = `「${a}」→ ${w}`; tot.set(k, (tot.get(k) || 0) + n); });
  J.principles.forEach(p => add(p.text)); J.features.forEach(st => { add(st.text); add(st.name); });
  J.pages.forEach(p => { add(p.name); (p.actions || []).forEach(a => typeof a === 'object' && add(a.label)); });
  J.data.forEach(d => (d.fields || []).map(cell).forEach(f => { add(f.text); add(f.calc); }));
  CASES.forEach(c => { add(c.title); add(c.given); c.steps.forEach(s2 => { add(s2.do); add(s2.see); }); });
  if (tot.size) { const xs = [...tot.entries()].sort((a, b) => b[1] - a[1]), n = xs.reduce((s2, x) => s2 + x[1], 0);
    console.log(`提醒：句子裡用了別名 ${n} 處（${xs.length} 個），做到那條功能時改成正式的詞（--feature 的「用到的詞」會列）：${xs.slice(0, 6).map(([k, c]) => `${k} ${c} 處`).join('、')}${xs.length > 6 ? '…' : ''}`); } }
LATE_NOTES.forEach(x => console.log(x));
if (APP && !MARKED) console.log(`提醒：程式還沒標記。頁的程式開頭寫「系統架構・頁面 <id>」、後端和 api 照功能分區段，才對得到頁和程式、算得出改了程式要重驗哪幾條功能`);
if (APP && MARKED) { const miss = APP.views.filter(v => !v.ids.length).map(v => shortFile(v.rel)).filter(f => !SKELETON_VIEWS.includes(f)); if (miss.length) console.log(`提醒：這些頁的程式開頭沒寫頁的 id：${miss.join('、')}`); }
// 狀態名是階段：兩到四個字、不帶「了」。超過或帶了就提醒（不擋，名字要人定）
{ const bad = J.data.flatMap(d => (d.states || []).filter(o => [...o.text].length > 4 || /了/.test(o.text)).map(o => `${d.name}「${o.text}」`)); if (bad.length) console.log(`提醒：這些狀態名不像階段，問人這一行叫什麼：${bad.join('、')}`); }
// 系統總覽的上限：一套簡易後台二到五種主要資料。超過就提醒：先問是不是該切成兩套系統（功能條數不設上限）
if (!MODS.length && nCls('main') > 5) console.log(`提醒：主要資料 ${nCls('main')} 種，一張表、一張圖讀不完：分模組（modules），一種資料歸給決定它業務邏輯的那群人；不共用資料、不共用人的才切成兩套系統`);
// 人寫的規則文件（json 的 docs：相對專案根的檔或資料夾）：每一份都要有業務邏輯的 basis 引用到它；引用太少的列出來（一條平均管超過 25 行）。
//   系統架構要當 AI 助理回答員工問題的依據，手冊上的規則漏寫，助理就答不出來
if (J.docs && ROOT) { const files = []; const walkD = f => { const a = path.join(ROOT, f); if (!fs.existsSync(a)) return console.log(`提醒：docs 寫的 ${f} 找不到`); if (fs.statSync(a).isDirectory()) fs.readdirSync(a).filter(x => !x.startsWith('.')).forEach(x => walkD(path.posix.join(f, x))); else if (/\.md$/.test(f) && !/(^|\/)(_index|index|README)\.md$/i.test(f)) files.push(f); };
  J.docs.forEach(walkD);
  const cites = f => (J.principles || []).filter(p => (Array.isArray(p.basis) ? p.basis : p.basis ? [p.basis] : []).some(b => String(b).includes(path.posix.basename(f)))).length;
  const thin = files.map(f => ({ f, n: cites(f), lines: fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n').filter(l => l.trim()).length })).filter(x => !x.n || x.lines / x.n > 25);
  if (thin.length) console.log(`提醒：這些人寫的文件引用它的業務邏輯太少，規則可能沒寫進來：\n  ${thin.map(x => `${x.f}（${x.lines} 行，${x.n} 條）`).join('\n  ')}`); }
// 模組裡的資料跟同一塊的其他資料完全沒有引用：漏寫了引用，或它不屬於這一塊
MODS.forEach(m => { const ds = J.data.filter(d => modOf(d) === m && !parentOf(d)); if (ds.length < 2) return; const ids = new Set(ds.map(d => d.id)), linked = new Set();
  ds.forEach(d => [...(d.refs || []).map(r => r.to), ...(d.fields || []).filter(f => f && f.ref).map(f => f.ref)].forEach(t => { const tp = dataById(t), top = tp && parentOf(tp) ? parentOf(tp).id : t; if (ids.has(top) && top !== d.id) { linked.add(d.id); linked.add(top); } }));
  J.data.filter(k => parentOf(k) && ids.has(parentOf(k).id)).forEach(k => [...(k.fields || []).filter(f => f && f.ref).map(f => f.ref)].forEach(t => { if (ids.has(t) && t !== parentOf(k).id) { linked.add(parentOf(k).id); linked.add(t); } }));
  const lone = ds.filter(d => !linked.has(d.id) && !String(d.module_why || '').trim()); /* 人定過就留在這一塊的，寫 module_why */ if (lone.length) console.log(`提醒：模組「${m.name}」裡這幾種資料跟同一塊的其他資料沒有引用：${lone.map(d => d.name).join('、')}（漏寫了引用，或它不屬於這一塊）`); });
