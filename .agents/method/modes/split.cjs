'use strict';
// --split（2026-10-23）：分了模組，把 系統架構.json 照模組拆成 系統架構/<模組 id>.json；共用的和不屬於任何一塊的留在 系統架構.json。
//   學 Redocly 的 split：一項住哪個檔照規則（archHome），不讓人挑；先寫到暫存，合回去跟原本一字不差（比內容，不比排版）才換上去。
//   已經拆過就不再拆；放錯檔之後由檢查擋（checks.cjs），照訊息搬
if (OPT.split) {
  if (!ARCH_DIR) { console.error('--split 要給專案資料夾（例 intents/）或 系統架構.json'); process.exit(2); }
  if (ARCH_PARTS.length) { console.error(`已經拆過了：系統架構/ 裡有 ${ARCH_PARTS.length} 個檔。放錯檔的，照產生器的訊息搬`); process.exit(1); }
  const idx = parseArch(fs.readFileSync(src, 'utf8'), path.basename(src)), mids = (idx.modules || []).map(m => m && m.id).filter(Boolean);
  if (!mids.length) { console.error('沒有 modules：先寫出模組（模組照意圖長：員工管理是 lean-stack 帶的，其他每件意圖一枝；職位/系統分析師.md「模組：從意圖長出來」）再拆'); process.exit(1); }
  const home = archHome(idx), out = Object.fromEntries(mids.map(m => [m, {}])), rest = { ...idx }, stay = [];
  ARCH_KEYS.forEach(k => { if (!Array.isArray(idx[k])) return; const keep = [];
    idx[k].forEach(x => { const h = home(k, x); if (h && out[h]) (out[h][k] = out[h][k] || []).push(x); else { keep.push(x); if (h) stay.push(`${k} ${(x && x.id) || '?'}（module 寫 ${h}，沒有這一塊）`); } });
    if (keep.length || !idx[k].length) rest[k] = keep; else delete rest[k]; });
  const parts = mids.filter(m => Object.keys(out[m]).length).map(m => ({ mod: m, name: `系統架構/${m}.json`, json: out[m] }));
  const canon = x => JSON.stringify(x, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().reduce((o, kk) => { o[kk] = v[kk]; return o; }, {}) : v);
  if (canon(assembleArch(rest, parts).R) !== canon(assembleArch(idx, []).R)) { console.error('拆了再合跟原本不一樣，沒有寫檔：這是產生器的錯'); process.exit(1); }
  const tmpDir = ARCH_DIR + '.new', tmpIdx = src + '.new'; fs.rmSync(tmpDir, { recursive: true, force: true }); fs.mkdirSync(tmpDir);
  parts.forEach(pt => fs.writeFileSync(path.join(tmpDir, `${pt.mod}.json`), JSON.stringify(pt.json, null, 2) + '\n'));
  fs.writeFileSync(tmpIdx, JSON.stringify(rest, null, 2) + '\n');
  fs.renameSync(tmpDir, ARCH_DIR); fs.renameSync(tmpIdx, src);
  const rel = f => path.relative(process.cwd(), f) || f;
  console.log(`拆好了：${rel(src)} 留整套共用的，${parts.length} 個模組檔在 ${rel(ARCH_DIR)}/`);
  parts.forEach(pt => console.log(`  ${pt.mod}.json：${ARCH_KEYS.filter(k => pt.json[k]).map(k => `${k} ${pt.json[k].length}`).join('、')}`));
  const left = ARCH_KEYS.filter(k => Array.isArray(rest[k]) && rest[k].length); if (left.length) console.log(`  留在 系統架構.json 的（不屬於任何一塊）：${left.map(k => `${k} ${rest[k].length}`).join('、')}`);
  if (stay.length) console.log(`  這幾項的模組對不到，先留在 系統架構.json，改好 module 再搬：${stay.join('、')}`);
  console.log('接著重出網頁（node build.cjs intents/），json 的幾個檔、html、AGENTS.md 一起 commit');
  process.exit(0); }
