import json
import re
from itertools import combinations

NUMBER = re.compile(r'\d[\d,]*(?:\.\d+)?')
_PAGE = re.compile(r'〈([^〉]{1,20})〉'
                   r'|(?:到|去|進入?|打開|開啟|點選?|切到|前往|看)\s*[「『]?([一-鿿A-Za-z0-9]{2,12}?)[」』]?'
                   r'\s*(?:頁面|頁|報表|模組|分頁)'
                   r'|(?:列印|印出?)\s*[「『]([^」』]{2,15})[」』]'
                   r'|(?:側欄|側邊欄|選單|功能表)[^「『\n]{0,8}[「『]([^」』]{2,12})[」』]')
_Q = r'[「『][^」』]{2,12}[」』]'
_QUOTED_PAGES = re.compile(rf'(?:{_Q}\s*(?:或|、|和|跟)\s*)*{_Q}(?=[^「『，,。\n]{{0,4}}(?:頁面|那一頁|這一頁|頁))'
                           rf'|(?:到|去|進入|前往|打開|開啟)[^「『，,。\n]{{0,6}}{_Q}(?:\s*(?:或|、|和)\s*{_Q})*')
_QUOTED = re.compile(r'[「『]([^」』]{2,12})[」』]')
_DEMONSTRATIVE = ('這', '那', '此', '該', '本', '各', '每', '哪', '系統對應', '對應')
FIELD_NAMES = ('客戶名稱', '客戶', '業務', '廠商', '單號', '取消原因', '原因', '責任')
_FIELD_GENERIC = ('沒寫', '未填', '沒填', '全部', '不限', '無', '查無', '不明', '未指定', '其他')
_CODE = re.compile(r'(?<![A-Za-z0-9,.\-])(?:[A-Za-z]{1,4}-?\d{2,}(?:-\d+)*|0\d{2,})(?![\dA-Za-z一-鿿,.])')
_COUNT_UNIT = re.compile(r'\s*(?:張|筆|扇|支|片|組|件|套|才|米|公尺|公分|公厘|元|塊|%|％|成|倍|人|位|次|單|天|小時|台|座|樘|式|段)')
TIME = re.compile(r'\d{4}\s*[-/年]\s*\d{1,2}(?:\s*[-/月]\s*\d{1,2})?\s*[日號]?|\d{2,4}\s*年|(?<![\d,.])20[23]\d(?![\d,.])'
                  r'|\d{1,2}\s*[月日號]|\d{1,2}/\d{1,2}|[Qq][1-4]|第\s*\d+\s*[季週周]?'
                  r'|^\s*\d+\s*[.、)）]', re.MULTILINE)
_WAN = re.compile(r'(\d[\d,]*(?:\.\d+)?)\s*萬')


def _field_pattern(names):
    return re.compile(r'(?:' + '|'.join(map(re.escape, names)) + r')[ \t]*[:：][ \t]*([^\s,，、。;；)）(（]{2,20})')


_FIELDS = {}


def canonical(n: str) -> str:
    n = n.replace(',', '').rstrip('.')
    if '.' in n:
        n = n.rstrip('0').rstrip('.')
    return n.lstrip('0') or '0'


def numbers(text: str) -> set:
    text = TIME.sub(' ', text or '')
    out = set()
    for m in NUMBER.finditer(text):
        n = canonical(m.group())
        if len(n.replace('.', '')) >= 2 or _COUNT_UNIT.match(text, m.end()):
            out.add(n)
    return out


def evidence_numbers(text: str) -> set:
    return {canonical(n) for n in NUMBER.findall(TIME.sub(' ', text or ''))}


