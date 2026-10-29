'use strict';
// 參數 {param_…} 換成「70 元 / 才」(2026-10-29 ns-erp)：整頁一次換，每個頁籤、對話框都一致；沒宣告的留原樣 (知識庫那邊會擋)
fs.writeFileSync(out, KB.text.fillParams(htmlOut));
// 配了新號碼就寫回 json（2026-10-25 使用者：要配號）：重讀原檔，只在還沒號碼的那一項加 no（接在 id 後面），入口檔加 term_no、no_used；其他一字不動
if (Object.values(NEW_NO).some(m => m.size) || TERM_KEYS_MOVED) { const withNo = (x, n) => { const y = {}; Object.keys(x).forEach(k => { y[k] = x[k]; if (k === 'id') y.no = n; }); return y; };   // 號碼插在 id 後面，其他欄位的順序不動
  const files = [{ f: src, index: true }, ...ARCH_PARTS.map(pt => ({ f: path.join(ARCH_DIR, pt.name.replace(/^系統架構\//, '')) }))];
  files.forEach(({ f, index }) => { const text = fs.readFileSync(f, 'utf8'), o = JSON.parse(text); let ch = false;
    const put = (k, kind) => { if (Array.isArray(o[k])) o[k] = o[k].map(x => { if (x && typeof x === 'object' && x.id && x.no == null && NEW_NO[kind].has(x.id)) { ch = true; return withNo(x, NEW_NO[kind].get(x.id)); } return x; }); };
    put('features', 'features'); put('data', 'data'); put('pages', 'pages');
    if (index) { put('modules', 'modules'); if (NEW_NO.terms.size || TERM_KEYS_MOVED) { o.term_no = TERM_NO; ch = true; } o.no_used = NO_USED; ch = true; }
    if (ch) fs.writeFileSync(f, JSON.stringify(o, null, 2) + (text.endsWith('\n') ? '\n' : '')); });
  console.log(`配號：${[...Object.entries(NEW_NO).filter(([, m]) => m.size).map(([k, m]) => `${NO_KIND[k]} ${m.size} 個`), ...(TERM_KEYS_MOVED ? [`詞的號碼 ${TERM_KEYS_MOVED} 個改跟著來源（號碼不變）`] : [])].join('、')}，寫回 json`); }
