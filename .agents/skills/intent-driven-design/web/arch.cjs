'use strict';
// ── 系統架構 v3（第八節）的五頁：意圖、流程、計算、其他、驗收。總覽（relations.cjs）、資料、畫面、功能、權限在各自的檔 ──
//   每一頁同一個版型（lcard：一張卡，上面搜尋和模組、資料下拉，表頭固定，點一列開對話框）。
//   規則全文不上網頁，只留名字（第九節）：流程的每一步、原則、參數只寫規則的 name。
//   內容全部從正本算，不另外存：模組從第幾件意圖長（modules[].intents）、規則守在哪顆鈕（principles[].guards／effect／fixed_at）、
//   算出來的欄位用到哪些值（data[].fields[].inputs）。
//   意圖（INTENTS）、有狀態的資料（FLOW_DATA）、要寫 E2E 的地方（E2E）在 lib/e2e.cjs：--gate、--impact 也用
const ruleName = p => (p && (p.name || p.id)) || '';
const NONE = '<span class="none">—</span>';
const lines = xs => xs.length ? xs.length > 1 ? `<ul class="bl">${xs.map(x => `<li>${x}</li>`).join('')}</ul>` : xs[0] : NONE;
// 頁籤（流程、其他）：換一張卡；網址 #/flow/lane、#/sys/must（client.js）
const kTabs = items => `<div class="tabs dtabs" role="tablist">${items.map(([k, t], i) => `<button type="button" role="tab" class="tab${i ? '' : ' on'}" data-ktab="${k}">${t}</button>`).join('')}</div>`;
// 每顆有 id 的按鈕在哪一頁、叫什麼
const ACTS = J.pages.flatMap(p => (p.actions || []).filter(a => a && typeof a === 'object').map(a => ({ p, a })));
const actAt = id => ACTS.find(o => o.a.id === id);
// 按鈕誰按：按鈕、頁、資料寫的角色（管理員不算）；都沒寫就是功能的角色
const pressers = (p, a) => { const rs = actRoles(p, a); if (rs.length) return rs; const f = byId(J.features, a.feature); return f && f.role ? [f.role] : []; };
const whoLabel = r => r === 'system' ? '系統（自動）' : roleName(r);

// ── 意圖：一件一列。誰（使用者）、做什麼、想解決的痛點、想要的結果、它的資料收在哪個模組 ──
const intentRow = it => `<tr id="it-${it.n}"><td class="c-no">${it.n}</td><td class="key nowrap">${esc(roleName(it.who))}</td><td>${esc(it.job || '')}</td><td>${it.pain ? esc(it.pain) : NONE}</td><td>${it.output ? esc(it.output) : NONE}</td><td class="nowrap">${lines(modsOfIntent(it.n).map(m => esc(m.name)))}</td></tr>`;
const intentView = `<section class="view fill" data-view="intent" data-title="意圖" hidden>
${lcard({ id: 'it', ph: '使用者、做什麼或想要的結果', table: listTable('<th>編號</th><th>使用者</th><th>做什麼</th><th>想解決的痛點</th><th>想要的結果</th><th>資料收在哪個模組</th>', INTENTS.map(intentRow).join('\n'), 6) })}
</section>`;

