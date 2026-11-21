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

const esc0 = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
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
  const modes = [['render'], ['map', '--map'], ['perms', '--perms'], ['notes', '--notes'], ['gate', '--gate'], ['cases', '--cases'],
    ...J.features.map((_, i) => [`feature${i + 1}`, '--feature', String(i + 1)]),
    ...[...J.principles.slice(0, 3), ...J.data.slice(0, 2)].map(x => [`impact_${x.id}`, '--impact', x.id])];
  for (const [key, ...args] of modes) { reset(dir); const r = run(dir, ...args); let text = `${r.out}\nrc=${r.rc}\n`;
    if (key === 'render') { const html = fs.readFileSync(path.join(dir, 'intents', '系統架構.html')); text += `html sha256=${crypto.createHash('sha256').update(html).digest('hex')}\n`; const ag = path.join(dir, 'AGENTS.md'); if (fs.existsSync(ag)) { const t = fs.readFileSync(ag, 'utf8'), m = t.match(/## 這套系統的總覽[\s\S]*?<!-- \/總覽 -->/); text += '\n--- AGENTS.md 的總覽（產生器寫的那段）---\n' + (m ? m[0] : '（找不到總覽那一段）') + '\n'; } }
    const f = path.join(SNAP, `${name}.${key}.txt`);
    if (UPDATE || !fs.existsSync(f)) { fs.mkdirSync(SNAP, { recursive: true }); fs.writeFileSync(f, text); ok(); continue; }
    const want = fs.readFileSync(f, 'utf8'); if (want === text) ok(); else { const a = want.split('\n'), b = text.split('\n'), i = a.findIndex((l, k) => l !== b[k]);
      fail(`快照 ${name} ${args.join(' ') || '出頁'} 不一樣（第 ${i + 1} 行）：\n    原本：${(a[i] || '').slice(0, 160)}\n    現在：${(b[i] || '').slice(0, 160)}`); } }
  // 知識庫（2026-10-29 改成一筆一筆的知識）：meta.json（commit、產生時間每次不同，遮掉）、知識.jsonl 照 id 一行一筆、README、審閱用的角色 md 前 40 行、評測題數
  { reset(dir); const r = run(dir, '--wiki'), kb = path.join(dir, 'intents', '知識庫'); let text = `${r.out}\nrc=${r.rc}\n`;
    if (fs.existsSync(kb)) { const meta = JSON.parse(fs.readFileSync(path.join(kb, 'meta.json'), 'utf8')); meta.commit = meta.commit ? '…' : meta.commit; meta.generated_at = '…';
      text += '\n--- meta.json ---\n' + JSON.stringify(meta, null, 2) + '\n';
      text += '\n--- 知識.jsonl ---\n' + fs.readFileSync(path.join(kb, '知識.jsonl'), 'utf8').split('\n').filter(Boolean).sort((a, b) => { const x = JSON.parse(a).id, y = JSON.parse(b).id; return x < y ? -1 : x > y ? 1 : 0; }).join('\n') + '\n';
      text += '\n--- README.md ---\n' + fs.readFileSync(path.join(kb, 'README.md'), 'utf8');
      fs.readdirSync(path.join(kb, '角色')).sort().forEach(f => { text += `\n--- 角色/${f}（前 40 行）---\n` + fs.readFileSync(path.join(kb, '角色', f), 'utf8').split('\n').slice(0, 40).join('\n') + '\n'; });
      const ev = JSON.parse(fs.readFileSync(path.join(kb, '評測.json'), 'utf8')); text += `\n--- 評測.json ---\n${ev.questions.length} 題：${[...new Set(ev.questions.map(q => q.type))].join('、')}\n`; }
    const f = path.join(SNAP, `${name}.wiki.txt`);
    if (UPDATE || !fs.existsSync(f)) { fs.mkdirSync(SNAP, { recursive: true }); fs.writeFileSync(f, text); ok(); }
    else if (fs.readFileSync(f, 'utf8') === text) ok(); else fail(`快照 ${name} --wiki 不一樣：跑 node test/run.cjs --update 前先看差異（git diff test/snapshots）`); }
  // 員工手冊（2026-10-29）：沒寫 manuals[] 照角色、模組出預設的章；印目錄和每一章全文
  { reset(dir); const r = run(dir, '--manual'), mo = path.join(dir, 'intents', '手冊'); let text = `${r.out}\nrc=${r.rc}\n`;
    if (fs.existsSync(mo)) { text += '\n--- manuals.json ---\n' + fs.readFileSync(path.join(mo, 'manuals.json'), 'utf8');
      const M = JSON.parse(fs.readFileSync(path.join(mo, 'manuals.json'), 'utf8')); Object.entries(M).forEach(([c, es]) => es.forEach(e => { text += `\n--- ${c}/${e.file} ---\n` + fs.readFileSync(path.join(mo, c, e.file), 'utf8'); })); }
    const f = path.join(SNAP, `${name}.manual.txt`);
    if (UPDATE || !fs.existsSync(f)) { fs.mkdirSync(SNAP, { recursive: true }); fs.writeFileSync(f, text); ok(); }
    else if (fs.readFileSync(f, 'utf8') === text) ok(); else fail(`快照 ${name} --manual 不一樣：跑 node test/run.cjs --update 前先看差異（git diff test/snapshots）`); }
  reset(dir); };

// ── 二、擋得住：稽核（2026-10-22）找到的洞，各一則 ──
// 2026-11-21：跟程式對不上的（換成假的、權限、api 名字）平常出頁只提醒（exit 0、訊息照樣印），定版本（--gate）才擋（exit 3）
const PY = 'apps/lean-backend/apps/sales/tests.py', QUOTES = 'apps/lean-backend/apps/sales/quotes.py';
// 多加一條人確認過的規則（照 rule_quote_remind 抄一條，驗它的那幾步也驗新的這條），給「新加的也要記一筆」那幾則用
const addRule = J => { const s = J.principles.find(p => p.id === 'rule_quote_remind'); J.principles.push({ ...s, id: 'rule_quote_remind_again', core: false, text: '提醒過 3 天客戶還是沒回，再提醒業務一次' });
  const walk = o => { if (Array.isArray(o)) o.forEach(walk); else if (o && typeof o === 'object') { if (Array.isArray(o.verifies) && o.verifies.includes('rule_quote_remind')) o.verifies.push('rule_quote_remind_again'); Object.values(o).forEach(walk); } }; walk(J); };
const CASES = [
  ['業務邏輯的同名測試標 expectedFailure，上線關卡擋', d => fedit(d, PY, t => t.replace(/^(    def test_rule_quote_sent_lock)/m, '    @unittest.expectedFailure\n$1').replace(/^import /m, 'import unittest\nimport ')), ['--gate'], 3, '程式沒照做'],
  ['把業務數值換成假的（patch.object 大寫常數），平常出頁只提醒', d => fedit(d, PY, t => t.replace(/(\n    def test_rule_quote_total\(self[^)]*\):\n)/, "$1        from unittest import mock; import apps.sales.quotes as q; mock.patch.object(q, 'REMIND_DAYS', 999).start()\n")), [], 0, '換成假的'],
  ['把業務數值換成假的，定版本（--gate）擋', d => fedit(d, PY, t => t.replace(/(\n    def test_rule_quote_total\(self[^)]*\):\n)/, "$1        from unittest import mock; import apps.sales.quotes as q; mock.patch.object(q, 'REMIND_DAYS', 999).start()\n")), ['--gate'], 3, '跟程式對不上：'],
  ['setattr 換掉自己的程式，平常出頁只提醒', d => fedit(d, PY, t => t.replace(/(\n    def test_rule_quote_total\(self[^)]*\):\n)/, "$1        import apps.sales.quotes as q; setattr(q, 'next_no', lambda: 'X')\n")), [], 0, '換成假的'],
  ['共用小工具裡的 require_role 改了，平常出頁只提醒權限對不上', d => fedit(d, QUOTES, t => t.replace(/(def _turn\([^\n]*\n[^\n]*\n)    require_role\(request, \*EDITORS\)/, '$1    require_role(request, Employee.Role.BOSS)')), [], 0, '權限對不上'],
  ['共用小工具裡的 require_role 改了，定版本（--gate）擋', d => fedit(d, QUOTES, t => t.replace(/(def _turn\([^\n]*\n[^\n]*\n)    require_role\(request, \*EDITORS\)/, '$1    require_role(request, Employee.Role.BOSS)')), ['--gate'], 3, '跟程式對不上：權限對不上'],
  ['接好後端的頁 api 名字寫錯，平常出頁只提醒', d => jedit(d, J => { J.pages.find(p => p.id === 'quote_list').api = ['list_quotez']; }), [], 0, '後端找不到這支端點'],
  ['人確認過的功能 said 找不到，不出頁', d => jedit(d, J => { J.features.find(f => f.said).said = '原話裡沒有這一句'; }), [], 1, 'said 在原話裡找不到'],
  ['意圖功能.md 的意圖標題寫錯，件數對不上', d => fedit(d, 'intents/意圖功能.md', t => t.replace(/^### ([^｜\n]+)｜/m, '### $1：')), [], 1, '件意圖'],
  ['改了案例的預期結果、它驗的規則沒改，--pass 不讓記', d => jedit(d, J => { const c = J.cases.find(c => c.id === 'case_quote_send'); c.steps[2].see = '存不起來'; c.rev = (c.rev || 1) + 1; }), ['--pass', 'feature_quote_send', '--by', '老闆'], 1, '都沒變'],
  ['打錯的參數不准當成輸出路徑', null, ['--feaure', '3'], 2, '不認得的參數'],
  ['--ask 拿掉了：不認得的參數', null, ['--ask'], 2, '不認得的參數：--ask'],
  // 不再使用的欄位（mark、decided、alt、weight、defer、system.open、numbers）：舊的 json 還寫著，讀進來拿掉，照樣出頁，提醒一行列出讀到哪幾種
  ['json 還寫著不再使用的欄位，照樣出頁、提醒可以刪掉', d => jedit(d, J => { J.system.open = [{ text: '客戶的 LINE 怎麼對到', about: 'feature_quote_send' }]; J.numbers = [{ id: 'num_x', text: '幾天算逾期' }]; Object.assign(J.principles[0], { mark: 'ai', decided: { date: '2026-10-21' }, alt: '另一個做法', weight: '重', defer: { date: '2026-10-22' } }); }), [], 0, '提醒：json 還寫著'],
  ['只讀的指令讀到不再使用的欄位照樣印、不當掉', d => jedit(d, J => { J.system.open = [{ text: 'x', about: 'feature_quote_send' }]; J.numbers = [{ id: 'num_x', text: '幾天算逾期', feature: 'feature_quote_send' }]; }), ['--feature', 'feature_quote_send'], 0, '## 還差什麼', 'TypeError'],
  ['工程決定舊的寫法 mark: "eng" 照樣認（轉成 eng: true），沒寫 kp 照樣擋', d => jedit(d, J => { const p = J.principles.find(p => p.mark === 'eng'); delete p.kp; }), [], 1, '沒寫 kp（對到哪個觀念）'],
  ['--impact 打錯的 id 要報錯', null, ['--impact', 'nope'], 1, '找不到 nope'],
  ['同一個中文動作用兩個英文字，出頁時提醒', d => jedit(d, J => { const f = J.features.find(f => f.id === 'feature_quote_accept'); J.features.push({ ...f, id: 'feature_quote_deal', text: f.text + '（重複）', said: undefined }); }), [], 0, '英文用了兩個字'],
  ['按鈕 id 重複，不出頁', d => jedit(d, J => { const p = J.pages.find(p => (p.actions || []).filter(a => a.id).length >= 2), as = p.actions.filter(a => a.id); as[1].id = as[0].id; }), [], 1, '重複'],
  ['頁的 data 寫了不存在的資料，不出頁', d => jedit(d, J => { J.pages[0].data = 'nope'; }), [], 1, '不是任何一種資料'],
  ['資料沒寫 fields 不准讓產生器當掉', d => jedit(d, J => { delete J.data[J.data.length - 1].fields; }), ['--map'], 0, null, 'TypeError'],
  ['路徑打錯要報錯', null, null, 2, '找不到'],
  // 規則放哪、算出來的欄位（系統架構 v3）：指到的東西要存在，不然流程、計算頁排不出來
  ['規則的 guards 指到不存在的按鈕，不出頁', d => jedit(d, J => { J.principles.find(p => p.id === 'rule_quote_sent_lock').guards = ['act_nope']; }), [], 1, 'guards 寫 act_nope：沒有這個 id 的按鈕'],
  ['規則的 fixed_at 指到不存在的按鈕，不出頁', d => jedit(d, J => { J.principles.find(p => p.id === 'rule_quote_total').fixed_at = 'act_nope'; }), [], 1, 'fixed_at 寫 act_nope：沒有這個 id 的按鈕'],
  ['算出來的欄位 inputs 指到不存在的欄位，不出頁', d => jedit(d, J => { J.data.find(x => x.id === 'quote').fields.find(f => f.id === 'total').inputs = ['quote_item.nope']; }), [], 1, 'inputs 寫 quote_item.nope：沒有這個欄位'],
  // 決策紀錄的格式（變了有沒有記，定版本時拿上一版比：見下面有版本號的那幾則）
  // 一件意圖做到哪（人看的單位是意圖）：照那件意圖的 E2E 寫了沒、人看過沒、路上的功能接好後端幾條算
  ['意圖的進度：後端接了、E2E 還沒寫，總覽寫出來', null, ['--map'], 0, '做到哪：都接好後端，E2E 還沒寫'],
  ['意圖的進度：後端接了、E2E 還沒寫，出頁時提醒先寫 E2E', null, [], 0, '路上已經有 1 條功能接了後端，e2e/e2e_intent_1.spec.js 還沒寫'],
  ['意圖的進度：E2E 寫了、都接好後端，等人看它跑', d => { fs.mkdirSync(path.join(d, 'e2e'), { recursive: true }); fs.writeFileSync(path.join(d, 'e2e', 'e2e_intent_1.spec.js'), '// x'); }, ['--map'], 0, '做到哪：都接好後端，等人看 E2E 跑', '還沒寫：應該看到什麼'],
  ['意圖的進度：路上的頁還沒做、E2E 還沒寫，寫還沒做', d => { ['QuoteListView.vue', 'QuoteDetailView.vue'].forEach(v => fs.rmSync(path.join(d, 'apps/lean-admin/src/views', v))); }, ['--map'], 0, '做到哪：還沒做'],
  ['意圖的進度：E2E 先寫了、路上的頁還沒做，寫接好後端 0 條', d => { ['QuoteListView.vue', 'QuoteDetailView.vue'].forEach(v => fs.rmSync(path.join(d, 'apps/lean-admin/src/views', v))); fs.mkdirSync(path.join(d, 'e2e'), { recursive: true }); fs.writeFileSync(path.join(d, 'e2e', 'e2e_intent_1.spec.js'), '// x'); }, ['--map'], 0, '做到哪：E2E 寫了，接好後端 0／1 條'],
  ['意圖的進度：路上的頁有了、還沒接後端，E2E 還沒寫，不寫還沒做', d => { ['QuoteListView.vue', 'QuoteDetailView.vue'].forEach(v => fedit(d, 'apps/lean-admin/src/views/' + v, t => t.replace(/^import \{[^}]*\} from '@\/api'.*$/m, ''))); }, ['--map'], 0, '做到哪：接好後端 0／1 條，E2E 還沒寫', '做到哪：還沒做'],
  ['決策紀錄沒寫為什麼，不出頁', d => jedit(d, J => { J.system.history = [{ id: 'h1', date: '2026-11-21', about: ['intent:1'], was: 'a', now: 'b', who: 'pm' }]; }), [], 1, '沒寫 why：為什麼改，照抄人講的那一句'],
  ['決策紀錄 replaces 指到不存在的那一筆，不出頁', d => jedit(d, J => { J.system.history = [{ id: 'h1', date: '2026-11-21', about: ['intent:1'], was: 'a', now: 'b', why: 'c', who: 'pm', replaces: 'h9' }]; }), [], 1, 'replaces 寫 h9：前面沒有這一筆'],
];
const blockers = dir => { for (const [title, mutate, args, rc, must, mustNot] of CASES) { reset(dir); if (mutate) mutate(dir);
    const r = args === null ? (() => { const x = spawnSync('node', [GEN, 'intentz/', '--map'], { cwd: dir, encoding: 'utf8' }); return { rc: x.status, out: x.stdout + x.stderr }; })() : run(dir, ...args);
    if (r.rc !== rc || (must && !r.out.includes(must)) || (mustNot && r.out.includes(mustNot))) fail(`擋得住：${title}（要 exit ${rc}${must ? `、出現「${must}」` : ''}；實際 exit ${r.rc}：${r.out.split('\n').slice(0, 3).join(' / ').slice(0, 240)}）`); else ok(); }
  reset(dir); };

// ── 三、知識庫：看不到的不准寫進去；只照版本號那一版產生 ──
// 知識.jsonl 讀成一筆一筆（2026-10-29）
const kbOf = dir => { const f = path.join(dir, 'intents', '知識庫', '知識.jsonl'); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : []; };
const wikiChecks = dir => {
  reset(dir); jedit(dir, J => { const c = J.data.find(d => d.id === 'product').fields.find(f => f.text === '成本價'); c.roles = ['boss']; });
  { const r = run(dir, '--wiki'), t = fs.readFileSync(path.join(dir, 'intents', '知識庫', '角色', 'sales.md'), 'utf8');
    if (r.rc !== 0 || t.includes('〔rule_product_cost_roles〕') || !t.includes('〔perm_product.cost〕') || t.includes('〔employee〕') || t.includes('〔rule_employee_roles〕')) fail(`知識庫：業務那一份不准有看不到的欄位的規定、看不到的資料（exit ${r.rc}）`); else ok(); }
  // 稽核（2026-10-22 第二輪）找到的洩漏，各一則：改壞一個地方，業務那一份不准出現不該有的
  const LEAKS = [
    ['看不到的資料上的功能不寫', J => { J.features.push({ id: 'feature_employee_view', name: '查看', role: 'sales', text: '看員工名單', pages: ['employee_list'], data: 'employee' }); }, ['〔feature_employee_view〕']],
    ['母資料看不到，從屬資料的規定也不寫', J => { J.data.find(d => d.id === 'quote').roles = ['boss', 'admin']; delete J.data.find(d => d.id === 'quote_item').roles; }, ['〔rule_quote_item_price〕', '〔quote_item〕']],
    ['寫了 roles 的規定只給那些角色', J => { J.data.find(d => d.id === 'product').fields.find(f => f.text === '成本價').roles = ['boss']; const r = J.principles.find(p => p.id === 'rule_product_cost_roles'); r.roles = ['boss']; r.text = '進貨成本只有老闆知道'; }, ['〔rule_product_cost_roles〕', '進貨成本']],
    ['講到看不到欄位的詞彙不寫', J => { J.data.find(d => d.id === 'product').fields.find(f => f.text === '成本價').roles = ['boss']; J.principles.find(p => p.id === 'rule_product_cost_roles').roles = ['boss']; (J.terms = J.terms || []).push({ text: '底價', means: '成本價加一成', data: 'product' }); }, ['底價']],
    ['沒寫 feature 的按鈕不算進整頁的功能', J => { J.pages.find(p => p.id === 'product_list').actions.push({ label: '匯出 Excel', roles: ['sales', 'boss'], api: [] }); }, ['〔feature_product〕商品：新增、修改、刪除\n']],
  ];
  for (const [title, mut, mustNot] of LEAKS) { reset(dir); jedit(dir, mut); const r = run(dir, '--wiki'), f = path.join(dir, 'intents', '知識庫', '角色', 'sales.md'), t = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
    const doing = (t.split('## 怎麼做')[1] || '').split('\n## ')[0], hit = mustNot.filter(x => x.endsWith('\n') ? doing.includes('### ' + x.trim()) : t.includes(x));
    // 知識.jsonl 同一條洞（2026-10-29）：〔id〕＝沒有那一筆給業務；功能標題＝業務沒有那條功能的 howto；其他字＝業務的每一筆內文都沒有
    const mine = kbOf(dir).filter(x => x.roles.includes('sales')), base = x => x.id.split('#')[0];
    hit.push(...mustNot.filter(x => { const m = x.match(/^〔([^〕]+)〕(.*)$/s); if (m && m[2].endsWith('\n')) return mine.some(y => base(y) === `howto:${m[1]}`); if (m) return mine.some(y => base(y) === m[1]); return mine.some(y => (y.title + y.text).includes(x)); }).map(x => `知識.jsonl：${x.trim()}`));
    if (r.rc !== 0 || hit.length) fail(`知識庫：${title}（exit ${r.rc}${hit.length ? `，業務那一份出現 ${hit.join('、')}` : ''}：${r.out.slice(0, 160)}）`); else ok(); }
  // 一件事一筆（2026-10-29 稽核 B08：功能段把規定全文抄一次、4,218 字被檢索端截斷）：規定的全文只在那一筆；內文沒有〔〕、程式名；一筆超過 900 字、內文的 id 換不成名字、功能把規定抄一遍都擋
  { reset(dir); const r = run(dir, '--wiki'), K = kbOf(dir), rules = K.filter(x => x.kind === 'rule'), J = archRead(dir);
    const copied = rules.filter(x => { const t = J.principles.find(p => p.id === x.id).text; return t.length >= 20 && K.some(y => y !== x && y.kind !== 'change' && y.text.includes(t)); }).map(x => x.id);
    const dirty = K.filter(x => /〔|\{param_|(?<![A-Za-z0-9_])(rule|feature|act|perm|param)_[a-z0-9_]+/.test(x.title + x.text)).map(x => x.id);
    if (r.rc !== 0 || !rules.length || copied.length || dirty.length || K.some(x => x.text.length > 900) || !K.find(x => x.id === 'howto:feature_quote_send') || /rule_quote_sent_lock/.test((K.find(x => x.id === 'howto:feature_quote_send') || {}).text || ''))
      fail(`知識：規定全文只在一筆、內文乾淨（exit ${r.rc}；抄了全文的 ${copied.join('、') || '0'}；內文有 id 的 ${dirty.join('、') || '0'}）`); else ok(); }
  for (const [title, mut, must] of [
    ['一筆超過 900 字擋', J => { J.principles.find(p => p.id === 'rule_quote_remind').text += '。' + '要跟進的報價單照送出日排，'.repeat(70); }, '超過 900'],
    ['內文的 id 換不成名字擋', J => { J.principles.find(p => p.id === 'rule_quote_remind').text += '（見 rule_nope_missing）'; }, '內文有程式名 rule_nope_missing'],
    ['功能的一句抄了規定全文擋', J => { const f = J.features.find(x => x.id === 'feature_quote_send'); f.text += '；改了就回到草稿、送出日清掉，要再送出一次，送出日重算'; }, '抄了規定 rule_quote_sent_lock 的全文'],
  ]) { reset(dir); jedit(dir, mut); const r = run(dir, '--wiki'); if (r.rc !== 1 || !r.out.includes(must) || fs.existsSync(path.join(dir, 'intents', '知識庫', '知識.jsonl'))) fail(`知識：${title}（要 exit 1、出現「${must}」、不寫檔；實際 exit ${r.rc}：${r.out.slice(0, 200)}）`); else ok(); }
  { reset(dir); jedit(dir, J => { J.principles.find(p => p.id === 'rule_quote_remind').text += '（見 rule_quote_sent_lock）'; }); const r = run(dir, '--wiki'), x = kbOf(dir).find(y => y.id === 'rule_quote_remind');
    if (r.rc !== 0 || !x || !/見「[^」]+」/.test(x.text) || !x.refs.rules.includes('rule_quote_sent_lock')) fail(`知識：內文的 rule_ id 換成短名、記進 refs（exit ${r.rc}：${x ? x.text : r.out.slice(0, 160)}）`); else ok(); }
  // 第 3 批（2026-10-29 知識庫稽核）：每個洞一則
  const kbMeta = () => JSON.parse(fs.readFileSync(path.join(dir, 'intents', '知識庫', 'meta.json'), 'utf8'));
  const allMd = () => { const d = path.join(dir, 'intents', '知識庫', '角色'); return fs.existsSync(d) ? fs.readdirSync(d).map(f => fs.readFileSync(path.join(d, f), 'utf8')).join('\n') : ''; };
  const ofId = (K, id) => K.filter(x => x.id.split('#')[0] === id);
  // B01/B02：有效角色。全體人員（everyone）看不到報價單，業務也是全體人員，業務不准拿到「看不到〈報價單〉」；also 寫業務的助理拿得到業務的
  { reset(dir); jedit(dir, J => { J.roles.splice(J.roles.findIndex(r => r.id === 'admin'), 0, { id: 'staff', name: '全體人員', everyone: true }, { id: 'clerk', name: '助理', also: ['sales'] }); });
    const r = run(dir, '--wiki'), K = kbOf(dir), cq = ofId(K, 'cannot:quote'), m = r.rc === 0 ? kbMeta() : { roles: [] }, also = id => ((m.roles.find(x => x.id === id) || {}).also || []);
    if (r.rc !== 0 || !cq.some(x => x.roles.includes('staff')) || cq.some(x => x.roles.includes('sales') || x.roles.includes('clerk')) || !ofId(K, 'howto:feature_quote').some(x => x.roles.includes('clerk'))
      || !also('sales').includes('staff') || !also('clerk').includes('sales') || K.some(x => x.kind === 'cannot' && x.roles.includes('sales') && /報價單|客戶|商品/.test(x.title)))
      fail(`知識：有效角色（全體人員看不到的，業務照樣不准拿到「看不到」；also 的角色拿得到；exit ${r.rc}：${r.out.slice(0, 160)}）`); else ok(); }
  // B07：做好了沒看程式。系統自己做的功能後端找不到區段＝還沒做：它的規定不出、別筆不准引用、多一筆「還沒有」
  { reset(dir); fedit(dir, 'apps/lean-backend/apps/sales/quotes.py', t => t.split('系統架構・功能 feature_quote_remind').join('feature_quote_remind')); const r = run(dir, '--wiki'), K = kbOf(dir);
    if (r.rc !== 0 || K.some(x => x.id === 'rule_quote_remind' || x.refs.rules.includes('rule_quote_remind')) || !K.some(x => x.id === 'notyet:feature_quote_remind') || allMd().includes('〔rule_quote_remind〕'))
      fail(`知識：後端沒有區段的功能當還沒做（exit ${r.rc}：${r.out.slice(0, 160)}）`); else ok(); }
  // 決策紀錄指到畫面、資料、規則、按鈕、意圖（2026-11-21）：「動到什麼」寫得出種類和名字，不准把還在的畫面寫成已經拿掉；資料和流程的對話框列得出改過什麼
  { reset(dir); jedit(dir, J => { const btn = J.pages.flatMap(p => p.actions || []).find(a => typeof a === 'object' && a.id);
      J.system.history = [{ id: 'h1', date: '2026-11-21', about: ['quote_list', 'quote', 'rule_quote_remind', 'intent:1', btn.id], was: 'ZZ原本', now: 'ZZ改成', why: 'ZZ為什麼', who: 'pm' }]; });
    const r = run(dir), h = r.rc === 0 ? fs.readFileSync(path.join(dir, 'intents', '系統架構.html'), 'utf8') : '';
    const tpl = id => { const i = h.indexOf(`id="${id}"`); return i < 0 ? '' : h.slice(i, h.indexOf('</template>', i)); };
    const bad = [r.rc === 0 || `exit ${r.rc}`, !h.includes('quote_list（已經拿掉）') || '還在的畫面被寫成已經拿掉',
      ['畫面：報價單列表', '資料：報價單', '規則：', '意圖 1：', '按鈕：'].every(k => h.includes(k)) || '「動到什麼」每一項前面要寫種類和名字',
      tpl('dlg-quote').includes('ZZ為什麼') || '資料的對話框要列改過什麼', tpl('dlg-flow-quote').includes('ZZ為什麼') || '流程的對話框要列改過什麼'].filter(x => x !== true);
    if (bad.length) fail(`決策紀錄：指到畫面、資料、規則、按鈕、意圖（${bad.join('；')}）`); else ok(); }
  // 後端一個區段標記都沒有的專案（2026-10-29 ns-erp）：掃不到不代表沒做，當做好了
  { reset(dir); const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.py') ? [path.join(d, e.name)] : []);
    walk(path.join(dir, 'apps', 'lean-backend')).forEach(f => { const t = fs.readFileSync(f, 'utf8'); if (t.includes('系統架構・功能')) fs.writeFileSync(f, t.split('系統架構・功能').join('功能')); });
    const r = run(dir, '--wiki'), K = kbOf(dir); if (r.rc !== 0 || !K.some(x => x.id === 'rule_quote_remind') || K.some(x => x.kind === 'notyet')) fail(`知識：後端完全沒有區段標記，系統自己做的功能不准當成還沒做（exit ${r.rc}：${r.out.slice(0, 160)}）`); else ok(); }
  // B03/B05：工程決定、舊欄位裡的理由（reason）不進知識，角色 md 也不放
  { reset(dir); jedit(dir, J => { const p = J.principles.find(x => x.id === 'rule_quote_sent_lock'); p.reason = 'ZZ決策的理由'; });
    const r = run(dir, '--wiki'), K = kbOf(dir); if (r.rc !== 0 || !K.length || K.some(x => (x.title + x.text).includes('ZZ決策')) || allMd().includes('ZZ決策')) fail(`知識：決策紀錄不准進知識庫（exit ${r.rc}）`); else ok(); }
  // explain：給員工看的理由寫在 principles[].explain 才出
  { reset(dir); jedit(dir, J => { J.principles.find(x => x.id === 'rule_quote_sent_lock').explain = '客戶看到的要跟系統裡的一樣'; }); const r = run(dir, '--wiki'), x = kbOf(dir).find(y => y.id === 'rule_quote_sent_lock');
    if (r.rc !== 0 || !x || !x.text.includes('為什麼：客戶看到的要跟系統裡的一樣') || r.out.includes('⚠')) fail(`知識：規定的 explain 要接在內文、不准有別的提醒（exit ${r.rc}：${r.out.slice(0, 160)}）`); else ok(); }
  // B09：詞彙沒寫 means 擋
  { reset(dir); jedit(dir, J => { delete J.terms.find(t => t.text === '跟進').means; }); const r = run(dir, '--wiki'); if (r.rc !== 1 || !r.out.includes('詞彙〈跟進〉沒寫 means')) fail(`知識：詞彙沒寫 means 要擋（exit ${r.rc}：${r.out.slice(0, 160)}）`); else ok(); }
  // B11：驗收案例預設不當例子；人挑的（staff）才出；挑了的有測試步驟擋
  { reset(dir); const r = run(dir, '--wiki'); if (r.rc !== 0 || kbOf(dir).some(x => x.kind === 'example') || allMd().includes('例子（示範資料')) fail(`知識：沒挑的驗收案例不准當例子（exit ${r.rc}）`); else ok(); }
  { reset(dir); jedit(dir, J => { const c = J.cases.find(x => x.id === 'case_quote_send'); c.staff = true; c.given = '有一張今天開的草稿'; c.steps = [{ do: '在報價單詳細按送出', see: '變成已送出，記下送出日' }]; }); const r = run(dir, '--wiki'), x = kbOf(dir).find(y => y.id === 'example:case_quote_send');
    if (r.rc !== 0 || !x || !x.text.includes('1. 在報價單詳細按送出 → 變成已送出')) fail(`知識：挑給員工的案例要出一筆情境（exit ${r.rc}：${r.out.slice(0, 160)}）`); else ok(); }
  { reset(dir); jedit(dir, J => { J.cases.find(x => x.id === 'case_quote').staff = true; }); const r = run(dir, '--wiki'); if (r.rc !== 1 || !r.out.includes('案例 case_quote 挑給員工看')) fail(`知識：挑給員工的案例有測試步驟要擋（exit ${r.rc}：${r.out.slice(0, 160)}）`); else ok(); }
  // B10：去找誰照 system.contacts；沒寫的，看不到找能用的那幾個角色、知識庫沒寫的找管理員；不准寫死「請營運處理」「產品經理」
  { reset(dir); jedit(dir, J => { J.system.contacts = { access: '店長', unknown: '老闆娘' }; }); const r = run(dir, '--wiki'), K = kbOf(dir), c = K.find(x => x.id === 'cannot:employee');
    if (r.rc !== 0 || !c || !c.text.includes('要看請找店長') || kbMeta().contacts.unknown !== '老闆娘' || !allMd().includes('請問老闆娘') || /產品經理|請營運處理/.test(allMd() + K.map(x => x.text).join('\n'))) fail(`知識：去找誰照 system.contacts（exit ${r.rc}：${c ? c.text : r.out.slice(0, 160)}）`); else ok(); }
  { reset(dir); const r = run(dir, '--wiki'), c = kbOf(dir).find(x => x.id === 'cannot:employee'), rd = fs.readFileSync(path.join(dir, 'intents', '知識庫', 'README.md'), 'utf8');
    if (r.rc !== 0 || !c || c.text !== '你看不到〈員工〉：只有老闆能用；要看請找老闆。' || kbMeta().contacts.unknown !== '管理員' || /system prompt/.test(rd) || !rd.includes('知識.jsonl')) fail(`知識：沒寫 contacts 的預設、README 寫檢索的接法（exit ${r.rc}：${c ? c.text : ''}）`); else ok(); }
  // S26：權限規則寫了 roles，只給那些角色
  { reset(dir); jedit(dir, J => { J.principles.find(x => x.id === 'rule_quote_visibility').roles = ['boss']; }); const r = run(dir, '--wiki'), x = kbOf(dir).find(y => y.id === 'rule_quote_visibility');
    if (r.rc !== 0 || !x || x.roles.join() !== 'boss') fail(`知識：about: roles 寫了 roles 就只給那些角色（exit ${r.rc}：${x ? x.roles : ''}）`); else ok(); }
  // 人事稽核 #4：要知道規定（readers）跟能操作（roles）分開：業務讀得到員工的規定，照樣用不了員工
  { reset(dir); jedit(dir, J => { J.data.find(d => d.id === 'employee').readers = ['boss', 'sales']; }); const r = run(dir, '--wiki'), K = kbOf(dir), sales = id => ofId(K, id).some(x => x.roles.includes('sales'));
    if (r.rc !== 0 || !sales('rule_employee_login') || !sales('cannot:employee') || sales('employee') || sales('howto:feature_employee')) fail(`知識：data.readers 只管規定給誰讀，不管誰能用（exit ${r.rc}：${r.out.slice(0, 160)}）`); else ok(); }
  // 用得到一種資料也看頁（2026-10-29 ns-erp：薪資只有人事、營運能操作，每個員工有自己的〈我的薪資條〉）：頁自己寫的 roles 有他就不出「看不到」、資料那筆給他、規定讀得到；按不到的鈕不寫成他的怎麼做
  { reset(dir); jedit(dir, J => { J.pages.find(p => p.id === 'employee_list').roles = ['boss', 'sales']; }); const r = run(dir, '--wiki'), K = kbOf(dir), sales = id => ofId(K, id).some(x => x.roles.includes('sales'));
    if (r.rc !== 0 || sales('cannot:employee') || !sales('employee') || !sales('rule_employee_login') || sales('howto:feature_employee_leave') || !ofId(K, 'howto:feature_employee_leave').some(x => x.roles.includes('boss'))) fail(`知識：頁自己寫的 roles 有他就算用得到那種資料（exit ${r.rc}：${r.out.slice(0, 160)}）`); else ok(); }
  { reset(dir); jedit(dir, J => { J.pages.find(p => p.id === 'employee_detail').roles = ['boss', 'sales']; }); const r = run(dir, '--wiki'), K = kbOf(dir);
    if (r.rc !== 0 || !ofId(K, 'cannot:employee').some(x => x.roles.includes('sales'))) fail(`知識：對話框寫的 roles 只管裡面的鈕，不算用得到那種資料（exit ${r.rc}）`); else ok(); }
  // 評測題（2026-10-29 第 6 批）：題號 {type}:{target}@{role} 跟著出題的那一筆；重產兩次一樣；加一條規定其他題號都不動、只多它的題；規定用短名、人寫的問法出題，不抄內文
  const evOf = () => { const f = path.join(dir, 'intents', '知識庫', '評測.json'); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')).questions : []; };
  { reset(dir); const r1 = run(dir, '--wiki'), a = evOf(), r2 = run(dir, '--wiki'), b = evOf();
    if (r1.rc !== 0 || !a.length || JSON.stringify(a) !== JSON.stringify(b) || new Set(a.map(q => q.id)).size !== a.length || a.some(q => !/^[a-z]+:[^@]+@[a-z_]+(#\d+)?$/.test(q.id))) fail(`評測：重產兩次題號、題目要一樣，題號 {type}:{target}@{role} 不重複（exit ${r1.rc}）`); else ok(); }
  { reset(dir); run(dir, '--wiki'); const before = evOf();
    jedit(dir, J => { J.principles.splice(3, 0, { id: 'rule_quote_note', name: '備註不印', data: 'quote', feature: 'feature_quote', text: '報價單的內部備註不印在 PDF 上' }); });
    const r = run(dir, '--wiki'), after = evOf(), key = q => JSON.stringify(q), was = new Set(before.map(key)), added = after.filter(q => !was.has(key(q)));
    if (r.rc !== 0 || before.some(q => !after.some(x => key(x) === key(q))) || added.length !== 1 || added[0].id !== `rule:rule_quote_note@${added[0].role}`) fail(`評測：加一條規定其他題號不動、只多它那一題（exit ${r.rc}：多了 ${added.map(q => q.id).join('、')}）`); else ok(); }
  { reset(dir); jedit(dir, J => { const p = J.principles.find(x => x.id === 'rule_quote_sent_lock'); p.name = '送出後再改'; J.principles.find(x => x.id === 'rule_quote_closed_lock').ask = ['成交了還能改嗎？', '按錯成交怎麼辦？']; });
    const r = run(dir, '--wiki'), E = evOf(), q1 = E.find(q => q.id.startsWith('rule:rule_quote_sent_lock@')), q2 = E.filter(q => q.id.startsWith('rule:rule_quote_closed_lock@'));
    const copied = E.filter(q => q.type === '規定').filter(q => { const p = archRead(dir).principles.find(p => p.id === q.must_cite[0]); return p.name && p.text.length > 16 && q.q.includes(p.text.slice(0, 16)); });   // 沒寫 name 的舊規定只能拿第一個子句當短名（產生器另外提醒補 name）
    if (r.rc !== 0 || !q1 || q1.q !== '報價單的「送出後再改」是怎麼規定的？' || q2.map(q => q.q).join('/') !== '成交了還能改嗎？/按錯成交怎麼辦？' || !q2[1].id.endsWith('#2') || copied.length) fail(`評測：規定用短名、ask 出題，不抄內文（exit ${r.rc}：${q1 ? q1.q : ''}；抄了內文的 ${copied.map(q => q.id).join('、') || 0}）`); else ok(); }
  // 新題型：參數（答案要有那個數）、對照、還沒有、狀態；must_cite 是知識.jsonl 的 id
  { reset(dir); jedit(dir, J => { J.params = [{ id: 'param_remind_days', name: '跟進天數', value: 3, unit: '天', where: '寫在程式裡' }]; const t = J.terms.find(x => x.text === '到期'); t.means = t.means.replace('超過 3 天', '超過 {param_remind_days}');
      J.terms.find(t => t.text === '到期').contrast = { a: '到期', b: '已送出', rows: [{ aspect: '是什麼', a: '算出來的標記', b: '報價單的狀態' }] }; });
    fedit(dir, QUOTES, t => t.split('系統架構・功能 feature_quote_remind').join('feature_quote_remind'));
    const r = run(dir, '--wiki'), E = evOf(), K = kbOf(dir), has = (id, fn = () => true) => E.some(q => q.id.split('@')[0] === id && fn(q));
    const ids = new Set(K.map(x => x.id.split('#')[0]));
    if (r.rc !== 0 || !has('param:param_remind_days', q => q.type === '參數' && q.must_include.includes('3') && q.q === '跟進天數是多少？') || !has('contrast:到期|已送出', q => q.type === '對照') || !has('notyet:feature_quote_remind', q => q.type === '還沒有')
      || !has('state:quote.sent', q => q.type === '狀態') || E.some(q => q.must_cite.some(id => !ids.has(id)))) fail(`評測：參數、對照、還沒有、狀態的題，must_cite 都是知識的 id（exit ${r.rc}：${r.out.slice(0, 200)}）`); else ok(); }
  { reset(dir); jedit(dir, J => { J.roles.find(r => r.id === 'sales').also = ['nobody']; }); const r = run(dir, '--wiki'); if (r.rc !== 1 || !r.out.includes('also 寫了 nobody')) fail(`知識：also 寫了不存在的角色要擋（exit ${r.rc}）`); else ok(); }
  { reset(dir); jedit(dir, J => { J.roles.push({ id: 'guest', name: '客人', outside: true }); }); const r = run(dir, '--wiki'); if (r.rc !== 0 || fs.existsSync(path.join(dir, 'intents', '知識庫', '角色', 'guest.md'))) fail('知識庫：系統外的角色不出員工的知識庫'); else ok(); }
  reset(dir);
  gitQuiet(dir, 'tag', '-a', 'v1', '-m', '第一版'); jedit(dir, J => { const r = J.principles.find(p => p.id === 'rule_quote_remind'); r.text = r.text.replace('3 天', '5 天'); });
  gitQuiet(dir, 'commit', '-qam', 'v2'); gitQuiet(dir, 'tag', '-a', 'v2', '-m', '跟進天數改 5 天');
  jedit(dir, J => { J.principles.find(p => p.id === 'rule_quote_remind').text = '工作目錄還沒 commit 的改動'; });
  { const r = run(dir, '--wiki'), kb = path.join(dir, 'intents', '知識庫'), t = fs.readFileSync(path.join(kb, '角色', 'sales.md'), 'utf8'), ch = (t.split('## 這一版改了什麼')[1] || '').split('\n## ')[0];
    if (r.rc !== 0 || !t.includes('版本 v2') || !t.includes('5 天') || t.includes('工作目錄還沒 commit') || !ch.includes('〔rule_quote_remind〕') || fs.readdirSync(require('os').tmpdir()).some(f => f.startsWith('ids-wiki-') && fs.statSync(path.join(require('os').tmpdir(), f)).mtimeMs > Date.now() - 60000)) fail(`知識庫：要照 v2 那一版產生、「這一版改了什麼」要有改的那條、暫存資料夾要清掉（exit ${r.rc}：${r.out.slice(0, 200)}）`); else ok(); }
  gitQuiet(dir, 'tag', '-d', 'v1', 'v2'); gitQuiet(dir, 'reset', '-q', '--hard', 'HEAD~1'); reset(dir);
  // 版本號也認 semver（2026-10-29 ns-erp 的 tag 是 v1.0.0）
  gitQuiet(dir, 'tag', '-a', 'v1.0.0', '-m', '第一版');
  { const r = run(dir, '--wiki'), m = r.rc === 0 ? kbMeta() : {}; if (r.rc !== 0 || !String(m.version || '').startsWith('v1.0.0') || m.for_employees !== true) fail(`知識庫：v1.0.0 這種版本號也是定版本（exit ${r.rc}：${m.version}）`); else ok(); }
  gitQuiet(dir, 'tag', '-d', 'v1.0.0'); reset(dir);
  // 決策紀錄和原話都拿上一版比，不比日期：定版本當天、定之前記的已經在那一版裡；定完版本，這一版的原話從零開始
  { const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10), said = path.join(dir, 'intents', '原話', 'ZZ.md'), H = (id, about, x) => ({ id, date: today, about, was: 'ZZ舊', now: 'ZZ新', why: 'ZZ因為', who: 'pm', ...x });
    jedit(dir, J => { J.system.history = [H('h1', ['intent:1'])]; }); fs.writeFileSync(said, '## ZZ第一段\n「ZZ舊話」\n');
    gitQuiet(dir, 'add', '-A'); gitQuiet(dir, 'commit', '-qm', 'h1'); gitQuiet(dir, 'tag', '-a', 'v1', '-m', '第一版');
    const a = run(dir, '--notes'), s0 = run(dir, '--said');
    jedit(dir, J => { J.system.history.push(H('h2', ['intent:1'])); }); fs.appendFileSync(said, '\n## ZZ第二段\n「ZZ新話」\n');
    const b = run(dir, '--notes'), s1 = run(dir, '--said'), m = run(dir, '--map');
    if (a.out.includes('這一版記的決策紀錄') || !b.out.includes('這一版記的決策紀錄 1 筆') || !b.out.includes('- h2 ') || b.out.includes('- h1 ')) fail(`決策紀錄：定版本當天記的那一筆不算進下一版（定完：${(a.out.match(/這一版記的決策紀錄[^\n]*/) || ['沒列'])[0]}；再記一筆：${(b.out.match(/這一版記的決策紀錄[^\n]*/) || ['沒列'])[0]}）`); else ok();
    if (!s0.out.includes('沒有存原話') || !s1.out.includes('ZZ新話') || s1.out.includes('ZZ舊話') || !m.out.includes('存了 1 段原話') || !m.out.includes('ZZ第二段') || m.out.includes('ZZ第一段')) fail(`原話：--said 和總覽只列上一版之後存的那一段（定完：${s0.out.slice(0, 40)}；再存一段：${(m.out.match(/存了 \d+ 段原話/) || ['沒列'])[0]}）`); else ok();
    // 定版本時查（exit 3）：跟上一版比，變了、拿掉了要有一筆決策紀錄指到它，多了功能或規則至少要有一筆；平常出頁不擋
    const back = () => { gitQuiet(dir, 'checkout', '-q', '.'); gitQuiet(dir, 'clean', '-fdq'); }, miss = '之後沒有決策紀錄指到它';
    [['功能改了說法、沒有決策紀錄，定版本擋', J => { J.features.find(f => f.id === 'feature_quote_send').text += '（改過）'; }, ['--gate'], 3, '功能 feature_quote_send 改了，v1 ' + miss],
      ['功能改了說法、沒有決策紀錄，平常出頁不擋', J => { J.features.find(f => f.id === 'feature_quote_send').text += '（改過）'; }, [], 0, null, miss],
      ['功能改了說法、有一筆指到它，不擋這一條', J => { J.features.find(f => f.id === 'feature_quote_send').text += '（改過）'; J.system.history.push(H('h2', ['feature_quote_send'])); }, ['--gate'], 3, null, miss],
      ['規則拿掉了、沒有決策紀錄，定版本擋', J => { const r = J.principles.find(p => p.id === 'rule_quote_remind_again_zz'); J.principles = J.principles.filter(p => p !== r); J.system.intents[0].output += '（改過）'; }, ['--gate'], 3, '第 1 件意圖改了，v1 ' + miss],
      ['多了一條規則、沒有決策紀錄，定版本擋', addRule, ['--gate'], 3, 'v1 之後多了規則 rule_quote_remind_again，還沒有決策紀錄'],
      ['多了一條規則、記了一筆，不擋這一條', J => { addRule(J); J.system.history.push(H('h2', ['rule_quote_remind_again'], { was: undefined })); }, ['--gate'], 3, null, '還沒有決策紀錄'],
    ].forEach(([name, edit, args, rc, want, never]) => { back(); jedit(dir, edit); const r = run(dir, ...args);
      if (r.rc !== rc || (want && !r.out.includes(want)) || (never && r.out.includes(never))) fail(`決策紀錄：${name}（exit ${r.rc}：${r.out.split('\n').filter(l => /決策紀錄/.test(l)).join(' / ').slice(0, 200)}）`); else ok(); });
    // 決定對到誰在驗：紀錄說規則改了，同名測試卻跟上一版一樣，定版本擋；測試改了、或那一筆寫 reword 就不擋；--notes 每筆列誰在驗
    const stale = '卻跟 v1 一樣', chg = J => { const r = J.principles.find(p => p.id === 'rule_quote_remind'); r.text = r.text.replace('3 天', '5 天'); return r; };
    [['規則改了、測試沒改，定版本擋', J => { chg(J); J.system.history.push(H('h2', ['rule_quote_remind'])); }, null, ['--gate'], 3, 'test_rule_quote_remind ' + stale],
      ['規則改了、測試也改了，不擋這一條', J => { chg(J); J.system.history.push(H('h2', ['rule_quote_remind'])); }, s => s.replace(/(\n    def test_rule_quote_remind\(self[^)]*\):\n)/, '$1        ZZ = 5\n'), ['--gate'], 3, null, stale],
      ['只改措辭（reword），測試不用改', J => { chg(J); J.system.history.push(H('h2', ['rule_quote_remind'], { reword: true })); }, null, ['--gate'], 3, null, stale],
      ['reword 寫了別的值，不出頁', J => { J.system.history.push(H('h2', ['rule_quote_remind'], { reword: '是' })); }, null, [], 1, 'reword 只寫 true'],
      ['--notes 每筆決定列誰在驗', J => { chg(J); J.system.history.push(H('h2', ['rule_quote_remind'])); }, null, ['--notes'], 0, '驗它的：規則 rule_quote_remind｜test_rule_quote_remind（跟上一版一樣）'],
    ].forEach(([name, edit, py, args, rc, want, never]) => { back(); jedit(dir, edit); if (py) fedit(dir, PY, py); const r = run(dir, ...args);
      if (r.rc !== rc || (want && !r.out.includes(want)) || (never && r.out.includes(never))) fail(`決定對到誰在驗：${name}（exit ${r.rc}：${r.out.split('\n').filter(l => /決策紀錄|驗它的|reword/.test(l)).join(' / ').slice(0, 260)}）`); else ok(); });
    back(); gitQuiet(dir, 'tag', '-d', 'v1'); gitQuiet(dir, 'reset', '-q', '--hard', 'HEAD~1'); reset(dir); } };

// ── 三之二、員工手冊（2026-10-29）：同一批知識照 manuals[] 的章節排，一筆只在一章；產生不了的原樣帶過去；定版本時每一筆都要有一章 ──
const manualChecks = dir => { const mo = path.join(dir, 'intents', '手冊'), md = (c, f) => { const x = path.join(mo, c, f); return fs.existsSync(x) ? fs.readFileSync(x, 'utf8') : ''; };
  const DECL = [{ id: 'm_sales', category: 'manual', group: '工作流程', title: '業務手冊', file: '業務手冊.md', covers: { roles: ['sales'] }, intro: '業務每天在系統做的事。', flowchart: '報價流程' },
    { id: 'r_quote', category: 'rule', group: '規則', title: '報價', file: '報價.md', covers: { data: ['quote'] } },
    { id: 'org', category: 'org', title: '組織', file: '組織.md', source: 'docs/組織.md' }];
  const withDecl = J => { J.manuals = JSON.parse(JSON.stringify(DECL)); }, org = d => { fs.mkdirSync(path.join(d, 'docs'), { recursive: true }); fs.writeFileSync(path.join(d, 'docs', '組織.md'), '## 組織\n\n王小明：店長\n'); };
  // 照宣告分章：規定只在它那一章、目錄跟公司文件讀的一樣、原樣帶過去的一字不差、沒分到的提醒、只跑 --manual 不寫知識庫
  { reset(dir); jedit(dir, withDecl); org(dir); const r = run(dir, '--manual'), M = fs.existsSync(path.join(mo, 'manuals.json')) ? JSON.parse(fs.readFileSync(path.join(mo, 'manuals.json'), 'utf8')) : {};
    const all = ['manual/業務手冊.md', 'rule/報價.md'].map(x => md(...x.split('/'))), rule = md('rule', '報價.md'), man = md('manual', '業務手冊.md');
    const lock = '改了就回到草稿、送出日清掉', bad = all.join('\n').match(/〔|\{param_|(?<![A-Za-z0-9_])(rule|feature|act|perm|param|case)_[a-z0-9_]+/);
    if (r.rc !== 0 || Object.keys(M).join() !== 'manual,rule,org' || JSON.stringify(M.rule[0]) !== '{"file":"報價.md","title":"報價","depts":"*","group":"規則"}' || !rule.includes('## 規則') || !rule.includes(lock) || man.includes(lock)
      || !man.includes('{{flowchart 報價流程}}') || !man.includes('> 業務每天在系統做的事。') || !man.includes('## 你在這套系統做的事') || !man.includes('（見〈報價〉）') || !rule.includes('### 報價單：送出') || md('org', '組織.md') !== '## 組織\n\n王小明：店長\n'
      || bad || !r.out.includes('沒分到手冊的任何一章') || gitQuiet(dir, 'status', '--porcelain', '--', 'intents/知識庫').trim())
      fail(`手冊：照 manuals[] 分章（exit ${r.rc}${bad ? `，內文有 ${bad[0]}` : ''}：${r.out.slice(0, 240)}）`); else ok(); }
  // 項目自己寫的 chapter、根據指到那一章的檔，都排在 covers 前面
  { reset(dir); jedit(dir, J => { withDecl(J); J.principles.find(p => p.id === 'rule_customer_delete').chapter = 'r_quote'; J.principles.find(p => p.id === 'rule_product_delete').basis = ['docs/wiki/rule/報價.md §商品']; }); org(dir);
    const r = run(dir, '--manual'), rule = md('rule', '報價.md'); if (r.rc !== 0 || !rule.includes('開過報價單的客戶不能刪') || !rule.includes('報價單用過的商品不能刪')) fail(`手冊：chapter、basis 決定進哪一章（exit ${r.rc}：${r.out.slice(0, 160)}）`); else ok(); }
  // 宣告寫錯擋：covers 寫了沒有的資料、chapter 指到沒有的章、source 找不到、原樣帶過去的又寫 covers
  for (const [title, mut, must] of [
    ['covers 寫了沒有的資料', J => { withDecl(J); J.manuals[1].covers.data.push('nope'); }, 'covers.data 寫了 nope'],
    ['chapter 指到沒有的章', J => { withDecl(J); J.principles[0].chapter = 'nochap'; }, 'chapter 寫了 nochap'],
    ['source 找不到', J => { withDecl(J); J.manuals[2].source = 'docs/沒有.md'; }, 'source 找不到 docs/沒有.md'],
    ['原樣帶過去的又寫 covers', J => { withDecl(J); J.manuals[2].covers = { data: ['quote'] }; }, '不能再寫 covers'],
    ['同一個檔宣告兩次', J => { withDecl(J); J.manuals.push({ ...J.manuals[1], id: 'r_quote2' }); }, '宣告了兩次'],
  ]) { reset(dir); jedit(dir, mut); org(dir); const r = run(dir, '--manual'); if (r.rc !== 1 || !r.out.includes(must) || fs.existsSync(mo)) fail(`手冊：${title}要擋（要 exit 1、出現「${must}」、不寫檔；實際 exit ${r.rc}：${r.out.slice(0, 200)}）`); else ok(); }
  // --wiki：入口檔寫了 manuals[] 就連手冊一起出
  { reset(dir); jedit(dir, withDecl); org(dir); const r = run(dir, '--wiki'); if (r.rc !== 0 || !fs.existsSync(path.join(mo, 'manuals.json')) || !fs.existsSync(path.join(dir, 'intents', '知識庫', '知識.jsonl'))) fail(`手冊：寫了 manuals[]，--wiki 連手冊一起出（exit ${r.rc}）`); else ok(); }
  // 只管知識庫、手冊的欄位（規則的 ask、chapter，入口檔的 manuals）改了，指紋和關卡結果不准跟著變
  { reset(dir); const g0 = run(dir, '--gate'); jedit(dir, J => { withDecl(J); const p = J.principles.find(x => x.id === 'rule_quote_sent_lock'); p.ask = ['送出了還能改嗎？']; p.chapter = 'r_quote'; }); org(dir); const g1 = run(dir, '--gate');
    if (g1.rc !== g0.rc || g1.out !== g0.out) fail(`手冊：加 ask、chapter、manuals 不准改變關卡結果（之前 exit ${g0.rc}、之後 exit ${g1.rc}：${g1.out.slice(0, 200)}）`); else ok(); }
  // 定版本的手冊：沒分到章的擋（在版本上產生，原本的不動）
  reset(dir); jedit(dir, withDecl); org(dir); gitQuiet(dir, 'add', '-A'); gitQuiet(dir, 'commit', '-qm', 'manuals'); gitQuiet(dir, 'tag', '-a', 'v1', '-m', '第一版');
  { const r = run(dir, '--manual'); if (r.rc !== 1 || !r.out.includes('定版本的手冊每一筆都要有一章') || fs.existsSync(mo)) fail(`手冊：定版本時沒分到章的要擋（exit ${r.rc}：${r.out.slice(0, 200)}）`); else ok(); }
  gitQuiet(dir, 'tag', '-d', 'v1'); gitQuiet(dir, 'reset', '-q', '--hard', 'HEAD~1'); reset(dir); };

// ── 五、網頁的格子要有內容（2026-10-24 使用者退「要有這一頁」：一格只重複另一欄就是沒內容） ──
const webChecks = dir => { reset(dir); const r = run(dir); const h = fs.readFileSync(path.join(dir, 'intents', '系統架構.html'), 'utf8');
  const bad = [...h.matchAll(/<td[^>]*>\s*(要有這一頁|要有這種資料|要有這個對話框|要有這個功能|這一頁|這種資料)\s*<\/td>/g)].map(m => m[1]);
  if (bad.length) fail(`網頁有只是佔位句的格子：${[...new Set(bad)].join('、')}`); else ok();
  if (/要有「[^」]+」這一頁|要管「[^」]+」這種資料/.test(h)) fail('項目對話框、複製文字還有「要有「X」這一頁」「要管「X」這種資料」'); else ok();
  const bare = [...h.matchAll(/<td>(按「[^」]+」)<\/td>/g)].map(m => m[1]); if (bare.length) fail(`動作列只寫了按鈕名、沒寫按了會怎樣：${[...new Set(bare)].slice(0, 5).join('、')}`); else ok();
  if (!/按「刪除」：刪掉這筆報價單/.test(h)) fail('單純的刪除鈕要寫「刪掉這筆報價單」'); else ok();
  reset(dir); jedit(dir, J => { J.pages.find(p => p.id === 'quote_detail').actions.push({ label: '蓋章', feature: 'feature_quote' }); }); const r3 = run(dir);
  if (!/提醒：1 顆按鈕沒寫按了會怎樣（〈報價單詳細〉「蓋章」/.test(r3.out)) fail(`動詞不認得的單純按鈕要提醒：${r3.out.split('\n').filter(l => l.includes('按鈕')).join(' / ').slice(0, 200)}`); else ok();
  // 2026-11-16 試跑：系統往外送的那條功能上補送的鈕「重傳通知」，四種寫法都套不上；產生器要看得懂「通知」
  reset(dir); jedit(dir, J => { J.pages.find(p => p.id === 'quote_detail').actions.push({ label: '重傳通知', feature: 'feature_quote' }); }); const r4 = run(dir);
  if (/沒寫按了會怎樣[^\n]*重傳通知/.test(r4.out) || !fs.readFileSync(path.join(dir, 'intents', '系統架構.html'), 'utf8').includes('按「重傳通知」：再送一次通知（走寄件匣）')) fail(`「重傳通知」要看得懂、寫出按了會怎樣：${r4.out.split('\n').filter(l => l.includes('按鈕')).join(' / ').slice(0, 200)}`); else ok();
  // 頁的名字照表取（2026-11-16 試跑：同一個對話框三次三個名字）：course/final 的「選客戶對話框」「客戶對話框」要提醒、點名該叫什麼
  if (!/提醒：\d+ 個頁的名字沒照表取（[^）]*customer_picker「選客戶對話框」該叫「客戶選擇對話框」[^）]*customer_detail「客戶對話框」該叫「客戶編輯對話框」/.test(r.out)) fail(`頁名沒照表取要提醒：${r.out.split('\n').filter(l => l.includes('頁的名字')).join(' / ').slice(0, 200)}`); else ok();
  // 工程做法畫面上看不到的（2026-11-16 重跑：案例審查說那一步驗錯規則，拿掉就不出頁）：沒有案例、沒有同名測試只提醒，不擋
  { reset(dir); jedit(dir, J => { const src = J.principles.find(p => p.id === 'rule_list_paging'); J.principles.push({ ...src, id: 'rule_quote_probe', name: '探針', text: '測試用的工程做法' }); }); const re = run(dir);
    if (re.rc !== 0 || !/提醒：1 條工程做法沒有案例的步驟驗它（rule_quote_probe）/.test(re.out) || /原則 rule_quote_probe 沒有案例的步驟驗它/.test(re.out)) fail(`工程做法沒有案例、沒有同名測試：只提醒、不擋（exit ${re.rc}：${re.out.split('\n').filter(l => l.includes('rule_quote_probe')).join(' / ').slice(0, 240)}）`); else ok(); }
  // 每條規則一個同名測試（系統架構 v3 第十二節）：工程做法有案例的某一步驗它，也照樣要（以前人照案例走才算數，驗收改看 E2E 之後拿掉這個例外）
  { let feat = null; reset(dir); jedit(dir, J => { const src = J.principles.find(p => p.id === 'rule_list_paging'); feat = src.feature; J.principles.push({ ...src, id: 'rule_quote_probe', name: '探針', text: '測試用的工程做法' });
      const c = J.cases.find(x => x.feature === feat); c.steps[0].verifies = [...(c.steps[0].verifies || []), 'rule_quote_probe']; }); const re = run(dir, '--feature', feat);
    if (!/工程做法 rule_quote_probe 還沒有同名測試 test_rule_quote_probe/.test(re.out)) fail(`工程做法有案例驗它，--feature 的還差什麼也要列它的同名測試（exit ${re.rc}：${re.out.split('\n').filter(l => l.includes('rule_quote_probe')).join(' / ').slice(0, 240)}）`); else ok(); }
  // --cases all：建立時審案例，功能還沒有頁，不帶功能一則都不印；all 要印每一條
  { reset(dir); const J = archRead(dir), ca = run(dir, '--cases', 'all').out, n = J.features.filter(f => (J.cases || []).some(c => c.feature === f.id)).length, got = (ca.match(/^功能 \d+〈/gm) || []).length;
    if (got !== J.features.length || n < 1 || !run(dir, '--cases').out.includes('跑 --cases all')) fail(`--cases all 要印每一條功能（${J.features.length} 條），實際 ${got} 條；不帶功能要指到 --cases all`); else ok(); }
  const dup = [...h.matchAll(/<tr[^>]*>\s*<td class="key">(?:<a class="lnk"[^>]*>)?([^<]+)(?:<\/a>)?<\/td><td>([^<]*)<\/td>/g)].filter(m => m[2].trim() === m[1].trim()).map(m => m[1]);
  if (dup.length) fail(`功能對話框的內容欄只重複了名字：${dup.slice(0, 5).join('、')}`); else ok();
  if (!/的狀態：按「成交」從已送出進來，之後不能改、不能刪/.test(h)) fail('詞彙表的狀態要寫按哪顆進來、之後鎖什麼'); else ok();
  if (/要有這個功能：/.test(h)) fail('業務邏輯第一列：人說的只是功能清單那一行就不抄標題，沒有這一列'); else ok();
  // 功能寫了根據（basis，選填）：業務邏輯第一列寫出來；根據要在意圖功能.md、原話裡照抄得到
  { reset(dir); const q = (fs.readFileSync(path.join(dir, 'intents', '意圖功能.md'), 'utf8').match(/^- 想解決的痛點：(.+)$/m) || [])[1] || '';
    jedit(dir, J => { J.features.find(f => f.id === 'feature_quote_send').basis = [q]; }); const rb = run(dir), hb = fs.readFileSync(path.join(dir, 'intents', '系統架構.html'), 'utf8');
    if (!q || rb.rc !== 0 || !hb.includes(`要有這個功能：根據「${esc0(q)}」`)) fail(`功能寫了根據，業務邏輯第一列要寫出來（exit ${rb.rc}）`); else ok();
    reset(dir); jedit(dir, J => { J.features.find(f => f.id === 'feature_quote_send').basis = ['意圖功能.md 和原話裡都沒有的一句']; }); const rn = run(dir);
    if (rn.rc !== 1 || !rn.out.includes('的根據找不到')) fail(`根據寫了就要照抄得到（exit ${rn.rc}）`); else ok(); }
  if (/<td>新增、修改、刪除的就是它<\/td>/.test(h)) fail('資料頁籤不准重複標題（X 的就是它）'); else ok();
  { const pane = id => ((h.match(new RegExp(`<template id="dlg-${id}"[\\s\\S]*?data-fpane="1"`)) || [''])[0]);   // 資料頁籤只列這條功能真的碰到的（2026-10-24 審核列出訂單底下全部從屬資料被退）
    const send = pane('feature_quote_send'), crud = pane('feature_quote');
    if (/#\/data\/quote_item/.test(send) || !/#\/data\/quote_item/.test(crud) || /#\/data\/(customer|product|employee)/.test(crud)) fail('資料頁籤：送出不列報價單品項；新增、修改、刪除列品項，不列選來用的客戶、商品、員工'); else ok();
    const tpl = ((h.match(/<template id="dlg-feature_quote"[\s\S]*?<\/template>/) || [''])[0]), pane2 = n => (tpl.split(`data-fpane="${n}"`)[1] || '').split('data-fpane=')[0];
    if ([...tpl.matchAll(/data-tabkey="(\w+)"/g)].map(m => m[1]).join() !== 'data,act,perm,biz') fail(`功能對話框的頁籤只有資料、動作、權限、業務邏輯（系統架構 v3：頁面在畫面頁，工程做法、作業規範、驗收案例不上網頁）：${[...tpl.matchAll(/data-tabkey="(\w+)"/g)].map(m => m[1]).join()}`); else ok();
    if (!/<th>名稱<\/th>/.test(pane2(1)) || !/<td>在〈報價單列表〉按「新增報價單」：開〈報價單詳細〉<\/td>/.test(pane2(1))) fail('動作頁籤第一欄是動作，內容一句寫完整：在哪一頁按哪顆、按了會怎樣'); else ok();
    { const cu = ((h.match(/<template id="dlg-feature_customer"[\s\S]*?<\/template>/) || [''])[0].split('data-fpane="1"')[1] || '').split('data-fpane=')[0], ord = [...cu.matchAll(/<td class="key">([^<]+)<\/td>/g)].map(m => m[1]).join('、');
      if (ord !== '新增客戶、儲存、刪除') fail(`動作頁籤照新增、修改、刪除排：客戶是「${ord}」`); else ok(); }
    const pm = pane2(2);   // 權限頁籤：側欄權限頁那張表只留這條功能的列，底下規則表
    if (!/<table class="dtbl perm pmx">/.test(pm) || !/<th>名稱<\/th>/.test(pm) || /<th>頁面<\/th>/.test(pm) || !/<th class="c">業務<\/th>/.test(pm) || !/<td class="key">新增報價單<\/td>/.test(pm) || /<td class="key">「/.test(pm) || /查看(列表|詳細)/.test(pm) || /<th class="c">管理員<\/th>/.test(pm) ) fail('權限頁籤：第一欄能做什麼，名字沒有查看的增刪改不列看，一個角色一欄打勾，管理員沒按鈕可按不列'); else ok();
    if (!/業務只看得到、改得到自己開的報價單；老闆看得到全部/.test(pm) || /<td class="key">規則<\/td>/.test(pm)) fail('權限頁籤：掛在這條功能的權限規則在底下另一張表'); else ok();
    const lose = ((h.match(/<template id="dlg-feature_quote_lose"[\s\S]*?<\/template>/) || [''])[0]);   // 沒成交的案例驗 rule_quote_followup（掛在送出）：要列、第一欄寫掛在哪條
    if (!/<th>掛在<\/th>/.test(lose) || !/<td class="key"><a class="lnk" href="#\/mod\/feature_quote_send">功能 3〈報價單：送出〉<\/a><\/td>[\s\S]{0,200}data-code="rule_quote_followup"|data-code="rule_quote_followup"[^>]*><td class="key"><a class="lnk" href="#\/mod\/feature_quote_send">功能 3〈報價單：送出〉/.test(lose)) fail('案例驗到、掛在別條功能的規則要列出來，第一欄寫掛在哪條功能'); else ok();
    if (!/<th>資料<\/th>/.test(pane2(0)) || /<th>內容<\/th>/.test(pane2(0)) || !/<td class="key"><a class="lnk" href="#\/data\/quote">報價單<\/a><\/td><\/tr>/.test(pane2(0))) fail('資料頁籤：只有資料名一欄，沒有空的內容欄'); else ok();
    const sendTpl = ((h.match(/<template id="dlg-feature_quote_send"[\s\S]*?<\/template>/) || [''])[0]), sendPerm = (sendTpl.split('data-fpane="2"')[1] || '').split('data-fpane=')[0];
    if (/能用</.test(sendPerm) || /只看得到、改得到自己開的報價單/.test(sendPerm)) fail('權限頁籤只列這條功能的頁、按鈕和掛在它身上的規則，不列誰能用資料、別條功能的規則'); else ok(); }
  // 增查改刪＋查詢（2026-10-24 使用者定）：沒照做的要提醒；照做了，增刪改那條列查看詳細、查詢列查看列表和看得到哪幾筆
  { reset(dir); const r0 = run(dir);
    if (!/提醒：\d+ 個列表頁沒有「查詢」功能用到它（〈報價單列表〉/.test(r0.out) || !/提醒：\d+ 條增刪改的名字沒有「查看」（功能 1〈報價單：新增、修改、刪除〉/.test(r0.out)) fail(`沒有查詢、增刪改名字沒查看要提醒：${r0.out.split('\n').filter(l => /查詢|查看/.test(l)).join(' / ').slice(0, 240)}`); else ok();
    reset(dir); jedit(dir, J => { J.features.find(f => f.id === 'feature_quote').name = '新增、查看、修改、刪除';   // 功能改名，意圖功能.md 的功能清單一起改
      J.features.splice(J.features.findIndex(f => f.id === 'feature_quote') + 1, 0, { id: 'feature_quote_query', name: '查詢', role: 'sales', text: '業務在報價單列表找報價單，只看得到自己開的', pages: ['quote_list'], data: 'quote' }); });
    fedit(dir, 'intents/意圖功能.md', t => t.replace('- 業務｜報價單：新增、修改、刪除', '- 業務｜報價單：新增、查看、修改、刪除'));
    const r1 = run(dir), h1 = fs.readFileSync(path.join(dir, 'intents', '系統架構.html'), 'utf8'), permOf = id => { const m = (h1.match(new RegExp(`<template id="dlg-${id}"[\\s\\S]*?<\\/template>`)) || [''])[0], i = [...m.matchAll(/data-ftab="(\d+)"[^>]*>([^<]+)/g)].find(x => x[2] === '權限'); return i ? (m.split(`data-fpane="${i[1]}"`)[1] || '').split('data-fpane=')[0] : ''; };
    const crud = permOf('feature_quote'), q = permOf('feature_quote_query');
    if (!/<td class="key">查看詳細<\/td>/.test(crud) || /查看列表/.test(crud) || !/<td class="key">查看列表<\/td>/.test(q) || !/只看自己開的單/.test(q) || /<td class="key">「/.test(q) || /〈報價單列表〉/.test((r1.out.match(/提醒：\d+ 個列表頁沒有「查詢」[^\n]*/) || [''])[0])) fail(`增刪改那條列查看詳細、查詢列查看列表和看得到哪幾筆（exit ${r1.rc}）`); else ok(); }
  // 權限頁（2026-10-25 使用者）：表頭分開；一種資料的權限規則條列，一條一列短名、點了開對話框。沒有狀態欄
  { reset(dir); run(dir); const h = fs.readFileSync(path.join(dir, 'intents', '系統架構.html'), 'utf8'), J = JSON.parse(fs.readFileSync(path.join(dir, 'intents', '系統架構.json'), 'utf8'));
    const view = (h.match(/<section class="view fill" data-view="perm"[\s\S]*?<\/section>/) || [''])[0], rules = J.principles.filter(p => p.about === 'roles' && p.data), rows = [...view.matchAll(/<tr class="prule">([\s\S]*?)<\/tr>/g)].map(m => m[1]);
    const bad = [(/<thead><tr>[\s\S]*?<th>資料<\/th><th>動作<\/th>/.test(view) && !/狀態<\/th>|class="qst/.test(view)) || '表頭放在 thead、沒有狀態一欄', rows.length === rules.length || `規則 ${rules.length} 條、條列了 ${rows.length} 列`,
      rules.every(p => rows.some(r => r.includes(`href="#/infer/${p.id}">${p.name || '（還沒取名）'}</a>`))) || '每條規則一列：短名（沒取名寫還沒取名，不放全文）、連到它的對話框', rules.every(p => !p.name || !view.includes(esc0(p.text))) || '權限頁不放規則全文', !/<td class="key gc[^"]*"[^>]*>[^<]*<div/.test(view) || '資料格不放規則全文', !/<td class="nowrap">「/.test(view) || '能做什麼不加引號',
      /<div class="card qcard lcard"><div class="qtool"><div class="srch"><input type="search" class="lsearch"/.test(view) || '權限頁要跟功能頁同一張卡：上面搜尋', !/<div class="scope">/.test(view) || '勾底下不放長句',
      (/<a class="lnk" href="#\/perm\/scope-quote_list">部分<\/a>/.test(view) && /<template id="dlg-scope-quote_list"/.test(h)) || '只看得到某些筆寫「部分」、點了開那一頁看得到哪幾筆'].filter(x => x !== true);
    if (bad.length) fail(`權限頁：${bad.join('；')}`); else ok(); }
  // 列表頁跟功能頁一致（2026-10-25 使用者）：每一頁都是一張大卡，上面搜尋，表在卡裡。系統架構 v3 十頁：其他頁四張（外部系統、原則、參數、詞彙），驗收兩張（E2E、定版前要回答的題）
  { reset(dir); run(dir); const h = fs.readFileSync(path.join(dir, 'intents', '系統架構.html'), 'utf8'), v = id => (h.match(new RegExp(`<section class="view fill" data-view="${id}"[\\s\\S]*?</section>`)) || [''])[0];
    const miss = [['intent', 1], ['data', 1], ['page', 1], ['flow', 1], ['calc', 1], ['perm', 1], ['sys', 4], ['ver', 1]].filter(([id, n]) => (v(id).match(/<div class="card qcard lcard"[^>]*><div class="qtool"><div class="srch">/g) || []).length !== n || /<div class="card tbl"/.test(v(id))).map(([id]) => id);
    if (miss.length) fail(`這幾頁的表沒有用跟功能頁一樣的卡：${miss.join('、')}`); else ok(); }
  // 總覽（2026-11-16 使用者，系統架構 v3 第八節）：第一頁；意圖在上，一個模組一個大框、一列一種資料接它的功能和畫面；每條功能出現一次；第二個檢視是關係圖
  { reset(dir); run(dir); const h = fs.readFileSync(path.join(dir, 'intents', '系統架構.html'), 'utf8'), J = JSON.parse(fs.readFileSync(path.join(dir, 'intents', '系統架構.json'), 'utf8'));
    const ov = (h.match(/<section class="view fill" data-view="overview"[\s\S]*?<\/section>\n<section/) || [''])[0], fns = [...ov.matchAll(/<a class="omfn" href="#\/infer\/([a-z0-9_]+)"/g)].map(m => m[1]);
    const rowOf = id => (ov.split(`<a class="omd" href="#/data/${id}">`)[1] || '').split('<div class="omrow">')[0];
    const bad = [!!ov || '沒有總覽頁', /class="tab on" data-mtab="map">總覽<\/button><button[^>]*data-mtab="rel">關係<\/button>/.test(ov) || '總覽兩個檢視：總覽（預設）、關係', fns.length === J.features.length && new Set(fns).size === fns.length || `功能 ${J.features.length} 條，總覽上 ${fns.length} 條（不重複 ${new Set(fns).size}）`,
      ((J.modules || []).length ? (/<span class="omk">模組[^<]*<\/span><a href="#\/overview\/mod_quote"><b>報價<\/b>/.test(ov) && /<span class="omsk">lean-stack 帶的<\/span>/.test(ov.split('mod_staff')[1] || '') && !/<span class="omsk">/.test(ov.split('mod_quote')[1].split('mod_staff')[0]))
        : ((ov.match(/<div class="ombox[ "]/g) || []).length === 1 && ov.includes(`<b>${J.system.name}</b>`))) || '每個模組一個大框，標「模組」和名字；員工管理標 lean-stack 帶的，業務那一塊不標（還沒分模組的整套一個框）',
      (/omfn" href="#\/infer\/feature_quote_send"/.test(rowOf('quote')) && /<span class="ompg"><i><\/i>報價單列表<\/span>/.test(rowOf('quote')) && /<span>報價單品項<\/span>/.test(rowOf('quote'))) || '一列一種資料，後面接它的功能和畫面；從屬的收進母資料那一列',
      !/id="mmdata"|data-mtab="tree"/.test(h) || '心智圖由總覽的圖取代，不再出'].filter(x => x !== true);
    if (bad.length) fail(`總覽：${bad.join('；')}`); else ok(); }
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
    const rNo = J4.term_no['角色:sales']; jedit(dir, J => { J.roles.find(r => r.id === 'sales').name = '業務員'; }); fedit(dir, 'intents/意圖功能.md', t => t.replace(/^- 業務｜/gm, '- 業務員｜')); run(dir); const J5 = rj();
    if (rNo == null || J5.term_no['角色:sales'] !== rNo || J5.no_used.terms !== J4.no_used.terms) bad.push(`角色改名要保留號碼（原本 ${rNo}，改名後 ${J5.term_no['角色:sales']}）`);
    jedit(dir, J => { J.features[1].no = J.features[0].no; }); const r5 = run(dir); if (r5.rc === 0 || !/功能編號重複/.test(r5.out)) bad.push('號碼重複要擋');
    if (bad.length) fail(`配號：${bad.join('；')}`); else ok(); reset(dir); }

  // 打開：這一頁在哪（2026-10-25 使用者：不要一步一步的操作）。一個檔好幾個網址的寫列表網址點一筆進去；對話框寫在哪一層裡
  { const cellOf = (h, id) => { const m = h.match(new RegExp(`<tr id="page-${id}">([\\s\\S]*?)</tr>`)), tds = m ? [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(x => x[1].replace(/<[^>]+>/g, '')) : []; return tds[tds.length - 2] || ''; };
    reset(dir); run(dir); const h = fs.readFileSync(path.join(dir, 'intents', '系統架構.html'), 'utf8');
    const bad = [cellOf(h, 'quote_list') === '報價單列表' || `報價單列表是「${cellOf(h, 'quote_list')}」`, cellOf(h, 'quote_detail') === '報價單列表→點一筆進去' || `報價單詳細是「${cellOf(h, 'quote_detail')}」`,
      cellOf(h, 'customer_detail') === '在〈客戶列表〉裡' || `客戶對話框是「${cellOf(h, 'customer_detail')}」`, cellOf(h, 'customer_picker') === '在〈報價單詳細〉裡' || `選客戶對話框是「${cellOf(h, 'customer_picker')}」`].filter(x => x !== true);
    if (bad.length) fail(`打開：${bad.join('；')}`); else ok(); }
  reset(dir); };
// scope 太長、帶括號要提醒（2026-10-24）
const scopeCheck = dir => { reset(dir); jedit(dir, J => { J.pages.find(p => p.id === 'quote_list').scope.sales = '自己的（業務是自己）'; }); const r = run(dir);
  if (!/提醒：1 個頁的 scope 太長或帶括號（〈報價單列表〉業務「自己的（業務是自己）」/.test(r.out)) fail(`scope 帶括號要提醒：${r.out.split('\n').filter(l => l.includes('scope')).join(' / ').slice(0, 200)}`); else ok(); reset(dir); };
// ── 四、分了模組（2026-10-23）：course/final 分成兩塊再 --split。拆了再合跟沒拆一樣、放錯檔擋、模組卡缺東西擋、搬模組不改變關卡結果 ──
const MODS_FIX = J => {   // 每個專案預設兩塊：這套系統的業務、lean-stack 帶的員工（照 骨架.json 的 mod_staff）
  const SK = JSON.parse(fs.readFileSync(path.join(SKILL, '骨架.json'), 'utf8'));
  J.modules = [
    { id: 'mod_quote', name: '報價', kind: 'core', purpose: '業務開報價單、追跟進、記成交或沒成交' },
    ...SK.modules.filter(m => m.id === 'mod_staff')];   // course/final 的程式沒有前台、會員，只帶員工那一塊
  const at = { quote: 'mod_quote', customer: 'mod_quote', product: 'mod_quote', employee: 'mod_staff' };
  J.data.forEach(d => { if (at[d.id]) d.module = at[d.id]; }); delete J.system.out; };   // 先不做只在意圖功能.md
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
  ['還沒分模組的舊專案，出頁時提醒還沒分模組', d => { const ad = path.join(d, 'intents', '系統架構'), J = JSON.parse(fs.readFileSync(archFile(d), 'utf8')); fs.readdirSync(ad).forEach(f => Object.entries(JSON.parse(fs.readFileSync(path.join(ad, f), 'utf8'))).forEach(([k, xs]) => { J[k] = [...(J[k] || []), ...xs]; })); delete J.modules; J.data.forEach(x => { delete x.module; }); fs.rmSync(ad, { recursive: true, force: true }); fs.writeFileSync(archFile(d), JSON.stringify(J, null, 2)); }, [], 0, '還沒分模組'],
];
const modChecks = dir => {
  // 沒拆：出頁擋，只讀的照印；記下來跟拆完比
  const VIEWS = [['--map'], ['--cases'], ['--perms'], ['--feature', '1'], ['--feature', '4']];
  { const r = run(dir); if (r.rc !== 1 || !r.out.includes('--split')) fail(`分了模組沒拆，出頁要擋、叫人跑 --split（exit ${r.rc}：${r.out.slice(0, 160)}）`); else ok(); }
  const before = VIEWS.map(a => strip(run(dir, ...a).out));
  { const r = run(dir, '--split'); if (r.rc !== 0 || !fs.existsSync(archFile(dir, 'mod_quote')) || !fs.existsSync(archFile(dir, 'mod_staff'))) fail(`--split 沒拆成兩個模組檔（exit ${r.rc}：${r.out.slice(0, 200)}）`); else ok(); }
  gitQuiet(dir, 'add', '-A'); gitQuiet(dir, 'commit', '-qm', 'split');
  VIEWS.forEach((a, i) => { const now = run(dir, ...a).out; if (now !== before[i]) { const x = before[i].split('\n'), y = now.split('\n'), k = x.findIndex((l, j) => l !== y[j]); fail(`拆了再合要跟沒拆一樣：${a.join(' ')} 第 ${k + 1} 行\n    沒拆：${(x[k] || '').slice(0, 160)}\n    拆了：${(y[k] || '').slice(0, 160)}`); } else ok(); });
  snapshot('modular', dir);
  // 模組也配號（2026-10-25）：入口檔的 modules 每塊一個 no，總覽的大框上寫「模組 N」
  { reset(dir); run(dir); const J = JSON.parse(fs.readFileSync(path.join(dir, 'intents', '系統架構.json'), 'utf8')), h = fs.readFileSync(path.join(dir, 'intents', '系統架構.html'), 'utf8');
    if (!(J.modules || []).length || !J.modules.every(m => Number.isInteger(m.no)) || !/<span class="omk">模組 1<\/span>/.test(h)) fail('模組要配號、總覽的大框上寫模組幾'); else ok(); }
  for (const [title, mutate, args, rc, must] of MOD_CASES) { reset(dir); if (mutate) mutate(dir); const r = run(dir, ...args);
    if (r.rc !== rc || (must && !r.out.includes(must))) fail(`分了模組：${title}（要 exit ${rc}、出現「${must}」；實際 exit ${r.rc}：${r.out.split('\n').slice(0, 4).join(' / ').slice(0, 260)}）`); else ok(); }
  // 網頁：模組不單獨一頁，總覽的關係頁籤有整體圖，也有一塊一張的資料關係圖（點上面那排切換）；資料頁只剩一張表
  { reset(dir); const r = run(dir), h = fs.existsSync(path.join(dir, 'intents', '系統架構.html')) ? fs.readFileSync(path.join(dir, 'intents', '系統架構.html'), 'utf8') : '';
    const mv = (h.split('data-view="overview"')[1] || '').split('</section>\n<section')[0], dv = (h.split('data-view="data"')[1] || '').split('<section')[0];
    if (r.rc !== 0 || h.includes('data-nav="module"') || !h.includes('data-nav="overview"') || !mv.includes('data-mp="all"') || !mv.includes('業務開報價單') || !mv.includes('data-mtab="rel"') || !h.includes('<template id="dlg-mod_quote"') || !h.includes('<template id="dlg-mod_staff"') || dv.includes('data-mp=') || !mv.includes('data-mc="mod_quote"') || !mv.includes('data-mc="mod_staff"') || !mv.includes('data-mp="mod_quote"') || !mv.includes('data-mp="mod_staff"')) fail(`網頁：沒有模組頁，總覽的關係頁籤有整體圖、一塊一張資料關係圖，每塊一張模組卡（框上寫為什麼存在），資料頁沒有關係圖（exit ${r.rc}）`); else ok(); }
  // 網頁的表（2026-10-23 使用者定）：不用分段列、不用模組頁籤，模組是一欄；先不做不上網頁、件數在總覽；不放 AI 用的分類名
  { reset(dir); fedit(dir, 'intents/意圖功能.md', t => t.replace(/(### 先不做\n+)/, '$1- 客戶自己上網查報價：第一版先給業務用\n')); const r = run(dir), h = fs.existsSync(path.join(dir, 'intents', '系統架構.html')) ? fs.readFileSync(path.join(dir, 'intents', '系統架構.html'), 'utf8') : '';
    const view = v => (h.split(`data-view="${v}"`)[1] || '').split('<section')[0], dec = view('ver'), inf = view('infer'), body = h.split('<body')[1] || '';
    const bad = [/<tr class="(mh|qmod|qdat)/.test(body) && '有分段列', /data-om=/.test(body) && '有模組頁籤', /先不做/.test(dec) && '先不做在驗收頁', /先不做/.test(inf) && '先不做在功能頁', !/先不做 1 件/.test(run(dir, '--map').out) && '總覽沒寫先不做幾件', !/<th>模組<\/th>/.test(inf) && '功能頁沒有模組欄', !/<th>模組<\/th>/.test(dec) && '驗收頁沒有模組欄', /被選來用的|過程中產生的/.test(body.split('<template')[0]) && '網頁上有 AI 用的分類名', /class="(pgnote|onote|relleg|ilead)"|上線前重走|上線前重看|不另外算/.test(body) && '網頁上有說明小字', /<small|class="dim2"|class="tgrp"|<span class="pgs"|class="f(grp|sub)"/.test(body.replace(/<span class="dim2 arr">/g, '')) && '網頁上有小字附註'].filter(Boolean);
    if (r.rc !== 0 || bad.length) fail(`網頁的表：${bad.join('、') || `exit ${r.rc}`}`); else ok(); }
  // 功能展開成資料、動作、權限（2026-10-23 使用者定；系統架構 v3 頁面在畫面頁）：對話框的頁籤照這個順序，誰能按在權限；--feature 照舊列頁
  { reset(dir); const r = run(dir), h = fs.existsSync(path.join(dir, 'intents', '系統架構.html')) ? fs.readFileSync(path.join(dir, 'intents', '系統架構.html'), 'utf8') : '';
    const dlg = (h.split('<template id="dlg-feature_quote"')[1] || '').split('</template>')[0], tabs = [...dlg.matchAll(/data-tabkey="(\w+)"/g)].map(m => m[1]).join(','), pane = i => (dlg.split(`data-fpane="${i}"`)[1] || '').split('data-fpane=')[0];
    const f1 = run(dir, '--feature', '1').out, at = k => f1.indexOf(k);
    const bad = [tabs.startsWith('data,act,perm') || `頁籤是 ${tabs}`, /「刪除」/.test(pane(1)) || '動作頁籤沒有單純的刪除鈕', /✓/.test(pane(2)) || '權限頁籤沒有按鈕', (at('## 資料') < at('## 頁') && at('## 頁') < at('## 動作') && at('## 動作') < at('## 權限')) || '--feature 的段落順序不對'].filter(x => x !== true);
    if (r.rc !== 0 || bad.length) fail(`功能展開成資料、頁面、動作、權限：${bad.join('、') || `exit ${r.rc}`}`); else ok(); }
  // 每條功能是頁上的一顆按鈕：一顆都沒有的提醒、對話框照樣有動作頁籤寫還沒有；只是看的（查看）不算
  { reset(dir); aedit(dir, 'mod_quote', J => J.pages.forEach(p => { p.actions = (p.actions || []).filter(a => a.feature !== 'feature_quote_export'); })); const r = run(dir), h = fs.existsSync(path.join(dir, 'intents', '系統架構.html')) ? fs.readFileSync(path.join(dir, 'intents', '系統架構.html'), 'utf8') : '';
    const dlg = (h.split('<template id="dlg-feature_quote_export"')[1] || '').split('</template>')[0];
    if (!/提醒：1 條功能還沒有動作.*匯出 PDF/.test(r.out) || !dlg.includes('data-tabkey="act"') || !dlg.includes('還沒有動作') || !run(dir, '--feature', 'feature_quote_export').out.includes('（還沒有：每條功能是頁上的一顆按鈕')) fail(`沒有按鈕的功能要提醒、對話框寫還沒有動作（exit ${r.rc}：${r.out.split('\n').filter(l => l.includes('動作')).join(' / ').slice(0, 260)}）`); else ok(); }
  // 帳戶型也是主要資料（2026-10-23 使用者定：錢包沒道理不是主要資料）：動作記一筆明細、明細引用它、它有欄位是明細的加總；算法只是提到明細、不是加總的不算
  { const acct = calc => J => { J.data.push({ id: 'ledger', name: '往來明細', module: 'mod_quote', refs: [{ to: 'customer', text: '一筆往來記在一家客戶' }], fields: [{ text: '金額', id: 'amount', type: '金額' }] });
      const c = J.data.find(d => d.id === 'customer'); c.fields.push({ text: '餘額', id: 'balance', type: '金額', calc });
      J.pages.find(p => p.id === 'customer_detail').actions.push({ label: '記往來', id: 'act_customer_ledger', feature: 'feature_customer', makes: ['ledger'] }); };
    reset(dir); aedit(dir, 'mod_quote', acct('這家客戶全部往來明細的金額加總')); const m1 = run(dir, '--map').out;
    reset(dir); aedit(dir, 'mod_quote', acct('最後一筆往來明細的日期')); const m2 = run(dir, '--map').out;
    if (!m1.includes('客戶 customer（主要資料）') || m2.includes('客戶 customer（主要資料）')) fail(`帳戶型要算主要資料、不是加總的不算（加總：${(m1.match(/客戶 customer（[^）]*）/) || [''])[0]}；不是加總：${(m2.match(/客戶 customer（[^）]*）/) || [''])[0]}）`); else ok(); }
  // 沒有狀態就沒有生命週期（2026-10-25 使用者）：帳戶型寫了 life 不出頁、不寫照出；有狀態的主要資料照樣要寫
  { const acct = life => J => { J.data.push({ id: 'ledger', name: '往來明細', module: 'mod_quote', refs: [{ to: 'customer', text: '一筆往來記在一家客戶' }], fields: [{ text: '金額', id: 'amount', type: '金額' }] });
      const c = J.data.find(d => d.id === 'customer'); if (life) c.life = life; else delete c.life; c.fields.push({ text: '餘額', id: 'balance', type: '金額', calc: '這家客戶全部往來明細的金額加總' });
      J.pages.find(p => p.id === 'customer_detail').actions.push({ label: '記往來', id: 'act_customer_ledger', feature: 'feature_customer', makes: ['ledger'] }); };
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
      ['一模一樣', J => { J.features.push({ id: 'feature_product_a', name: '甲', role: 'sales', text: '測試甲', pages: ['product_list'], data: 'product' }, { id: 'feature_product_b', name: '乙', role: 'sales', text: '測試乙', pages: ['product_list'], data: 'product' }); }, '這幾條多半是', '〈商品：甲〉'],
      ['掛錯資料', J => { J.features.push({ id: 'feature_customer_accept', name: '成交', role: 'sales', text: '測試成交', pages: ['quote_detail'], data: 'customer' }); ['act_quote_accept', 'act_quote_accept_undo'].forEach(id => { A(J, id).feature = 'feature_customer_accept'; }); }, '功能沒掛在', '轉的是報價單，不是客戶'],
      ['查看帶按鈕', J => { J.features.push({ id: 'feature_customer_view', name: '查看', role: 'sales', text: '測試查看', pages: ['customer_list'], data: 'customer' }); J.pages.find(p => p.id === 'customer_list').actions.find(a => a.label === '刪除').feature = 'feature_customer_view'; }, '「查看」帶了', '「刪除」'],
      ['試算掛在增刪改', J => { J.pages.find(p => p.id === 'quote_detail').actions.push({ label: '試算折扣', feature: 'feature_quote' }); }, '試算有自己的算法', '「試算折扣」掛在功能 1'],
      ['預覽', J => { J.pages.find(p => p.id === 'quote_detail').actions.push({ label: '預覽 PDF', feature: 'feature_quote_export' }); }, '不存資料的按鈕', '「預覽 PDF」'],
      ['別的角色在按', J => { F(J, 'feature_quote_accept').role = 'admin'; }, '不是同一個角色', '「成交」是業務、老闆在按'],
      ['增刪改的新增、刪除鈕給別的角色按是權限，不提醒', J => { F(J, 'feature_product').role = 'sales'; }, '', ''],
      ['名字串了撤銷', J => { F(J, 'feature_quote_accept').name = '成交、撤銷成交'; }, '一條一個動詞', '名字串了「成交」「撤銷成交」'],
      ['增刪改帶動作', J => { J.data.push({ id: 'ledger', name: '往來明細', module: 'mod_quote', refs: [{ to: 'customer', text: '一筆往來記在一家客戶' }], fields: [{ text: '金額', id: 'amount', type: '金額' }] }); J.pages.find(p => p.id === 'customer_detail').actions.push({ label: '記往來', id: 'act_customer_ledger', feature: 'feature_customer', makes: ['ledger'] }); J.cases.push({ id: 'case_customer_ledger', feature: 'feature_customer', title: '測試', rev: 1, page: 'customer_detail', given: '測試', steps: [{ do: '按', see: '有', verifies: ['act_customer_ledger'] }] }); }, '一條功能塞了幾個動作', '增刪改帶了動作的按鈕「記往來」'],
      ['同一個轉換兩條', J => { J.features.push({ id: 'feature_quote_send_batch', name: '批次送出', role: 'sales', text: '測試批次送出', pages: ['quote_list'], data: 'quote' }); J.pages.find(p => p.id === 'quote_list').actions.push({ label: '送出整批', id: 'act_quote_send_batch', feature: 'feature_quote_send_batch', roles: ['sales', 'boss'], turns: [{ from: 'draft', to: 'sent' }] }); J.cases.push({ id: 'case_quote_send_batch', feature: 'feature_quote_send_batch', title: '測試', rev: 1, page: 'quote_list', given: '測試', steps: [{ do: '按', see: '有', verifies: ['act_quote_send_batch'] }] }); }, '同一個轉換', '都把報價單從草稿轉到已送出'],
      ['建立就是新增', J => { J.features.push({ id: 'feature_quote_create', name: '建立', role: 'sales', text: '測試建立', pages: ['quote_detail'], data: 'quote' }); }, '建立就是新增', '併進功能 1〈報價單：新增、修改、刪除〉'],
      ['狀態用下拉改', J => { J.data.push({ id: 'ticket', name: '工單', module: 'mod_quote', auto: [{ label: '新進', to: 'new', when: '官網送進來' }], fields: [{ text: '狀態', id: 'status', type: '選項', state: true, options: [{ text: '新進', id: 'new' }, { text: '處理中', id: 'doing', by: '在對話框選處理中' }, { text: '結案', id: 'closed', by: '在對話框選結案' }] }] }); J.pages.push({ id: 'ticket_list', kind: 'list', name: '工單列表', data: 'ticket', actions: [{ label: '儲存', id: 'act_ticket_save', feature: 'feature_ticket', turns: [{ to: 'new' }] }] }); J.features.push({ id: 'feature_ticket', name: '處理', role: 'sales', text: '測試處理', pages: ['ticket_list'], data: 'ticket' }); J.cases.push({ id: 'case_ticket', feature: 'feature_ticket', title: '測試', rev: 1, page: 'ticket_list', given: '測試', steps: [{ do: '按', see: '有', verifies: ['act_ticket_save'] }] }); }, '狀態用下拉', '〈工單〉的「處理中」「結案」'],
      ['背景任務當功能', J => { J.data.push({ id: 'batch_task', name: '批次任務', module: 'mod_quote', fields: [{ text: '名稱', id: 'name', type: '文字' }] }); J.pages.push({ id: 'batch_task_list', kind: 'list', name: '批次任務列表', data: 'batch_task', actions: [{ label: '執行', feature: 'feature_batch_task_run' }] }); J.features.push({ id: 'feature_batch_task_run', name: '執行', role: 'sales', text: '測試執行', pages: ['batch_task_list'], data: 'batch_task' }); }, '背景機制不是功能', '〈批次任務：執行〉'],
    ];
    // 人確認過的功能改了名、換了人：意圖功能.md 的功能清單一起改（意圖功能.md 對功能的檢查，2026-11-16）
    const MD = { '名字串兩個動作': ['- 業務｜報價單：匯出 PDF\n', '- 業務｜報價單：匯出 PDF、寄信\n'], '同名': ['- 業務｜報價單：沒成交\n', ''], '別的角色在按': ['- 業務｜報價單：成交\n', '- 管理員｜報價單：成交\n'], '名字串了撤銷': ['- 業務｜報價單：成交\n', '- 業務｜報價單：成交、撤銷成交\n'] };
    for (const [t, mut, head, must] of cases) { reset(dir); aedit(dir, 'mod_quote', mut); if (MD[t]) fedit(dir, 'intents/意圖功能.md', x => x.replace(MD[t][0], MD[t][1])); const r = run(dir), line = r.out.split('\n').find(l => l.includes(head)) || '';
      if (!head) { if (r.rc !== 0 || CUTS.test(r.out)) fail(`切功能的檢查：${t}（exit ${r.rc}：${(r.out.match(CUTS) || [''])[0]}）`); else ok(); continue; }
      if (!line.includes(must)) fail(`切功能的檢查：${t}要提醒「${head}…${must}」（exit ${r.rc}：${(line || r.out.split('\n').slice(0, 3).join(' / ')).slice(0, 240)}）`); else ok(); } }
  // 資料的哪一種（variant，2026-10-24 使用者：訂單裡門片跟其他品項要拆夠好）：種類不同的兩條同名增刪改不提醒、表上資料欄寫出種類；variant 對不到選項就擋
  { const two = v2 => J => { const d = J.data.find(x => x.id === 'product'); d.fields.push({ text: '種類', id: 'kind', type: '選項', options: [{ text: '甲種', id: 'a' }, { text: '乙種', id: 'b' }] });
      ['a', v2].forEach((v, i) => J.features.push({ id: `feature_product_${['x', 'y'][i]}`, name: '新增、查看、修改、刪除', variant: v, role: 'sales', text: `測試${v}`, pages: ['product_list'], data: 'product' })); };
    reset(dir); aedit(dir, 'mod_quote', two('b')); const r = run(dir), h = fs.existsSync(path.join(dir, 'intents', '系統架構.html')) ? fs.readFileSync(path.join(dir, 'intents', '系統架構.html'), 'utf8') : '';
    reset(dir); aedit(dir, 'mod_quote', two('zzz')); const r2 = run(dir);
    const bad = [r.rc !== 0 && `exit ${r.rc}`, /同名的功能|這幾條多半是/.test(r.out) && '種類不同還提醒同名', !h.includes('・甲種') && '資料欄沒寫種類', !(r2.rc !== 0 && /variant 寫 zzz/.test(r2.out)) && 'variant 對不到沒擋'].filter(Boolean);
    if (bad.length) fail(`功能的 variant：${bad.join('、')}（${r.out.split('\n').filter(l => /同名|多半/.test(l)).join(' / ').slice(0, 200)}）`); else ok(); }
  // 作業規範（about: sop，2026-10-24）：人照著做、系統不管的，不要同名測試、不上網頁（系統架構 v3 第九節）；about 寫別的字擋
  { reset(dir); aedit(dir, 'mod_quote', J => { J.principles.push({ id: 'rule_quote_followup_sop', name: '每週五對一次', data: 'quote', feature: 'feature_quote', about: 'sop', text: '業務每週五把還沒成交的報價單看一遍' }); });
    const r = run(dir), f1 = run(dir, '--feature', 'feature_quote').out, h = fs.existsSync(path.join(dir, 'intents', '系統架構.html')) ? fs.readFileSync(path.join(dir, 'intents', '系統架構.html'), 'utf8') : '', dlg = (h.split('<template id="dlg-feature_quote"')[1] || '').split('</template>')[0];
    reset(dir); aedit(dir, 'mod_quote', J => { J.principles.push({ id: 'rule_quote_x', name: '測試', data: 'quote', feature: 'feature_quote', about: 'howto', text: '測試' }); }); const r2 = run(dir);
    const bad = [r.rc !== 0 && `exit ${r.rc}`, /rule_quote_followup_sop 還沒有同名測試/.test(f1) && '作業規範被要求同名測試', (dlg.includes('data-tabkey="sop"') || h.includes('每週五把還沒成交的報價單看一遍')) && '作業規範上了網頁', !(r2.rc !== 0 && /about 只能是 roles（權限）或 sop/.test(r2.out)) && 'about 寫錯沒擋'].filter(Boolean);
    if (bad.length) fail(`作業規範：${bad.join('、')}`); else ok(); }
  // 權限掃描認 auth= 的符號（2026-10-23 gc-fantasy 冷測：後台、前台分 app 不分 require_role）：code.auth 對到角色就對得上，沒寫就對不上
  { const py = path.join(dir, 'apps/lean-backend/apps/staff/ping_apis.py'), src = "from ninja import Router\nrouter = Router()\n\n# 系統架構・功能 feature_employee\n@router.get('/ping', auth=boss_auth)\ndef ping_boss(request):\n    return {}\n";
    reset(dir); fs.writeFileSync(py, src); aedit(dir, 'mod_staff', J => { J.pages.find(p => p.id === 'employee_list').api = ['ping_boss']; }); const r0 = run(dir);
    reset(dir); fs.writeFileSync(py, src); aedit(dir, 'mod_staff', J => { J.pages.find(p => p.id === 'employee_list').api = ['ping_boss']; }); jedit(dir, J => { J.code = Object.assign(J.code || {}, { auth: { boss_auth: ['boss'] } }); }); const r1 = run(dir);
    if (!(r0.rc === 0 && /權限對不上.*ping_boss/.test(r0.out)) || r1.rc !== 0 || /權限對不上/.test(r1.out)) fail(`code.auth：沒寫要對不上（exit ${r0.rc}）、寫了 boss_auth→boss 要對得上（exit ${r1.rc}：${r1.out.split('\n').filter(l => /權限|ping/.test(l)).join(' / ').slice(0, 240)}）`); else ok(); }
  // 掃描器照 code.stack 選（2026-10-23 使用者定：判準不綁 stack）：沒有那一套的掃描器要講清楚，不是悶著出頁
  { reset(dir); jedit(dir, J => { J.code = Object.assign(J.code || {}, { stack: 'rails' }); }); const r = run(dir);
    if (r.rc === 0 || !/沒有 rails 的掃描器.*django-vue/.test(r.out)) fail(`code.stack 沒有的 stack 要說沒有這套的掃描器、列出有哪幾套（exit ${r.rc}：${r.out.split('\n')[0].slice(0, 200)}）`); else ok(); }
  // 搬模組只改了歸屬，程式和規則都沒變：關卡照樣過
  { reset(dir); e2eSeenAll(dir); const g0 = run(dir, '--gate'); remod(dir, 'customer', 'mod_staff'); const g1 = run(dir, '--gate');
    if (g0.rc !== 0 || g1.rc !== 0 || g1.out !== g0.out) fail(`搬模組不准改變關卡結果（搬之前 exit ${g0.rc}、搬之後 exit ${g1.rc}：${g1.out.slice(0, 200)}）`); else ok(); }
  reset(dir); };

// ── 四之二、E2E（系統架構 v3 第十二節）：驗收頁 E2E 那一欄的四種狀態、--gate 擋 E2E、--seen 要寫誰、--impact 列會動到的 E2E ──
//   E2E 的檔放 e2e/<名字>.spec.js（專案最上層）；名字從 --gate 列的那幾行拿（照結構算的，不在這裡另寫一份）
const E2E_DIR_T = 'e2e';
const e2eNames = dir => [...run(dir, '--gate').out.matchAll(/^- E2E (\S+)（/gm)].map(m => m[1]);
const e2eWrite = (dir, name, body = '') => { const f = path.join(dir, E2E_DIR_T, `${name}.spec.js`); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, `// ${name}\n${body}`); };
// 每個地方都寫一支、都記成看過（關卡要過的測試用）
const e2eSeenAll = dir => { const ns = e2eNames(dir); ns.forEach(n => e2eWrite(dir, n)); if (ns.length) run(dir, '--seen', ns.join(','), '--by', '測試'); };
const e2eChecks = dir => {
  reset(dir); const ns = e2eNames(dir);
  if (ns.length < 3) { fail(`E2E：這一套要至少三個要寫 E2E 的地方才測得到四種狀態（實際 ${ns.length}：${ns.join('、')}）`); return reset(dir); }
  const [a, b, c] = ns, rec = () => JSON.parse(fs.readFileSync(path.join(dir, 'intents', '驗收紀錄.json'), 'utf8'));
  // --seen：沒寫 --by 擋、不是驗收頁的地方擋、還沒寫的擋；擋了不准寫檔
  { const before = fs.readFileSync(path.join(dir, 'intents', '驗收紀錄.json'), 'utf8'); e2eWrite(dir, a);
    const r1 = run(dir, '--seen', a), r2 = run(dir, '--seen', 'e2e_flow_nope', '--by', '老闆'), r3 = run(dir, '--seen', b, '--by', '老闆');
    const bad = [!(r1.rc === 1 && r1.out.includes('要寫誰')) && `沒寫 --by 要擋（exit ${r1.rc}）`, !(r2.rc === 1 && r2.out.includes('不是驗收頁的一個地方')) && `不是驗收頁的地方要擋（exit ${r2.rc}）`,
      !(r3.rc === 1 && r3.out.includes('還沒寫')) && `還沒寫的要擋（exit ${r3.rc}）`, fs.readFileSync(path.join(dir, 'intents', '驗收紀錄.json'), 'utf8') !== before && '擋了還寫了驗收紀錄'].filter(Boolean);
    if (bad.length) fail(`E2E --seen：${bad.join('；')}`); else ok(); }
  // 四種狀態：a 寫了沒記、b 記了沒改、c 記了又改、其餘還沒寫
  reset(dir); e2eWrite(dir, a); e2eWrite(dir, b); e2eWrite(dir, c);
  { const r = run(dir, '--seen', `${b}.spec.js,${E2E_DIR_T}/${c}.spec.js`, '--by', '老闆'), R = rec();
    const bad = [r.rc !== 0 && `exit ${r.rc}：${r.out.slice(0, 200)}`, !(R.e2e && R.e2e[b] && R.e2e[b].by === '老闆' && /^[0-9a-f]{64}$/.test(R.e2e[b].hash) && /^\d{4}-\d{2}-\d{2}$/.test(R.e2e[b].date) && 'commit' in R.e2e[b]) && `驗收紀錄的 e2e 要記 hash、by、date、commit（${JSON.stringify(R.e2e || {}).slice(0, 160)}）`,
      R.e2e && R.e2e[a] && '沒 --seen 的也記了', !Object.keys(R).some(k => k.startsWith('feature_')) && '--seen 把原本功能的驗收紀錄弄丟了'].filter(Boolean);
    if (bad.length) fail(`E2E --seen 記下看過：${bad.join('；')}`); else ok(); }
  e2eWrite(dir, c, 'test.step("多一步")\n');
  { const r = run(dir), h = fs.existsSync(path.join(dir, 'intents', '系統架構.html')) ? fs.readFileSync(path.join(dir, 'intents', '系統架構.html'), 'utf8') : '';
    const vv = (h.match(/<section class="view fill" data-view="ver"[\s\S]*?<\/section>/) || [''])[0], n = t => (vv.match(new RegExp(`<td class="nowrap[^"]*">${t}</td>`, 'g')) || []).length;
    const bad = [r.rc !== 0 && `exit ${r.rc}`, n('寫了，還沒看') !== 1 && `寫了，還沒看 ${n('寫了，還沒看')} 列（要 1）`, n('看過') !== 1 && `看過 ${n('看過')} 列（要 1）`,
      n('改過，還沒看') !== 1 && `改過，還沒看 ${n('改過，還沒看')} 列（要 1）`, !/<td class="nowrap e2e-chg">改過，還沒看<\/td>/.test(vv) && '改過還沒看的沒標出來', n('還沒寫') !== ns.length - 3 && `還沒寫 ${n('還沒寫')} 列（要 ${ns.length - 3}）`,
      /e2e 已經不是功能/.test(r.out) && '驗收紀錄的 e2e 被當成功能'].filter(Boolean);
    if (bad.length) fail(`E2E 驗收頁四種狀態：${bad.join('；')}`); else ok(); }
  // --gate：缺的、改過還沒看的擋（exit 3，一支一行）；全部看過才過
  { const r = run(dir, '--gate'), line = x => r.out.split('\n').find(l => l.startsWith(`- E2E ${x}（`)) || '';
    const bad = [r.rc !== 3 && `exit ${r.rc}（要 3）`, !line(a).includes('寫了，還沒看') && `${a} 要寫「寫了，還沒看」`, line(b) && `${b} 看過了不該擋`, !line(c).includes('改過，還沒看') && `${c} 要寫「改過，還沒看」`,
      ns.slice(3).some(x => !line(x).includes('還沒寫')) && '沒有檔的要寫「還沒寫」', /待驗收/.test(r.out) && '關卡還在擋 --pass 的待驗收'].filter(Boolean);
    if (bad.length) fail(`E2E --gate 擋：${bad.join('；')}（${r.out.slice(0, 200)}）`); else ok(); }
  reset(dir); e2eSeenAll(dir);
  { const r = run(dir, '--gate'); if (r.rc !== 0 || !r.out.includes(`E2E ${ns.length} 支都是人看過的那一版`)) fail(`E2E --gate：每個地方都看過要過（exit ${r.rc}：${r.out.slice(0, 200)}）`); else ok(); }
  // 對不到任何一列的 E2E 檔：出頁提醒，不擋
  e2eWrite(dir, 'e2e_flow_nope');
  { const r = run(dir); if (r.rc !== 0 || !r.out.includes('e2e_flow_nope.spec.js 對不到驗收頁任何一個地方')) fail(`E2E：對不到驗收頁的檔要提醒（exit ${r.rc}）`); else ok(); }
  // --impact：改報價單、改報價單品項（掛在報價單底下），都列報價單的流程那一支和報價那一塊長出的意圖
  jedit(dir, J => { J.modules.find(m => m.id === 'mod_quote').intents = [1]; });   // 報價這一塊從第 1 件意圖長出來
  for (const id of ['quote', 'quote_item', 'rule_quote_sent_lock']) { const r = run(dir, '--impact', id), sec = (r.out.split('## 會動到的 E2E')[1] || '');
    if (r.rc !== 0 || !sec.includes('e2e_flow_quote（流程｜') || !/e2e_intent_\d+（意圖｜/.test(sec) || /e2e_flow_employee/.test(sec)) fail(`E2E --impact ${id}：要列 e2e_flow_quote 和意圖那一支、不列員工的（exit ${r.rc}：${sec.slice(0, 240)}）`); else ok(); }
  reset(dir); };

// ── 五、系統架構 v3 的十頁（2026-11-16）：意圖、流程、計算、其他、驗收從正本算；網頁沒有 AI 推論的、人決定的這種標記，也沒有定版前要回答的題；規則只留名字 ──
//   拿分了模組的那一套，補上 v3 的格子：模組從第幾件意圖長（員工管理故意排第一）、算出來的欄位寫 inputs、規則寫守在哪顆鈕、在哪顆鈕定下來
const archChecks = dir => {
  reset(dir);
  jedit(dir, J => { J.modules = [J.modules.find(m => m.id === 'mod_staff'), ...J.modules.filter(m => m.id !== 'mod_staff')]; J.modules.find(m => m.id === 'mod_quote').intents = [1]; });
  aedit(dir, 'mod_quote', J => { const f = (d, id) => J.data.find(x => x.id === d).fields.find(x => x.id === id);
    f('quote', 'total').inputs = ['quote_item.amount']; f('quote_item', 'amount').inputs = ['quote_item.qty', 'quote_item.price'];
    Object.assign(J.principles.find(p => p.id === 'rule_quote_total'), { name: '總額送出時定下來', field: 'quote.total', fixed_at: 'act_quote_send' });
    Object.assign(J.principles.find(p => p.id === 'rule_quote_sent_lock'), { name: '送出後改了回草稿', guards: ['act_quote_save'] }); });
  const r = run(dir), h = fs.existsSync(path.join(dir, 'intents', '系統架構.html')) ? fs.readFileSync(path.join(dir, 'intents', '系統架構.html'), 'utf8') : '', J = archRead(dir);
  const view = id => (h.match(new RegExp(`<section class="view fill" data-view="${id}"[\\s\\S]*?</section>`)) || [''])[0], tpl = id => (h.match(new RegExp(`<template id="dlg-${id}"[\\s\\S]*?</template>`)) || [''])[0];
  const it = J.system.intents[0], lock = J.principles.find(p => p.id === 'rule_quote_sent_lock'), mv = (h.split('data-view="overview"')[1] || '').split('</section>\n<section')[0], cv = view('calc'), vv = view('ver');
  const states = J.data.filter(d => (d.fields || []).some(f => f.state)).length, scoped = J.pages.filter(p => Object.values(p.scope || {}).some(v => !/^(全部|所有)$/.test(String(v).trim()))).length;
  const bad = [r.rc === 0 || `exit ${r.rc}`,
    [...h.matchAll(/data-nav="([^"]+)"/g)].map(m => m[1]).join() === 'overview,intent,infer,data,page,flow,calc,perm,sys,hist,ver' && (h.match(/<hr class="navsep">/g) || []).length === 4 || '側欄要分五組：總覽｜意圖、功能｜資料、畫面｜流程、計算、權限｜其他、決策紀錄、驗收',
    (view('intent').includes('<th>資料收在哪個模組</th>') && view('flow').includes('>列表</button>') && !view('flow').includes('>總覽</button>')) || '意圖頁那一格叫「資料收在哪個模組」；流程頁的檢視叫列表（不跟總覽撞名）',
    (view('intent').includes(`<td>${it.output}</td>`) && view('intent').includes('<th>想要的結果</th>') && !/產出/.test(view('intent'))) || '意圖頁要一件一列寫想要的結果（不叫產出）',
    (mv.indexOf('<b>報價</b>') >= 0 && mv.indexOf('<b>報價</b>') < mv.indexOf('<b>員工管理</b>') && mv.includes(`<b>${J.roles.find(x => x.id === it.who).name}｜${it.job}</b>`) && /<b>報價<\/b><\/a><span class="omit">意圖 1<\/span>/.test(mv) && mv.includes('資料收在〈報價〉')) || '總覽照意圖長：意圖在最上面、寫資料收在哪個模組；長自意圖的那一塊排在員工管理前面、框上寫它從哪件意圖長出來',
    (view('flow').includes('data-code="flow-quote"') && tpl('flow-quote').includes('送出後改了回草稿') && !tpl('flow-quote').includes(lock.text)) || '流程：每一步列守在那顆鈕上的規則名字，不寫全文',
    (/<td class="key">總額<\/td>[\s\S]*?報價單品項的小計[\s\S]*?按〈報價單詳細〉「送出」時定下來/.test(cv) && /<td class="key">小計<\/td>[\s\S]*?每次重算/.test(cv)) || '計算頁：有 inputs 的欄位一列，寫計算依據和計算時機',
    ((vv.match(/<td class="nowrap">還沒寫<\/td>/g) || []).length === J.system.intents.length + states + scoped) || `驗收頁要寫 E2E 的地方：意圖 ${J.system.intents.length}、有狀態的資料 ${states}、有限制的頁 ${scoped}，實際 ${(vv.match(/還沒寫/g) || []).length}`,
    (/<p class="vline">線上：/.test(vv) && !/定版前要回答的題|待決定/.test(h.replace(/<script[\s\S]*?<\/script>/g, ''))) || '驗收頁最上面一行線上哪一版；沒有定版前要回答的題、待決定',
    !/AI 推論的|人決定的|class="qst|c-stc/.test(h.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '')) || '網頁上還標著 AI 推論的、人決定的',
    !/data-nav="(mod|help)"|data-title="(版本|決策|方法)"/.test(h) || '版本、決策、方法三頁不再出'].filter(x => x !== true);
  if (bad.length) fail(`十頁：${bad.join('；')}`); else ok();
  reset(dir); };

// ── 意圖功能.md 的功能清單對系統架構的功能（2026-11-16 使用者）：清單上的每個動作系統架構要有，拆合不同不誤擋，改名、漏一條擋；系統架構多出來的不用在清單 ──
const intentFnChecks = dir => { const MDF = 'intents/意圖功能.md', md = fn => fedit(dir, MDF, fn), probs = out => out.split('\n').filter(l => /底下的功能「/.test(l));
  const CASES2 = [
    ['照原樣對得上', null, 0, [], []],
    ['清單一條拆成兩條也對得上', d => md(t => t.replace('- 業務｜報價單：新增、修改、刪除\n', '- 業務｜報價單：新增、修改\n- 業務｜報價單：刪除\n')), 0, [], []],
    ['清單兩條合成一條也對得上', d => md(t => t.replace('- 業務｜報價單：送出\n', '').replace('- 業務｜報價單：成交\n', '- 業務｜報價單：送出、成交\n')), 0, [], []],
    ['清單多一條、系統架構沒有：擋', d => md(t => t.replace('- 業務｜報價單：沒成交\n', '- 業務｜報價單：沒成交\n- 業務｜報價單：作廢\n')), 1, ['「業務｜管理報價單」底下的功能「業務｜報價單：作廢」，系統架構找不到「業務｜報價單：作廢」'], []],
    ['系統架構有、清單漏了：不擋（系統架構整層是 AI 整理的，多出來的不用在清單）', d => md(t => t.replace('- 業務｜報價單：送出\n', '')), 0, [], []],
    ['系統架構改了名、清單還是舊的：擋', d => jedit(d, J => { J.features.find(f => f.id === 'feature_quote_send').name = '寄出'; }), 1, ['系統架構找不到「業務｜報價單：送出」（同一個人、同一種資料的功能有'], []],
    ['系統架構多出來的功能不用在清單', d => jedit(d, J => { J.features.push({ id: 'feature_quote_void', name: '作廢', role: 'sales', text: '測試作廢', pages: ['quote_detail'], data: 'quote' }); }), null, [], ['作廢']],
    ['系統做的那條，清單寫「系統｜」對得上', null, 0, [], ['到期提醒']],
    ['系統做的那條，清單寫成人做的：擋，指出系統架構是系統做的', d => md(t => t.replace('- 系統｜報價單：到期提醒\n', '- 業務｜報價單：到期提醒\n')), 1, ['系統架構找不到「業務｜報價單：到期提醒」', '是另一個人做的：清單的誰要跟系統架構一樣，系統自己做的寫「系統」'], []],
    ['先不做不對 json', d => md(t => t.replace(/### 先不做\n[^\n]*\n/, '### 先不做\n- 業務｜報價單：作廢：第一版用不到\n')), 0, [], []],
    ['舊檔名 意圖.md 照樣讀、照樣比（提醒改名）', d => { fs.renameSync(path.join(d, MDF), path.join(d, 'intents', '意圖.md')); jedit(d, J => { J.features.find(f => f.id === 'feature_quote_send').name = '寄出'; }); }, 1, ['意圖.md「業務｜管理報價單」底下的功能「業務｜報價單：送出」'], []],
    ['舊檔名 意圖.md、照原樣對得上', d => fs.renameSync(path.join(d, MDF), path.join(d, 'intents', '意圖.md')), 0, ['intents/意圖.md 改名叫 意圖功能.md'], []],
    ['新舊兩個檔都在：擋，請人留一個', d => fs.copyFileSync(path.join(d, MDF), path.join(d, 'intents', '意圖.md')), 1, ['intents/ 裡同時有 意圖功能.md 和 意圖.md'], []],
    ['舊專案的功能清單.md 不比', d => { fs.renameSync(path.join(d, MDF), path.join(d, 'intents', '功能清單.md')); jedit(d, J => { J.features.find(f => f.id === 'feature_quote_send').name = '寄出'; }); }, null, [], ['寄出']],
  ];
  for (const [t, mut, rc, must, mustNot] of CASES2) { reset(dir); if (mut) mut(dir); const r = run(dir), ps = probs(r.out);
    const bad = [rc !== null && r.rc !== rc && `exit ${r.rc}`, rc === 0 && ps.length && `多擋了：${ps.join(' / ')}`, ...must.filter(m => !r.out.includes(m)).map(m => `沒出現「${m}」`), ...mustNot.filter(m => ps.some(l => l.includes(m))).map(m => `不該為「${m}」擋`)].filter(Boolean);
    if (bad.length) fail(`意圖功能.md 的功能：${t}（${bad.join('；')}；${ps.slice(0, 2).join(' / ').slice(0, 240)}）`); else ok(); }
  reset(dir); };

// ── 跑 ──
if (!REPO) { console.log('不在 git repo 裡，略過'); process.exit(0); }
fs.mkdirSync(WORK, { recursive: true });
// 基準專案釘在一個 commit：範例（course/final）之後怎麼改都不會讓產生器的回歸測試亂跳；要換基準就改這裡、看過差異、--update
const CF_REF = '4d8a417a46358b24897b6c0a9b148bf852c0d3fa';   // course/final：方法 v1.5 的跟進報價範例
// 那一版的檔名還是 意圖.md：改成現在的 意圖功能.md（2026-11-16 改名；舊檔名的相容另外測，見 intentFnChecks）
const CF_FIX = d => { fs.rmSync(path.join(d, '.agents'), { recursive: true, force: true }); fs.renameSync(path.join(d, 'intents', '意圖.md'), path.join(d, 'intents', '意圖功能.md')); };
const cf = fixture('course-final', CF_REF, CF_FIX);
if (cf) { snapshot('course-final', cf); blockers(cf); intentFnChecks(cf); wikiChecks(cf); manualChecks(cf); webChecks(cf); scopeCheck(cf);
  const md = fixture('modular', CF_REF, d => { CF_FIX(d); jedit(d, MODS_FIX); }); modChecks(md); archChecks(md); e2eChecks(md); } else console.log(`略過 course/final：這個 repo 沒有 ${CF_REF}（git fetch origin course/final）`);
// 骨架用這個 checkout 現在的程式（還沒 commit 的改動也算），只拿 apps/、e2e/、intents/、AGENTS.md
const sk = (() => { const dir = path.join(WORK, 'skeleton'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const files = sh('git', ['ls-files', '-z', '-co', '--exclude-standard', '--', 'apps', 'e2e', 'intents', 'AGENTS.md'], REPO).split('\0').filter(Boolean);
  files.forEach(f => { const to = path.join(dir, f); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(path.join(REPO, f), to); });
  if (!fs.existsSync(path.join(dir, 'intents'))) fs.mkdirSync(path.join(dir, 'intents'));
  fs.copyFileSync(path.join(SKILL, '骨架.json'), path.join(dir, 'intents', '系統架構.json'));
  run(dir, '--split');   // 新專案的第一步：從骨架起，員工自己一塊、一塊一個檔
  gitQuiet(dir, 'init', '-q'); gitQuiet(dir, 'add', '-A'); gitQuiet(dir, 'commit', '-qm', 'fixture'); return dir; })();
snapshot('skeleton', sk);
// ── 前台、會員（2026-11-16）：不用登入就能打的端點只給訪客、router 層的 auth 也認、前台的路由和選單只跟前台自己的比 ──
{ const MA = 'apps/lean-backend/apps/members/apis.py', SHELL = 'apps/lean-web/src/components/layout/WebShell.vue';
  const SK_CASES = [
    ['骨架照原樣出頁要過（前台的註冊頁打不用登入的端點、給訪客）', null, 0, null],
    ['註冊頁不給訪客、給會員：打不用登入的端點，權限對不上', d => aedit(d, 'mod_member', J => { const p = J.pages.find(x => x.id === 'member_register'); p.roles = ['member']; p.actions[0].roles = ['member']; }), 0, '不用登入就能打'],
    ['註冊的端點拿掉 auth=None：給訪客的按鈕打要登入的端點，權限對不上', d => fedit(d, MA, t => t.replace("@router.post('/register', auth=None,", "@router.post('/register',")), 0, '卻要登入才打得到'],
    ['會員的 router 改掛員工的登入：router 層的 auth 也要讀得到，權限對不上', d => fedit(d, MA, t => t.replace("router = Router(tags=['member'], auth=member_auth)", "router = Router(tags=['member'], auth=django_auth)").replace('from ninja.errors import HttpError', 'from ninja.errors import HttpError\nfrom ninja.security import django_auth')), 0, 'member_me'],
    ['前台選單的我的資料給訪客看：前台的選單也比，權限對不上', d => fedit(d, SHELL, t => t.replace("{ to: '/me', label: '我的資料', roles: ['member'] }", "{ to: '/me', label: '我的資料', roles: ['guest'] }")), 0, '側欄的 /me'],
  ];
  SK_CASES.forEach(([title, mutate, rc, must]) => { reset(sk); if (mutate) mutate(sk); const r = run(sk);
    if (r.rc !== rc || (must && !r.out.includes(must))) fail(`前台、會員：${title}（要 exit ${rc}${must ? `、出現「${must}」` : ''}；實際 exit ${r.rc}：${r.out.split('\n').filter(l => /權限|不出頁/.test(l)).slice(0, 3).join(' / ').slice(0, 300)}）`); else ok(); });
  reset(sk);
  // 頁的名字照表取：骨架自己照表（不提醒）；改成沒照表的名字要提醒、點名該叫什麼
  { const r0 = run(sk); if (/頁的名字沒照表取/.test(r0.out)) fail(`骨架的頁名要照表取：${(r0.out.match(/提醒：[^\n]*頁的名字[^\n]*/) || [''])[0].slice(0, 200)}`); else ok();
    aedit(sk, 'mod_member', J => { J.pages.find(x => x.id === 'member_password_dialog').name = '重設密碼對話框'; }); aedit(sk, 'mod_staff', J => { J.pages.find(x => x.id === 'employee_detail').name = '員工對話框'; });
    const r1 = run(sk); if (!/頁的名字沒照表取（[^）]*employee_detail「員工對話框」該叫「員工編輯對話框」/.test(r1.out) || !/member_password_dialog「重設密碼對話框」該叫「會員帳號〈按鈕名〉對話框」/.test(r1.out)) fail(`沒照表取的頁名要提醒：${(r1.out.match(/提醒：[^\n]*頁的名字[^\n]*/) || [''])[0].slice(0, 240)}`); else ok(); }
  reset(sk);
  // 資料和角色同名（2026-11-21 使用者）：記人的資料可以用系統外那個角色的名字（會員）；系統裡的角色（老闆）、不是記人的資料照樣擋
  { aedit(sk, 'mod_member', J => { J.data.find(x => x.id === 'member_account').name = '會員'; });
    const a = run(sk); if (a.rc !== 0 || /「會員」同時是/.test(a.out)) fail(`記人的資料叫「會員」、角色也叫會員：不算撞名，要出頁（exit ${a.rc}：${(a.out.match(/[^\n]*同時是[^\n]*/) || [a.out.slice(0, 200)])[0].slice(0, 240)}）`); else ok();
    reset(sk); aedit(sk, 'mod_member', J => { const d = J.data.find(x => x.id === 'member_account'); d.name = '會員'; d.kind = '事'; });
    const b = run(sk); if (b.rc === 0 || !/「會員」同時是/.test(b.out)) fail(`不是記人的資料（kind 事）叫「會員」：照樣擋（exit ${b.rc}）`); else ok();
    reset(sk); aedit(sk, 'mod_staff', J => { J.data.find(x => x.id === 'employee').name = '老闆'; });
    const c = run(sk); if (c.rc === 0 || !/「老闆」同時是/.test(c.out)) fail(`員工那種資料叫「老闆」（系統裡的角色）：照樣擋（exit ${c.rc}）`); else ok(); }
  reset(sk);
  // 功能確認完、還沒建系統架構（2026-11-21 使用者：功能確認完，網頁的功能頁就要列出來）：系統架構只有骨架帶的功能時，清單上的功能找不到不擋，功能頁照清單列；
  // 系統架構有了這套系統自己的功能之後（建過了），清單有、系統架構沒有的照樣擋
  { const SAID = '我要每張單寄出後，會員都知道寄了。';
    const setup = () => { reset(sk); fs.mkdirSync(path.join(sk, 'intents', '原話'), { recursive: true }); fs.writeFileSync(path.join(sk, 'intents', '原話', '2026-11-21.md'), `# 原話\n\n${SAID}\n`);
      fs.writeFileSync(path.join(sk, 'intents', '意圖功能.md'), `# 意圖和功能\n\n## 已確認\n\n### 老闆｜出貨（2026-11-21 確認）\n原話：「${SAID}」\n- 誰來使用：老闆\n- 想解決的痛點：上週有會員問了兩次寄了沒\n- 想要的結果：每張單寄出後，會員都知道寄了\n\n功能：\n- 老闆｜訂單：新增、查看、修改、刪除\n- 老闆｜訂單：出貨\n- 系統｜訂單：出貨時傳 LINE 通知會員\n\n### 先不做\n（還沒有。）\n\n## 待釐清\n`);
      jedit(sk, J => { J.system.intents = [{ who: 'boss', job: '出貨', pain: '上週有會員問了兩次寄了沒', output: '每張單寄出後，會員都知道寄了', said: SAID }]; }); };
    setup(); const a = run(sk), html = fs.existsSync(path.join(sk, 'intents', '系統架構.html')) ? fs.readFileSync(path.join(sk, 'intents', '系統架構.html'), 'utf8') : '';
    if (a.rc !== 0 || !a.out.includes('已確認的功能有 3 條還沒建進系統架構') || (html.match(/<tr class="qp">/g) || []).length !== 3 || !html.includes('<b>出貨時傳 LINE 通知會員</b>')) fail(`功能確認完、還沒建系統架構：要出頁、說 3 條還沒建、功能頁照清單列 3 列（exit ${a.rc}，功能頁 ${(html.match(/<tr class="qp">/g) || []).length} 列：${(a.out.match(/[^\n]*(找不到|不出頁)[^\n]*/) || [''])[0].slice(0, 200)}）`); else ok();
    setup(); aedit(sk, 'mod_staff', J => { J.features.push({ id: 'feature_employee_export', name: '匯出', role: 'boss', text: '測試：系統架構已經有這套系統自己的功能', pages: ['employee_list'], data: 'employee' }); });
    const b = run(sk); if (b.rc === 0 || !b.out.includes('系統架構找不到「老闆｜訂單：出貨」')) fail(`系統架構建過之後，清單有、系統架構沒有的功能照樣擋（exit ${b.rc}：${(b.out.match(/[^\n]*找不到[^\n]*/) || [b.out.slice(0, 160)])[0].slice(0, 200)}）`); else ok(); }
  reset(sk); }
// ── 意圖功能.md 有確認過的功能、系統架構還沒有（2026-11-16 使用者：問「現在做到哪？」只答現況、先問再建）：產生器說幾條、叫 AI 先問 ──
{ const d = path.join(WORK, 'no-arch'); fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(path.join(d, 'intents'), { recursive: true });
  fs.writeFileSync(path.join(d, 'intents', '意圖功能.md'), '# 意圖和功能\n\n## 已確認\n\n### 店員｜出貨，通知客戶（2026-11-16 確認）\n- 誰來使用：店員\n\n功能：\n- 店員｜訂單：新增、查看、修改、刪除\n- 店員｜訂單：出貨\n- 系統｜訂單：出貨時傳 LINE 通知客戶\n\n### 先不做\n- 店員｜訂單：退貨：之後再說\n\n## 待釐清\n');
  const r = run(d); if (r.rc !== 0 || !r.out.includes('意圖功能.md 已經有 3 條確認過的功能，系統架構還沒建') || !r.out.includes('問「要我現在建嗎？」')) fail(`有確認過的功能、沒有系統架構：要說幾條、叫 AI 先問（${r.out.slice(0, 200)}）`); else ok();
  // AGENTS.md 的總覽也照現況寫（2026-11-16 重跑：還寫「intents/ 是空的」，照總覽答會答錯）；空的時候跟 lean-stack 帶的那一句一字不差
  { fs.mkdirSync(path.join(d, 'apps')); const ag = path.join(d, 'AGENTS.md'), S = '<!-- 總覽：產生器寫的，不手改 -->', E = '<!-- /總覽 -->', empty = `前面\n\n${S}\n## 這套系統的總覽（產生器寫的，不手改）\n\n還沒有系統架構：\`intents/\` 是空的。人講想做什麼，先收斂意圖。\n${E}\n後面\n`;
    fs.writeFileSync(ag, empty); run(d); const t1 = fs.readFileSync(ag, 'utf8');
    if (!t1.includes('`intents/意圖功能.md` 已經有 3 條確認過的功能，系統架構還沒建') || !t1.startsWith('前面') || !t1.endsWith('後面\n')) fail(`有確認過的功能、沒有系統架構：AGENTS.md 的總覽要照現況寫（${t1.slice(0, 200)}）`); else ok();
    run(d, '--map'); if (fs.readFileSync(ag, 'utf8') !== t1) fail('只讀的指令不寫 AGENTS.md'); else ok();
    fs.renameSync(path.join(d, 'intents', '意圖功能.md'), path.join(d, 'x.md')); run(d); if (fs.readFileSync(ag, 'utf8') !== empty) fail('intents/ 是空的：總覽要寫回 lean-stack 帶的那一句'); else ok();
    fs.renameSync(path.join(d, 'x.md'), path.join(d, 'intents', '意圖功能.md')); fs.rmSync(ag); fs.rmSync(path.join(d, 'apps'), { recursive: true }); }
  fs.rmSync(path.join(d, 'intents', '意圖功能.md')); const r2 = run(d); if (r2.rc !== 0 || !r2.out.includes('先收斂意圖')) fail(`intents/ 是空的：要叫 AI 先收斂意圖（${r2.out.slice(0, 200)}）`); else ok();
  fs.rmSync(d, { recursive: true, force: true }); }
console.log(`${failed ? '✗' : '✓'} 回歸測試：過 ${passed} 項${failed ? `，沒過 ${failed} 項` : ''}${UPDATE ? '（--update：快照已更新）' : ''}`);
process.exit(failed ? 1 : 0);
