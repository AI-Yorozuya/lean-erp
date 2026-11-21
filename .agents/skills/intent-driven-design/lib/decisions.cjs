'use strict';
// 待決定（獨立一張卡；2026-10-15 使用者定，原本叫還沒回答的）：意圖功能.md 待釐清裡該進系統架構的題、手冊和程式對不上要人決定的。答了 AI 寫回系統架構，那一題就拿掉。
//   每題的 about 指到它牽涉的功能、業務邏輯或按鈕，點了打開那一條；分了模組就照模組分段、上面可以只看一塊；問誰照那一題的 ask，沒寫就是最後決定的人。表在卡片裡捲、表頭固定
const OPEN = (J.system && J.system.open) || [];
const aboutOf = id => { { const d0 = byId(J.data, id); if (d0) return { d: d0, label: d0.name, title: `資料：${d0.name}`, full: `資料：${d0.name}`, href: `#/data/${id}`, open: id }; } const st = byId(J.features, id); if (st) return { d: featureData(st), label: `功能 ${st.n}`, title: fnLabel(st), full: `功能 ${st.n}〈${fnLabel(st)}〉`, href: `#/infer/${id}` };
  const r = byId(J.principles, id); if (r) { const st2 = r.feature && byId(J.features, r.feature); return { d: dataById(r.data) || (st2 && featureData(st2)), label: r.text.length > 16 ? r.text.slice(0, 16) + '…' : r.text, title: r.text, href: `#/rule/${id}` }; }
  for (const pg of J.pages) for (const a of (pg.actions || [])) if (typeof a === 'object' && a.id === id) return { d: dataById(pg.data), open: a.feature || pg.id, label: `${pg.name}：${a.label}`, title: `${pg.name}按「${a.label}」`, href: a.feature ? `#/infer/${a.feature}` : `#/page/${pg.id}` };
  return null; };
const openMod = x => { for (const id of (x.about || [])) { const a = aboutOf(id), m = a && modOf(a.d); if (m) return m; } return null; };
const openAsk = x => x.ask || (DECIDER[0] && DECIDER[0].id) || 'pm';
// 一題一列：問題（底下小字寫答了會決定什麼）、問誰、複製問 AI。點一列開這一題的對話框，牽涉到的功能、業務邏輯在對話框裡（2026-10-15 使用者定，表上不放「關於」）
const openNo = new Map(); modGroups(OPEN, openMod).flatMap(g => g.xs).forEach((x, i) => openNo.set(x, i + 1));

// 決策紀錄（system.history[]）：人確認過的東西每改一次一筆。功能、規則的對話框列「改過什麼」；「其他」頁多一個頁籤照時間列（有紀錄才有）
const HIST = ((J.system && J.system.history) || []).map((h, i) => ({ ...h, n: i + 1 }));
const HIST_REPLACED = new Set(HIST.filter(h => h.replaces).map(h => h.replaces));
const histAbout = id => { const m = /^intent:(\d+)$/.exec(String(id)); if (m) { const it = INTENTS[+m[1] - 1]; return it ? `意圖 ${it.n}：${roleName(it.who)}｜${it.job || ''}` : `意圖 ${m[1]}（已經拿掉）`; } const a = aboutOf(id); return a ? (a.full || a.title) : `${id}（已經拿掉）`; };
const histOf = id => HIST.filter(h => (h.about || []).includes(id));
const histLine = h => `${h.was ? `原本「${esc(h.was)}」` : '新加的'}${h.now ? `${h.was ? '，改成' : '：'}「${esc(h.now)}」` : '，拿掉了'}`;
const histSec = id => { const hs = histOf(id); return hs.length ? `<section class="dsec"><h3>改過什麼</h3><ul class="dlist">${hs.map(h => `<li>${esc(h.date)}${HIST_REPLACED.has(h.id) ? '（後來又改了）' : ''}　${histLine(h)}。為什麼：${esc(h.why)}（${esc(whoName(h.who))}定的）</li>`).join('')}</ul></section>` : ''; };