// ── 流程：有狀態的資料一種一列；每一步從哪個狀態來、誰按哪顆鈕推過來、守在那顆鈕上的規則（名字） ──
//   一步：狀態欄位的一個選項。只算往前走的路（新建就落在它、或從前面的狀態來）；往回走（退回、取消）在功能的動作頁籤看。
//   停用的狀態（off）排最後、字淡，哪裡來的都算
const flowSteps = d => { const ss = statesOf(d).map(o => typeof o === 'object' ? o : { text: o, id: o }), main = ss.filter(o => !o.off), at = id => main.findIndex(o => o.id === id);
  const ways = [];
  ACTS.forEach(({ p, a }) => (a.turns || []).forEach(t => { if ((t.data || p.data) === d.id) ways.push({ to: t.to, from: t.from, who: pressers(p, a), btn: a.label || '', act: a.id || null, lock: t.lock, auto: false }); }));
  (d.auto || []).forEach(t => ways.push({ to: t.to, from: t.from, who: ['system'], btn: t.when || t.label || '', act: null, lock: t.lock, auto: true }));
  return [...main, ...ss.filter(o => o.off)].map(o => { const i = at(o.id), off = !!o.off;
    const fw = ways.filter(w => w.to === o.id && (off || !w.from || (at(w.from) >= 0 && at(w.from) < i)));
    const whos = new Map(); fw.forEach(w => w.who.forEach(r => { if (!whos.has(r)) whos.set(r, { r, name: whoLabel(r), btns: [], auto: w.auto }); const x = whos.get(r); if (w.btn && !x.btns.includes(w.btn)) x.btns.push(w.btn); }));
    const acts = [...new Set(fw.map(w => w.act).filter(Boolean))], on = k => J.principles.filter(p => p && !['工程做法', '作業規範'].includes(ruleKind(p)) && (p[k] || []).some(x => acts.includes(x)));   // 工程做法、作業規範不上網頁（v3 第九節）
    const fromIds = [...new Set(fw.map(w => w.from).filter(Boolean))];
    return { o, off, fromIds, from: fromIds.map(id => stateName(d.id, id)), isNew: fw.some(w => !w.from), whos: [...whos.values()], guards: on('guards'), effects: on('effect'),
      locks: [...new Set(fw.map(w => w.lock).filter(x => typeof x === 'string' && x))], by: o.by || '' }; }); };
// 一步誰推：按同一組鈕的人寫在一起，例「店員、老闆（收款）」；系統自己推的寫什麼時候會推
const whoText = s => { const g = new Map(); s.whos.forEach(w => { const k = w.btns.join('、'); if (!g.has(k)) g.set(k, []); g.get(k).push(w.name); });
  return [...g.entries()].map(([bs, ns]) => `${ns.join('、')}${bs ? `（${bs}）` : ''}`).join('；'); };
const intentsOfData = d => { const m = modOf(d); return m ? INTENTS.filter(it => (m.intents || []).includes(it.n)) : []; };
// 點了不換頁（網頁規格「一切在功能裡點開看」）：意圖只寫編號和名字，不連到意圖頁
const intentLink = it => esc(`${it.n}　${roleName(it.who)}｜${it.job || ''}`);
const stepsTable = d => `<table class="dtbl ksteps"><thead><tr><th>狀態</th><th>從哪個狀態來</th><th>誰按哪顆鈕</th><th>擋什麼</th><th>按了會怎樣</th></tr></thead><tbody>${flowSteps(d).map(s =>
  `<tr${s.off ? ' class="off"' : ''}><td class="key nowrap">${esc(s.o.text)}</td><td>${esc([...s.from, ...(s.isNew ? ['（新的）'] : [])].join('、')) || NONE}</td><td>${s.whos.length ? esc(whoText(s)) : s.by ? esc(s.by) : NONE}</td><td>${lines(s.guards.map(p => esc(ruleName(p))))}</td><td>${lines([...s.effects.map(p => esc(ruleName(p))), ...s.locks.map(l => esc(`之後${l}`))])}</td></tr>`).join('')}</tbody></table>`;
const flowRow = (d, i) => { const m = modOf(d), its = intentsOfData(d);
  return `<tr class="orow" data-code="flow-${esc(d.id)}"><td class="c-no">${i + 1}</td>${modCell(m)}${gc(`${m ? m.id : '_'}|${d.id}`, esc(d.name))}<td class="lc">${lifeChain(d)}</td><td>${its.length ? its.map(it => `<div>${intentLink(it)}</div>`).join('') : NONE}</td></tr>`; };
