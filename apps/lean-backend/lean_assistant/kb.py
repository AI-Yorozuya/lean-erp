"""
查知識庫:讀產生器出的 intents/知識庫/知識.jsonl (一筆一件事),照角色過濾,回跟問題最像的幾筆和出處 id。

為什麼是搜尋不是整份給模型:一個角色看得到的知識幾十萬字,地端模型一次只讀得下 3 萬多 token。

- 誰看得到、做好了沒、內文乾不乾淨,產生器都算好了:這裡只照每筆的 `roles` 過濾;admin 看全部 (「看不到」那種不給)。
  使用者 → 角色 (role_for) 是專案的事
- 分數:title + text + keywords 中文兩字一組 (bigram) 的 BM25;keywords 只拿來找,不給模型看
- 問句講到詞彙表的詞 (或別名),那個詞的說明一定帶上,連同提到它的對照 —— 詞對上是比字頻更準的訊號
  (「業績 vs 出貨金額」「議價損失 vs 短收」的對照只靠字頻撈不到,模型會自己湊)
- 檔案改了不用重啟:每次查都比對修改時間,有變才重建
"""
import contextvars
import hashlib
import json
import math
import re
import threading
from collections import Counter
from pathlib import Path

# BM25 參數:一筆一件事的知識庫用評測題掃過,b 0.4~0.6 都差不多,0.4 各類最平均
BM25_K1, BM25_B = 1.5, 0.4
KB_FILE, META_FILE = '知識.jsonl', 'meta.json'
MAX_LINKED_TERMS, MAX_LINKED_CONTRASTS = 2, 1

_CJK = re.compile(r'[一-鿿]+')
_WORD = re.compile(r'[A-Za-z0-9]{2,}')

# 這一句使用者原本怎麼問 (對話迴圈叫工具時設定):詞彙對照除了模型改寫的查詢,也看原句
CURRENT_QUESTION = contextvars.ContextVar('lean_assistant_current_question', default='')


def terms(text: str) -> list[str]:
    """中文切成兩字一組,英數取整個詞 (小寫)。"""
    out = []
    for run in _CJK.findall(text):
        if len(run) == 1:
            out.append(run)
        else:
            out.extend(run[i:i + 2] for i in range(len(run) - 1))
    out.extend(w.lower() for w in _WORD.findall(text))
    return out


def contrast_sides(record) -> list:
    """contrast:才數（實際面積）|計價才數 → ['才數', '計價才數'] (括號是補充說明,問句不會這樣講)。"""
    return [re.sub(r'（[^）]*）', '', s) for s in record['id'].split(':', 1)[1].split('|')]


class KnowledgeBase:
    """每個角色一份索引;知識.jsonl 改了才重建。"""

    def __init__(self, root, glossary=None):
        """root:intents/ 資料夾 (或回傳它的函式);glossary:回傳系統架構 terms 的函式 (Spec.terms),詞彙對照用。"""
        self._root = root if callable(root) else (lambda: Path(root))
        self._glossary = glossary or (lambda: [])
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
            groups['admin'] = [r for r in records if r['kind'] != 'cannot']   # 管理員什麼都看得到,「看不到」那種不給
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
        """這個角色看得到的知識全文:防編造檢查拿來確認頁名真的存在 ——
        知識庫只寫這個角色看得到、已經做好的東西,比這一輪剛好撈到的幾筆準。"""
        records, _ = self.ensure().by_role.get(role, ([], None))
        return '\n'.join(r['title'] + '\n' + r['text'] for r in records)

    def live_page_ids(self) -> set:
        """知識庫裡有人引用的頁 (還沒做的功能的頁不會被引用):防編造比對頁名用。"""
        return {p for r in self.ensure().records for p in (r.get('refs') or {}).get('pages') or []}

    def linked_terms(self, text: str) -> set:
        """問句裡出現的詞彙 (照系統架構 terms 的名稱和別名,長的優先) → 詞彙名稱。"""
        hits = []
        for t in self._glossary():
            names = [n for n in [t.get('text'), *(t.get('aliases') or [])] if n and len(n) >= 2]
            best = max((len(n) for n in names if n in text), default=0)
            if best:
                hits.append((best, t['text']))
        hits.sort(key=lambda h: -h[0])
        return {name for _, name in hits[:MAX_LINKED_TERMS]}

    @staticmethod
    def linked_contrasts(records, text: str, wanted: set) -> list:
        """問句兩邊都講到 (業績 vs 出貨金額),或講到其中一邊的詞彙 (議價損失) 的對照;兩邊都講到的排前面。"""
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
        # 使用者原句的字也算:模型常把問句縮成幾個關鍵字,丟掉的正好是規則名稱 (「品項三種狀態」「何時能完成審核」,
        # ns-erp 抽題評測 2026-10-29:兩題撈不到那條規則,模型自己補)
        q = Counter(terms(query))
        q.update(t for t in terms(asked) if t not in q)
        if not q or not records:
            return []
        # BM25:依長度正規化 —— TF-IDF 讓長的光靠字多就贏過剛好在講這件事的短條目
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
                score *= 1 + 0.5 * sum(1 for t in q if t in r['head_terms'])   # 標題命中:問的就是這一筆
                scored.append((score, r))
        scored.sort(key=lambda x: -x[0])
        text = query + ' ' + asked
        wanted = self.linked_terms(text)
        linked = [r for r in records if r['kind'] == 'term' and r['title'] in wanted][:MAX_LINKED_TERMS]
        linked += self.linked_contrasts(records, text, wanted)[:MAX_LINKED_CONTRASTS]
        taken = {r['id'] for r in linked}
        picked = linked + [r for _, r in scored if r['id'] not in taken]
        return [{'source': r['title'], 'id': r['id'], 'text': r['text'],
                 **({'confirmed': False} if r.get('confirmed') is False else {})} for r in picked[:limit]]
