'use strict';
// 驗收頁最上面一行：線上是哪一版（git tag：最新的版本號、online 那個 tag）。下一版有什麼、還差哪幾支 E2E、改了什麼不上網頁，問 AI（它讀 git 的紀錄和正本）
const verTitle = v => v.title && v.title !== v.name ? `<span>${esc(v.title.startsWith(v.name + ' ') ? v.title.slice(v.name.length).trim() : v.title)}</span>` : '';
const liveLine = LIVE_ONLINE ? `線上：<b>${esc(LIVE.name)}</b>${verTitle(LIVE)}，${esc(LIVE.date)} 上線` : LIVE ? `已定版本 <b>${esc(LIVE.name)}</b>${verTitle(LIVE)}，${esc(LIVE.date)} 定版本，還沒上線　線上：<b>${ONLINE ? esc(ONLINE.name) : 'v0'}</b>` : '線上：<b>v0</b>';
