"""模型寫的回答 → 給使用者看的;工具結果 → 給模型看的。只動格式不動內容。"""
import json
import re

from .s2t_chars import SIMPLIFIED, TRADITIONAL

# 只有簡體才有的字 → 繁體 (思考模式漏出「客户」「出货单」「纪录」…):字表只收繁體不會用到的字
_SIMPLIFIED = str.maketrans(SIMPLIFIED, TRADITIONAL)


def to_traditional(text: str) -> str:
    return (text or '').translate(_SIMPLIFIED)


_URL = re.compile(r'https?://\S+|\b[\w-]+(?:\.[\w-]+)*\.(?:com|tw|net|org|io)(?:/\S*)?')
_MD_LINK = re.compile(r'\[([^\]]+)\]\([^)]*\)?')


# 回答裡夾的英文單字 (小寫、三個字母以上、前後不是網址 / 路徑 / 單號的一部分):模型偶爾會漏出來
# (2026-10-30 ns-erp 評測:「哪個客戶 contributions 最多」)。PDF、Excel、ERP 這種大寫開頭的專有名詞不算
_STRAY_EN = re.compile(r'(?<![A-Za-z0-9_./@:-])[a-z]{3,}(?![A-Za-z0-9_./@-]|://)')   # 「source:」要抓,「https://」不抓
_NUMBER = re.compile(r'\d[\d,]*(?:\.\d+)?')


def stray_english(text: str, context: str = '') -> list:
    """回答裡夾的英文單字;使用者自己講過的 (context) 不算。"""
    seen = set(re.findall(r'[a-z]{3,}', (context or '').lower()))
    return sorted({w for w in _STRAY_EN.findall(text or '') if w not in seen})


def same_numbers(a: str, b: str) -> bool:
    """兩段文字裡的數字一樣 (改寫後拿來確認沒動到數字)。"""
    return sorted(_NUMBER.findall(a or '')) == sorted(_NUMBER.findall(b or ''))


def strip_urls(text: str) -> str:
    """系統不需要模型給網址;它給的都是自己編的。Markdown 連結先換成文字,再拿掉網址 (只拿網址會留下「[標題](」)。"""
    return _URL.sub('', _MD_LINK.sub(r'\1', text))


_MD_BOLD = re.compile(r'\*\*(.+?)\*\*|__(.+?)__', re.S)
_MD_HEADING = re.compile(r'^\s{0,3}#{1,6}\s+', re.M)
_MD_BULLET = re.compile(r'^(\s*)[*-]\s+', re.M)


def plain_text(text: str) -> str:
    """泡泡只顯示純文字:模型偶爾還是會用 Markdown,把粗體、標題記號拿掉,* / - 條列換成「・」。"""
    text = _MD_BOLD.sub(lambda m: m.group(1) or m.group(2), text)
    text = _MD_HEADING.sub('', text)
    return _MD_BULLET.sub(lambda m: m.group(1) + '・', text)


# 前端在對話紀錄裡標「(這則附了圖表:…)」(舊版寫長條圖) 讓模型知道它給過圖;模型會照抄進回答,送出前拿掉
# 對話紀錄裡「(這則附了圖表:標題、標題)」是給模型知道畫過圖;模型照抄進回答就整段拿掉 —— 到行尾,不是到第一個右括號:
# 圖表標題自己帶括號 (「只含你自己 (嚴心伶)」「框色 (烤漆)」),原本停在第一個右括號,剩下半段黏在回答尾巴
# (ns-erp prod 2026-11-02「…88 小時)。 的・員工:嚴心伶、假別:特休)」)
_CHART_MARK = re.compile(r'[ \t]*\n?[ \t]*[(（]?這則附了(?:長條圖|圖表)[^\n]*')


def strip_chart_mark(text: str) -> str:
    return _CHART_MARK.sub('', text).strip()


# 模型把提示的標題、知識庫裡的程式路徑、沒解析成功的工具呼叫原文寫進回答
_LEAKED_CALL = re.compile(r'<tool_call>.*?(?:</tool_call>|$)|<(search_manual|query_\w+|list_\w+|get_\w+)>.*?(?:</tool_call>|</\1>|$)'
                          r'|<function=.*?(?:</function>|$)|system_call::.*$', re.S)
# 對話迴圈自己塞給模型的段落標題 (對話記憶、問句辨識、系統檢查);模型照抄就整行拿掉
_LEAKED_LINE = re.compile(r'^.*(?:這段對話查過的資料|這一題系統先辨識到的|系統檢查,不是使用者說的).*\n?', re.M)
_CODE_PATH = re.compile(r'[ \t]*[(（]?`?[A-Za-z0-9_./-]*[A-Za-z0-9_]\.py\b`?[)）]?')
# 知識庫段落的編號〔rule_x〕〔詞彙：x〕(防模型從先前的回答或記憶照抄);拿掉後只剩「出處:」的行整行拿掉
_SPEC_ID = re.compile(r'〔(?:[a-z][a-z0-9_]*|詞彙[：:][^〕]*)〕')
_TRAIL_SEP = re.compile(r'[ \t]*[、,，;；]+[ \t]*$', re.M)      # 拿掉編號後行尾剩下的頓號
_EMPTY_PAREN = re.compile(r'[ \t]*[(（][\s、,，;；]*[)）]')   # 編號拿掉後剩下的空括號
_EMPTY_SOURCE = re.compile(r'^[ \t]*[(（]?(?:參考|資料)?(?:出處|來源|見)[：:][\s、,，]*[)）]?[ \t]*$\n?', re.M)
# 模型學 XML 格式留下的殘標籤:結尾「<短收>」「<source>停班</source>」;出處標籤連內容拿掉
_STRAY_TAG = re.compile(r'<(source|出處)>.*?</\1>|</?[一-鿿A-Za-z_]{1,12}>'
                        # 知識的 id 包成標籤:「<service:新增、查看、修改、刪除>」(ns-erp 抽題評測 2026-10-29)
                        r'|<[a-z][a-z0-9_]*:[^<>\n]{0,60}>')
