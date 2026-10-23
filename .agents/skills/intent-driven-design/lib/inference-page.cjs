'use strict';
// AI 推論的（2026-10-21 使用者：狀態只有人決定的、AI 推論的兩種，不另外分一類）：決策頁第二個頁籤列上面面板那個「AI 推論的」的每一項，數字一樣。
//   照功能收在一起（2026-10-22 使用者：同功能的收在一起），一條功能一列標題；一條功能裡影響大、AI 沒依據的在前（做那條功能前 AI 會先問），其餘字淡一點（看過說對就好，工程做法是 AI 定的）。還沒定的數值也是 AI 推論的，一起列
const AINF = (() => { const ord = new Map(ST.map((st, i) => [st, i])), all = INF.filter(r => r.ans && r.state === 'ask');
  const at = r => r.kind === '模組' ? -1 : r.st ? ord.get(r.st) : 1e9;   // 這一塊怎麼分（模組）排在那一塊最前面：先有地圖，才有功能
  return all.map((r, i) => ({ r, i })).sort((a, b) => (at(a.r) - at(b.r)) || ((askQ(a.r) ? 0 : 1) - (askQ(b.r) ? 0 : 1)) || (a.i - b.i)).map(x => x.r); })();
const ASKS = AINF.filter(askQ);
const askWhoOf = r => { if (r.num && r.obj.ask) return whoName(r.obj.ask); const m = r.st ? modOf(featureData(r.st)) : null; return whoName((m && m.owner) || (DECIDER[0] && DECIDER[0].id) || 'pm'); };   // 沒寫就問拍板的人（2026-10-22 走一遍：--ask 印產品經理、待決定印老闆）
// 意圖（2026-10-21）：功能從意圖長出來，功能頁最上面先講這套系統為誰、交出什麼、一定不能錯的、先不做的（json 的 system.purpose、musts、out）
const SYS = J.system || {};
