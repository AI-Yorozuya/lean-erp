'use strict';
const ICON = {
  blocks: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="8.5" y="14" width="7" height="7" rx="1"/><path d="M6.5 10v2h11v-2M12 12v2"/></svg>',
  tag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.5"/></svg>',
  help: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
  todo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3 8-8"/><path d="M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9"/></svg>',
  overview: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>',
  data: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 1.7 4 3 9 3s9-1.3 9-3V5"/><path d="M3 12c0 1.7 4 3 9 3s9-1.3 9-3"/></svg>',
  page: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/></svg>',
  flow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="6" height="6" rx="1"/><rect x="15" y="14" width="6" height="6" rx="1"/><path d="M9 7h4a2 2 0 0 1 2 2v5"/></svg>',
  perm: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="4"/><path d="M2 21v-1a6 6 0 0 1 12 0v1"/><rect x="15" y="12" width="7" height="6" rx="1"/><path d="M16.5 12v-2a2 2 0 0 1 4 0v2"/></svg>',
  rel: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="6" height="6" rx="1"/><rect x="15" y="15" width="6" height="6" rx="1"/><rect x="15" y="3" width="6" height="6" rx="1"/><path d="M9 6h6M18 9v6"/></svg>',
  rule: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z"/><path d="M9 12l2 2 4-4"/></svg>',
  proto: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="14" rx="2"/><path d="M8 21h8M12 18v3"/></svg>',
  progress: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h16M7 16v-4M12 16V7M17 16v-6"/></svg>',
  releases: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h8"/></svg>'
};
// 選單照 lean-admin 的側欄（AppShell.vue），一層、都不掛數字。照系統架構 v3 第八節分五組（2026-11-16 使用者）：
//   總覽（整套一張圖，人問「現在做到哪？」打開這一頁）｜意圖、功能（人最先確認的：意圖是人講的，功能是 AI 推、人逐條確認的）
//   ｜資料、畫面（叫得出名字、指給 AI 改的東西）｜流程、計算、權限（規則，做每條功能時才碰）｜其他、驗收。模組不單獨一頁：在總覽是大框，在其他每一頁是上面的下拉
const NAV = [[['overview', '總覽', 'blocks']], [['intent', '意圖', 'target'], ['infer', '功能', 'list']], [['data', '資料', 'data'], ['page', '畫面', 'page']], [['flow', '流程', 'flow'], ['calc', '計算', 'calc'], ['perm', '權限', 'perm']], [['sys', '其他', 'overview'], ['hist', '決策紀錄', 'history'], ['ver', '驗收', 'tag']]];
ICON.history = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/><path d="M12 7v5l3 2"/></svg>';
ICON.target = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></svg>';
ICON.calc = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 6h8M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15h.01M8 19h.01M12 19h4"/></svg>';
ICON.list = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>';

// 瀏覽器端的程式原樣放在 client.js，整份嵌進網頁
const CLIENT_JS = fs.readFileSync(path.join(GEN_DIR, 'web', 'client.js'), 'utf8');
// 分頁上的小圖（2026-10-25 使用者）：有 logo 用 logo，沒有就是側欄那個「架」字方塊
const FAVICON = LOGO || 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#17191f"/><text x="16" y="22" text-anchor="middle" font-size="18" font-weight="700" fill="#fff" font-family="Noto Sans TC,PingFang TC,Microsoft JhengHei,sans-serif">架</text></svg>');
const html = `<!doctype html>
<html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(J.system.name)}｜系統架構</title>
<link rel="icon" href="${FAVICON}">
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Noto+Sans+TC:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">
<style>${CSS}</style></head>
<body>
<!-- 由 build.cjs 從 系統架構.json 產生；正本是 json，不手改這個檔 -->
<div class="shell">
<aside>
  <a class="brand" href="#/overview">${LOGO ? `<i class="logo${LOGO_BOX ? ' fit' : ''}"><img src="${LOGO}" alt=""${logoImgStyle()}></i>` : '<i>架</i>'}<b>${esc(J.system.name)}${/[A-Za-z0-9]$/.test(J.system.name) ? ' ' : ''}架構</b></a>
  <nav>
${NAV.map(g => g.map(([id, name, icon]) => `    <a class="navtop" href="#/${id}" data-nav="${id}">${ICON[icon]}<span>${name}</span></a>`).join('\n')).join('\n    <hr class="navsep">\n')}
  </nav>
</aside>
<div class="right">
  <header><button type="button" class="coll" id="coll" aria-label="收合側邊欄" title="收合側邊欄"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 17l-5-5 5-5M18 17l-5-5 5-5"/></svg></button>
  <div class="hr"></div></header>
  <main>
<div class="ptitle"><h1 id="ptitle"></h1></div>
${overviewView()}
${intentView}
${inferView}
${dataView}
${pageView}
${flowView}
${calcView}
${permView}
${sysView}
${histView}
${acceptView}
${J.data.map(dataDialog).join('\n')}
${openDlgs()}
${archDialogs}

  </main>
</div>
</div>
<div class="toast" id="toast" role="status" hidden></div>
<script>${CLIENT_JS}</script>
</body></html>
`;
// 網頁上不標每一項是 AI 推論的還是人決定的（系統架構 v3：人在驗收頁看定版前要回答的題，不一條一條確認）：狀態那一欄、對話框的「狀態」、散在清單裡的標記一起拿掉
const stripMarks = h => h.replace(/<col class="c-st"[^>]*>/g, '').replace(/<th class="c-stc">[\s\S]*?<\/th>/g, '').replace(/<td class="(?:nowrap )?c-stc">[\s\S]*?<\/td>/g, '')
  .replace(/<dt>狀態<\/dt><dd>(?:<a [^>]*>)?<span class="qst st-(?:ask|ok)">[^<]*<\/span>(?:<\/a>)?<\/dd>/g, '').replace(/<span class="qst st-(?:ask|ok)">(?:AI 推論的|人決定的)<\/span>/g, '');
const htmlOut = stripMarks(html).replace(/<td rowspan="(\d+)"([^>]*)>([\s\S]*?)<\/td>/g, (m0, n, attrs, inner) => +n > 1 ? `<td rowspan="${n}"${attrs}><div class="stk">${inner}</div></td>` : m0);
