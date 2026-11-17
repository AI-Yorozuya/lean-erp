import contextvars
import hashlib
import json
import math
import re
import threading
from collections import Counter
from pathlib import Path

BM25_K1, BM25_B = 1.5, 0.4
KB_FILE, META_FILE = '知識.jsonl', 'meta.json'
MAX_LINKED_TERMS, MAX_LINKED_CONTRASTS = 2, 1
HOWTO_BOOST = 1.6
_ASK_CHARS = set('怎麼嗎呢什')
_HOWTO = re.compile(r'怎麼|如何|要怎|步驟|流程|操作|怎樣')
OTHER_ROLE_TOP = 1
MAX_NAMED_OTHER = 2

_CJK = re.compile(r'[一-鿿]+')
_WORD = re.compile(r'[A-Za-z0-9]{2,}')

CURRENT_QUESTION = contextvars.ContextVar('lean_assistant_current_question', default='')


def terms(text: str) -> list[str]:
    out = []
    for run in _CJK.findall(text):
        if len(run) == 1:
            out.append(run)
        else:
            out.extend(run[i:i + 2] for i in range(len(run) - 1))
    out.extend(w.lower() for w in _WORD.findall(text))
    return out


def contrast_sides(record) -> list:
    return [re.sub(r'（[^）]*）', '', s) for s in record['id'].split(':', 1)[1].split('|')]


