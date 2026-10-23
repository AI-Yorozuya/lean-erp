'use strict';
// ── 資料頁的「關係」：一個模組一張資料關係圖（這個模組的資料＋它引用到的別模組資料），回答新需求會動到哪種資料。
//    線各走各的軌道：出口、入口高度錯開；欄與欄之間每條線一條直軌；跨欄的線走圖上方的通道。線會交叉，不會重疊。
function relMapAll(own = J.data.slice()) {
  if (!own.length) return '';
  const ghosts = [];
  for (const d of own) for (const r of (d.refs || [])) { const t = byId(J.data, r.to); if (t && !own.includes(t) && !ghosts.includes(t)) ghosts.push(t); }
  // 框：一般一種資料一框、列欄位；超過 9 框（大的那一塊）照圖的紀律收：被選來用的收成一框、從屬的寫在母資料框裡、別塊的照模組各收一框、欄位不列（改列階段），
  //   線只畫主要資料之間、跟收起來的那幾框（2026-10-23：ns-erp 的人事 24 框、業務一束梳子線讀不了）
  const mark = c => c.mark === 'ai' ? '#8a94a6' : c.mark === 'dec' ? '#c2410c' : '#0f172a';
  const N = {}, edges = [], big = own.length + ghosts.length > 9;
  if (!big) {
    own.forEach(d => N[d.id] = { name: d.name, code: d.id, ghost: false, lines: d.fields.map(f => { const c = cell(f); return { t: c.text, c: mark(c) }; }) });
    ghosts.forEach(d => N[d.id] = { name: d.name, code: d.id, ghost: true, lines: [] });
    for (const d of own) for (const r of (d.refs || [])) if (N[r.to] && r.to !== d.id) edges.push({ from: d.id, to: r.to, text: r.text, part: !!r.part && !N[r.to].ghost });
  } else {
    const ownSet = new Set(own.map(d => d.id)), par = d => { const r = (d.refs || []).find(r => r.part && ownSet.has(r.to)); return r ? byId(J.data, r.to) : null; };
    const top = d => { let x = d, k = 0; while (par(x) && k++ < 5) x = par(x); return x; };
    const picks = own.filter(d => !par(d) && DCLASS[d.id] === 'pick'), cores = own.filter(d => !par(d) && DCLASS[d.id] !== 'pick');
    const nodeOf = d => { if (!ownSet.has(d.id)) { const m = modOf(d); return `_g:${m ? m.id : '_'}`; } const t = top(d); return DCLASS[t.id] === 'pick' ? '_pick' : t.id; };
    const kids = d => own.filter(x => x !== d && top(x) === d), stateNames = d => { const f = (d.fields || []).map(cell).find(c => c.state); return f ? (f.options || []).map(o => typeof o === 'object' ? o.text : o) : []; };
    const picked = d => [...new Set([d, ...kids(d)].flatMap(x => (x.refs || []).filter(r => !r.part).map(r => byId(J.data, r.to))).filter(t => t && nodeOf(t) === '_pick').map(t => t.name))];
    cores.forEach(d => { const st = stateNames(d), ks = kids(d), pk = picked(d); N[d.id] = { name: d.name, code: d.id, ghost: false, lines: [st.length ? { t: `階段：${st.join('、')}`, c: '#0f172a' } : null, ks.length ? { t: `含：${ks.map(x => x.name).join('、')}`, c: '#475569' } : null, pk.length ? { t: `選：${pk.join('、')}`, c: '#475569' } : null].filter(Boolean) }; });
    if (picks.length) N._pick = { name: '被選來用的', code: `${picks.length} 種`, ghost: false, group: true, lines: picks.map(d => ({ t: d.name, c: '#0f172a', id: d.id })) };
    const gm = new Map(); ghosts.forEach(d => { const k = nodeOf(d); if (!gm.has(k)) gm.set(k, []); gm.get(k).push(d); });
    gm.forEach((ds, k) => { const m = modOf(ds[0]); N[k] = { name: m ? `${m.name}的資料` : '別的資料', code: `${ds.length} 種`, ghost: true, group: true, lines: ds.map(d => ({ t: d.name, c: '#475569', id: d.id })) }; });
    const seen = new Set();
    for (const d of own) for (const r of (d.refs || [])) { if (r.part && ownSet.has(r.to)) continue; const t = byId(J.data, r.to); if (!t) continue; const f = nodeOf(d), to = nodeOf(t), k = f + '>' + to;
      if (f === to || !N[f] || !N[to] || seen.has(k)) continue; seen.add(k); edges.push({ from: f, to, text: N[to].group ? '選' : r.text, part: false }); }
  }
  const small = edges.length <= 8;
  const W = 220, LH = 18, HEAD = 32, PAD = 10;
  const hOf = id => N[id].ghost && !N[id].lines.length ? HEAD + 8 : HEAD + PAD + Math.max(N[id].lines.length, 1) * LH;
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
    const b = box[id], n = N[id], dd = byId(J.data, id), mo = dd && n.ghost ? modOf(dd) : null;
    if (n.ghost && !n.group) { bx += `<g class="bx" data-id="${id}"><rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="6" fill="#fff" stroke="#94a3b8" stroke-width="1.2" stroke-dasharray="5 4"/><text x="${b.x + 10}" y="${b.y + 24}" font-size="14" font-weight="700" fill="#64748b">${esc(n.name)}${mo ? `<tspan font-size="11" font-weight="400" dx="6">${esc(mo.name)}</tspan>` : ''}</text></g>`; continue; }
    const col = n.ghost ? '#64748b' : n.group ? '#475569' : '#059669';
    bx += `<g class="bx" data-id="${id}"><rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="6" fill="${n.group ? '#f8fafc' : '#fff'}" stroke="${n.ghost ? '#94a3b8' : col}" stroke-width="${n.ghost ? 1.2 : 1.5}"${n.ghost ? ' stroke-dasharray="5 4"' : ''}/><text x="${b.x + 10}" y="${b.y + 21}" font-size="14" font-weight="700" fill="${col}">${esc(n.name)}</text><text x="${b.x + b.w - 10}" y="${b.y + 21}" text-anchor="end" font-size="10" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" fill="#64748b">${esc(n.code)}</text><line x1="${b.x}" y1="${b.y + HEAD}" x2="${b.x + b.w}" y2="${b.y + HEAD}" stroke="#e2e8f0"/>`;
    n.lines.forEach((l, i) => { const t = [...String(l.t)].length > 17 ? [...String(l.t)].slice(0, 16).join('') + '…' : l.t; bx += `<text x="${b.x + 10}" y="${b.y + HEAD + PAD + i * LH + 4}" font-size="12" fill="${l.c}">${esc(t)}${t !== l.t ? `<title>${esc(l.t)}</title>` : ''}</text>`; });
    bx += `</g>`;
  }
  const svg = `<svg class="relsvg" data-w="${VW}" data-h="${VH + 20}" data-small="${small ? 1 : 0}" xmlns="http://www.w3.org/2000/svg"><defs><marker id="${mk}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="context-stroke"/></marker></defs><g class="eds">${el}</g><g class="bxs">${bx}</g><g class="els">${lb}</g></svg>`;
  const allE = J.data.flatMap(d => (d.refs || []).filter(r => byId(J.data, r.to) && r.to !== d.id).map(r => ({ from: d.id, to: r.to, text: r.text })));
  const info = Object.keys(N).map(id => { const n = N[id], d = byId(J.data, id);
    if (!d) return `<div class="info" data-info="${id}" hidden><h4>${esc(n.name)}<code>${esc(n.code)}</code></h4><ul>${n.lines.map(l => `<li><a data-go="${esc(l.id)}">${esc(l.t)}</a></li>`).join('')}</ul></div>`;
    const outs = allE.filter(e => e.from === id), ins = allE.filter(e => e.to === id), self = (d.refs || []).filter(r => r.to === id);
    const li = e => { const o = e.from === id ? e.to : e.from; return `<li><a data-go="${o}">${esc(byId(J.data, o).name)}</a>：${esc(e.text)}</li>`; };
    return `<div class="info" data-info="${id}" hidden><h4>${esc(d.name)}<code>${esc(id)}</code></h4><p class="note"><a href="#/data/${id}">看欄位</a></p>${n.lines.length && big ? `<ul>${n.lines.map(l => `<li>${esc(l.t)}</li>`).join('')}</ul>` : ''}${outs.length ? `<h5>它引用</h5><ul>${outs.map(li).join('')}</ul>` : ''}${ins.length ? `<h5>引用它的</h5><ul>${ins.map(li).join('')}</ul>` : ''}${self.length ? `<h5>引用自己</h5><ul>${self.map(r => `<li>${esc(r.text)}</li>`).join('')}</ul>` : ''}${(d.rels || []).length ? `<h5>其他約束</h5><ul>${d.rels.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</div>`;
  }).join('');
  return `<div class="relwrap">${svg}
<div class="zoom"><button type="button" data-z="in" title="放大">＋</button><button type="button" data-z="out" title="縮小">－</button><button type="button" data-z="fit" title="符合畫面">⤢</button></div>
<div class="relpanel" hidden>${info}</div></div>`;
}
// 整體圖（2026-10-22 使用者定，借 C4 第一層；10-23 搬到側欄「模組」那一頁）：答「誰在用、這套系統做什麼、接了哪些外面的」，加上塊和塊怎麼交接。
//   上面一排角色（有功能的才列，管理員、系統不列），線連到他們的功能動的那一塊、線上寫動到哪幾種資料；
//   中間一塊一個框、線是交接（還沒分模組的舊專案就一個框：這套系統）；底下一排外部系統。雙擊一塊到資料頁看它的資料怎麼引用。
const BLKS = MODS.length ? MODS : [{ id: 'sys', name: (J.system || {}).name || '這套系統', sys: true }];
const blkOf = st => MODS.length ? modOf(featureData(st)) : BLKS[0];
function modMap() {
  // 給產品經理看：這套系統分幾塊、每塊誰負責、塊和塊怎麼交接、誰在用、接了哪些外面的（2026-10-23 重畫，照 diagramming 的圖的紀律）。
  //   排法：上游在上、下游在下（照交接分層）；同一排照連線的重心排，線少交叉；通用的一塊（帳號、批次任務）放最底下一排、灰虛線框，它的線是系統的管線；
  //   角色一排在上、外部系統一排在下，各照它連到的那幾塊排；線多（超過六條）時每個角色、外部系統平常只畫到它用得最多的那一塊，點了它才出全部
  const W = 250, H = 96, GX = 110, GY = 120, RH = 44, RGAP = 120;
  const own = m => m.sys ? MAIN : MAIN.filter(d => modOf(d) === m), stsOf = m => ST.filter(st => blkOf(st) === m);
  const mainOf = m => own(m).filter(d => ['main', 'made'].includes(DCLASS[d.id]));
  const RL = J.roles.filter(r => r.id !== 'system' && ST.some(st => st.role === r.id));
  const E = []; HANDOFFS.forEach(h => { let e = E.find(x => x.f === h.from.id && x.t === h.to.id); if (!e) E.push(e = { f: h.from.id, t: h.to.id, acts: [] }); if (!e.acts.includes(h.a.label)) e.acts.push(h.a.label); });
  const isGen = m => !m.sys && m.kind === 'generic', core = BLKS.filter(m => !isGen(m)), gen = BLKS.filter(isGen), idx = id => BLKS.findIndex(m => m.id === id);
  // 分層：核心、支援的塊照交接往下排；有環的先照模組順序拆掉回頭的那條（只影響排法）
  const ce = E.filter(e => core.some(m => m.id === e.f) && core.some(m => m.id === e.t) && e.f !== e.t), fwd = ce.filter(e => idx(e.f) < idx(e.t) || !ce.some(x => x.f === e.t && x.t === e.f && idx(x.f) < idx(x.t)));
  const dag = []; { const seen = new Set(), stack = new Set(); const visit = id => { seen.add(id); stack.add(id); fwd.filter(e => e.f === id).forEach(e => { if (stack.has(e.t)) return; dag.push(e); if (!seen.has(e.t)) visit(e.t); }); stack.delete(id); }; core.forEach(m => { if (!seen.has(m.id)) visit(m.id); }); }
  const layer = {}; const lay = (id, seen = new Set()) => { if (layer[id] != null) return layer[id]; if (seen.has(id)) return 0; seen.add(id); const ins = dag.filter(e => e.t === id); return (layer[id] = ins.length ? 1 + Math.max(...ins.map(e => lay(e.f, seen))) : 0); };
  core.forEach(m => lay(m.id));
  let rows = []; core.forEach(m => { (rows[layer[m.id]] = rows[layer[m.id]] || []).push(m); }); rows = rows.filter(Boolean);
  // 一排最多四塊，再多就折成下一排（照原本的順序）
  rows = rows.flatMap(r => { const out = []; for (let i = 0; i < r.length; i += 4) out.push(r.slice(i, i + 4)); return out; });
  if (gen.length) rows.push(gen.slice());
  // 同一排照連線的重心排：上下各掃幾次（Sugiyama 的 barycenter），通用那一排只照上面排
  const nb = id => E.filter(e => e.f === id || e.t === id).map(e => e.f === id ? e.t : e.f);
  const posOf = () => { const p = {}; rows.forEach(r => r.forEach((m, i) => { p[m.id] = i - (r.length - 1) / 2; })); return p; };
  for (let it = 0; it < 6; it++) { const down = it % 2 === 0, order = down ? rows.map((_, i) => i) : rows.map((_, i) => rows.length - 1 - i);
    order.forEach(ri => { const p = posOf(), r = rows[ri], near = new Set((down ? rows[ri - 1] : rows[ri + 1]) || []), nearIds = new Set([...near].map(m => m.id));
      const bc = m => { const xs = nb(m.id).filter(id => nearIds.has(id)).map(id => p[id]); return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : p[m.id]; };
      if (!near.size || (isGen(r[0]) && !down)) return; r.sort((a, b) => (bc(a) - bc(b)) || (idx(a.id) - idx(b.id))); }); }
  // 座標：每一排置中
  const maxN = Math.max(1, ...rows.map(r => r.length)), gridW = maxN * (W + GX) - GX;
  const RW = r => Math.max(120, cjkW(r.name, 15) + cjkW(`${ST.filter(st => st.role === r.id).length} 條功能`, 12) + 46), rtot = RL.reduce((t, r) => t + RW(r), 0) + Math.max(RL.length - 1, 0) * 40;
  const X0 = 40 + Math.max(0, (rtot - gridW) / 2), box = {}; let y = 40 + (RL.length ? RH + RGAP : 0);
  rows.forEach((r, ri) => { const rw = r.length * (W + GX) - GX, x0 = X0 + (gridW - rw) / 2; if (isGen(r[0]) && rows.length > 1) y += 30; r.forEach((m, c) => { box[m.id] = { x: x0 + c * (W + GX), y, w: W, h: H, row: ri }; }); y += H + GY; });
  let VH = y - GY + 40, VW = 80 + Math.max(gridW, rtot); const mk = 'rm' + (++MK);
  const cx = id => box[id].x + box[id].w / 2;
  let el = '', lb = '';
  // 線上的字：沿著線找一個不壓到框、不壓到別的字的位置（先試中間，再往兩頭試）
  const taken = Object.values(box).map(b => ({ x: b.x - 6, y: b.y - 6, w: b.w + 12, h: b.h + 12 }));
  const hit = r => taken.some(q => r.x < q.x + q.w && q.x < r.x + r.w && r.y < q.y + q.h && q.y < r.y + r.h);
  const bez = (P, t) => { const u = 1 - t; return [u * u * u * P[0] + 3 * u * u * t * P[2] + 3 * u * t * t * P[4] + t * t * t * P[6], u * u * u * P[1] + 3 * u * u * t * P[3] + 3 * u * t * t * P[5] + t * t * t * P[7]]; };
  const along = (pts, t) => { const L = []; let tot = 0; for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); L.push(d); tot += d; } let want = tot * t; for (let i = 1; i < pts.length; i++) { if (want <= L[i - 1]) { const k = L[i - 1] ? want / L[i - 1] : 0; return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k]; } want -= L[i - 1]; } return pts[pts.length - 1]; };
  const place = (at, t, f, to, cls = '') => { const tw = cjkW(t, 12) + 16; let pick = null;
    for (const k of [0.5, 0.4, 0.6, 0.3, 0.7, 0.22, 0.78, 0.15, 0.85]) { const [x, y] = at(k), r = { x: x - tw / 2, y: y - 11, w: tw, h: 22 }; if (!hit(r)) { pick = [x, y, r]; break; } }
    if (!pick) { const [x, y] = at(0.5); pick = [x, y, { x: x - tw / 2, y: y - 11, w: tw, h: 22 }]; }
    taken.push(pick[2]);
    return `<g class="el${cls}" data-f="${f}" data-t="${to}"><rect x="${pick[0] - tw / 2}" y="${pick[1] - 11}" width="${tw}" height="22" rx="11" fill="#fff" stroke="#cbd5e1"/><text x="${pick[0]}" y="${pick[1] + 4}" text-anchor="middle" font-size="12" fill="#0f172a">${esc(t)}</text></g>`; };
  // 交接：隔壁兩排的，從框底接到框頂（往上的從框頂接到框底）；隔了好幾排的走圖的兩側，不穿過中間的框；同一排的從上面繞。
  //   一來一回的兩條錯開；通用的一塊牽出去的是管線，淡虛線
  const gl = Math.min(...Object.values(box).map(b => b.x)), gr = Math.max(...Object.values(box).map(b => b.x + b.w)); let sideL = 0, sideR = 0, minX = Infinity;
  const labels = [];
  E.forEach(e => { const a = box[e.f], b = box[e.t]; if (!a || !b || e.f === e.t) return; const back = E.some(x => x.f === e.t && x.t === e.f), k = back ? (idx(e.f) < idx(e.t) ? -16 : 16) : 0; let d, at;
    const span = Math.abs(b.row - a.row);
    if (span === 1) { const dn = b.row > a.row, P = dn ? [cx(e.f) + k, a.y + a.h, cx(e.f) + k, a.y + a.h + 50, cx(e.t) + k, b.y - 50, cx(e.t) + k, b.y - 2] : [cx(e.f) + k, a.y, cx(e.f) + k, a.y - 50, cx(e.t) + k, b.y + b.h + 50, cx(e.t) + k, b.y + b.h + 2];
      d = `M${P[0]} ${P[1]} C${P[2]} ${P[3]} ${P[4]} ${P[5]} ${P[6]} ${P[7]}`; at = t => bez(P, t); }
    else if (span > 1) { const left = (a.x + b.x) / 2 + W / 2 < (gl + gr) / 2, sx = left ? gl - 40 - (sideL++) * 14 : gr + 40 + (sideR++) * 14, _m = (minX = Math.min(minX, sx)), ax = left ? a.x : a.x + a.w, bxx = left ? b.x : b.x + b.w, ay = a.y + a.h / 2 + k / 2, by = b.y + b.h / 2 + k / 2;
      const pts = [[ax, ay], [sx, ay], [sx, by], [bxx + (left ? -2 : 2), by]]; d = 'M' + pts.map(p => p.join(' ')).join(' L'); at = t => along(pts, t); }
    else { const r = b.x > a.x, top = a.y - 36 - Math.abs(b.x - a.x) / (W + GX) * 14 + k, P = [cx(e.f) + (r ? 30 : -30), a.y, cx(e.f) + (r ? 30 : -30), top, cx(e.t) + (r ? -30 : 30), top, cx(e.t) + (r ? -30 : 30), b.y - 2];
      d = `M${P[0]} ${P[1]} C${P[2]} ${P[3]} ${P[4]} ${P[5]} ${P[6]} ${P[7]}`; at = t => bez(P, t); }
    const pipe = isGen(BLKS[idx(e.f)]) || isGen(BLKS[idx(e.t)]);
    el += `<path class="ed" data-f="${e.f}" data-t="${e.t}" d="${d}" fill="none" stroke="${pipe ? '#94a3b8' : '#475569'}" stroke-width="${pipe ? 1.3 : 1.8}" stroke-linejoin="round"${pipe ? ' stroke-dasharray="5 4"' : ''} marker-end="url(#${mk})"/>`;
    labels.push([at, e.acts.slice(0, 2).map(x => `按「${x}」`).join('、') + (e.acts.length > 2 ? ` 等 ${e.acts.length} 個` : ''), e.f, e.t, '']); });
  VW = Math.max(VW, gr + 60 + sideR * 14);
  // 角色：照他連到的塊的位置排（用得多的那塊算重），一排置中在最上面
  const RE = []; RL.forEach(r => BLKS.forEach(m => { const sts = stsOf(m).filter(st => st.role === r.id); if (sts.length) RE.push({ r, m, sts }); }));
  const rcx = r => { const xs = RE.filter(e => e.r === r); const w = xs.reduce((t, e) => t + e.sts.length, 0); return w ? xs.reduce((t, e) => t + cx(e.m.id) * e.sts.length, 0) / w : 0; };
  const showRL = RE.length <= 6, prim = r => RE.filter(e => e.r === r).sort((p, q) => q.sts.length - p.sts.length)[0];
  // 只畫一條（線多時）就照那一條連到的塊排，全畫就照他所有的塊加權排：上面這排的線彼此不交叉
  RL.sort((a, b) => (showRL ? rcx(a) - rcx(b) : (prim(a) ? cx(prim(a).m.id) : 0) - (prim(b) ? cx(prim(b).m.id) : 0)) || (rcx(a) - rcx(b)));
  const rbox = {}; { let rx = 40 + Math.max(0, (gridW - rtot) / 2); RL.forEach(r => { rbox[r.id] = { x: rx, y: 40, w: RW(r), h: RH }; rx += RW(r) + 40; }); }
  RL.forEach(r => { const mine = RE.filter(e => e.r === r).sort((p, q) => q.sts.length - p.sts.length); mine.forEach((e, i) => { e.side = !showRL && i > 0; }); });
  BLKS.forEach(m => { const into = RE.filter(x => x.m === m).sort((p, q) => rbox[p.r.id].x - rbox[q.r.id].x); into.forEach((e, k) => { e.k = k; e.n = into.length; }); });
  // 連到第一排的直接下去；連到下面幾排的先走到圖的側邊再往下接進去，不從上面的框後面穿過（看起來會像那一塊連到這一塊）。
  //   走側邊的線各分一條橫道、一條側道：同一側照角色的位置排，離那一側越近的角色走越上面的橫道、越外面的側道，彼此不交叉
  const row0 = Math.min(...Object.values(box).map(b => b.row)), topY = Math.min(...Object.values(box).map(b => b.y)), rBot = 40 + RH;
  const viaSide = RE.filter(e => box[e.m.id].row !== row0), sideOf = e => (rbox[e.r.id].x + rbox[e.r.id].w / 2) < (gl + gr) / 2 ? 'L' : 'R';
  ['L', 'R'].forEach(sd => { const xs = viaSide.filter(e => sideOf(e) === sd).sort((p, q) => sd === 'L' ? rbox[p.r.id].x - rbox[q.r.id].x : rbox[q.r.id].x - rbox[p.r.id].x);
    xs.forEach((e, i) => { e.lane = rBot + 16 + i * Math.min(10, (topY - rBot - 28) / Math.max(xs.length, 1)); e.sx = sd === 'L' ? gl - 40 - (sideL + xs.length - 1 - i) * 14 : gr + 40 + (sideR + xs.length - 1 - i) * 14; minX = Math.min(minX, e.sx); });
    if (sd === 'L') sideL += xs.length; else sideR += xs.length; });
  RE.forEach(e => { const a = rbox[e.r.id], b = box[e.m.id], x1 = a.x + a.w / 2, y1 = a.y + a.h; let d, at;
    if (b.row === row0) { const x2 = b.x + 40 + (e.n > 1 ? e.k * Math.min(30, (b.w - 80) / (e.n - 1)) : (b.w - 80) / 2), y2 = b.y, P = [x1, y1, x1, y1 + 60, x2, y2 - 60, x2, y2 - 2]; d = `M${P[0]} ${P[1]} C${P[2]} ${P[3]} ${P[4]} ${P[5]} ${P[6]} ${P[7]}`; at = u => bez(P, u); }
    else { const left = sideOf(e) === 'L', ty = b.y + b.h / 2 + (e.k - (e.n - 1) / 2) * 10, ex = left ? b.x - 2 : b.x + b.w + 2;
      const pts = [[x1, y1], [x1, e.lane], [e.sx, e.lane], [e.sx, ty], [ex, ty]]; d = 'M' + pts.map(q => q.join(' ')).join(' L'); at = u => along(pts, 0.15 + u * 0.3); }
    el += `<path class="ed role${e.side ? ' rx' : ''}" data-f="r:${esc(e.r.id)}" data-t="${esc(e.m.id)}" d="${d}" fill="none" stroke="#94a3b8" stroke-width="1.4" stroke-linejoin="round" marker-end="url(#${mk})"/>`;
    const ds = [...new Set(e.sts.map(st => featureData(st)))].sort((p, q) => MAIN.indexOf(p) - MAIN.indexOf(q)), t = ds.slice(0, 3).map(d => d.name).join('、') + (ds.length > 3 ? ` 等 ${ds.length} 種` : '');
    labels.push([at, t, `r:${esc(e.r.id)}`, esc(e.m.id), showRL ? '' : ' rl']); });
  VW = Math.max(VW, gr + 60 + sideR * 14);
  // 先放交接的字（要一直看得到），再放角色的字
  labels.forEach(([at, t, f, to, cls]) => { lb += place(at, t, f, to, cls); });
  let bx = '';
  RL.forEach(r => { const b = rbox[r.id], n = ST.filter(st => st.role === r.id).length;
    bx += `<g class="bx" data-id="r:${esc(r.id)}"><rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="22" fill="#f1f5f9" stroke="#0f172a" stroke-width="1.5"/><text x="${b.x + 18}" y="${b.y + 27}" font-size="15" font-weight="700" fill="#0f172a">${esc(r.name)}</text><text x="${b.x + b.w - 16}" y="${b.y + 27}" text-anchor="end" font-size="12" fill="#64748b">${n} 條功能</text></g>`; });
  BLKS.forEach(m => { const b = box[m.id], ms = mainOf(m), n = stsOf(m).length, g = isGen(m), sub = m.sys ? `${own(m).length} 種資料｜${n} 條功能` : `${MOD_KINDS[m.kind] || ''}｜負責：${ownerSay(m)}｜${n} 條功能`;
    const lst = (ms.length ? ms : own(m)).slice(0, 3).map(d => d.name).join('、') + ((ms.length ? ms : own(m)).length > 3 ? ` 等 ${(ms.length ? ms : own(m)).length} 種` : '');
    bx += `<g class="bx" data-id="${m.id}"><rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="8" fill="${g ? '#f8fafc' : '#fff'}" stroke="${g ? '#94a3b8' : '#0f172a'}" stroke-width="1.5"${g ? ' stroke-dasharray="6 4"' : ''}/><text x="${b.x + 14}" y="${b.y + 26}" font-size="16" font-weight="700" fill="#0f172a">${esc(m.name)}</text><text x="${b.x + 14}" y="${b.y + 48}" font-size="12" fill="#64748b">${esc(sub)}</text><text x="${b.x + 14}" y="${b.y + 74}" font-size="13" fill="#0f172a">${esc(lst)}</text></g>`; });
  // 外部系統：最底下一排，照它連到的塊排；虛線
  if (EXTS.length) { const EW = 200, EH = 56, EGX = 40, y0 = VH - 40 + 60;
    const XE = []; EXTS.forEach(x => { const ms = [...new Set(ST.filter(st => (x.features || []).includes(st.id)).map(blkOf).filter(Boolean))]; ms.forEach(m => XE.push({ x, m, n: ST.filter(st => (x.features || []).includes(st.id) && blkOf(st) === m).length })); });
    const xcx = x => { const xs = XE.filter(e => e.x === x); const w = xs.reduce((t, e) => t + e.n, 0); return w ? xs.reduce((t, e) => t + cx(e.m.id) * e.n, 0) / w : 0; };
    const XS = EXTS.slice().sort((a, b) => xcx(a) - xcx(b)), showX = XE.length <= 6; let x = Math.max(40, (VW - (XS.length * (EW + EGX) - EGX)) / 2);
    XS.forEach(xe => { const b = { x, y: y0, w: EW, h: EH }; x += EW + EGX;
      XE.filter(e => e.x === xe).sort((p, q) => q.n - p.n).forEach((e, i) => { const a = box[e.m.id], x1 = a.x + a.w / 2, y1 = a.y + a.h, x2 = b.x + b.w / 2, y2 = b.y;
        el += `<path class="ed ext${!showX && i > 0 ? ' rx' : ''}" data-f="${esc(xe.id)}" data-t="${esc(e.m.id)}" d="M${x1} ${y1} C${x1} ${y1 + 50} ${x2} ${y2 - 50} ${x2} ${y2 - 2}" fill="none" stroke="#cbd5e1" stroke-width="1.3" stroke-dasharray="4 4"/>`; });
      const does = String(xe.does || ''), does2 = does.length > 15 ? does.slice(0, 14) + '…' : does;
      bx += `<g class="bx ext" data-id="${esc(xe.id)}"><title>${esc(xe.name)}：${esc(does)}。不通時：${esc(xe.down || '')}</title><rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="8" fill="#f8fafc" stroke="#64748b" stroke-width="1.4" stroke-dasharray="6 4"/><text x="${b.x + 14}" y="${b.y + 23}" font-size="14" font-weight="700" fill="#0f172a">${esc(xe.name)}</text><text x="${b.x + 14}" y="${b.y + 43}" font-size="12" fill="#64748b">${esc(does2)}</text></g>`; });
    VH = y0 + EH + 40; VW = Math.max(VW, x - EGX + 40); }
  // 走左側的線可能跑到 0 的左邊：整張往右挪，網頁的「符合畫面」從 0 開始算
  const dx = Math.max(0, Math.ceil(20 - minX)); VW += dx;
  const svg = `<svg class="relsvg" data-w="${VW}" data-h="${VH}" data-small="1" xmlns="http://www.w3.org/2000/svg"><defs><marker id="${mk}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="#64748b"/></marker></defs><g transform="translate(${dx} 0)">${el}${bx}${lb}</g></svg>`;
  const xref = m => { const ids = new Set(J.data.filter(d => modOf(d) === m).map(d => d.id)), out = new Map();
    J.data.filter(d => ids.has(d.id)).forEach(d => [...(d.refs || []).filter(r => !r.part).map(r => r.to), ...(d.fields || []).filter(f => f && f.ref).map(f => f.ref)].forEach(t => { const td = dataById(t); if (td && !ids.has(t) && modOf(td)) out.set(t, td); })); return [...out.values()]; };
  const fli = st => `<li><a href="#/feature/${esc(st.id)}">${esc(featureShort(st))}</a></li>`;
  const rinfo = RL.map(r => `<div class="info" data-info="r:${esc(r.id)}" hidden><h4>${esc(r.name)}<code>${esc(r.id)}</code></h4>${BLKS.map(m => { const sts = stsOf(m).filter(st => st.role === r.id); return sts.length ? `${MODS.length ? `<h5>${esc(m.name)}</h5>` : ''}<ul>${sts.map(fli).join('')}</ul>` : ''; }).join('')}</div>`).join('');
  const xinfo = EXTS.map(x => { const sts = ST.filter(st => (x.features || []).includes(st.id)); return `<div class="info" data-info="${esc(x.id)}" hidden><h4>${esc(x.name)}<code>${esc(x.id)}</code></h4><p class="note">${esc(x.does || '')}</p>${x.down ? `<h5>不通時</h5><p class="note">${esc(x.down)}</p>` : ''}${sts.length ? `<h5>用到它的功能</h5><ul>${sts.map(fli).join('')}</ul>` : ''}</div>`; }).join('');
  const hli = (h, dir) => `<li>${esc(h.p.name)}按「${esc(h.a.label)}」${dir === 'out' ? `→ ${esc(h.to.name)}的${esc(h.data.name)}` : `（${esc(h.from.name)}）→ ${esc(h.data.name)}`}</li>`;
  const info = rinfo + xinfo + BLKS.map(m => { if (m.sys) return `<div class="info" data-info="sys" hidden><h4>${esc(m.name)}</h4><p class="note"><a data-mod="sys">看資料關係</a></p><h5>資料</h5><ul>${own(m).map(d => `<li><a href="#/data/${esc(d.id)}">${esc(d.name)}</a></li>`).join('')}</ul></div>`;
    const outs = HANDOFFS.filter(h => h.from === m), ins = HANDOFFS.filter(h => h.to === m), xr = xref(m);
    return `<div class="info" data-info="${m.id}" hidden><h4>${esc(m.name)}<code>${esc(m.id)}</code></h4>${m.purpose ? `<p class="note">${esc(m.purpose)}</p>` : ''}<p class="note">${MOD_KINDS[m.kind] ? `${MOD_KINDS[m.kind]}的一塊｜` : ''}負責：${esc(ownerSay(m))}</p><p class="note"><a data-mod="${m.id}">看這一塊的資料關係</a></p><h5>資料</h5><ul>${own(m).map(d => `<li><a href="#/data/${esc(d.id)}">${esc(d.name)}</a></li>`).join('')}</ul>${outs.length ? `<h5>交給別塊（${outs.length}）</h5><ul>${outs.map(h => hli(h, 'out')).join('')}</ul>` : ''}${ins.length ? `<h5>別塊交進來（${ins.length}）</h5><ul>${ins.map(h => hli(h, 'in')).join('')}</ul>` : ''}${xr.length ? `<h5>引用別塊的資料</h5><ul>${xr.map(d => `<li>${esc(d.name)}（${esc(modOf(d).name)}）</li>`).join('')}</ul>` : ''}</div>`; }).join('');
  return `<div class="relwrap" data-mp="all">${svg}
<div class="zoom"><button type="button" data-z="in" title="放大">＋</button><button type="button" data-z="out" title="縮小">－</button><button type="button" data-z="fit" title="符合畫面">⤢</button></div>
<div class="relpanel" hidden>${info}</div></div>`;
}
// 模組頁（2026-10-23 使用者：「要不要乾脆獨立在側欄加模組」「模組是不是也該要有 tab，一邊字一邊圖」）：每個專案預設兩塊（lean-stack 帶的員工、這套系統的業務），所以每個專案都有。
//   跟資料頁同一個樣子：兩個頁籤，模組（表，預設，#/module）／關係（圖，#/module/rel）；兩個都撐滿畫面。
//   表一塊一列，點一列開它的模組卡（對話框，#/module/<模組 id>）；圖是整體圖（誰在用、分幾塊、塊和塊怎麼交接、接了哪些外面的），雙擊一塊到資料頁看它的資料。
//   還沒分模組的舊專案，整套算一塊（系統名、拍板的人負責）
const stsOf0 = m => ST.filter(st => blkOf(st) === m);
const modFacts = m => { const sts = stsOf0(m), ds = (m.sys ? MAIN : MAIN.filter(d => modOf(d) === m)), ms = ds.filter(d => ['main', 'made'].includes(DCLASS[d.id]));
  const inf = INF.filter(r => r.ans && (m.sys || infMod(r) === m)), opn = OPEN.filter(x => m.sys || openMod(x) === m);
  return { sts, ok: okOf(sts), ds, ms, inf, dec: inf.filter(r => r.state === 'ok').length, opn, outs: HANDOFFS.filter(h => h.from === m), ins: HANDOFFS.filter(h => h.to === m),
    purpose: m.sys ? (J.system.purpose || '') : (m.purpose || ''), owner: m.sys ? ((DECIDER[0] && DECIDER[0].name) || '產品經理') : ownerSay(m) }; };
const modRowsHtml = () => BLKS.map(m => { const f = modFacts(m), hs = (xs, k) => [...new Set(xs.map(h => h[k].name))].join('、');
    const ho = [f.outs.length ? `交給 ${hs(f.outs, 'to')}` : '', f.ins.length ? `接自 ${hs(f.ins, 'from')}` : ''].filter(Boolean).join('；');
    return `<tr class="orow" data-code="${esc(m.id)}"><td class="key">${esc(m.name)}${MOD_KINDS[m.kind] ? `<small class="dim2">${MOD_KINDS[m.kind]}</small>` : ''}</td><td>${esc(f.purpose)}</td><td class="nowrap">${esc(f.owner)}</td><td>${esc((f.ms.length ? f.ms : f.ds).map(d => d.name).join('、'))}<small class="dim2">共 ${f.ds.length} 種</small></td><td class="nowrap">${f.sts.length} 條<small class="dim2">已驗收 ${f.ok}</small></td><td class="nowrap">${f.dec} / ${f.inf.length}${f.opn.length ? `<small class="dim2">待決定 ${f.opn.length} 題</small>` : ''}</td><td>${ho ? esc(ho) : '<span class="none">—</span>'}</td></tr>`; }).join('\n');
// 模組卡（Bounded Context Canvas 的格，除了為什麼存在、分類、負責，其餘從系統架構算）
const modDialog = m => { const f = modFacts(m), hli = (h, out) => `<li>${esc(h.p.name)}按「${esc(h.a.label)}」→ ${out ? `${esc(h.to.name)}的` : ''}${esc(h.data.name)}${out ? '' : `<span class="dim2">（${esc(h.from.name)}）</span>`}</li>`;
  const ids = new Set(f.ds.map(d => d.id)), xr = m.sys ? [] : [...new Map(f.ds.flatMap(d => [...(d.refs || []).filter(r => !r.part).map(r => r.to), ...(d.fields || []).filter(c => c && c.ref).map(c => c.ref)]).map(dataById).filter(t => t && !ids.has(t.id) && modOf(t) && modOf(t) !== m).map(t => [t.id, t])).values()];
  const st = !m.sys && isMarked(m) ? objChip(m, '', m.id) : '';
  return `<template id="dlg-${esc(m.id)}" data-head="模組：${esc(m.name)}（${esc(m.id)}）">
<h2 class="ds">${esc(m.name)}</h2>
<dl class="dmeta">${st ? `<dt>狀態</dt><dd>${st}</dd>` : ''}${f.purpose ? `<dt>為什麼存在</dt><dd>${esc(f.purpose)}</dd>` : ''}${MOD_KINDS[m.kind] ? `<dt>分類</dt><dd>${MOD_KINDS[m.kind]}</dd>` : ''}<dt>負責</dt><dd>${esc(f.owner)}</dd>${!m.sys ? `<dt>檔</dt><dd><code>${esc(archWhere(m.id))}</code></dd>` : ''}</dl>
${dSec('資料', `<ul class="dlist">${f.ds.map(d => `<li><a class="lnk" href="#/data/${esc(d.id)}">${esc(d.name)}</a><span class="dim2">${esc(DCLASS_NAME[DCLASS[d.id]] || '')}</span></li>`).join('')}</ul><p class="dim"><a class="lnk" href="#/data/rel/${esc(m.id)}">看這一塊的資料關係</a></p>`)}
${dSec('功能', f.sts.length ? `<ul class="dlist">${f.sts.map(s => `<li><a class="lnk" href="#/infer/${esc(s.id)}">${esc(featureShort(s))}</a><span class="dim2">${esc(fnStage(s))}</span></li>`).join('')}</ul>` : '')}
${dSec('交給別塊', f.outs.length ? `<ul class="dlist">${f.outs.map(h => hli(h, true)).join('')}</ul>` : '')}
${dSec('別塊交進來', f.ins.length ? `<ul class="dlist">${f.ins.map(h => hli(h, false)).join('')}</ul>` : '')}
${dSec('引用別塊的資料', xr.length ? `<ul class="dlist">${xr.map(d => `<li><a class="lnk" href="#/data/${esc(d.id)}">${esc(d.name)}</a><span class="dim2">${esc(modOf(d).name)}</span></li>`).join('')}</ul>` : '')}
${dSec('決定到哪', `<p>人決定的 ${f.dec} / ${f.inf.length} 項${f.opn.length ? `，待決定 ${f.opn.length} 題` : ''}。<a class="lnk" href="#/mod">到決策頁</a></p>`)}
<div class="dft"><code>${esc(m.id)}</code></div>
</template>`; };
const moduleView = () => `<section class="view fill" data-view="module" data-title="模組" hidden>
<div class="tabs dtabs" role="tablist"><button type="button" role="tab" class="tab on" data-mtab="list">模組</button><button type="button" role="tab" class="tab" data-mtab="rel">關係</button></div>
${listCard('<th>模組</th><th>為什麼存在</th><th>負責</th><th>資料</th><th>功能</th><th>人決定的</th><th>交接</th>', modRowsHtml(), 7).replace('<div class="card tbl">', '<div class="card tbl" data-pane="list">')}
<div class="relbox" data-pane="rel" hidden><p class="relleg">實線：一塊的按鈕改到或產生另一塊的資料，線上寫按哪顆；灰虛線框：通用的一塊（帳號、批次任務這類），它牽出去的線是系統的管線；上面一排是誰在用，下面一排是接了哪些外面的。點一塊看它的模組卡，雙擊看它的資料怎麼引用。</p>
${modMap()}</div>
</section>
${BLKS.map(modDialog).join('\n')}`;
// 關係頁：只回答「新需求會動到哪種資料」。分了模組一塊一個頁籤；整體圖在模組頁
const relPane = () => `<div class="relbox" data-pane="rel" hidden>${MODS.length ? `<div class="mchips">${MODS.map(m => `<a href="#/data/rel/${esc(m.id)}" data-mc="${esc(m.id)}">${esc(m.name)}</a>`).join('')}</div>` : ''}
${MODS.length ? MODS.map(m => relMapAll(J.data.filter(d => modOf(d) === m)).replace('<div class="relwrap">', `<div class="relwrap" data-mp="${esc(m.id)}" hidden>`)).join('\n') : relMapAll().replace('<div class="relwrap">', '<div class="relwrap" data-mp="sys" hidden>')}</div>`;
