'use strict';
// 決策紀錄（system.history[]）：人確認過的東西每加一次、每改一次一筆。一個決定一筆，about 列它動到的每一項；功能、規則、資料、流程的對話框各列動到自己的那幾筆「改過什麼」；「決策紀錄」那一頁照時間列，「動到什麼」每一項前面寫種類（意圖、功能、規則、資料、畫面、按鈕），搜尋框打種類就只看那一種
const HIST = ((J.system && J.system.history) || []).map((h, i) => ({ ...h, n: i + 1 }));
const HIST_REPLACED = new Set(HIST.filter(h => h.replaces).map(h => h.replaces));
const histAbout = id => { const m = /^intent:(\d+)$/.exec(String(id)); if (m) { const it = INTENTS[+m[1] - 1]; return it ? `意圖 ${it.n}：${roleName(it.who)}｜${it.job || ''}` : `意圖 ${m[1]}（已經拿掉）`; } const pg = byId(J.pages, id); if (pg) return `畫面：${pg.name}`;
  const ru = byId(J.principles, id); if (ru) return `規則：${ru.text}`;
  for (const p of J.pages) for (const b of (p.actions || [])) if (typeof b === 'object' && b.id === id) return `按鈕：${p.name}的「${b.label}」`;
  const d0 = byId(J.data, id); if (d0) return `資料：${d0.name}`; const st = byId(J.features, id); return st ? `功能 ${st.n}〈${fnLabel(st)}〉` : `${id}（已經拿掉）`; };
const histOf = id => HIST.filter(h => (h.about || []).includes(id));
const histLine = h => `${h.was ? `原本「${esc(h.was)}」` : '新加的'}${h.now ? `${h.was ? '，改成' : '：'}「${esc(h.now)}」` : '，拿掉了'}`;
const histSec = id => { const hs = histOf(id); return hs.length ? `<section class="dsec"><h3>改過什麼</h3><ul class="dlist">${hs.map(h => `<li>${esc(h.date)}${HIST_REPLACED.has(h.id) ? '（後來又改了）' : ''}　${histLine(h)}。為什麼：${esc(h.why)}（${esc(whoName(h.who))}定的）</li>`).join('')}</ul></section>` : ''; };
