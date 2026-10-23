'use strict';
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
    return `<div class="info" data-info="${m.id}" hidden><h4>${esc(m.name)}<code>${esc(m.id)}</code></h4>${m.purpose ? `<p class="note">${esc(m.purpose)}</p>` : ''}<p class="note">${MOD_KINDS[m.kind] ? `${MOD_KINDS[m.kind]}的一塊｜` : ''}負責：${esc(ownerSay(m))}</p><p class="note"><a data-mod="${m.id}">看這一塊的資料關係</a></p><h5>資料</h5><ul>${own(m).map(d => `<li><a href="#/data/${esc(d.id)}">${esc(d.name)}</a></li>`).join('')}</ul>${outs.length ? `<h5>交給別塊（${outs.length}）</h5><ul>${outs.map(h => hli(h, 'out')).join('')}</ul>` : ''}${ins.length ? `<h5>別塊交進來（${ins.length}）</h5><ul>${ins.map(h => hli(h, 'in')).join('')}</ul>` : ''}${xr.length ? `<h5>引用別塊的資料</h5><ul>${xr.map(d => `<li>${esc(d.name)}（${esc(modOf(d).name)}）</li>`).join('')}</ul>` : ''}</div>`; }).join('');
  return `<div class="relwrap" data-mp="all">${svg}
<div class="zoom"><button type="button" data-z="in" title="放大">＋</button><button type="button" data-z="out" title="縮小">－</button><button type="button" data-z="fit" title="符合畫面">⤢</button></div>
<div class="relpanel" hidden>${info}</div></div>`;
}
// 關係頁：分了模組，先看模組圖（一塊一個框、線是交接），點進一塊再看它的資料；沒分模組照舊一張圖
// 關係頁兩層：先看整體圖（角色、模組或這套系統、外部系統），點進一塊再看它的資料；沒分模組的第二層就是整套的「資料關係」
const relPane = () => `<div class="relbox" data-pane="rel" hidden><div class="mchips"><a href="#/data/rel" data-mc="all">整體</a>${MODS.length ? MODS.map(m => `<a href="#/data/rel/${esc(m.id)}" data-mc="${esc(m.id)}">${esc(m.name)}</a>`).join('') : '<a href="#/data/rel/sys" data-mc="sys">資料關係</a>'}</div>
${modMap()}
${MODS.length ? MODS.map(m => relMapAll(J.data.filter(d => modOf(d) === m)).replace('<div class="relwrap">', `<div class="relwrap" data-mp="${esc(m.id)}" hidden>`)).join('\n') : relMapAll().replace('<div class="relwrap">', '<div class="relwrap" data-mp="sys" hidden>')}</div>`;
