#!/usr/bin/env node
// 產生器的回歸測試：node test/run.cjs（改了 build.cjs、lib/、modes/、web/ 就跑；全過才 commit）
//   一、快照：拿兩套真的系統當基準專案，跑每一種模式，輸出跟 test/snapshots/ 存的一字不差。
//       course/final：lean-stack 的 course/final 分支上釘住的那個 commit（CF_REF；課程的跟進報價，10 條功能、程式、驗收紀錄都有）
//       skeleton：lean-stack 這一版的骨架程式＋這份 skill 的 骨架.json（新專案的第一步）
//       輸出改了是刻意的，就看過差異、跑 node test/run.cjs --update 更新快照，跟程式一起 commit。
//   二、擋得住：稽核找到的每個洞各一則，把基準專案改壞一個地方，產生器一定要擋下來（exit code 和訊息都要對）。
// 基準專案從這個 repo 的 git 拿（git archive），所以只能在 lean-stack 的 repo 裡跑；找不到分支就略過那一套，印出來。
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { execFileSync, spawnSync } = require('child_process');
const SKILL = path.resolve(__dirname, '..'), GEN = path.join(SKILL, 'build.cjs'), SNAP = path.join(__dirname, 'snapshots'), WORK = path.join(__dirname, '.work');
const UPDATE = process.argv.includes('--update');
const REPO = (() => { try { return execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: SKILL, encoding: 'utf8' }).trim(); } catch (e) { return null; } })();
let failed = 0, passed = 0; const fail = msg => { failed++; console.log('✗ ' + msg); }, ok = () => { passed++; };

const sh = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const gitQuiet = (dir, ...args) => sh('git', ['-c', 'user.email=test@example.com', '-c', 'user.name=test', ...args], dir);
// 一套基準專案：git archive 出來、git init 一個 commit（產生器要讀 git）
const fixture = (name, ref, prepare) => {
  const dir = path.join(WORK, name); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  try { const tar = execFileSync('git', ['archive', ref], { cwd: REPO, maxBuffer: 1 << 30 }); execFileSync('tar', ['-x', '-C', dir], { input: tar }); } catch (e) { return null; }
  if (prepare) prepare(dir);
  gitQuiet(dir, 'init', '-q'); gitQuiet(dir, 'add', '-A'); gitQuiet(dir, 'commit', '-qm', 'fixture');
  return dir; };
const reset = dir => { gitQuiet(dir, 'checkout', '-q', '.'); gitQuiet(dir, 'clean', '-fdq'); };
const run = (dir, ...args) => { const r = spawnSync('node', [GEN, 'intents/', ...args], { cwd: dir, encoding: 'utf8' }); return { rc: r.status, out: (r.stdout || '') + (r.stderr || '') }; };
const jedit = (dir, fn) => { const f = path.join(dir, 'intents', '系統架構.json'), J = JSON.parse(fs.readFileSync(f, 'utf8')); fn(J); fs.writeFileSync(f, JSON.stringify(J, null, 2)); };
const fedit = (dir, rel, fn) => { const f = path.join(dir, rel); fs.writeFileSync(f, fn(fs.readFileSync(f, 'utf8'))); };

// 句型盤點（不是自動判的，人看）：node test/templates.cjs build.cjs <intents/> <html>
// ── 一、快照 ──
// 系統架構合起來讀（分了模組是 系統架構.json 加 系統架構/*.json）
const archRead = dir => { const J = JSON.parse(fs.readFileSync(path.join(dir, 'intents', '系統架構.json'), 'utf8')), ad = path.join(dir, 'intents', '系統架構');
  if (fs.existsSync(ad)) fs.readdirSync(ad).sort().forEach(f => Object.entries(JSON.parse(fs.readFileSync(path.join(ad, f), 'utf8'))).forEach(([k, xs]) => { J[k] = [...(J[k] || []), ...xs]; })); return J; };