# 知識庫 / 系統架構的編號直接講出來:「參考來源：rule_work_log_item_status」「出處:howto:feature_todo」
_BARE_ID = re.compile(r'\b(?:howto|rule|term|state|cannot|where|role|contrast|alias):[^\s,，。、;；)）\]]+'
                      r'|\b[a-z][a-z0-9_]*#[a-z_]+\b|\bid[:：][ \t]*'
                      r'|\b(?:rule|feature|act|param|num)_[a-z0-9_]+\b'
                      # 工具名、參數名:「用 query_sales_orders 帶 client_name 查」(ns-erp 驗收題 HO-K02)
                      r'|\b(?:query|search|list|get|create|update|delete)_[a-z0-9_]+\b')


_ASCII_PAGE = re.compile(r'(去|到|在|進入|進|打開|開啟|點選|點|看)\s*<([一-鿿][一-鿿、／ ]{1,11})>')


def leaked_call(text: str) -> bool:
    return bool(_LEAKED_CALL.search(text or ''))


def strip_internal(text: str) -> str:
    text = _LEAKED_CALL.sub('', text or '')   # 先整段拿掉漏出來的工具呼叫,再清殘標籤 (反過來會留下呼叫內容)
    # 指路時用半形 <助理對話> 寫頁名:換成〈〉再清殘標籤,不然頁名被當殘標籤吃掉,剩「可以去  看」(ns-erp 角色評測 2026-10-29 X05)
    text = _ASCII_PAGE.sub(lambda m: f'{m.group(1)}〈{m.group(2)}〉', text)
    text = _STRAY_TAG.sub('', text)
    text = _LEAKED_LINE.sub('', text)
    text = _EMPTY_SOURCE.sub('', _TRAIL_SEP.sub('', _EMPTY_PAREN.sub('', _BARE_ID.sub('', _SPEC_ID.sub('', text)))))
    return _CODE_PATH.sub('', text).strip()


def drop_repeat(text: str) -> str:
    """整段回答原封不動重複兩次只留一次 (思考模式拿掉重複偵測後偶爾會連講兩遍)。"""
    paras = [p.strip() for p in re.split(r'\n\s*\n', text or '') if p.strip()]
    n = len(paras)
    for k in range(n // 2, 0, -1):
        if n >= 2 * k and paras[n - 2 * k:n - k] == paras[n - k:]:
            return '\n\n'.join(paras[:n - k])
    return text


def clean_answer(raw: str) -> str:
    """順序固定:漏出來的工具呼叫 / 內部標記 / 編號 / 程式路徑 (strip_internal) → Markdown (plain_text) → 網址
    → 圖表標記 → 簡轉繁 → 整段重複。"""
    return drop_repeat(to_traditional(strip_chart_mark(strip_urls(plain_text(strip_internal(raw))))))


_ANNOUNCE_TAIL = re.compile(r'(?:接下來|接著|下面|現在)?(我來|我先|幫你|我幫你|讓我|我再|我現在|我請系統|請系統|我需要|我要)[^。\n]{0,30}'
                            r'(查|看|找|整理|列出|列|檢查|確認)')


def only_announces(text: str) -> bool:
    """回答只是「我來查一下…:」這種宣告,沒有內容 (結尾停在冒號、沒有數字也沒有句號結論)。"""
    t = (text or '').strip()
    if not t:
        return False
    # 停在冒號就是話講到一半 (「我請系統列出明細:」)
    if t.endswith((':', '：')):
        return True
    # 最後一句是「讓我查詢在途的數量。」這種預告;刪節號結尾不算 —— 引用規則截斷也是「…」結尾
    last = [x for x in re.split(r'[。!?！？\n]', t.rstrip('….')) if x.strip()][-1]
    return len(last) < 40 and bool(_ANNOUNCE_TAIL.match(last.strip()))


# 工具結果給模型看的順序:答案句、摘要、範圍、口徑、說明放最前面 (小模型讀長 JSON 會漏掉埋在後面的重點,
# 結果太長被截斷時也是後面先掉);圖表設定是給前端畫的,不給模型 (模型讀到 chart 的數字會自己重講)
FIRST_KEYS = ('error', 'gap', 'answer', 'summary', 'scope', 'covers', 'note', 'empty', 'totals', 'units', 'filters',
              'period')
SHRINKABLE = ('rows',)


def model_view(result, limit: int, first_keys=FIRST_KEYS, shrinkable=SHRINKABLE) -> str:
    """工具結果 → 給模型的 JSON 字串:重點在前、拿掉圖表;太長就從清單尾巴砍,不硬切 (硬切會切掉 summary、切壞 JSON)。"""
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