const flowDialog = d => { const m = modOf(d), its = intentsOfData(d);
  return `<template id="dlg-flow-${esc(d.id)}" data-head="流程：${esc(d.name)}"><h2 class="ds">流程：${esc(d.name)}</h2>
<dl class="dmeta">${m ? `<dt>模組</dt><dd>${esc(m.name)}</dd>` : ''}<dt>哪幾件意圖會經過</dt><dd>${its.length ? its.map(intentLink).join('、') : NONE}</dd></dl>
${dSec('生命週期', `<p class="lifep">${lifeChain(d)}</p>`)}
${dSec('每一步', stepsTable(d))}
${histSec(d.id)}
</template>`; };
// 泳道圖：一列一種人（系統自己推的排最後），由左到右是狀態；每一步畫在推它的人那一列，格子裡寫按的鈕。停用的狀態灰色放最後
let LANE_N = 0;
const chars = s => [...String(s)];
const boxLines = (t, w = 9) => { for (const sep of '，：（、') if (t.includes(sep)) t = t.split(sep)[0]; const c = chars(t); if (c.length <= w) return [t]; return [c.slice(0, w).join(''), c.length > 2 * w ? c.slice(w, 2 * w - 1).join('') + '…' : c.slice(w).join('')]; };
const btnLines = (labels, w = 9) => { const ls = []; let cur = ''; labels.forEach(lb => { const nxt = cur ? `${cur}、${lb}` : lb; if (chars(nxt).length <= w || !cur) cur = nxt; else { ls.push(cur); cur = lb; } }); ls.push(cur);
  const cut = x => chars(x).length <= w + 1 ? x : chars(x).slice(0, w).join('') + '…', out = ls.map(cut); return out.length <= 2 ? out : [out[0], chars(out[1]).slice(0, w).join('') + '…']; };
const laneSvg = d => { const st = flowSteps(d), main = st.filter(x => !x.off), side = st.filter(x => x.off), cols = [...main, ...side], SYS = whoLabel('system'), lanes = [];
  cols.forEach(x => x.whos.forEach(w => { if (!lanes.includes(w.name)) lanes.push(w.name); }));
  if (lanes.includes(SYS)) { lanes.splice(lanes.indexOf(SYS), 1); lanes.push(SYS); }
  const LW = 96, CW = 150, LH = 58, HH = 34, BW = 128, BH = 38, gap = side.length ? 28 : 0, W = LW + CW * cols.length + gap + 8, H = HH + LH * Math.max(1, lanes.length) + 6, mk = `ah${++LANE_N}`;
  const xOf = i => LW + CW * i + (i >= main.length ? gap : 0), parts = [], boxes = new Map();
  lanes.forEach((name, j) => { const y = HH + LH * j; parts.push(`<rect x="0" y="${y}" width="${W}" height="${LH}" class="${j % 2 ? 'lz' : 'la'}"/>`, `<text x="12" y="${y + LH / 2 + 4}" class="ln">${esc(name)}</text>`); });
  cols.forEach((x, i) => { const cx = xOf(i), off = i >= main.length ? ' off' : '';
    parts.push(`<text x="${cx + CW / 2}" y="22" text-anchor="middle" class="hd${off}">${esc(x.o.text)}</text>`);
    x.whos.forEach(w => { const j = lanes.indexOf(w.name), bx = cx + (CW - BW) / 2, by = HH + LH * j + (LH - BH) / 2, txt = w.btns.join('、'), ls = w.auto ? boxLines(txt) : btnLines(w.btns), y0 = by + BH / 2 + 4 - (ls.length - 1) * 7;
      parts.push(`<g><title>${esc(txt)}</title><rect x="${bx}" y="${by}" width="${BW}" height="${BH}" rx="6" class="bx${off}"/><text x="${bx + BW / 2}" y="${y0}" text-anchor="middle" class="bt">${ls.map((l, k) => `<tspan x="${bx + BW / 2}" dy="${k ? 14 : 0}">${esc(l)}</tspan>`).join('')}</text></g>`);
      if (!boxes.has(i)) boxes.set(i, []); boxes.get(i).push({ bx, by, j }); }); });
  // 箭頭：每一格從它「從哪個狀態來」裡最靠近的那一欄、那一欄裡跟它最近的一格連過來；隔壁欄不是來處就從上面拱過去，不穿過中間的格子
  const colOf = new Map(main.map((x, i) => [x.o.id, i]));
  main.forEach((x, i) => { const ks = x.fromIds.map(f => colOf.get(f)).filter(k => k != null && k < i && boxes.has(k)); if (!ks.length) return; const k = Math.max(...ks);
    (boxes.get(i) || []).forEach(({ bx, by, j }) => { const a = boxes.get(k).slice().sort((p, q) => (Math.abs(p.j - j) - Math.abs(q.j - j)) || (p.j - q.j))[0];
      if (k === i - 1) { const x1 = a.bx + BW, y1 = a.by + BH / 2, x2 = bx - 3, y2 = by + BH / 2, mx = (x1 + x2) / 2; parts.push(`<path d="M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}" class="ar" marker-end="url(#${mk})"/>`); }
      else { const x1 = a.bx + BW / 2, y1 = a.by, x2 = bx + BW / 2, y2 = by - 3, top = Math.min(y1, y2) - 22; parts.push(`<path d="M${x1},${y1} C${x1},${top} ${x2},${top} ${x2},${y2}" class="ar" marker-end="url(#${mk})"/>`); } }); });
  return `<svg class="lane" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(d.name)}的泳道圖"><defs><marker id="${mk}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L8,4 L0,8 z" class="ah"/></marker></defs>${parts.join('')}</svg>`; };