const snapshot = (name, dir) => {
  const J = archRead(dir);
  const modes = [['render'], ['map', '--map'], ['ask', '--ask'], ['perms', '--perms'], ['notes', '--notes'], ['gate', '--gate'], ['cases', '--cases'],
    ...J.features.map((_, i) => [`feature${i + 1}`, '--feature', String(i + 1)]),
    ...[...J.principles.slice(0, 3), ...J.data.slice(0, 2)].map(x => [`impact_${x.id}`, '--impact', x.id])];
  for (const [key, ...args] of modes) { reset(dir); const r = run(dir, ...args); let text = `${r.out}\nrc=${r.rc}\n`;
    if (key === 'render') { const html = fs.readFileSync(path.join(dir, 'intents', '系統架構.html')); text += `html sha256=${crypto.createHash('sha256').update(html).digest('hex')}\n`; const ag = path.join(dir, 'AGENTS.md'); if (fs.existsSync(ag)) { const t = fs.readFileSync(ag, 'utf8'), m = t.match(/## 這套系統的地圖[\s\S]*?<!-- \/地圖 -->/); text += '\n--- AGENTS.md 的地圖（產生器寫的那段）---\n' + (m ? m[0] : '（找不到地圖那一段）') + '\n'; } }
    const f = path.join(SNAP, `${name}.${key}.txt`);
    if (UPDATE || !fs.existsSync(f)) { fs.mkdirSync(SNAP, { recursive: true }); fs.writeFileSync(f, text); ok(); continue; }
    const want = fs.readFileSync(f, 'utf8'); if (want === text) ok(); else { const a = want.split('\n'), b = text.split('\n'), i = a.findIndex((l, k) => l !== b[k]);
      fail(`快照 ${name} ${args.join(' ') || '出頁'} 不一樣（第 ${i + 1} 行）：\n    原本：${(a[i] || '').slice(0, 160)}\n    現在：${(b[i] || '').slice(0, 160)}`); } }
  // 知識庫：README、每個角色那一份、評測題數
  { reset(dir); const r = run(dir, '--wiki'), kb = path.join(dir, 'intents', '知識庫'); let text = `${r.out}\nrc=${r.rc}\n`;
    if (fs.existsSync(kb)) { text += '\n--- README.md ---\n' + fs.readFileSync(path.join(kb, 'README.md'), 'utf8');
      fs.readdirSync(path.join(kb, '角色')).sort().forEach(f => { text += `\n--- 角色/${f} ---\n` + fs.readFileSync(path.join(kb, '角色', f), 'utf8'); });
      const ev = JSON.parse(fs.readFileSync(path.join(kb, '評測.json'), 'utf8')); text += `\n--- 評測.json ---\n${ev.questions.length} 題：${[...new Set(ev.questions.map(q => q.type))].join('、')}\n`; }
    const f = path.join(SNAP, `${name}.wiki.txt`);
    if (UPDATE || !fs.existsSync(f)) { fs.mkdirSync(SNAP, { recursive: true }); fs.writeFileSync(f, text); ok(); }
    else if (fs.readFileSync(f, 'utf8') === text) ok(); else fail(`快照 ${name} --wiki 不一樣：跑 node test/run.cjs --update 前先看差異（git diff test/snapshots）`); }
  reset(dir); };

// ── 二、擋得住：稽核（2026-10-22）找到的洞，各一則 ──
const PY = 'apps/lean-backend/apps/sales/tests.py', QUOTES = 'apps/lean-backend/apps/sales/quotes.py';
const CASES = [
  ['業務邏輯的同名測試標 expectedFailure，上線關卡擋', d => fedit(d, PY, t => t.replace(/^(    def test_rule_quote_sent_lock)/m, '    @unittest.expectedFailure\n$1').replace(/^import /m, 'import unittest\nimport ')), ['--gate'], 3, '程式沒照做'],
  ['把業務數值換成假的（patch.object 大寫常數），不出頁', d => fedit(d, PY, t => t.replace(/(\n    def test_rule_quote_total\(self[^)]*\):\n)/, "$1        from unittest import mock; import apps.sales.quotes as q; mock.patch.object(q, 'REMIND_DAYS', 999).start()\n")), [], 1, '換成假的'],
  ['setattr 換掉自己的程式，不出頁', d => fedit(d, PY, t => t.replace(/(\n    def test_rule_quote_total\(self[^)]*\):\n)/, "$1        import apps.sales.quotes as q; setattr(q, 'next_no', lambda: 'X')\n")), [], 1, '換成假的'],
  ['共用小工具裡的 require_role 改了，權限對不上', d => fedit(d, QUOTES, t => t.replace(/(def _turn\([^\n]*\n[^\n]*\n)    require_role\(request, \*EDITORS\)/, '$1    require_role(request, Employee.Role.BOSS)')), [], 1, '權限對不上'],
  ['接好後端的頁 api 名字寫錯，不出頁', d => jedit(d, J => { J.pages.find(p => p.id === 'quote_list').api = ['list_quotez']; }), [], 1, '後端找不到這支端點'],
  ['人確認過的功能 said 找不到，不出頁', d => jedit(d, J => { J.features.find(f => f.said).said = '原話裡沒有這一句'; }), [], 1, 'said 在原話裡找不到'],
  ['意圖.md 的意圖標題寫錯，件數對不上', d => fedit(d, 'intents/意圖.md', t => t.replace(/^### ([^｜\n]+)｜/m, '### $1：')), [], 1, '件意圖'],
  ['改了案例的預期結果、規則只多一個字（沒有新的決定），--pass 不讓記', d => jedit(d, J => { const c = J.cases.find(c => c.id === 'case_quote_send'); c.steps[2].see = '存不起來'; c.rev = (c.rev || 1) + 1; J.principles.find(p => p.id === 'rule_quote_sent_lock').text += '喔'; }), ['--pass', 'feature_quote_send', '--by', '老闆'], 1, '都沒變'],
  ['打錯的參數不准當成輸出路徑', null, ['--feaure', '3'], 2, '不認得的參數'],
  ['--impact 打錯的 id 要報錯', null, ['--impact', 'nope'], 1, '找不到 nope'],
  ['同一個中文動作用兩個英文字，出頁時提醒', d => jedit(d, J => { const f = J.features.find(f => f.id === 'feature_quote_accept'); J.features.push({ ...f, id: 'feature_quote_deal', text: f.text + '（重複）', said: undefined, mark: 'ai', reason: 'x' }); }), [], 0, '英文用了兩個字'],
  ['按鈕 id 重複，不出頁', d => jedit(d, J => { const p = J.pages.find(p => (p.actions || []).filter(a => a.id).length >= 2), as = p.actions.filter(a => a.id); as[1].id = as[0].id; }), [], 1, '重複'],
  ['頁的 data 寫了不存在的資料，不出頁', d => jedit(d, J => { J.pages[0].data = 'nope'; }), [], 1, '不是任何一種資料'],
  ['資料沒寫 fields 不准讓產生器當掉', d => jedit(d, J => { delete J.data[J.data.length - 1].fields; }), ['--map'], 0, null, 'TypeError'],
  ['路徑打錯要報錯', null, null, 2, '找不到'],
];
const blockers = dir => { for (const [title, mutate, args, rc, must, mustNot] of CASES) { reset(dir); if (mutate) mutate(dir);
    const r = args === null ? (() => { const x = spawnSync('node', [GEN, 'intentz/', '--map'], { cwd: dir, encoding: 'utf8' }); return { rc: x.status, out: x.stdout + x.stderr }; })() : run(dir, ...args);
    if (r.rc !== rc || (must && !r.out.includes(must)) || (mustNot && r.out.includes(mustNot))) fail(`擋得住：${title}（要 exit ${rc}${must ? `、出現「${must}」` : ''}；實際 exit ${r.rc}：${r.out.split('\n').slice(0, 3).join(' / ').slice(0, 240)}）`); else ok(); }
  reset(dir); };

// ── 三、知識庫：看不到的不准寫進去；只照版本號那一版產生 ──
const wikiChecks = dir => {
  reset(dir); jedit(dir, J => { const c = J.data.find(d => d.id === 'product').fields.find(f => f.text === '成本價'); c.roles = ['boss']; });
  { const r = run(dir, '--wiki'), t = fs.readFileSync(path.join(dir, 'intents', '知識庫', '角色', 'sales.md'), 'utf8');
    if (r.rc !== 0 || t.includes('〔rule_product_cost_roles〕') || !t.includes('〔perm_product.cost〕') || t.includes('〔employee〕') || t.includes('〔rule_employee_roles〕')) fail(`知識庫：業務那一份不准有看不到的欄位的規定、看不到的資料（exit ${r.rc}）`); else ok(); }
  // 稽核（2026-10-22 第二輪）找到的洩漏，各一則：改壞一個地方，業務那一份不准出現不該有的
  const LEAKS = [
    ['看不到的資料上的功能不寫', J => { J.features.push({ id: 'feature_employee_view', name: '查看', role: 'sales', text: '看員工名單', pages: ['employee_list'], data: 'employee', mark: 'ai', reason: 'x' }); }, ['〔feature_employee_view〕']],
    ['母資料看不到，從屬資料的規定也不寫', J => { J.data.find(d => d.id === 'quote').roles = ['boss', 'admin']; delete J.data.find(d => d.id === 'quote_item').roles; }, ['〔rule_quote_item_price〕', '〔quote_item〕']],
    ['寫了 roles 的規定只給那些角色', J => { J.data.find(d => d.id === 'product').fields.find(f => f.text === '成本價').roles = ['boss']; const r = J.principles.find(p => p.id === 'rule_product_cost_roles'); r.roles = ['boss']; r.text = '進貨成本只有老闆知道'; }, ['〔rule_product_cost_roles〕', '進貨成本']],
    ['講到看不到欄位的詞彙不寫', J => { J.data.find(d => d.id === 'product').fields.find(f => f.text === '成本價').roles = ['boss']; J.principles.find(p => p.id === 'rule_product_cost_roles').roles = ['boss']; (J.terms = J.terms || []).push({ text: '底價', means: '成本價加一成', data: 'product' }); }, ['底價']],
    ['沒寫 feature 的按鈕不算進整頁的功能', J => { J.pages.find(p => p.id === 'product_list').actions.push({ label: '匯出 Excel', roles: ['sales', 'boss'], api: [] }); }, ['〔feature_product〕商品：新增、修改、刪除\n']],
  ];
  for (const [title, mut, mustNot] of LEAKS) { reset(dir); jedit(dir, mut); const r = run(dir, '--wiki'), f = path.join(dir, 'intents', '知識庫', '角色', 'sales.md'), t = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
    const doing = (t.split('## 怎麼做')[1] || '').split('\n## ')[0], hit = mustNot.filter(x => x.endsWith('\n') ? doing.includes('### ' + x.trim()) : t.includes(x));
    if (r.rc !== 0 || hit.length) fail(`知識庫：${title}（exit ${r.rc}${hit.length ? `，業務那一份出現 ${hit.join('、')}` : ''}：${r.out.slice(0, 160)}）`); else ok(); }
  { reset(dir); jedit(dir, J => { J.roles.push({ id: 'guest', name: '客人', outside: true }); }); const r = run(dir, '--wiki'); if (r.rc !== 0 || fs.existsSync(path.join(dir, 'intents', '知識庫', '角色', 'guest.md'))) fail('知識庫：系統外的角色不出員工的知識庫'); else ok(); }
  reset(dir);
  gitQuiet(dir, 'tag', '-a', 'v1', '-m', '第一版'); jedit(dir, J => { const r = J.principles.find(p => p.id === 'rule_quote_remind'); r.text = r.text.replace('3 天', '5 天'); r.decided = { date: '2026-10-25', who: 'boss', reason: '三天太趕' }; });
  gitQuiet(dir, 'commit', '-qam', 'v2'); gitQuiet(dir, 'tag', '-a', 'v2', '-m', '跟進天數改 5 天');
  jedit(dir, J => { J.principles.find(p => p.id === 'rule_quote_remind').text = '工作目錄還沒 commit 的改動'; });
  { const r = run(dir, '--wiki'), kb = path.join(dir, 'intents', '知識庫'), t = fs.readFileSync(path.join(kb, '角色', 'sales.md'), 'utf8'), ch = (t.split('## 這一版改了什麼')[1] || '').split('\n## ')[0];
    if (r.rc !== 0 || !t.includes('版本 v2') || !t.includes('5 天') || t.includes('工作目錄還沒 commit') || !ch.includes('〔rule_quote_remind〕') || fs.readdirSync(require('os').tmpdir()).some(f => f.startsWith('ids-wiki-') && fs.statSync(path.join(require('os').tmpdir(), f)).mtimeMs > Date.now() - 60000)) fail(`知識庫：要照 v2 那一版產生、「這一版改了什麼」要有改的那條、暫存資料夾要清掉（exit ${r.rc}：${r.out.slice(0, 200)}）`); else ok(); }
  gitQuiet(dir, 'tag', '-d', 'v1', 'v2'); gitQuiet(dir, 'reset', '-q', '--hard', 'HEAD~1'); reset(dir); };

// ── 五、網頁的格子要有內容（2026-10-24 使用者退「要有這一頁」：一格只重複另一欄就是沒內容）；頁、不是功能做的資料沒標 mark 要提醒 ──
const webChecks = dir => { reset(dir); jedit(dir, J => { J.pages.forEach(p => { if (!p.mark) p.mark = 'src'; }); }); const r = run(dir); const h = fs.readFileSync(path.join(dir, 'intents', '系統架構.html'), 'utf8');
  const bad = [...h.matchAll(/<td[^>]*>\s*(要有這一頁|要有這種資料|要有這個對話框|要有這個功能|這一頁|這種資料)\s*<\/td>/g)].map(m => m[1]);
  if (bad.length) fail(`網頁有只是佔位句的格子：${[...new Set(bad)].join('、')}`); else ok();
  if (/要有「[^」]+」這一頁|要管「[^」]+」這種資料/.test(h)) fail('項目對話框、複製文字還有「要有「X」這一頁」「要管「X」這種資料」'); else ok();
  const bare = [...h.matchAll(/<td>(按「[^」]+」)<\/td>/g)].map(m => m[1]); if (bare.length) fail(`動作列只寫了按鈕名、沒寫按了會怎樣：${[...new Set(bare)].slice(0, 5).join('、')}`); else ok();
  if (!/按「刪除」：刪掉這筆報價單/.test(h)) fail('單純的刪除鈕要寫「刪掉這筆報價單」'); else ok();
  reset(dir); jedit(dir, J => { J.pages.forEach(p => { if (!p.mark) p.mark = 'src'; }); J.pages.find(p => p.id === 'quote_detail').actions.push({ label: '蓋章', feature: 'feature_quote' }); }); const r3 = run(dir);
  if (!/提醒：1 顆按鈕沒寫按了會怎樣（〈報價單詳細〉「蓋章」/.test(r3.out)) fail(`動詞不認得的單純按鈕要提醒：${r3.out.split('\n').filter(l => l.includes('按鈕')).join(' / ').slice(0, 200)}`); else ok();
  const dup = [...h.matchAll(/<tr[^>]*>\s*<td[^>]*>(?:<a class="lnk"[^>]*>)?([^<]+)(?:<\/a>)?<\/td><td class="c-stc">[\s\S]*?<\/td><td>([^<]*)<\/td>/g)].filter(m => m[2].trim() === m[1].trim()).map(m => m[1]);
  if (dup.length) fail(`功能對話框的內容欄只重複了名字：${dup.slice(0, 5).join('、')}`); else ok();
  if (!/的狀態：按「成交」從已送出進來，之後不能改、不能刪/.test(h)) fail('詞彙表的狀態要寫按哪顆進來、之後鎖什麼'); else ok();
  if (!/要有這個功能：人 2026-10-21 確認的/.test(h) || /要有這個功能：人說「業務｜報價單：送出」/.test(h)) fail('業務邏輯第一列：人說的只是功能清單那一行就不抄標題，寫人哪天確認的'); else ok();
  if (/<td>新增、修改、刪除的就是它<\/td>/.test(h)) fail('資料頁籤不准重複標題（X 的就是它）'); else ok();
  { const pane = id => ((h.match(new RegExp(`<template id="dlg-${id}"[\\s\\S]*?data-fpane="1"`)) || [''])[0]);   // 資料頁籤只列這條功能真的碰到的（2026-10-24 審核列出訂單底下全部從屬資料被退）
    const send = pane('feature_quote_send'), crud = pane('feature_quote');
    if (/#\/data\/quote_item/.test(send) || !/#\/data\/quote_item/.test(crud) || /#\/data\/(customer|product|employee)/.test(crud)) fail('資料頁籤：送出不列報價單品項；新增、修改、刪除列品項，不列選來用的客戶、商品、員工'); else ok();
    const tpl = ((h.match(/<template id="dlg-feature_quote"[\s\S]*?<\/template>/) || [''])[0]), pane2 = n => (tpl.split(`data-fpane="${n}"`)[1] || '').split('data-fpane=')[0];
    if (/選客戶對話框/.test(pane2(1)) || !/報價單列表/.test(pane2(1))) fail('頁面頁籤：列報價單的列表、詳細，不列選客戶對話框'); else ok();
    if (!/<th>名稱<\/th>/.test(pane2(2)) || !/<td>在〈報價單列表〉按「新增報價單」：開〈報價單詳細〉<\/td>/.test(pane2(2))) fail('動作頁籤第一欄是動作，內容一句寫完整：在哪一頁按哪顆、按了會怎樣'); else ok();
    if (/<th>內容<\/th>/.test(pane2(1))) fail('頁面頁籤只有頁名和狀態，沒有內容欄'); else ok();
    { const cu = ((h.match(/<template id="dlg-feature_customer"[\s\S]*?<\/template>/) || [''])[0].split('data-fpane="2"')[1] || '').split('data-fpane=')[0], ord = [...cu.matchAll(/<td class="key">([^<]+)<\/td>/g)].map(m => m[1]).join('、');
      if (ord !== '新增客戶、儲存、刪除') fail(`動作頁籤照新增、修改、刪除排：客戶是「${ord}」`); else ok(); }
    const pm = pane2(3);   // 權限頁籤：側欄權限頁那張表只留這條功能的列，底下規則表
    if (!/<table class="dtbl perm pmx">/.test(pm) || !/<th>名稱<\/th>/.test(pm) || /<th>頁面<\/th>/.test(pm) || !/<th class="c">業務<\/th>/.test(pm) || !/<td class="key">新增報價單<\/td>/.test(pm) || /<td class="key">「/.test(pm) || /查看(列表|詳細)/.test(pm) || /<th class="c">管理員<\/th>/.test(pm) ) fail('權限頁籤：第一欄能做什麼，名字沒有查看的增刪改不列看，一個角色一欄打勾，管理員沒按鈕可按不列'); else ok();
    if (!/業務只看得到、改得到自己開的報價單；老闆看得到全部/.test(pm) || /<td class="key">規則<\/td>/.test(pm)) fail('權限頁籤：掛在這條功能的權限規則在底下另一張表'); else ok();
    const lose = ((h.match(/<template id="dlg-feature_quote_lose"[\s\S]*?<\/template>/) || [''])[0]);   // 沒成交的案例驗 rule_quote_followup（掛在送出）：要列、第一欄寫掛在哪條
    if (!/<th>掛在<\/th>/.test(lose) || !/<td class="key"><a class="lnk" href="#\/mod\/feature_quote_send">功能 3〈報價單：送出〉<\/a><\/td>[\s\S]{0,200}data-code="rule_quote_followup"|data-code="rule_quote_followup"[^>]*><td class="key"><a class="lnk" href="#\/mod\/feature_quote_send">功能 3〈報價單：送出〉/.test(lose)) fail('案例驗到、掛在別條功能的規則要列出來，第一欄寫掛在哪條功能'); else ok();
    if (!/<td class="key"><a class="lnk" href="#\/data\/quote">報價單<\/a><\/td><td class="c-stc">[\s\S]*?<\/td><td><\/td>/.test(pane2(0))) fail('資料頁籤：資料那一列不寫內容'); else ok();
    const sendTpl = ((h.match(/<template id="dlg-feature_quote_send"[\s\S]*?<\/template>/) || [''])[0]), sendPerm = (sendTpl.split('data-fpane="3"')[1] || '').split('data-fpane=')[0];
    if (/能用</.test(sendPerm) || /只看得到、改得到自己開的報價單/.test(sendPerm)) fail('權限頁籤只列這條功能的頁、按鈕和掛在它身上的規則，不列誰能用資料、別條功能的規則'); else ok(); }
  if (/頁沒標 mark|種資料沒標 mark/.test(r.out)) fail(`頁都標了 mark 就不該提醒：${(r.out.match(/提醒：[^\n]*沒標 mark[^\n]*/) || [''])[0].slice(0, 160)}`); else ok();
  reset(dir); const r1 = run(dir); if (!/提醒：\d+ 頁沒標 mark（[^）]*〈報價單列表〉/.test(r1.out)) fail(`頁沒標 mark 要提醒、點名：${r1.out.split('\n').filter(l => l.includes('mark')).join(' / ').slice(0, 200)}`); else ok();
  reset(dir); jedit(dir, J => { J.pages.forEach(p => { if (!p.mark) p.mark = 'src'; }); delete J.data.find(d => d.id === 'quote_item').mark; }); const r2 = run(dir);   // 從屬的資料沒有功能做它，漏標就印成人講的
  if (!/種資料沒標 mark、也不是哪條功能做的那一種（〈報價單品項〉/.test(r2.out)) fail(`不是功能做的資料沒標 mark 要提醒：${r2.out.split('\n').filter(l => l.includes('mark')).join(' / ').slice(0, 200)}`); else ok();
  // 增查改刪＋查詢（2026-10-24 使用者定）：沒照做的要提醒；照做了，增刪改那條列查看詳細、查詢列查看列表和看得到哪幾筆
  { reset(dir); const r0 = run(dir);
    if (!/提醒：\d+ 個列表頁沒有「查詢」功能用到它（〈報價單列表〉/.test(r0.out) || !/提醒：\d+ 條增刪改的名字沒有「查看」（功能 1〈報價單：新增、修改、刪除〉/.test(r0.out)) fail(`沒有查詢、增刪改名字沒查看要提醒：${r0.out.split('\n').filter(l => /查詢|查看/.test(l)).join(' / ').slice(0, 240)}`); else ok();
    reset(dir); jedit(dir, J => { J.pages.forEach(p => { if (!p.mark) p.mark = 'src'; }); J.features.find(f => f.id === 'feature_quote').name = '新增、查看、修改、刪除';
      J.features.splice(J.features.findIndex(f => f.id === 'feature_quote') + 1, 0, { id: 'feature_quote_query', name: '查詢', role: 'sales', text: '業務在報價單列表找報價單，只看得到自己開的', pages: ['quote_list'], data: 'quote', mark: 'ai', reason: '測試' }); });
    const r1 = run(dir), h1 = fs.readFileSync(path.join(dir, 'intents', '系統架構.html'), 'utf8'), permOf = id => { const m = (h1.match(new RegExp(`<template id="dlg-${id}"[\\s\\S]*?<\\/template>`)) || [''])[0], i = [...m.matchAll(/data-ftab="(\d+)"[^>]*>([^<]+)/g)].find(x => x[2] === '權限'); return i ? (m.split(`data-fpane="${i[1]}"`)[1] || '').split('data-fpane=')[0] : ''; };
    const crud = permOf('feature_quote'), q = permOf('feature_quote_query');
    if (!/<td class="key">查看詳細<\/td>/.test(crud) || /查看列表/.test(crud) || !/<td class="key">查看列表<\/td>/.test(q) || !/只看自己開的單/.test(q) || /<td class="key">「/.test(q) || /〈報價單列表〉/.test((r1.out.match(/提醒：\d+ 個列表頁沒有「查詢」[^\n]*/) || [''])[0])) fail(`增刪改那條列查看詳細、查詢列查看列表和看得到哪幾筆（exit ${r1.rc}）`); else ok(); }
  // 權限頁（2026-10-25 使用者）：狀態自己一欄、表頭分開；一種資料的權限規則條列，一條一列短名、點了開對話框
  { reset(dir); run(dir); const h = fs.readFileSync(path.join(dir, 'intents', '系統架構.html'), 'utf8'), J = JSON.parse(fs.readFileSync(path.join(dir, 'intents', '系統架構.json'), 'utf8'));
    const view = (h.match(/<section class="view fill" data-view="perm"[\s\S]*?<\/section>/) || [''])[0], rules = J.principles.filter(p => p.about === 'roles' && p.data), rows = [...view.matchAll(/<tr class="prule">([\s\S]*?)<\/tr>/g)].map(m => m[1]);
    const bad = [/<thead><tr>[\s\S]*?<th class="c-stc">狀態<\/th><th>能做什麼<\/th>/.test(view) || '表頭要有狀態一欄、放在 thead', rows.length === rules.length || `規則 ${rules.length} 條、條列了 ${rows.length} 列`,
      rules.every(p => rows.some(r => r.includes(`href="#/infer/${p.id}">${p.name || p.text}</a>`) && /class="qst st-/.test(r))) || '每條規則一列：狀態加短名、連到它的對話框', !/<td class="key gc[^"]*"[^>]*>[^<]*<div/.test(view) || '資料格不放規則全文', !/<td class="nowrap">「/.test(view) || '能做什麼不加引號',
      /<div class="card qcard lcard"><div class="qtool"><div class="srch"><input type="search" class="lsearch"/.test(view) || '權限頁要跟功能頁同一張卡：上面搜尋', !/<div class="scope">/.test(view) || '勾底下不放長句',
      (/<a class="lnk" href="#\/perm\/scope-quote_list">部分<\/a>/.test(view) && /<template id="dlg-scope-quote_list"/.test(h)) || '只看得到某些筆寫「部分」、點了開那一頁看得到哪幾筆'].filter(x => x !== true);
    if (bad.length) fail(`權限頁：${bad.join('；')}`); else ok(); }
  // 列表頁跟功能頁一致（2026-10-25 使用者）：資料、詞彙、頁面、權限、模組都是一張大卡，上面搜尋，表在卡裡
  { reset(dir); run(dir); const h = fs.readFileSync(path.join(dir, 'intents', '系統架構.html'), 'utf8'), v = id => (h.match(new RegExp(`<section class="view fill" data-view="${id}"[\\s\\S]*?</section>`)) || [''])[0];
    const miss = [['data', 2], ['page', 1], ['perm', 1], ['module', 1]].filter(([id, n]) => (v(id).match(/<div class="card qcard lcard"[^>]*><div class="qtool"><div class="srch">/g) || []).length !== n || /<div class="card tbl"/.test(v(id))).map(([id]) => id);
    if (miss.length) fail(`這幾頁的表沒有用跟功能頁一樣的卡：${miss.join('、')}`); else ok(); }
  // 模組頁的心智圖（2026-10-25 使用者：像 Obsidian 的心智圖）：預設頁籤；每條功能出現一次、帶程式名（點了開功能對話框）；資料節點帶狀態鏈
  { reset(dir); run(dir); const h = fs.readFileSync(path.join(dir, 'intents', '系統架構.html'), 'utf8'), J = JSON.parse(fs.readFileSync(path.join(dir, 'intents', '系統架構.json'), 'utf8'));
    let mm = null; try { mm = JSON.parse((h.match(/<script type="application\/json" id="mmdata">([\s\S]*?)<\/script>/) || [])[1]); } catch (e) {}
    const flat = n => [n, ...(n.c || []).flatMap(flat)], nodes = mm ? flat(mm) : [], fns = nodes.filter(n => n.id).map(n => n.id), quote = nodes.find(n => n.t === '報價單');
    const bad = [!!mm || '網頁裡沒有心智圖的資料', /class="tab on" data-mtab="tree">心智圖<\/button>/.test(h) || '心智圖要是模組頁第一個、預設的頁籤', fns.length === J.features.length && new Set(fns).size === fns.length || `功能 ${J.features.length} 條，圖上 ${fns.length} 條（不重複 ${new Set(fns).size}）`,
      !!(quote && / → /.test(quote.tip) && !quote.o) || '報價單要是主要資料的節點、帶狀態鏈'].filter(x => x !== true);
    if (bad.length) fail(`心智圖：${bad.join('；')}`); else ok(); }
  // 配號（2026-10-25 使用者：要配號）：功能、資料、頁、模組、詞各自一組，配了就不變；換順序不變；拿掉號碼的配下一號；重複的不出頁；刪掉的不回收
  { const rj = () => JSON.parse(fs.readFileSync(path.join(dir, 'intents', '系統架構.json'), 'utf8')), noOf = J => new Map(J.features.map(f => [f.id, f.no]));
    reset(dir); const r0 = run(dir), J0 = rj(), n0 = noOf(J0), N = J0.features.length, bad = [];
    if (!/配號：功能 \d+ 個/.test(r0.out) || [...n0.values()].sort((a, b) => a - b).join() !== Array.from({ length: N }, (_, k) => k + 1).join() || !J0.data.every(d => d.no) || !J0.pages.every(p => p.no) || !J0.term_no || !J0.no_used) bad.push('第一次出頁要替功能、資料、頁、詞配號、寫回 json');
    jedit(dir, J => { J.features.reverse(); }); run(dir); if ([...noOf(rj())].some(([id, no]) => n0.get(id) !== no)) bad.push('換了順序號碼就變了');
    const first = J0.features.find(f => f.no === 1).id; jedit(dir, J => { delete J.features.find(f => f.id === first).no; }); run(dir); const J2 = rj();
    if (noOf(J2).get(first) !== N + 1 || J2.no_used.features !== N + 1) bad.push(`拿掉號碼的要配下一號 ${N + 1}，拿到 ${noOf(J2).get(first)}`);
    const t0 = J2.no_used.terms; jedit(dir, J => { J.terms = [...(J.terms || []), { text: '配號測試甲', means: '測試' }]; }); run(dir); const J3 = rj();
    jedit(dir, J => { J.terms = J.terms.filter(t => t.text !== '配號測試甲').concat({ text: '配號測試乙', means: '測試' }); }); run(dir); const J4 = rj();
    if (J3.term_no['詞:配號測試甲'] !== t0 + 1 || J4.term_no['詞:配號測試乙'] !== t0 + 2) bad.push('詞的號碼要接著配、刪掉的不回收');
    // 角色、資料改名號碼不變（2026-10-26 稽核：原本用字當 key，「業務」改「業務員」就換號）
    const rNo = J4.term_no['角色:sales']; jedit(dir, J => { J.roles.find(r => r.id === 'sales').name = '業務員'; }); run(dir); const J5 = rj();
    if (rNo == null || J5.term_no['角色:sales'] !== rNo || J5.no_used.terms !== J4.no_used.terms) bad.push(`角色改名要保留號碼（原本 ${rNo}，改名後 ${J5.term_no['角色:sales']}）`);
    jedit(dir, J => { J.features[1].no = J.features[0].no; }); const r5 = run(dir); if (r5.rc === 0 || !/功能編號重複/.test(r5.out)) bad.push('號碼重複要擋');
    if (bad.length) fail(`配號：${bad.join('；')}`); else ok(); reset(dir); }

  // 打開：這一頁在哪（2026-10-25 使用者：不要一步一步的操作）。一個檔好幾個網址的寫列表網址點一筆進去；對話框寫在哪一層裡
  { const cellOf = (h, id) => { const m = h.match(new RegExp(`<tr id="page-${id}">([\\s\\S]*?)</tr>`)), tds = m ? [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(x => x[1].replace(/<[^>]+>/g, '')) : []; return tds[tds.length - 2] || ''; };
    reset(dir); run(dir); const h = fs.readFileSync(path.join(dir, 'intents', '系統架構.html'), 'utf8');
    const bad = [cellOf(h, 'quote_list') === '/quotes' || `報價單列表是「${cellOf(h, 'quote_list')}」`, cellOf(h, 'quote_detail') === '/quotes→點一筆進去' || `報價單詳細是「${cellOf(h, 'quote_detail')}」`,
      cellOf(h, 'customer_detail') === '在〈客戶列表〉裡' || `客戶對話框是「${cellOf(h, 'customer_detail')}」`, cellOf(h, 'customer_picker') === '在〈報價單詳細〉裡' || `選客戶對話框是「${cellOf(h, 'customer_picker')}」`].filter(x => x !== true);
    if (bad.length) fail(`打開：${bad.join('；')}`); else ok(); }
  reset(dir); };
// scope 太長、帶括號要提醒（2026-10-24）
const scopeCheck = dir => { reset(dir); jedit(dir, J => { J.pages.find(p => p.id === 'quote_list').scope.sales = '自己的（業務是自己）'; }); const r = run(dir);
  if (!/提醒：1 個頁的 scope 太長或帶括號（〈報價單列表〉業務「自己的（業務是自己）」/.test(r.out)) fail(`scope 帶括號要提醒：${r.out.split('\n').filter(l => l.includes('scope')).join(' / ').slice(0, 200)}`); else ok(); reset(dir); };
// ── 四、分了模組（2026-10-23）：course/final 分成兩塊再 --split。拆了再合跟沒拆一樣、放錯檔擋、模組卡缺東西擋、搬模組不讓已驗收的變回待驗收 ──
const MODS_FIX = J => {   // 每個專案預設兩塊：這套系統的業務、lean-stack 帶的員工（照 骨架.json 的 mod_staff）
  const SK = JSON.parse(fs.readFileSync(path.join(SKILL, '骨架.json'), 'utf8'));
  J.modules = [
    { id: 'mod_quote', name: '報價', kind: 'core', purpose: '業務開報價單、追跟進、記成交或沒成交', mark: 'ai', reason: '報價單、客戶、商品的業務邏輯都是業務在講' },
    ...SK.modules];
  const at = { quote: 'mod_quote', customer: 'mod_quote', product: 'mod_quote', employee: 'mod_staff' };
  J.data.forEach(d => { if (at[d.id]) d.module = at[d.id]; }); delete J.system.out;   // 先不做只在意圖.md
  const emp = J.data.find(d => d.id === 'employee'), ske = SK.data.find(d => d.id === 'employee'); emp.mark = ske.mark; emp.decided = ske.decided; };   // 從骨架起的專案，員工帶著「骨架帶的」
const archFile = (dir, mod) => path.join(dir, 'intents', mod ? path.join('系統架構', `${mod}.json`) : '系統架構.json');
const aedit = (dir, mod, fn) => { const f = archFile(dir, mod), J = JSON.parse(fs.readFileSync(f, 'utf8')); fn(J); fs.writeFileSync(f, JSON.stringify(J, null, 2)); };
// 搬一種資料到別塊：合回一個檔、改 module、再拆一次（AI 照產生器的訊息一項一項搬，結果跟這個一樣）
const remod = (dir, did, to) => { const ad = path.join(dir, 'intents', '系統架構'), J = JSON.parse(fs.readFileSync(archFile(dir), 'utf8'));
  fs.readdirSync(ad).forEach(f => { const P = JSON.parse(fs.readFileSync(path.join(ad, f), 'utf8')); Object.entries(P).forEach(([k, xs]) => { J[k] = [...(J[k] || []), ...xs]; }); });
  J.data.find(d => d.id === did).module = to; fs.rmSync(ad, { recursive: true, force: true }); fs.writeFileSync(archFile(dir), JSON.stringify(J, null, 2)); run(dir, '--split'); };
const strip = t => t.replace(/^⚠ [^\n]*\n(  [^\n]*\n)*\n/, '');
const MOD_CASES = [
  ['功能放在別塊的檔，不出頁', d => { let f; aedit(d, 'mod_quote', J => { f = J.features.find(x => x.id === 'feature_quote'); J.features = J.features.filter(x => x !== f); }); aedit(d, 'mod_staff', J => { J.features = [...(J.features || []), f]; }); }, [], 1, '應該在 系統架構/mod_quote.json'],
  ['同一項寫在兩個檔，不出頁', d => { let c; aedit(d, 'mod_quote', J => { c = J.data.find(x => x.id === 'customer'); }); aedit(d, 'mod_staff', J => { J.data.push(c); }); }, [], 1, '一項只住一個檔'],
  ['模組檔對不到 modules，不出頁', d => fs.writeFileSync(archFile(d, 'mod_x'), '{}'), [], 1, '對不到 modules'],
  ['模組沒寫 purpose，不出頁', d => aedit(d, null, J => { delete J.modules[1].purpose; }), [], 1, '沒寫 purpose'],
  ['模組的 kind 寫錯，不出頁', d => aedit(d, null, J => { J.modules[1].kind = 'main'; }), [], 1, '的 kind 寫 main'],
  ['json 還寫著 system.out（不再使用），出頁時提醒拿掉', d => aedit(d, null, J => { J.system.out = []; }), [], 0, 'system.out 不再使用'],
  ['模組還寫著 owner（不再使用），出頁時提醒拿掉', d => aedit(d, null, J => { J.modules[0].owner = 'sales'; }), [], 0, 'owner 不再使用'],
  ['從屬的資料歸到別塊，不出頁', d => aedit(d, 'mod_quote', J => { J.data.find(x => x.id === 'quote_item').module = 'mod_staff'; }), [], 1, '從屬於 quote'],
  ['拆過了再拆，不准', null, ['--split'], 1, '已經拆過了'],
  ['資料多半是別塊的按鈕在改，出頁時提醒', d => { remod(d, 'customer', 'mod_staff'); aedit(d, 'mod_quote', J => { J.pages.find(p => p.id === 'quote_detail').actions.find(a => a.id === 'act_quote_save').makes = ['customer']; }); }, [], 0, '多半是別塊的按鈕在改：客戶（「報價」的按鈕改它 1 處、這一塊 0 處）'],
  ['按鈕改到別塊的資料（changes）也算別塊在改', d => { remod(d, 'customer', 'mod_staff'); aedit(d, 'mod_quote', J => { J.pages.find(p => p.id === 'quote_detail').actions.find(a => a.id === 'act_quote_save').changes = [{ data: 'customer', text: '重帶電話' }]; }); }, [], 0, '多半是別塊的按鈕在改：客戶（「報價」的按鈕改它 1 處、這一塊 0 處）'],
  ['按鈕的 changes 沒寫改了什麼，不出頁', d => aedit(d, 'mod_quote', J => { J.pages.find(p => p.id === 'quote_detail').actions.find(a => a.id === 'act_quote_save').changes = [{ data: 'customer' }]; }), [], 1, 'changes 每一筆要寫 { data, text }'],
  ['一塊裡的資料彼此沒有引用，出頁時提醒', d => remod(d, 'product', 'mod_staff'), [], 0, '跟同一塊的其他資料沒有引用：商品、員工'],
  ['員工跟這套系統的資料混在同一塊，出頁時提醒', d => remod(d, 'product', 'mod_staff'), [], 0, '混了 lean-stack 帶的員工'],
  ['還沒分模組的舊專案，出頁時提醒預設分兩塊', d => { const ad = path.join(d, 'intents', '系統架構'), J = JSON.parse(fs.readFileSync(archFile(d), 'utf8')); fs.readdirSync(ad).forEach(f => Object.entries(JSON.parse(fs.readFileSync(path.join(ad, f), 'utf8'))).forEach(([k, xs]) => { J[k] = [...(J[k] || []), ...xs]; })); delete J.modules; J.data.forEach(x => { delete x.module; }); fs.rmSync(ad, { recursive: true, force: true }); fs.writeFileSync(archFile(d), JSON.stringify(J, null, 2)); }, [], 0, '預設分兩塊'],
  ['AI 推論的模組沒有根據，--ask 會問', null, ['--ask'], 0, '分出「報價」一塊（核心）'],
];
const modChecks = dir => {
  // 沒拆：出頁擋，只讀的照印；記下來跟拆完比
  const VIEWS = [['--map'], ['--ask'], ['--cases'], ['--perms'], ['--feature', '1'], ['--feature', '4']];
  { const r = run(dir); if (r.rc !== 1 || !r.out.includes('--split')) fail(`分了模組沒拆，出頁要擋、叫人跑 --split（exit ${r.rc}：${r.out.slice(0, 160)}）`); else ok(); }
  const before = VIEWS.map(a => strip(run(dir, ...a).out));
  { const r = run(dir, '--split'); if (r.rc !== 0 || !fs.existsSync(archFile(dir, 'mod_quote')) || !fs.existsSync(archFile(dir, 'mod_staff'))) fail(`--split 沒拆成兩個模組檔（exit ${r.rc}：${r.out.slice(0, 200)}）`); else ok(); }
  gitQuiet(dir, 'add', '-A'); gitQuiet(dir, 'commit', '-qm', 'split');
  VIEWS.forEach((a, i) => { const now = run(dir, ...a).out; if (now !== before[i]) { const x = before[i].split('\n'), y = now.split('\n'), k = x.findIndex((l, j) => l !== y[j]); fail(`拆了再合要跟沒拆一樣：${a.join(' ')} 第 ${k + 1} 行\n    沒拆：${(x[k] || '').slice(0, 160)}\n    拆了：${(y[k] || '').slice(0, 160)}`); } else ok(); });
  snapshot('modular', dir);
  // 模組也配號（2026-10-25）：入口檔的 modules 每塊一個 no，模組表最左一欄是它
  { reset(dir); run(dir); const J = JSON.parse(fs.readFileSync(path.join(dir, 'intents', '系統架構.json'), 'utf8')), h = fs.readFileSync(path.join(dir, 'intents', '系統架構.html'), 'utf8');
    if (!(J.modules || []).length || !J.modules.every(m => Number.isInteger(m.no)) || !/<tr><td class="c-no">1<\/td><td class="key nowrap">/.test(h)) fail('模組要配號、模組表最左一欄是編號'); else ok(); }
  for (const [title, mutate, args, rc, must] of MOD_CASES) { reset(dir); if (mutate) mutate(dir); const r = run(dir, ...args);
    if (r.rc !== rc || (must && !r.out.includes(must))) fail(`分了模組：${title}（要 exit ${rc}、出現「${must}」；實際 exit ${r.rc}：${r.out.split('\n').slice(0, 4).join(' / ').slice(0, 260)}）`); else ok(); }
  // 網頁：側欄有「模組」那一頁、整體圖在那一頁；資料頁的「關係」一塊一個頁籤，沒有整體
  { reset(dir); const r = run(dir), h = fs.existsSync(path.join(dir, 'intents', '系統架構.html')) ? fs.readFileSync(path.join(dir, 'intents', '系統架構.html'), 'utf8') : '';
    const mv = (h.split('data-view="module"')[1] || '').split('<section')[0], dv = (h.split('data-view="data"')[1] || '').split('<section')[0];
    if (r.rc !== 0 || !h.includes('data-nav="module"') || !mv.includes('data-mp="all"') || !mv.includes('<th>為什麼存在</th>') || mv.includes('<th>負責</th>') || !mv.includes('data-mtab="rel"') || !mv.includes('data-pane="list"') || !h.includes('<template id="dlg-mod_quote"') || !h.includes('<template id="dlg-mod_staff"') || dv.includes('data-mp="all"') || !dv.includes('data-mc="mod_quote"') || !dv.includes('data-mc="mod_staff"')) fail(`網頁：模組頁兩個頁籤（模組表、關係圖）、每塊一張模組卡，資料頁的關係一塊一個頁籤、沒有整體（exit ${r.rc}）`); else ok(); }
  // 網頁的表（2026-10-23 使用者定）：不用分段列、不用模組頁籤，模組是一欄；先不做不上網頁、件數在地圖；不放 AI 用的分類名
  { reset(dir); fedit(dir, 'intents/意圖.md', t => t.replace(/(### 先不做\n+)/, '$1- 客戶自己上網查報價：第一版先給業務用\n')); const r = run(dir), h = fs.existsSync(path.join(dir, 'intents', '系統架構.html')) ? fs.readFileSync(path.join(dir, 'intents', '系統架構.html'), 'utf8') : '';
    const view = v => (h.split(`data-view="${v}"`)[1] || '').split('<section')[0], dec = view('mod'), inf = view('infer'), body = h.split('<body')[1] || '';
    const bad = [/<tr class="(mh|qmod|qdat)/.test(body) && '有分段列', /data-om=/.test(body) && '有模組頁籤', /先不做/.test(dec) && '先不做在決策頁', /先不做/.test(inf) && '先不做在功能頁', !/先不做 1 件/.test(run(dir, '--map').out) && '地圖沒寫先不做幾件', !/<th>模組<\/th>/.test(inf) && '功能頁沒有模組欄', !/<th>模組<\/th>/.test(dec) && '決策頁沒有模組欄', /被選來用的|過程中產生的/.test(body.split('<template')[0]) && '網頁上有 AI 用的分類名', /class="(pgnote|onote|relleg|ilead)"|上線前重走|上線前重看|不另外算/.test(body) && '網頁上有說明小字', /<small|class="dim2"|class="tgrp"|<span class="pgs"|class="f(grp|sub)"/.test(body.replace(/<span class="dim2 arr">/g, '')) && '網頁上有小字附註'].filter(Boolean);
    if (r.rc !== 0 || bad.length) fail(`網頁的表：${bad.join('、') || `exit ${r.rc}`}`); else ok(); }
  // 功能展開成資料、頁面、動作、權限（2026-10-23 使用者定）：對話框四個頁籤照這個順序；頁面只講在哪裡做，誰看得到、誰能按在權限；--feature 同一個順序
  { reset(dir); const r = run(dir), h = fs.existsSync(path.join(dir, 'intents', '系統架構.html')) ? fs.readFileSync(path.join(dir, 'intents', '系統架構.html'), 'utf8') : '';
    const dlg = (h.split('<template id="dlg-feature_quote"')[1] || '').split('</template>')[0], tabs = [...dlg.matchAll(/data-tabkey="(\w+)"/g)].map(m => m[1]).join(','), pane = i => (dlg.split(`data-fpane="${i}"`)[1] || '').split('data-fpane=')[0];
    const f1 = run(dir, '--feature', '1').out, at = k => f1.indexOf(k);
    const bad = [tabs.startsWith('data,pages,act,perm') || `頁籤是 ${tabs}`, !/看得到|能按/.test(pane(1)) || '頁面頁籤寫了誰看得到、誰能按', /「刪除」/.test(pane(2)) || '動作頁籤沒有單純的刪除鈕', /✓/.test(pane(3)) || '權限頁籤沒有按鈕', (at('## 資料') < at('## 頁') && at('## 頁') < at('## 動作') && at('## 動作') < at('## 權限')) || '--feature 的段落順序不對'].filter(x => x !== true);
    if (r.rc !== 0 || bad.length) fail(`功能展開成資料、頁面、動作、權限：${bad.join('、') || `exit ${r.rc}`}`); else ok(); }
  // 每條功能是頁上的一顆按鈕：一顆都沒有的提醒、對話框照樣有動作頁籤寫還沒有；只是看的（查看）不算
  { reset(dir); aedit(dir, 'mod_quote', J => J.pages.forEach(p => { p.actions = (p.actions || []).filter(a => a.feature !== 'feature_quote_export'); })); const r = run(dir), h = fs.existsSync(path.join(dir, 'intents', '系統架構.html')) ? fs.readFileSync(path.join(dir, 'intents', '系統架構.html'), 'utf8') : '';
    const dlg = (h.split('<template id="dlg-feature_quote_export"')[1] || '').split('</template>')[0];
    if (!/提醒：1 條功能還沒有動作.*匯出 PDF/.test(r.out) || !dlg.includes('data-tabkey="act"') || !dlg.includes('還沒有動作') || !run(dir, '--feature', 'feature_quote_export').out.includes('（還沒有：每條功能是頁上的一顆按鈕')) fail(`沒有按鈕的功能要提醒、對話框寫還沒有動作（exit ${r.rc}：${r.out.split('\n').filter(l => l.includes('動作')).join(' / ').slice(0, 260)}）`); else ok(); }
  // 帳戶型也是主要資料（2026-10-23 使用者定：錢包沒道理不是主要資料）：動作記一筆明細、明細引用它、它有欄位是明細的加總；算法只是提到明細、不是加總的不算
  { const acct = calc => J => { J.data.push({ id: 'ledger', name: '往來明細', module: 'mod_quote', refs: [{ to: 'customer', text: '一筆往來記在一家客戶' }], fields: [{ text: '金額', id: 'amount', type: '金額' }], mark: 'ai', reason: '測試' });
      const c = J.data.find(d => d.id === 'customer'); c.fields.push({ text: '餘額', id: 'balance', type: '金額', calc, mark: 'ai', reason: '測試' });
      J.pages.find(p => p.id === 'customer_detail').actions.push({ label: '記往來', id: 'act_customer_ledger', feature: 'feature_customer', makes: ['ledger'], mark: 'ai', reason: '測試' }); };
    reset(dir); aedit(dir, 'mod_quote', acct('這家客戶全部往來明細的金額加總')); const m1 = run(dir, '--map').out;
    reset(dir); aedit(dir, 'mod_quote', acct('最後一筆往來明細的日期')); const m2 = run(dir, '--map').out;
    if (!m1.includes('客戶 customer（主要資料）') || m2.includes('客戶 customer（主要資料）')) fail(`帳戶型要算主要資料、不是加總的不算（加總：${(m1.match(/客戶 customer（[^）]*）/) || [''])[0]}；不是加總：${(m2.match(/客戶 customer（[^）]*）/) || [''])[0]}）`); else ok(); }
  // 沒有狀態就沒有生命週期（2026-10-25 使用者）：帳戶型寫了 life 不出頁、不寫照出；有狀態的主要資料照樣要寫
  { const acct = life => J => { J.data.push({ id: 'ledger', name: '往來明細', module: 'mod_quote', refs: [{ to: 'customer', text: '一筆往來記在一家客戶' }], fields: [{ text: '金額', id: 'amount', type: '金額' }], mark: 'ai', reason: '測試' });
      const c = J.data.find(d => d.id === 'customer'); if (life) c.life = life; else delete c.life; c.fields.push({ text: '餘額', id: 'balance', type: '金額', calc: '這家客戶全部往來明細的金額加總', mark: 'ai', reason: '測試' });
      J.pages.find(p => p.id === 'customer_detail').actions.push({ label: '記往來', id: 'act_customer_ledger', feature: 'feature_customer', makes: ['ledger'], mark: 'ai', reason: '測試' }); };
    reset(dir); aedit(dir, 'mod_quote', acct('業務建客戶就有；有往來明細的客戶刪不掉。')); const r1 = run(dir);
    reset(dir); aedit(dir, 'mod_quote', acct('')); const r2 = run(dir);
    reset(dir); aedit(dir, 'mod_quote', J => { delete J.data.find(d => d.id === 'quote').life; }); const r3 = run(dir);
    const said = r => r.out.includes('資料 customer 沒有狀態，就沒有生命週期');
    if (!said(r1) || said(r2) || /customer.*要寫 life/.test(r2.out) || !r3.out.includes('資料 quote 是有狀態的主要資料，要寫 life')) fail(`沒有狀態就沒有生命週期（寫了：${said(r1) ? '擋了' : '沒擋'}；沒寫：${said(r2) || /customer.*要寫 life/.test(r2.out) ? '被擋了' : '照出'}；有狀態的沒寫：${r3.out.includes('要寫 life') ? '擋了' : '沒擋'}）`); else ok(); }
  // 點的東西都在原地開對話框（2026-10-25 使用者）：側欄、關係圖上切模組的那排以外，每個 #/ 連結都要對到一個對話框；分頁上有小圖
  { reset(dir); run(dir); const h = fs.readFileSync(path.join(dir, 'intents', '系統架構.html'), 'utf8'), tpl = new Set([...h.matchAll(/<template id="dlg-([^"]+)"/g)].map(m => m[1]));
    const body = h.replace(/<aside>[\s\S]*?<\/aside>/, ''), bad = [...new Set([...body.matchAll(/<a ([^>]*href="#\/([^"]*)"[^>]*)>/g)].filter(m => !m[1].includes('data-mc=')).map(m => m[2]).filter(x => { const p = x.split('/'), k = ['all', 'wait', 'ask', 'ai', 'ok'].includes(p[1]) ? 2 : 1; return !tpl.has(String(p[k] || '').replace(/^(feature|rule|page|d-row)-/, '')); }))];
    if (bad.length || !/<link rel="icon" href="data:image\//.test(h)) fail(`點了會換頁的連結：${bad.slice(0, 5).join('、') || '沒有'}；分頁小圖：${/<link rel="icon"/.test(h) ? '有' : '沒有'}`); else ok(); }
  // 一切在功能裡點開看（2026-10-25 使用者）：沒有頁面、模組的對話框；資料的對話框只有欄位；功能頁的資料欄不能點
  { const h = fs.readFileSync(path.join(dir, 'intents', '系統架構.html'), 'utf8'), tplOf = id => (h.match(new RegExp(`<template id="dlg-${id}"[\\s\\S]*?</template>`)) || [''])[0];
    const qrow = (h.match(/<tr class="qi[^"]*"[^>]*data-code="feature_quote"[\s\S]*?<\/tr>/) || [''])[0], secs = [...tplOf('quote').matchAll(/<h3[^>]*>([^<]+)/g)].map(m => m[1]);
    const bad = [/data-head="頁面：/.test(h) && '還有頁面的對話框', /data-head="模組：/.test(h) && '還有模組卡', secs.join() !== '欄位' && `資料對話框的段落是 ${secs.join('、')}`, /href="#\/data\//.test(qrow) && '功能頁的資料欄還能點'].filter(Boolean);
    if (bad.length) fail(`一切在功能裡點開看：${bad.join('、')}`); else ok(); }
  // 切功能的檢查（2026-10-23 使用者定：一個角色、一次做完、一個結果）：沒弄壞一條都不出；每一種故意弄壞一次，一定要提醒
  { const CUTS = /^提醒：(不是同一個角色|一條功能塞了|一條一個動詞|同名的功能|這幾條多半是|同一個轉換|功能沒掛在|建立就是新增|狀態用下拉|背景機制|「查看」帶了|不存資料的按鈕|試算有自己的算法)/m;
    reset(dir); const r0 = run(dir); if (r0.rc !== 0 || CUTS.test(r0.out)) fail(`沒弄壞的專案不該有切功能的提醒：${(r0.out.match(CUTS) || [''])[0]}`); else ok();
    const F = (J, id) => J.features.find(f => f.id === id), A = (J, id) => J.pages.flatMap(p => p.actions || []).find(a => a.id === id);
    const cases = [
      ['兩個動作塞一條', J => { A(J, 'act_quote_send').feature = 'feature_quote_accept'; }, '一條功能塞了幾個動作', '〈報價單：成交〉'],
      ['名字串兩個動作', J => { F(J, 'feature_quote_export').name = '匯出 PDF、寄信'; }, '一條功能塞了幾個動作', '名字串了「匯出 PDF」「寄信」'],
      ['同名', J => { F(J, 'feature_quote_lose').name = '成交'; }, '同名的功能', '都叫〈報價單：成交〉'],
      ['一模一樣', J => { J.features.push({ id: 'feature_product_a', name: '甲', role: 'sales', text: '測試甲', pages: ['product_list'], data: 'product', mark: 'ai', reason: '測試' }, { id: 'feature_product_b', name: '乙', role: 'sales', text: '測試乙', pages: ['product_list'], data: 'product', mark: 'ai', reason: '測試' }); }, '這幾條多半是', '〈商品：甲〉'],
      ['掛錯資料', J => { J.features.push({ id: 'feature_customer_accept', name: '成交', role: 'sales', text: '測試成交', pages: ['quote_detail'], data: 'customer', mark: 'ai', reason: '測試' }); ['act_quote_accept', 'act_quote_accept_undo'].forEach(id => { A(J, id).feature = 'feature_customer_accept'; }); }, '功能沒掛在', '轉的是報價單，不是客戶'],
      ['查看帶按鈕', J => { J.features.push({ id: 'feature_customer_view', name: '查看', role: 'sales', text: '測試查看', pages: ['customer_list'], data: 'customer', mark: 'ai', reason: '測試' }); J.pages.find(p => p.id === 'customer_list').actions.find(a => a.label === '刪除').feature = 'feature_customer_view'; }, '「查看」帶了', '「刪除」'],
      ['試算掛在增刪改', J => { J.pages.find(p => p.id === 'quote_detail').actions.push({ label: '試算折扣', feature: 'feature_quote' }); }, '試算有自己的算法', '「試算折扣」掛在功能 1'],
      ['預覽', J => { J.pages.find(p => p.id === 'quote_detail').actions.push({ label: '預覽 PDF', feature: 'feature_quote_export' }); }, '不存資料的按鈕', '「預覽 PDF」'],
      ['別的角色在按', J => { F(J, 'feature_quote_accept').role = 'admin'; }, '不是同一個角色', '「成交」是業務、老闆在按'],
      ['增刪改的新增、刪除鈕給別的角色按是權限，不提醒', J => { F(J, 'feature_product').role = 'sales'; }, '', ''],
      ['名字串了撤銷', J => { F(J, 'feature_quote_accept').name = '成交、撤銷成交'; }, '一條一個動詞', '名字串了「成交」「撤銷成交」'],
      ['增刪改帶動作', J => { J.data.push({ id: 'ledger', name: '往來明細', module: 'mod_quote', refs: [{ to: 'customer', text: '一筆往來記在一家客戶' }], fields: [{ text: '金額', id: 'amount', type: '金額' }], mark: 'ai', reason: '測試' }); J.pages.find(p => p.id === 'customer_detail').actions.push({ label: '記往來', id: 'act_customer_ledger', feature: 'feature_customer', makes: ['ledger'], mark: 'ai', reason: '測試' }); J.cases.push({ id: 'case_customer_ledger', feature: 'feature_customer', title: '測試', rev: 1, page: 'customer_detail', given: '測試', steps: [{ do: '按', see: '有', verifies: ['act_customer_ledger'] }] }); }, '一條功能塞了幾個動作', '增刪改帶了動作的按鈕「記往來」'],
      ['同一個轉換兩條', J => { J.features.push({ id: 'feature_quote_send_batch', name: '批次送出', role: 'sales', text: '測試批次送出', pages: ['quote_list'], data: 'quote', mark: 'ai', reason: '測試' }); J.pages.find(p => p.id === 'quote_list').actions.push({ label: '送出整批', id: 'act_quote_send_batch', feature: 'feature_quote_send_batch', roles: ['sales', 'boss'], turns: [{ from: 'draft', to: 'sent' }] }); J.cases.push({ id: 'case_quote_send_batch', feature: 'feature_quote_send_batch', title: '測試', rev: 1, page: 'quote_list', given: '測試', steps: [{ do: '按', see: '有', verifies: ['act_quote_send_batch'] }] }); }, '同一個轉換', '都把報價單從草稿轉到已送出'],
      ['建立就是新增', J => { J.features.push({ id: 'feature_quote_create', name: '建立', role: 'sales', text: '測試建立', pages: ['quote_detail'], data: 'quote', mark: 'ai', reason: '測試' }); }, '建立就是新增', '併進功能 1〈報價單：新增、修改、刪除〉'],
      ['狀態用下拉改', J => { J.data.push({ id: 'ticket', name: '工單', module: 'mod_quote', auto: [{ label: '新進', to: 'new', when: '官網送進來' }], fields: [{ text: '狀態', id: 'status', type: '選項', state: true, options: [{ text: '新進', id: 'new' }, { text: '處理中', id: 'doing', by: '在對話框選處理中' }, { text: '結案', id: 'closed', by: '在對話框選結案' }] }], mark: 'ai', reason: '測試' }); J.pages.push({ id: 'ticket_list', kind: 'list', name: '工單列表', data: 'ticket', actions: [{ label: '儲存', id: 'act_ticket_save', feature: 'feature_ticket', turns: [{ to: 'new' }] }], mark: 'ai', reason: '測試' }); J.features.push({ id: 'feature_ticket', name: '處理', role: 'sales', text: '測試處理', pages: ['ticket_list'], data: 'ticket', mark: 'ai', reason: '測試' }); J.cases.push({ id: 'case_ticket', feature: 'feature_ticket', title: '測試', rev: 1, page: 'ticket_list', given: '測試', steps: [{ do: '按', see: '有', verifies: ['act_ticket_save'] }] }); }, '狀態用下拉', '〈工單〉的「處理中」「結案」'],
      ['背景任務當功能', J => { J.data.push({ id: 'batch_task', name: '批次任務', module: 'mod_quote', fields: [{ text: '名稱', id: 'name', type: '文字' }], mark: 'ai', reason: '測試' }); J.pages.push({ id: 'batch_task_list', kind: 'list', name: '批次任務列表', data: 'batch_task', actions: [{ label: '執行', feature: 'feature_batch_task_run' }], mark: 'ai', reason: '測試' }); J.features.push({ id: 'feature_batch_task_run', name: '執行', role: 'sales', text: '測試執行', pages: ['batch_task_list'], data: 'batch_task', mark: 'ai', reason: '測試' }); }, '背景機制不是功能', '〈批次任務：執行〉'],
    ];
    for (const [t, mut, head, must] of cases) { reset(dir); aedit(dir, 'mod_quote', mut); const r = run(dir), line = r.out.split('\n').find(l => l.includes(head)) || '';
      if (!head) { if (r.rc !== 0 || CUTS.test(r.out)) fail(`切功能的檢查：${t}（exit ${r.rc}：${(r.out.match(CUTS) || [''])[0]}）`); else ok(); continue; }
      if (!line.includes(must)) fail(`切功能的檢查：${t}要提醒「${head}…${must}」（exit ${r.rc}：${(line || r.out.split('\n').slice(0, 3).join(' / ')).slice(0, 240)}）`); else ok(); } }
  // 資料的哪一種（variant，2026-10-24 使用者：訂單裡門片跟其他品項要拆夠好）：種類不同的兩條同名增刪改不提醒、表上資料欄寫出種類；variant 對不到選項就擋
  { const two = v2 => J => { const d = J.data.find(x => x.id === 'product'); d.fields.push({ text: '種類', id: 'kind', type: '選項', options: [{ text: '甲種', id: 'a' }, { text: '乙種', id: 'b' }] });
      ['a', v2].forEach((v, i) => J.features.push({ id: `feature_product_${['x', 'y'][i]}`, name: '新增、查看、修改、刪除', variant: v, role: 'sales', text: `測試${v}`, pages: ['product_list'], data: 'product', mark: 'ai', reason: '測試' })); };
    reset(dir); aedit(dir, 'mod_quote', two('b')); const r = run(dir), h = fs.existsSync(path.join(dir, 'intents', '系統架構.html')) ? fs.readFileSync(path.join(dir, 'intents', '系統架構.html'), 'utf8') : '';
    reset(dir); aedit(dir, 'mod_quote', two('zzz')); const r2 = run(dir);
    const bad = [r.rc !== 0 && `exit ${r.rc}`, /同名的功能|這幾條多半是/.test(r.out) && '種類不同還提醒同名', !h.includes('・甲種') && '資料欄沒寫種類', !(r2.rc !== 0 && /variant 寫 zzz/.test(r2.out)) && 'variant 對不到沒擋'].filter(Boolean);
    if (bad.length) fail(`功能的 variant：${bad.join('、')}（${r.out.split('\n').filter(l => /同名|多半/.test(l)).join(' / ').slice(0, 200)}）`); else ok(); }
  // 作業規範（about: sop，2026-10-24）：人照著做、系統不管的，不要同名測試、功能對話框自己一個頁籤；about 寫別的字擋
  { reset(dir); aedit(dir, 'mod_quote', J => { J.principles.push({ id: 'rule_quote_followup_sop', name: '每週五對一次', data: 'quote', feature: 'feature_quote', about: 'sop', text: '業務每週五把還沒成交的報價單看一遍' }); });
    const r = run(dir), f1 = run(dir, '--feature', 'feature_quote').out, h = fs.existsSync(path.join(dir, 'intents', '系統架構.html')) ? fs.readFileSync(path.join(dir, 'intents', '系統架構.html'), 'utf8') : '', dlg = (h.split('<template id="dlg-feature_quote"')[1] || '').split('</template>')[0];
    reset(dir); aedit(dir, 'mod_quote', J => { J.principles.push({ id: 'rule_quote_x', name: '測試', data: 'quote', feature: 'feature_quote', about: 'howto', text: '測試' }); }); const r2 = run(dir);
    const bad = [r.rc !== 0 && `exit ${r.rc}`, /rule_quote_followup_sop 還沒有同名測試/.test(f1) && '作業規範被要求同名測試', !dlg.includes('data-tabkey="sop"') && '功能對話框沒有作業規範頁籤', !(r2.rc !== 0 && /about 只能是 roles（權限）或 sop/.test(r2.out)) && 'about 寫錯沒擋'].filter(Boolean);
    if (bad.length) fail(`作業規範：${bad.join('、')}`); else ok(); }
  // 權限掃描認 auth= 的符號（2026-10-23 gc-fantasy 冷測：後台、前台分 app 不分 require_role）：code.auth 對到角色就對得上，沒寫就對不上
  { const py = path.join(dir, 'apps/lean-backend/apps/staff/ping_apis.py'), src = "from ninja import Router\nrouter = Router()\n\n# 系統架構・功能 feature_employee\n@router.get('/ping', auth=boss_auth)\ndef ping_boss(request):\n    return {}\n";
    reset(dir); fs.writeFileSync(py, src); aedit(dir, 'mod_staff', J => { J.pages.find(p => p.id === 'employee_list').api = ['ping_boss']; }); const r0 = run(dir);
    reset(dir); fs.writeFileSync(py, src); aedit(dir, 'mod_staff', J => { J.pages.find(p => p.id === 'employee_list').api = ['ping_boss']; }); jedit(dir, J => { J.code = Object.assign(J.code || {}, { auth: { boss_auth: ['boss'] } }); }); const r1 = run(dir);
    if (!(r0.rc !== 0 && /權限對不上.*ping_boss/.test(r0.out)) || r1.rc !== 0 || /權限對不上/.test(r1.out)) fail(`code.auth：沒寫要對不上（exit ${r0.rc}）、寫了 boss_auth→boss 要對得上（exit ${r1.rc}：${r1.out.split('\n').filter(l => /權限|ping/.test(l)).join(' / ').slice(0, 240)}）`); else ok(); }
  // 掃描器照 code.stack 選（2026-10-23 使用者定：判準不綁 stack）：沒有那一套的掃描器要講清楚，不是悶著出頁
  { reset(dir); jedit(dir, J => { J.code = Object.assign(J.code || {}, { stack: 'rails' }); }); const r = run(dir);
    if (r.rc === 0 || !/沒有 rails 的掃描器.*django-vue/.test(r.out)) fail(`code.stack 沒有的 stack 要說沒有這套的掃描器、列出有哪幾套（exit ${r.rc}：${r.out.split('\n')[0].slice(0, 200)}）`); else ok(); }
  // 搬模組只改了歸屬，程式和規則都沒變：已驗收的照樣已驗收，關卡照樣過
  { reset(dir); const g0 = run(dir, '--gate'); remod(dir, 'customer', 'mod_staff'); const g1 = run(dir, '--gate');
    if (g0.rc !== 0 || g1.rc !== 0 || g1.out !== g0.out) fail(`搬模組不准讓已驗收的功能變回待驗收（搬之前 exit ${g0.rc}、搬之後 exit ${g1.rc}：${g1.out.slice(0, 200)}）`); else ok(); }
  reset(dir); };

// ── 跑 ──
if (!REPO) { console.log('不在 git repo 裡，略過'); process.exit(0); }
fs.mkdirSync(WORK, { recursive: true });
// 基準專案釘在一個 commit：範例（course/final）之後怎麼改都不會讓產生器的回歸測試亂跳；要換基準就改這裡、看過差異、--update
const CF_REF = '4d8a417a46358b24897b6c0a9b148bf852c0d3fa';   // course/final：方法 v1.5 的跟進報價範例
const cf = fixture('course-final', CF_REF, d => { fs.rmSync(path.join(d, '.agents'), { recursive: true, force: true }); });
if (cf) { snapshot('course-final', cf); blockers(cf); wikiChecks(cf); webChecks(cf); scopeCheck(cf);
  const md = fixture('modular', CF_REF, d => { fs.rmSync(path.join(d, '.agents'), { recursive: true, force: true }); jedit(d, MODS_FIX); }); modChecks(md); } else console.log(`略過 course/final：這個 repo 沒有 ${CF_REF}（git fetch origin course/final）`);
// 骨架用這個 checkout 現在的程式（還沒 commit 的改動也算），只拿 apps/、intents/、AGENTS.md
const sk = (() => { const dir = path.join(WORK, 'skeleton'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const files = sh('git', ['ls-files', '-z', '-co', '--exclude-standard', '--', 'apps', 'intents', 'AGENTS.md'], REPO).split('\0').filter(Boolean);
  files.forEach(f => { const to = path.join(dir, f); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(path.join(REPO, f), to); });
  if (!fs.existsSync(path.join(dir, 'intents'))) fs.mkdirSync(path.join(dir, 'intents'));
  fs.copyFileSync(path.join(SKILL, '骨架.json'), path.join(dir, 'intents', '系統架構.json'));
  run(dir, '--split');   // 新專案的第一步：從骨架起，員工自己一塊、一塊一個檔
  gitQuiet(dir, 'init', '-q'); gitQuiet(dir, 'add', '-A'); gitQuiet(dir, 'commit', '-qm', 'fixture'); return dir; })();
snapshot('skeleton', sk);
console.log(`${failed ? '✗' : '✓'} 回歸測試：過 ${passed} 項${failed ? `，沒過 ${failed} 項` : ''}${UPDATE ? '（--update：快照已更新）' : ''}`);
process.exit(failed ? 1 : 0);
