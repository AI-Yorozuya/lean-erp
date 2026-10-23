'use strict';
// ── 功能（feature）：人的主要抽象層。一句話：誰、做什麼、為了什麼。AI 把它落成資料、頁面、規則 ──
const roleName = id => id === 'system' ? '系統' : ((byId(J.roles, id) || {}).name || id);
// 誰定的、去問誰：角色 id，或 pm＝產品經理（不是系統的使用者，不在 roles 裡）
const whoName = w => w === 'pm' ? '產品經理' : roleName(w);
// 拍板的人（roles 標 decides）：權限、數值、業務邏輯最後由他定
const DECIDER = J.roles.filter(r => r.decides);
const featureText = st => roleName(st.role) + st.text;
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
// 功能沒有自己的狀態：它旁邊只寫 AI 要問你幾件（底下的項目各自有狀態）
// 要問你的＝AI 推論的業務邏輯裡，沒有你的話可依據的（unsure）；工程決定、數值另外算
const askQ = r => r.ans && r.state === 'ask' && r.unsure && !r.eng && !r.num && !r.defer;   // 人說過先不決定的不再問，不算要問人、不亮紅字（2026-10-22 稽核）
const featureOf = x => x && x.feature ? byId(J.features, x.feature) : null;
// 顯示的順序：先照模組、資料照輕重；同一種資料裡完全照 json 的順序（就是人確認功能清單的順序，投影片、對話都用同一組編號），不照角色、也不分建立和動作（2026-10-21 使用者定：網頁照投影片；系統自己做的功能沒有按鈕，分建立和動作會把它排錯）；編號照這個順序，給人指著講用
// 功能屬於哪種資料：自己寫了 data 就照寫的；沒寫就看它用到的第一個列表頁或詳細頁管哪種資料
// 功能屬於哪種資料（跟檢查同一個規則）；歸不到的檢查已經擋下，這裡只為了只讀的指令照樣印得出來才退到第一種資料
const featureData = st => dataById(st.data) || (() => { const ps = featurePages(st), p = ps.find(x => x.kind !== 'widget') || ps[0]; return (p && dataById(p.data)) || J.data[0]; })();
// 功能的順序（也是編號）：照系統總覽，資料照輕重排；同一種資料裡照 json 寫的順序。isActFeature 只拿來分種類（建立 vs 動作），不排序
// 有建立鈕的（turns 沒有 from）就是建立那條，它順便轉的狀態不算
const ST = J.features.map((st, i) => ({ st, i })).sort((a, b) => (DATA_ORDER.indexOf(featureData(a.st)) - DATA_ORDER.indexOf(featureData(b.st))) || (a.i - b.i)).map(x => x.st);
ST.forEach((st, i) => { st.n = i + 1; });
// 動作：功能落在頁上的按鈕（會改已存資料的：儲存、刪除、成交、匯出…）。按鈕沒寫 feature 的，算在用到那一頁的每條功能（跟 scopeOf 同一個規則）
// 其中帶 turns 或 makes 的，是資料生命週期上的一步，也是一項推論（種類「動作」）（2026-10-23 使用者定：功能展開成資料、頁面、動作、權限）
const ownActs = st => featurePages(st).flatMap(p => (p.actions || []).filter(a => typeof a === 'object' && (!a.feature || a.feature === st.id)).map(a => ({ p, a })));
// 每條功能是頁上的一顆按鈕；系統自己做的、看報表的（「查看」）沒有按鈕
const needsAct = st => !isSysFeature(st) && st.name !== '查看';
const NO_ACT = ST.filter(st => needsAct(st) && !ownActs(st).length);
if (NO_ACT.length) LATE_NOTES.push(`提醒：${NO_ACT.length} 條功能還沒有動作（每條功能是頁上的一顆按鈕：在它的頁寫 actions、標 feature；只是看的，功能名寫「查看」）：${NO_ACT.map(st => `功能 ${st.n}〈${st.name ? `${featureData(st).name}：${st.name}` : featureText(st)}〉`).join('、')}`);
// 對話框沒有自己的看得到：誰能打開，看打開它的頁和按鈕。對話框寫的 roles 只當裡面按鈕預設誰能按；比打開它的頁多出來的角色打不開，用不到
J.pages.filter(w => w.kind === 'widget' && (w.roles || []).length).forEach(w => { const hosts = (w.used_by || []).map(pageById).filter(Boolean); if (!hosts.length) return;
  const can = new Set(hosts.flatMap(h => h.roles || dataRoles(dataById(h.data)))), extra = w.roles.filter(r => !can.has(r));
  if (extra.length) LATE_NOTES.push(`提醒：對話框〈${w.name}〉的 roles 多了${extra.map(roleName).join('、')}：打開它的${hosts.map(h => `〈${h.name}〉`).join('、')}他們看不到，打不開；拿掉，或改那一頁的 roles`); });
const stOf = q => { q = String(q).trim(); return byId(J.features, q) || ST.find(st => String(st.n) === q.replace(/^功能\s*/, '')) || null; };