const laneKey = d => { const m = modOf(d); return m ? m.id : '_'; };
const LANE_MODS = [...new Set(FLOW_DATA.map(laneKey))];
const lanePane = () => `<div class="card qcard kpane" data-pane="lane" hidden><div class="qtool"><div class="mchips">${LANE_MODS.map((k, i) => `<a role="button" data-lm="${esc(k)}"${i ? '' : ' class="on"'}>${esc(k === '_' ? '系統' : byId(MODS, k).name)}</a>`).join('')}</div></div><div class="qtw lanes">${FLOW_DATA.map(d => `<section class="lsec" data-m="${esc(laneKey(d))}"${laneKey(d) === LANE_MODS[0] ? '' : ' hidden'}><h4>${esc(d.name)}</h4><div class="lanesc">${laneSvg(d)}</div></section>`).join('')}</div></div>`;
const flowView = `<section class="view fill" data-view="flow" data-title="流程" hidden>
${kTabs([['list', '列表'], ['lane', '泳道圖']])}
${lcard({ id: 'fl', pane: 'list', ph: '資料或狀態', mods: true, datas: FLOW_DATA, table: listTable(`<th>編號</th>${modTh()}<th>資料</th><th>流程</th><th>哪幾件意圖會經過</th>`, FLOW_DATA.map(flowRow).join('\n'), MODS.length ? 5 : 4) })}
${FLOW_DATA.length ? lanePane() : ''}
</section>`;

// ── 計算：每個算出來的欄位（寫了 inputs 的）一列：計算方式、計算依據、計算時機。查不到的數字是打進去、選來或帶過來的，寫在資料頁的欄位上 ──
const fieldOf = s => { const [did, fid] = String(s).split('.'), d = dataById(did); return { d, f: d && (d.fields || []).find(x => x && x.id === fid) }; };
const inputName = (d, s) => { const x = fieldOf(s); if (!x.f) return s; return x.d === d ? x.f.text : `${x.d.name}的${x.f.text}`; };
// 計算時機：有規則記了這個欄位在哪顆鈕按下時定下來（fixed_at），寫那顆鈕；沒有就是每次重算
const whenOf = (d, f) => { const at = J.principles.filter(p => p && p.field === `${d.id}.${f.id}` && p.fixed_at).map(p => actAt(p.fixed_at)).filter(Boolean);
  return at.length ? at.map(({ p, a }) => `按〈${p.name}〉「${a.label}」時定下來`).join('；') : '每次重算'; };
const CALC = DATA_ORDER.flatMap(d => calcFields(d).map(f => ({ d, f })));
const calcRow = ({ d, f }) => { const m = modOf(d);
  return `<tr class="orow" data-code="${esc(d.id)}">${modCell(m)}${gc(`${m ? m.id : '_'}|${d.id}`, esc(d.name))}<td class="key">${esc(f.text)}</td><td>${f.calc ? esc(typeof f.calc === 'string' ? f.calc : '系統算出') : NONE}</td><td>${lines(f.inputs.map(s => esc(inputName(d, s))))}</td><td>${esc(whenOf(d, f))}</td></tr>`; };