class KnowledgeBase:
    def __init__(self, root, glossary=None, open_rules=False, howto=None):
        self._root = root if callable(root) else (lambda: Path(root))
        self._glossary = glossary or (list)
        self.open_rules = open_rules
        self._howto = howto or (lambda text: bool(_HOWTO.search(text or '')))
        self._lock = threading.Lock()
        self._stamp = None
        self.records, self.meta, self.by_role, self.version = [], {}, {}, ''

    def _file(self) -> Path:
        return Path(self._root()) / '知識庫' / KB_FILE

    def ensure(self):
        f = self._file()
        stamp = (f.stat().st_mtime_ns, f.stat().st_size) if f.exists() else ()
        if stamp == self._stamp:
            return self
        with self._lock:
            if stamp == self._stamp:
                return self
            raw = f.read_bytes() if stamp else b''
            records = [json.loads(line) for line in raw.decode('utf-8').splitlines() if line.strip()]
            for r in records:
                r['terms'] = Counter(terms(r['title'] + '\n' + r['text'] + '\n' + ' '.join(r.get('keywords') or [])))
                r['head_terms'] = set(terms(r['title']))
                r['length'] = sum(r['terms'].values()) or 1
            roles = {role for r in records for role in r['roles']}
            groups = {role: [r for r in records if role in r['roles']] for role in roles}
            groups['admin'] = [r for r in records if r['kind'] != 'cannot']
            by_role = {}
            for role, rs in groups.items():
                df = Counter()
                for r in rs:
                    df.update(r['terms'].keys())
                by_role[role] = (rs, df)
            meta_file = f.parent / META_FILE
            self.meta = json.loads(meta_file.read_text(encoding='utf-8')) if meta_file.exists() else {}
            self.version = hashlib.sha1(raw).hexdigest()[:12] if raw else ''
            self.records, self.by_role, self._stamp = records, by_role, stamp
        return self

    def size(self) -> dict:
        return {role: len(v[0]) for role, v in self.ensure().by_role.items()}

    def role_corpus(self, role: str) -> str:
        records, _ = self.ensure().by_role.get(role, ([], None))
        return '\n'.join(r['title'] + '\n' + r['text'] for r in records)

    def live_page_ids(self) -> set:
        return {p for r in self.ensure().records for p in (r.get('refs') or {}).get('pages') or []}

    def linked_terms(self, text: str) -> set:
        hits = []
        for t in self._glossary():
            names = [n for n in [t.get('text'), *(t.get('aliases') or [])] if n and len(n) >= 2]
            best = max((len(n) for n in names if n in text), default=0)
            if best:
                hits.append((best, t['text']))
        hits.sort(key=lambda h: -h[0])
        return {name for _, name in hits[:MAX_LINKED_TERMS]}

    def renamed_terms(self, text: str) -> set:
        out = set()
        for t in self._glossary():
            canon = t.get('text') or ''
            if not canon or canon in text:
                continue
            said = max((a for a in t.get('aliases') or [] if a and len(a) >= 2 and a in text), key=len, default='')
            if said and len(set(said) & set(canon)) * 2 < len(set(said)):
                out.add(canon)
        return out

    @staticmethod
    def linked_contrasts(records, text: str, wanted: set) -> list:
        hits = []
        for r in records:
            if r['kind'] == 'contrast':
                sides = contrast_sides(r)
                said = sum(1 for s in sides if s in text)
                if said == len(sides) or any(s in wanted for s in sides):
                    hits.append((-said, r))
        return [r for _, r in sorted(hits, key=lambda h: h[0])]

    def search(self, query: str, role: str, limit: int = 4, question: str = '') -> list[dict]:
        records, df = self.ensure().by_role.get(role, ([], Counter()))
        asked = question or CURRENT_QUESTION.get()
        q = Counter(terms(query))
        q.update(t for t in terms(asked) if t not in q)
        q = Counter({t: n for t, n in q.items() if not set(t) & _ASK_CHARS})
        q.update(t for name in self.renamed_terms(query + ' ' + (asked or '')) for t in terms(name) if t not in q)
        if not q or not records:
            return []
        howto = bool(self._howto(asked or query))
        n = len(records)
        avg_len = sum(r['length'] for r in records) / n
        scored = []
        for r in records:
            score = 0.0
            norm = BM25_K1 * (1 - BM25_B + BM25_B * r['length'] / avg_len)
            for t in q:
                tf = r['terms'].get(t)
                if tf:
                    idf = math.log(1 + (n - df[t] + 0.5) / (df[t] + 0.5))
                    score += idf * tf * (BM25_K1 + 1) / (tf + norm)
            if score:
                score *= 1 + 0.5 * sum(1 for t in q if t in r['head_terms'])
                if howto and r['kind'] == 'howto':
                    score *= HOWTO_BOOST
                scored.append((score, r))
        scored.sort(key=lambda x: -x[0])
        text = query + ' ' + asked
        wanted = self.linked_terms(text)
        linked = [r for r in records if r['kind'] == 'term' and r['title'] in wanted][:MAX_LINKED_TERMS]
        linked += self.linked_contrasts(records, text, wanted)[:MAX_LINKED_CONTRASTS]
        taken = {r['id'] for r in linked}
        picked = linked + [r for _, r in scored if r['id'] not in taken]
        if role != 'admin':
            mine = {r['id'] for r in records} | {r['id'] for r in picked}
            named = [r for r in self.by_role.get('admin', ([], None))[0]
                     if r['id'] not in mine and len(r['title']) >= 3 and r['title'] in text]
            picked = sorted(named, key=lambda r: -len(r['title']))[:MAX_NAMED_OTHER] + picked
        if role != 'admin' and self.open_rules:
            base = lambda i: i.split('#')[0]
            mine = {base(r['id']) for r in records} | {base(r['id']) for r in picked}
            best = [h for h in self.search(query, 'admin', limit=OTHER_ROLE_TOP + MAX_LINKED_TERMS, question=asked)
                    if not h['id'].startswith(('term:', 'contrast:'))][:OTHER_ROLE_TOP]
            every = {r['id']: r for r in self.by_role.get('admin', ([], None))[0]}
            other = [every[h['id']] for h in best if base(h['id']) not in mine and h['id'] in every
                     and every[h['id']]['kind'] in ('rule', 'param')]
            if other:
                at = len(linked) + 1
                picked = picked[:at] + other + picked[at:]
        return [{'source': r['title'], 'id': r['id'], 'text': r['text'],
                 **({'confirmed': False} if r.get('confirmed') is False else {})} for r in picked[:limit]]
