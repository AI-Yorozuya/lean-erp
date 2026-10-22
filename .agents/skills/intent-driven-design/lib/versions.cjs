'use strict';
// 上線的版本：tag 叫 v 加數字；第一行是版本名，「功能：」那一行是這一版上線的功能，用 --force 上線的有「跳過關卡：」
const TAGS = (() => { const t = git(['for-each-ref', '--format=%(refname:short)%09%(creatordate:short)%09%(contents)%00', 'refs/tags']); if (!t) return [];
  return t.split('\0').map(x => x.replace(/^\n+/, '')).filter(Boolean).map(x => { const [name, date, ...rest] = x.split('\t'), lines = rest.join('\t').split('\n'), line = re => (lines.find(l => re.test(l)) || '').replace(re, '').trim();
    return { name, date, title: (lines[0] || '').trim(), features: line(/^功能[:：]\s*/).split(/\s+/).filter(Boolean), force: line(/^跳過關卡[:：]\s*/) }; })
    .filter(x => /^v\d+$/.test(x.name)).sort((a, b) => +a.name.slice(1) - +b.name.slice(1)); })();
const LIVE = TAGS[TAGS.length - 1] || null;
// 線上是哪一版另外標（2026-10-21 使用者定：定版本和上線分開，沒有伺服器也能定版本）：./ops deploy 成功把 online 這個 tag 標到那一版；LIVE 是最新定的版本，不一定上線了
const ONLINE = (() => { const c = (git(['rev-parse', '-q', '--verify', 'refs/tags/online^{commit}']) || '').trim(); if (!c) return null; const names = (git(['tag', '--points-at', c, '-l', 'v[0-9]*']) || '').split(/\s+/).filter(Boolean).sort((a, b) => +a.slice(1) - +b.slice(1)); return names.length ? TAGS.find(x => x.name === names[names.length - 1]) || null : null; })();
const LIVE_ONLINE = !!(LIVE && ONLINE && ONLINE.name === LIVE.name);
const BASEP = LIVE ? partsOf(snapAt(LIVE.name) || { json: {}, files: {} }) : null;
const REC = (() => { if (!fs.existsSync(REC_FILE)) return {}; try { return JSON.parse(fs.readFileSync(REC_FILE, 'utf8')); } catch (e) { console.error(`驗收紀錄.json 讀不了：${e.message}`); process.exit(1); } })();