const calcView = `<section class="view fill" data-view="calc" data-title="計算" hidden>
${lcard({ id: 'ca', ph: '欄位、計算方式或依據', mods: true, datas: [...new Set(CALC.map(x => x.d))], table: listTable(`${modTh()}<th>資料</th><th>欄位</th><th>計算方式</th><th>計算依據</th><th>計算時機</th>`, CALC.map(calcRow).join('\n'), MODS.length ? 6 : 5) })}
</section>`;

// ── 其他：系統層不是資料的東西，一樣一個頁籤：外部系統、原則、參數、詞彙 ──
const EXTS_ = (J.system || {}).external || [], MUSTS = (J.system || {}).musts || [];
const extRow = x => { const sts = ST.filter(st => (x.features || []).includes(st.id));
  return `<tr><td class="key nowrap">${esc(x.name || x.id)}</td><td>${x.does ? esc(x.does) : NONE}</td><td>${sts.length ? sts.map(st => `<div><a class="lnk" href="#/infer/${esc(st.id)}">${esc(`${st.n}　${fnLabel(st)}`)}</a></div>`).join('') : NONE}</td><td>${x.down ? esc(x.down) : NONE}</td></tr>`; };
// 原則：人講過一定不能錯的；點開看出過的事、保護它的規則（只留名字）。出過的事後面的 commit 編號不上網頁
const noSha = t => String(t || '').replace(/（[0-9a-f]{7,}(?:、[0-9a-f]{7,})*）/g, '');
const mustRules = mu => (mu.rules || []).map(id => byId(J.principles, id) || { id });
const mustRow = (mu, i) => `<tr class="orow" data-code="must-${i + 1}"><td class="c-no">${i + 1}</td><td>${esc(mu.text || '')}</td><td class="nowrap">${(mu.rules || []).length ? `${mu.rules.length} 條` : NONE}</td></tr>`;
const mustDialog = (mu, i) => `<template id="dlg-must-${i + 1}" data-head="原則 ${i + 1}"><h2 class="ds">原則 ${i + 1}</h2>
<dl class="dmeta"><dt>原則</dt><dd>${esc(mu.text || '')}</dd>${mu.happened ? `<dt>出過的事</dt><dd>${esc(noSha(mu.happened))}</dd>` : ''}</dl>
${dSec('保護它的規則', mustRules(mu).length ? `<ul class="dlist">${mustRules(mu).map(p => `<li>${esc(ruleName(p))}</li>`).join('')}</ul>` : '')}
</template>`;
// ── 決策紀錄（自己一頁，2026-11-21 使用者定）：人確認過的東西每加一次、每改一次一筆，新的在上；後來又改了的那一筆標出來 ──
const histRow = h => `<tr><td class="c-no">${h.n}</td><td class="nowrap">${esc(h.date)}</td><td>${lines((h.about || []).map(id => esc(histAbout(id))))}</td><td>${histLine(h)}${HIST_REPLACED.has(h.id) ? '<br>（後來又改了）' : ''}</td><td>${esc(h.why)}</td><td class="nowrap">${esc(whoName(h.who))}</td></tr>`;
const histView = `<section class="view fill" data-view="hist" data-title="決策紀錄" hidden>
${lcard({ id: 'hi', ph: '動到什麼、為什麼', table: listTable('<th>編號</th><th>哪天</th><th>動到什麼</th><th>原本、改成</th><th>為什麼</th><th>誰定的</th>', HIST.slice().reverse().map(histRow).join('\n'), 6) })}
</section>`;
const sysView = `<section class="view fill" data-view="sys" data-title="其他" hidden>
${kTabs([['ext', '外部系統'], ['must', '原則'], ['param', '參數'], ['term', '詞彙']])}
${lcard({ id: 'ex', pane: 'ext', ph: '外部系統、拿它做什麼或功能', table: listTable('<th>外部系統</th><th>拿它做什麼</th><th>用到的功能</th><th>不通時怎麼辦</th>', EXTS_.map(extRow).join('\n'), 4) })}
${lcard({ id: 'mu', pane: 'must', hidden: true, ph: '原則', table: listTable('<th>編號</th><th>原則</th><th>保護它的規則</th>', MUSTS.map(mustRow).join('\n'), 3) })}
${PARAM_CARD}
${TERM_CARD}
</section>`;

