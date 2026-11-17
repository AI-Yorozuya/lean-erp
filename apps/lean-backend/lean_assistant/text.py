import json
import re

from .s2t_chars import SIMPLIFIED, TRADITIONAL

_SIMPLIFIED = str.maketrans(SIMPLIFIED, TRADITIONAL)


def to_traditional(text: str) -> str:
    return (text or '').translate(_SIMPLIFIED)


_URL = re.compile(r'https?://\S+|\b[\w-]+(?:\.[\w-]+)*\.(?:com|tw|net|org|io)(?:/\S*)?')
_MD_LINK = re.compile(r'\[([^\]]+)\]\([^)]*\)?')


_STRAY_EN = re.compile(r'(?<![A-Za-z0-9_./@:-])[a-z]{3,}(?![A-Za-z0-9_./@-]|://)')
_NUMBER = re.compile(r'\d[\d,]*(?:\.\d+)?')


def stray_english(text: str, context: str = '') -> list:
    seen = set(re.findall(r'[a-z]{3,}', (context or '').lower()))
    return sorted({w for w in _STRAY_EN.findall(text or '') if w not in seen})


def same_numbers(a: str, b: str) -> bool:
    return sorted(_NUMBER.findall(a or '')) == sorted(_NUMBER.findall(b or ''))


def strip_urls(text: str) -> str:
    return _URL.sub('', _MD_LINK.sub(r'\1', text))


_MD_BOLD = re.compile(r'\*\*(.+?)\*\*|__(.+?)__', re.DOTALL)
_MD_HEADING = re.compile(r'^\s{0,3}#{1,6}\s+', re.MULTILINE)
_MD_BULLET = re.compile(r'^(\s*)[*-]\s+', re.MULTILINE)


def plain_text(text: str) -> str:
    text = _MD_BOLD.sub(lambda m: m.group(1) or m.group(2), text)
    text = _MD_HEADING.sub('', text)
    return _MD_BULLET.sub(lambda m: m.group(1) + '・', text)


_CHART_MARK = re.compile(r'[ \t]*\n?[ \t]*[(（]?這則附了(?:長條圖|圖表)[^\n]*')


def strip_chart_mark(text: str) -> str:
    return _CHART_MARK.sub('', text).strip()


_LEAKED_CALL = re.compile(r'<tool_call>.*?(?:</tool_call>|$)|<(search_manual|query_\w+|list_\w+|get_\w+)>.*?(?:</tool_call>|</\1>|$)'
                          r'|<function=.*?(?:</function>|$)|system_call::.*$', re.DOTALL)
_LEAKED_LINE = re.compile(r'^.*(?:這段對話查過的資料|這一題系統先辨識到的|系統檢查,不是使用者說的).*\n?', re.MULTILINE)
_CODE_PATH = re.compile(r'[ \t]*[(（]?`?[A-Za-z0-9_./-]*[A-Za-z0-9_]\.py\b`?[)）]?')
_SPEC_ID = re.compile(r'〔(?:[a-z][a-z0-9_]*|詞彙[：:][^〕]*)〕')
_TRAIL_SEP = re.compile(r'[ \t]*[、,，;；]+[ \t]*$', re.MULTILINE)
_EMPTY_PAREN = re.compile(r'[ \t]*[(（][\s、,，;；]*[)）]')
_EMPTY_SOURCE = re.compile(r'^[ \t]*[(（]?(?:參考|資料)?(?:出處|來源|見)[：:][\s、,，]*[)）]?[ \t]*$\n?', re.MULTILINE)
_STRAY_TAG = re.compile(r'<(source|出處)>.*?</\1>|</?[一-鿿A-Za-z_]{1,12}>'
                        r'|<[a-z][a-z0-9_]*:[^<>\n]{0,60}>')
_BARE_ID = re.compile(r'\b(?:howto|rule|term|state|cannot|where|role|contrast|alias):[^\s,，。、;；)）\]]+'
                      r'|\b[a-z][a-z0-9_]*#[a-z_]+\b|\bid[:：][ \t]*'
                      r'|\b(?:rule|feature|act|param|num)_[a-z0-9_]+\b'
                      r'|\b(?:query|search|list|get|create|update|delete)_[a-z0-9_]+\b')


_ASCII_PAGE = re.compile(r'(去|到|在|進入|進|打開|開啟|點選|點|看)\s*<([一-鿿][一-鿿、／ ]{1,11})>')


def leaked_call(text: str) -> bool:
    return bool(_LEAKED_CALL.search(text or ''))


def strip_internal(text: str) -> str:
    text = _LEAKED_CALL.sub('', text or '')
    text = _ASCII_PAGE.sub(lambda m: f'{m.group(1)}〈{m.group(2)}〉', text)
    text = _STRAY_TAG.sub('', text)
    text = _LEAKED_LINE.sub('', text)
    text = _EMPTY_SOURCE.sub('', _TRAIL_SEP.sub('', _EMPTY_PAREN.sub('', _BARE_ID.sub('', _SPEC_ID.sub('', text)))))
    return _CODE_PATH.sub('', text).strip()


def drop_repeat(text: str) -> str:
    paras = [p.strip() for p in re.split(r'\n\s*\n', text or '') if p.strip()]
    n = len(paras)
    for k in range(n // 2, 0, -1):
        if n >= 2 * k and paras[n - 2 * k:n - k] == paras[n - k:]:
            return '\n\n'.join(paras[:n - k])
    return text


def clean_answer(raw: str) -> str:
    return drop_repeat(to_traditional(strip_chart_mark(strip_urls(plain_text(strip_internal(raw))))))


_ANNOUNCE_TAIL = re.compile(r'(?:接下來|接著|下面|現在)?(我來|我先|幫你|我幫你|讓我|我再|我現在|我請系統|請系統|我需要|我要)[^。\n]{0,30}'
                            r'(查|看|找|整理|列出|列|檢查|確認)')


def only_announces(text: str) -> bool:
    t = (text or '').strip()
    if not t:
        return False
    if t.endswith((':', '：')):
        return True
    last = [x for x in re.split(r'[。!?！？\n]', t.rstrip('….')) if x.strip()][-1]
    return len(last) < 40 and bool(_ANNOUNCE_TAIL.match(last.strip()))


FIRST_KEYS = ('error', 'gap', 'answer', 'summary', 'scope', 'covers', 'note', 'empty', 'totals', 'units', 'filters',
              'period')
SHRINKABLE = ('rows',)


def model_view(result, limit: int, first_keys=FIRST_KEYS, shrinkable=SHRINKABLE) -> str:
    if not isinstance(result, dict):
        return json.dumps(result, ensure_ascii=False, default=str)[:limit]
    view = {k: result[k] for k in first_keys if k in result}
    view.update({k: v for k, v in result.items() if k not in view and k not in ('chart', 'charts')})
    text = json.dumps(view, ensure_ascii=False, default=str)
    while len(text) > limit:
        key = next((k for k in shrinkable if isinstance(view.get(k), list) and len(view[k]) > 1), None)
        if not key:
            return text[:limit] + '…(結果太長已截斷)'
        view[key] = view[key][:len(view[key]) // 2]
        view['truncated'] = f'{key} 太長只列前面一部分;總數照 answer / totals 講'
        text = json.dumps(view, ensure_ascii=False, default=str)
    return text