def derived(n: str, known: set, shown: set | None = None, no_sum: set = frozenset()) -> bool:
    if '.' not in n:
        if shown is None:
            return False
        blocked = {canonical(str(x)) for x in no_sum}
        both = [float(k) for k in known & shown if k.replace('.', '').isdigit() and k not in blocked][:60]
        try:
            target = float(n)
        except ValueError:
            return False
        if any(abs(a + b - target) < 0.5 or abs(a - b - target) < 0.5 or abs((a + b) / 2 - target) < 1
               or (a >= 2 and b >= 2 and abs(a * b - target) < 0.5)
               for i, a in enumerate(both) for b in both[i + 1:] + both[:i]):
            return True
        small = [float(k) for k in known & shown if '.' in k and k not in blocked][:12]
        return any(abs(sum(c) - target) < 0.6 for c in combinations(small, 3))
    try:
        target = float(n)
    except ValueError:
        return False
    pool = known
    if shown is not None:
        pool = known & shown if len(known & shown) >= 2 else (known if len(known) <= 12 else set())
    nums = [float(k) for k in pool if k.replace('.', '').isdigit() and float(k) > 0][:400]
    places = len(n.split('.')[1])
    for a in nums:
        for b in nums:
            if a != b:
                q = a / b
                if target in (round(q * 100, places), round(q, places),
                              int(q * 100 * 10 ** places) / 10 ** places, int(q * 10 ** places) / 10 ** places):
                    return True
    return False


def wan_rounded(n: str, known: set) -> bool:
    try:
        target = float(n)
    except ValueError:
        return False
    step = 10 ** -len(n.split('.')[1]) if '.' in n else 1
    return any(abs(float(k) / 10000 - target) < step for k in known
               if k.replace('.', '').isdigit() and float(k) >= 10000)


def known_page(name: str, pages: set) -> bool:
    return any(name == p or name in p or (len(p) >= 4 and p in name) for p in pages)


def ungrounded(answer: str, evidence: str, pages: set = frozenset(), results: str | None = None,
               fields=FIELD_NAMES, no_sum: set = frozenset(), user_text: str = '') -> list:
    page_src = evidence if results is None else results
    known = evidence_numbers(evidence)
    shown = evidence_numbers(answer)
    wan = {canonical(m.group(1)) for m in _WAN.finditer(answer or '')}
    plain = _CODE.sub(' ', answer or '')
    out = [n for n in sorted(numbers(plain)) if n not in known and not derived(n, known, shown, no_sum)
           and not (n in wan and wan_rounded(n, known))]
    low_ev, low_user = (evidence or '').lower(), (user_text or '').lower()
    for code in dict.fromkeys(_CODE.findall(answer or '')):
        if code.lower() not in low_ev and code.lower() not in low_user and code not in out:
            out.append(code)
    names = [m.group(1) or m.group(2) or m.group(3) or m.group(4) or '' for m in _PAGE.finditer(answer or '')]
    for m in _QUOTED_PAGES.finditer(answer or ''):
        names += _QUOTED.findall(m.group(0))
    for name in dict.fromkeys(names):
        if len(name) >= 2 and not name.startswith(_DEMONSTRATIVE) \
                and name not in page_src and not known_page(name, pages):
            out.append(f'〈{name}〉')
    pattern = _FIELDS.get(fields) or _FIELDS.setdefault(fields, _field_pattern(fields))
    for m in pattern.finditer(answer or ''):
        value = m.group(1)
        if not value.startswith(_FIELD_GENERIC) and value not in evidence and value not in (user_text or ''):
            out.append(f'「{value}」')
    return out


_SENTENCE = re.compile(r'[^。!?！？\n]+[。!?！？]?')
_NEGATED = re.compile(r'篩不出|分不出|查不到|查不出|沒辦法|無法|不能篩|不支援')


def unqueried_items(answer, items, tools, results='') -> list:
    if not answer or not items or not tools:
        return []
    queried = json.dumps([t.get('args') for t in tools if not t.get('error')], ensure_ascii=False)
    out = []
    for i in items:
        if i in queried or i in results:
            continue
        if any(i in sent and NUMBER.search(TIME.sub(' ', sent)) and not _NEGATED.search(sent)
               for sent in _SENTENCE.findall(answer)):
            out.append(f'「{i}」(查詢沒有篩這個、結果裡也沒有它,數字不是它的)')
    return out