// ── 驗收：最上面一行線上是哪一版；要寫 E2E 的地方（照結構列，不靠 AI 挑）；定版前要回答的題 ──
//   E2E 的地方：每件意圖一支（從頭走到想要的結果）、每種有狀態的資料一支（流程的每一步都走一次）、每個看得到哪幾筆有限制的頁一支（換角色各看一次）
// 意圖還沒長在任何一塊（舊專案的模組沒寫 intents）：模組那一格寫「—」，不算進「系統」
//   E2E 那一格：沒有檔「還沒寫」、有檔沒紀錄「寫了，還沒看」、跟人看過的那一版一樣「看過」、不一樣「改過，還沒看」（lib/e2e.cjs 算；改過還沒看的標出來）
const e2eRow = x => withCells(`<tr><td class="nowrap">${x.kind}</td><td>${esc(x.what)}</td><td class="nowrap${x.state === 'changed' ? ' e2e-chg' : ''}">${E2E_STATE[x.state]}</td></tr>`, x.kind === '意圖' && !x.m && MODS.length ? gc('', NONE) : modCell(x.m));
// 定版前要回答的題：--ask 列的那些（AI 推論、要問人的業務邏輯、按鈕、功能、模組）、待決定（system.open）、還沒定的數值。一題一列：只寫名字（規則全文不上網頁）、問誰
const askName = r => r.kind === '功能' ? fnLabel(r.st || r.obj) : r.kind === '模組' ? `${r.name}這一塊怎麼分` : r.kind === '動作' ? String(r.text).split('：')[0] : ['業務邏輯', '權限', '工程做法', '作業規範'].includes(r.kind) ? ruleName(r.obj) : (r.name || r.code);
const QS = [
  ...ASKS.map(r => ({ kind: r.kind, m: infMod(r), name: askName(r), who: askWhoOf(r), code: r.code })),
  ...modGroups(OPEN, openMod).flatMap(g => g.xs).map(x => ({ kind: '待決定', m: openMod(x), name: x.text, who: whoName(openAsk(x)), code: `q${openNo.get(x)}` })),
  ...todoNums.map(x => ({ kind: '數值', m: x.d ? modOf(x.d) : null, name: x.name, who: whoName(((J.numbers || []).find(o => o.id === x.code) || {}).ask || 'pm'), code: x.code }))];
const qRow = (x, i) => withCells(`<tr class="orow" data-code="${esc(x.code)}"><td class="nowrap">${esc(x.kind)}</td><td>${esc(x.name)}</td><td class="nowrap">${esc(x.who)}</td></tr>`, `<td class="c-no">${i + 1}</td>${modCell(x.m)}`);
const acceptView = `<section class="view fill" data-view="ver" data-title="驗收" hidden>
<p class="vline">${liveLine}</p>
${lcard({ id: 'e2e', ph: '意圖、流程或畫面', mods: true, table: listTable(`${modTh()}<th>種類</th><th>要寫 E2E 的地方</th><th>E2E</th>`, E2E.map(e2eRow).join('\n'), MODS.length ? 4 : 3) }).replace('class="card qcard lcard"', 'class="card qcard lcard" data-card="e2e"')}
${lcard({ id: 'qs', ph: '定版前要回答的題', mods: true, table: listTable(`<th>編號</th>${modTh()}<th>種類</th><th>定版前要回答的題</th><th>問誰</th>`, QS.map(qRow).join('\n'), MODS.length ? 5 : 4) }).replace('class="card qcard lcard"', 'class="card qcard lcard" data-card="qs"')}
</section>`;

// 流程、原則的對話框
const archDialogs = [...FLOW_DATA.map(flowDialog), ...MUSTS.map(mustDialog)].join('\n');
