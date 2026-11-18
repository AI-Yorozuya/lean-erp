'use strict';
// ── 給 AI 讀的（2026-10-15 使用者定）：整份系統架構太大（ns-erp 約 35 萬字），AI 一次讀進來會被細節淹沒、失焦。
//   --map：全貌，一頁讀完（模組、每條功能一行、每種資料一行）。--feature <功能 id 或編號>：做一條功能要的那一塊，照寫程式的順序。
//   只印文字、不出頁。網頁的功能對話框是給人看的同一個單位；這裡多帶同資料上一定不能錯的業務邏輯和權限，改那種資料就會碰到
// --impact <id>：改這一項會影響哪幾條功能、哪幾則例子要跟著改（拿每條功能的指紋看裡面有沒有它）、會動到哪幾支 E2E。
//   id 可以是規則、資料、資料.欄位、頁、按鈕、後端函式名、程式檔（路徑的一段）
if (OPT.impact !== undefined) { const id = String(OPT.impact).trim(), hit = k => { const [pre, ...rest] = k.split(':'), v = rest.join(':');
    if (pre === '規則' || pre === '頁' || pre === '資料' || pre === '數值') return v === id; if (pre === '欄位') return v === id || v.startsWith(id + '.');
    if (pre === '程式') { const f = v.split(':')[0]; return v.endsWith(':def:' + id) || f === id || f.endsWith('/' + id); } if (pre === '畫面') return v.includes(id); return false; };
  const act = (J.pages || []).flatMap(p => (p.actions || []).filter(a => typeof a === 'object' && a.id === id).map(a => ({ p, a })))[0];
  const fs_ = ST.filter(st => act ? (st.pages || []).includes(act.p.id) && (!act.a.feature || act.a.feature === st.id) : Object.keys(NOWP.S[st.id] || {}).some(hit));
  if (!id) { console.error('--impact 要給一項：規則、資料、資料.欄位、頁、按鈕的 id，或後端函式名、程式檔'); process.exit(1); }
  // 打錯的 id 不准回「沒有功能用到它」：先確定它真的存在（2026-10-22 稽核）
  { const known = [...(J.principles || []).map(x => x.id), ...(J.data || []).map(x => x.id), ...(J.data || []).flatMap(d => (d.fields || []).filter(f => f && f.id).map(f => `${d.id}.${f.id}`)), ...(J.pages || []).map(x => x.id),
      ...(J.pages || []).flatMap(p => (p.actions || []).filter(a => typeof a === 'object' && a.id).map(a => a.id)), ...(J.features || []).map(x => x.id), ...(J.numbers || []).map(x => x.id), ...Object.keys(ENDPOINTS)];
    const isFile = ROOT && [id, path.join(CODE.back, id), path.join(CODE.backApps, id), ...CODE.fronts.map(x => path.join(x.src, id))].some(f => fs.existsSync(path.join(ROOT, f)));
    if (!known.includes(id) && !isFile && !Object.values(NOWP.S).some(o => Object.keys(o).some(k => k.endsWith(':def:' + id)))) { console.error(`找不到 ${id}：不是系統架構裡的規則、資料、資料.欄位、頁、按鈕、功能、數值，也不是後端函式或程式檔。跑 --map 或 --feature 看 id`); process.exit(1); } }
  console.log(`# 改 ${id} 會影響的功能（${fs_.length} 條）`); fs_.forEach(st => console.log(`- 功能 ${st.n}〈${fnLabel(st)}〉 ${st.id}｜${fnStage(st)}`));
  const vs = x => x === id || x.startsWith(id + '.'), steps = fs_.flatMap(st => casesOf(st).flatMap(c => (c.steps || []).map((s, i) => ({ st, c, i, s })).filter(x => (x.s.verifies || []).some(vs))));
  console.log('\n## 可能要跟著改的例子（驗收案例）'); fs_.forEach(st => casesOf(st).forEach(c => { const own = steps.filter(x => x.c === c); console.log(`- ${c.title} ${c.id}（功能 ${st.n}）${own.length ? `：直接驗它的是第 ${own.map(x => x.i + 1).join('、')} 步` : ''}`); }));
  if (!fs_.length) console.log('（沒有功能用到它）');
  // 會動到的 E2E（系統架構 v3 第十二節）：先找它是哪一種資料（資料、欄位、頁、按鈕、規則、功能、數值直接看；後端函式、程式檔看用到它的功能），
  //   再列那種資料（和它掛在哪一筆底下）的流程那一支、它所在模組長出的意圖那幾支、它的頁有 scope 的那幾支；改到員工管理就是全部。動手前照這段跟人講會改哪幾支
  { const featData = st => st ? (st.data ? [st.data] : featurePages(st).map(p => p.data)) : [];
    const rule = byId(J.principles, id), num = byId(J.numbers, id), pg = pageById(id), fld = (J.data || []).find(d => id.startsWith(d.id + '.'));
    const direct = dataById(id) ? [id] : fld ? [fld.id] : pg ? [pg.data] : act ? [act.p.data, ...(act.a.turns || []).map(t => t.data).filter(Boolean), ...(act.a.makes || [])]
      : rule ? (rule.data ? [rule.data] : featData(byId(J.features, rule.feature))) : num ? (num.data ? [num.data] : featData(byId(J.features, num.feature)))
      : byId(J.features, id) ? featData(byId(J.features, id)) : fs_.flatMap(featData);
    const ds = new Set(); direct.map(dataById).filter(Boolean).forEach(d => { for (let x = d; x && !ds.has(x); x = parentOf(x)) ds.add(x); });
    // 意圖：它所在的模組從哪幾件意圖長出來；還沒分模組、或模組都沒寫 intents（舊專案）就是整套一塊，每件意圖都算
    const mods = new Set([...ds].map(modOf).filter(Boolean)), grown = MODS.some(m => (m.intents || []).length);
    // 改到員工管理（mod_staff 那一塊的資料；沒分模組的舊專案是骨架的員工 employee）：每支 E2E 第一步都是登入，全部都會動到（系統架構 v3 第十二節）
    const staff = [...ds].some(d => (modOf(d) || {}).id === 'mod_staff' || (!MODS.length && d.id === 'employee'));
    const hit = staff ? E2E : E2E.filter(x => x.kind === '流程' ? ds.has(x.d) : x.kind === '權限' ? ds.has(dataById(x.p.data)) : x.kind === '意圖' ? (!grown ? ds.size > 0 : [...mods].some(m => (m.intents || []).includes(x.it.n))) : false);
    console.log(`\n## 會動到的 E2E（${hit.length} 支）：${staff ? '改到員工管理，每支第一步都是登入，全部都算；' : ''}動手前跟人講會新增、會改哪幾支，改完只請人看這幾支`);
    hit.forEach(x => console.log(`- ${x.name}（${x.kind}｜${x.what}）｜${E2E_STATE[x.state]}`));
    if (!hit.length) console.log('（驗收頁沒有一支 E2E 走到它：新的資料有狀態、有 scope，或長出新的意圖，驗收頁會多一列，那一支要新增）'); }
  process.exit(0); }
