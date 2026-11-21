'use strict';
// --method：方法頁單獨出成一頁〈意圖驅動設計〉，放到任何地方給人讀。內容跟側欄「方法」同一份（一份文字，兩個出口）；拿掉連回這份系統架構的連結
if (OPT.method) { const mo = POS[1] || path.join(path.dirname(src), '意圖驅動設計.html');
  const body = helpView.replace(/^<section[^>]*>/, '').replace(/<\/section>\s*$/, '').replace(/<a class="ovlk"[^>]*>([\s\S]*?)<\/a>/g, '$1');
  fs.writeFileSync(mo, `<!doctype html>
<html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>意圖驅動設計 v2.4</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Noto+Sans+TC:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">
<style>${CSS}.doc main{max-width:1240px;margin:0 auto;width:100%}.doc .ptitle p{margin:6px 0 0;font-size:14px;color:var(--muted-foreground)}</style></head>
<body class="doc">
<!-- 由 build.cjs --method 產生；正本是產生器裡的方法頁，不手改這個檔 -->
<div class="shell"><div class="right"><main>
<div class="ptitle"><h1>意圖驅動設計</h1><p>v2.4・2026-11-21。帶 AI 做出第一版商業系統，上線，再每一天讓它更穩、更好用。照著做的參考：每個用這套方法的專案，系統架構網頁側欄最後一項「方法」就是這一頁。</p></div>
${body}
</main></div></div>
</body></html>
`); console.log(`出 ${mo}`); process.exit(0); }
