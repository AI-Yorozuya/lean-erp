'use strict';
// 側欄的 logo：code.logo（相對專案根的圖檔），沒寫就是「架」字方塊。圖檔直接嵌進網頁，網頁單獨傳出去也看得到
const LOGO = (() => { const f = J.code && J.code.logo && ROOT ? path.join(ROOT, J.code.logo) : null; if (!f || !fs.existsSync(f)) return null;
  const ext = path.extname(f).slice(1).toLowerCase(), mime = ext === 'svg' ? 'image/svg+xml' : ext === 'jpg' ? 'image/jpeg' : 'image/' + ext;
  return `data:${mime};base64,${fs.readFileSync(f).toString('base64')}`; })();
// logo 圖四周常有透明邊（ns 的 logo 94×104，圖案只佔中間一半）：PNG 量出看得到的範圍，用 CSS 裁掉，圖案剛好填滿 28px、對齊下面選單的 icon（2026-10-15）
const LOGO_BOX = (() => { try { const f = J.code && J.code.logo && ROOT ? path.join(ROOT, J.code.logo) : null; if (!f || !/\.png$/i.test(f) || !fs.existsSync(f)) return null;
  const b = fs.readFileSync(f), zlib = require('zlib'); let o = 8, ihdr, trns = null; const idat = [];
  while (o < b.length) { const n = b.readUInt32BE(o), t = b.toString('ascii', o + 4, o + 8), d = b.slice(o + 8, o + 8 + n); if (t === 'IHDR') ihdr = d; else if (t === 'IDAT') idat.push(d); else if (t === 'tRNS') trns = d; o += 12 + n; }
  const W = ihdr.readUInt32BE(0), H = ihdr.readUInt32BE(4), bd = ihdr[8], ct = ihdr[9]; if (bd !== 8 || ihdr[12]) return null;
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ct]; if (!ch) return null;
  const raw = zlib.inflateSync(Buffer.concat(idat)), stride = W * ch, px = Buffer.alloc(H * stride);
  for (let y = 0; y < H; y++) { const ft = raw[y * (stride + 1)], src = raw.slice(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) { const a = x >= ch ? px[y * stride + x - ch] : 0, up = y ? px[(y - 1) * stride + x] : 0, ul = y && x >= ch ? px[(y - 1) * stride + x - ch] : 0;
      const pr = ft === 4 ? (() => { const p0 = a + up - ul, pa = Math.abs(p0 - a), pb = Math.abs(p0 - up), pc = Math.abs(p0 - ul); return pa <= pb && pa <= pc ? a : pb <= pc ? up : ul; })() : [0, a, up, (a + up) >> 1][ft] || 0;
      px[y * stride + x] = (src[x] + pr) & 255; } }
  const alpha = (x, y) => { const i = y * stride + x * ch; return ct === 6 ? px[i + 3] : ct === 4 ? px[i + 1] : ct === 3 ? (trns && px[i] < trns.length ? trns[px[i]] : 255) : 255; };
  let x0 = W, y0 = H, x1 = -1, y1 = -1; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (alpha(x, y) > 16) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null; return { W, H, x0, y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }; } catch (e) { return null; } })();
// 圖案縮到 28px 見方，置中在框裡；不裁（圖案以外本來就透明，裁了反而切到邊）
const logoImgStyle = () => { if (!LOGO_BOX) return ''; const S = 28, k = S / Math.max(LOGO_BOX.w, LOGO_BOX.h), dx = (S - LOGO_BOX.w * k) / 2 - LOGO_BOX.x0 * k, dy = (S - LOGO_BOX.h * k) / 2 - LOGO_BOX.y0 * k;
  return ` style="width:${(LOGO_BOX.W * k).toFixed(2)}px;height:${(LOGO_BOX.H * k).toFixed(2)}px;max-width:none;object-fit:fill;position:absolute;left:${dx.toFixed(2)}px;top:${dy.toFixed(2)}px"`; };
