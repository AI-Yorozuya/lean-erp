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

// ── 一、快照 ──
const snapshot = (name, dir) => {
  const J = JSON.parse(fs.readFileSync(path.join(dir, 'intents', '系統架構.json'), 'utf8'));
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

// ── 跑 ──
if (!REPO) { console.log('不在 git repo 裡，略過'); process.exit(0); }
fs.mkdirSync(WORK, { recursive: true });
// 基準專案釘在一個 commit：範例（course/final）之後怎麼改都不會讓產生器的回歸測試亂跳；要換基準就改這裡、看過差異、--update
const CF_REF = '4d8a417a46358b24897b6c0a9b148bf852c0d3fa';   // course/final：方法 v1.5 的跟進報價範例
const cf = fixture('course-final', CF_REF, d => { fs.rmSync(path.join(d, '.agents'), { recursive: true, force: true }); });
if (cf) { snapshot('course-final', cf); blockers(cf); wikiChecks(cf); } else console.log(`略過 course/final：這個 repo 沒有 ${CF_REF}（git fetch origin course/final）`);
// 骨架用這個 checkout 現在的程式（還沒 commit 的改動也算），只拿 apps/、intents/、AGENTS.md
const sk = (() => { const dir = path.join(WORK, 'skeleton'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const files = sh('git', ['ls-files', '-z', '-co', '--exclude-standard', '--', 'apps', 'intents', 'AGENTS.md'], REPO).split('\0').filter(Boolean);
  files.forEach(f => { const to = path.join(dir, f); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(path.join(REPO, f), to); });
  if (!fs.existsSync(path.join(dir, 'intents'))) fs.mkdirSync(path.join(dir, 'intents'));
  fs.copyFileSync(path.join(SKILL, '骨架.json'), path.join(dir, 'intents', '系統架構.json'));
  gitQuiet(dir, 'init', '-q'); gitQuiet(dir, 'add', '-A'); gitQuiet(dir, 'commit', '-qm', 'fixture'); return dir; })();
snapshot('skeleton', sk);
console.log(`${failed ? '✗' : '✓'} 回歸測試：過 ${passed} 項${failed ? `，沒過 ${failed} 項` : ''}${UPDATE ? '（--update：快照已更新）' : ''}`);
process.exit(failed ? 1 : 0);
