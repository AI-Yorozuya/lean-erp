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
HOWTO_BOOST = 1.6
_ASK_CHARS = set('怎麼嗎呢什')
_HOWTO = re.compile(r'怎麼|如何|要怎|步驟|流程|操作|怎樣')
OTHER_ROLE_TOP = 1   # 不在這個角色範圍的,全部條目裡排第一才補
MAX_NAMED_OTHER = 2   # 問句講到名稱、但不在這個角色範圍的,最多補幾條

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

    def __init__(self, root, glossary=None, open_rules=False, howto=None):
        """root:intents/ 資料夾 (或回傳它的函式);glossary:回傳系統架構 terms 的函式 (Spec.terms),詞彙對照用;
        open_rules:規定、參數大家都看得到 (角色只管排序),不在這個角色範圍、但全部條目裡排第一的也給 —— 專案自己決定要不要開;
        howto:(問句) → 是不是在問怎麼做 (操作條目加權);專案有自己的問法詞表就傳進來,同一件事不在這裡另判一份
        (ns-erp 第三次評估);沒給用這裡的預設。"""
        self._root = root if callable(root) else (lambda: Path(root))
        self._glossary = glossary or (lambda: [])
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

    def renamed_terms(self, text: str) -> set:
        """問句用了換說法的別名、沒講正名 → 正名。只算用字大半不同的別名 (「型錄沒有的顏色」→ 其他色);
        簡稱 (補卡 → 補打卡單、本色 → 鋁本色) 字本來就在,再加正名只會多撈 (ns-erp 檢索回歸 2026-11-01:補打卡六題掉出前四)。"""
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
        # 問法的字 (怎麼、什麼、嗎) 不是在講哪件事:「要怎麼請」不該對到標題叫「急件怎麼標」的那筆 (ns-erp 矩陣評測 2026-10-31)
        q = Counter({t: n for t, n in q.items() if not set(t) & _ASK_CHARS})
        # 問句講的是詞彙的別名 (「型錄沒有的顏色」= 其他色):正名也拿去找,講正名的規則才撈得到
        # (ns-erp Claude 手寫真句第三批 R17:只撈到詞條,沒撈到「門片選其他色」)
        q.update(t for name in self.renamed_terms(query + ' ' + (asked or '')) for t in terms(name) if t not in q)
        if not q or not records:
            return []
        howto = bool(self._howto(asked or query))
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
                if howto and r['kind'] == 'howto':
                    score *= HOWTO_BOOST   # 問怎麼做:操作步驟那筆優先 (「下週一想請特休要怎麼請」撈到特休規則、沒撈到請假單:新增)
                scored.append((score, r))
        scored.sort(key=lambda x: -x[0])
        text = query + ' ' + asked
        wanted = self.linked_terms(text)
        linked = [r for r in records if r['kind'] == 'term' and r['title'] in wanted][:MAX_LINKED_TERMS]
        linked += self.linked_contrasts(records, text, wanted)[:MAX_LINKED_CONTRASTS]
        taken = {r['id'] for r in linked}
        picked = linked + [r for _, r in scored if r['id'] not in taken]
        if role != 'admin':
            # 問句直接講到某一條的名稱 (三個字以上),那條不在這個角色的範圍也給:員工手冊大家都看得到,只是排序照角色
            # (ns-erp 矩陣評測 2026-10-31:業助問「業績獎金怎麼算」,業績獎金只標給業務、財務,撈不到就答「手冊沒寫」)
            mine = {r['id'] for r in records} | {r['id'] for r in picked}
            named = [r for r in self.by_role.get('admin', ([], None))[0]
                     if r['id'] not in mine and len(r['title']) >= 3 and r['title'] in text]
            picked = sorted(named, key=lambda r: -len(r['title']))[:MAX_NAMED_OTHER] + picked
        if role != 'admin' and self.open_rules:
            # 不在這個角色範圍、但在全部條目裡排第一的也給 (排在這個角色自己最相關的那筆後面):手冊大家都看得到
            # (ns-erp Claude 手寫真句第四批:工務問「玻璃有算工務獎金嗎」「平日下班後算加班嗎」,那兩條標給業助 / 人事,
            # 撈不到就答反)
            # 只補規定、參數 (各角色同一條);操作步驟、看不到每個角色各有一份,不跨角色補
            base = lambda i: i.split('#')[0]   # noqa: E731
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
