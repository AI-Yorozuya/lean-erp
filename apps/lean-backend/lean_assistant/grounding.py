"""說的話要有根據:回答裡「查到的數量」「要使用者去的頁」「標明的欄位值」,都要在根據裡找得到。

根據 = 這一輪查到的工具結果、對話記憶、這段對話先前的回答、使用者的話;頁名另外比系統的頁名清單。
數字由工具算好給 (合計、佔比、平均),模型只照抄,這裡是最後一道網、不是主要防線。

- 查到的數量:兩位數以上的數字,或個位數接著計數單位 (「1 張」);講時間的 (年、月、日、季)、條列編號、第幾不算,
  那些是語句結構 (「2026 年」不能被當成查來的數字)
- 數字比數值不比字面:工具的「1908.00」、回答的「1,908」是同一個數
- 要使用者去的頁:〈頁名〉,或「到 / 去 / 打開 …頁面 / 頁 / 報表」這種指路的講法;比的是系統真的有的頁名,
  不是知識庫全文 (全文剛好提到「庫存管理頁面」就會放行)
- 標明的欄位值:「客戶:王大明」這種冒號後面的值 (查到 0 筆還編出客戶和原因)

對話迴圈 (loop.py) 怎麼用:第一次沒根據退回重答一次;還是沒根據就照原樣送出、附一句請以系統為準,標成待處理給人看 ——
不拿掉句子、不改寫:檢查判錯時會把對的答案改成錯的,比不檢查還糟。
"""
import json
import re
from itertools import combinations

NUMBER = re.compile(r'\d[\d,]*(?:\.\d+)?')
_PAGE = re.compile(r'〈([^〉]{1,20})〉'
                   r'|(?:到|去|進入?|打開|開啟|點選?|切到|前往|看)\s*[「『]?([一-鿿A-Za-z0-9]{2,12}?)[」』]?'
                   r'\s*(?:頁面|頁|報表|模組|分頁)'
                   r'|(?:列印|印出?)\s*[「『]([^」』]{2,15})[」』]'
                   # 「到側邊欄的「公司」→「業績」找看看」:側欄、選單後面引號裡的也是在指路 (ns-erp 角色評測 2026-10-29 F05 編了側欄路徑)
                   r'|(?:側欄|側邊欄|選單|功能表)[^「『\n]{0,8}[「『]([^」』]{2,12})[」』]')
_Q = r'[「『][^」』]{2,12}[」』]'
_QUOTED_PAGES = re.compile(rf'(?:{_Q}\s*(?:或|、|和|跟)\s*)*{_Q}(?=[^「『，,。\n]{{0,4}}(?:頁面|那一頁|這一頁|頁))'
                           rf'|(?:到|去|進入|前往|打開|開啟)[^「『，,。\n]{{0,6}}{_Q}(?:\s*(?:或|、|和)\s*{_Q})*')
_QUOTED = re.compile(r'[「『]([^」』]{2,12})[」』]')
# 指示詞開頭的不是頁名 (「看這份報表」)
_DEMONSTRATIVE = ('這', '那', '此', '該', '本', '各', '每', '哪', '系統對應', '對應')
# 標明欄位的名稱 (專案可以換成自己的)
FIELD_NAMES = ('客戶名稱', '客戶', '業務', '廠商', '單號', '取消原因', '原因', '責任')
# 值是這些就不是具體資料 (「原因:沒寫」「客戶:全部」)
_FIELD_GENERIC = ('沒寫', '未填', '沒填', '全部', '不限', '無', '查無', '不明', '未指定', '其他')
# 編號 (工號 0002 / A002 / M0002、單號 SO-20260910-0719):整串要在根據裡出現。數字比對會把 A002 讀成 2、0002 讀成 2,
# 個位數不檢查 —— ns-erp 2026-11-01 工具回「權限查不到」,模型照樣答「員工編號是 A002」(真的是 0002) 沒被抓到。
# 字母開頭或 0 開頭才算編號 (一般的數量照數字比對);後面接中文的是名稱的一部分 (F555玫金砂),不算
# 前面是逗號 / 小數點的是數字的一部分 (「1,034」的 034 不是編號)
_CODE = re.compile(r'(?<![A-Za-z0-9,.\-])(?:[A-Za-z]{1,4}-?\d{2,}(?:-\d+)*|0\d{2,})(?![\dA-Za-z一-鿿,.])')
# 個位數後面接這些才算查到的數量;「3 個步驟」「2 種做法」是講話,不檢查 (「個」太通用,不收)
_COUNT_UNIT = re.compile(r'\s*(?:張|筆|扇|支|片|組|件|套|才|米|公尺|公分|公厘|元|塊|%|％|成|倍|人|位|次|單|天|小時|台|座|樘|式|段)')
# 講時間的、條列編號、第幾:語句結構,不是查來的數字;也不拿它們當出處 (今天 10-28 不能讓「10 扇」過關)
TIME = re.compile(r'\d{4}\s*[-/年]\s*\d{1,2}(?:\s*[-/月]\s*\d{1,2})?\s*[日號]?|\d{2,4}\s*年|(?<![\d,.])20[23]\d(?![\d,.])'
                  r'|\d{1,2}\s*[月日號]|\d{1,2}/\d{1,2}|[Qq][1-4]|第\s*\d+\s*[季週周]?'
                  r'|^\s*\d+\s*[.、)）]', re.M)
_WAN = re.compile(r'(\d[\d,]*(?:\.\d+)?)\s*萬')


def _field_pattern(names):
    return re.compile(r'(?:' + '|'.join(map(re.escape, names)) + r')[ \t]*[:：][ \t]*([^\s,，、。;；)）(（]{2,20})')


_FIELDS = {}


def canonical(n: str) -> str:
    """數值的標準寫法:1,908 / 1908 / 1908.00 → 1908;3.10 → 3.1。"""
    n = n.replace(',', '').rstrip('.')
    if '.' in n:
        n = n.rstrip('0').rstrip('.')
    return n.lstrip('0') or '0'


def numbers(text: str) -> set:
    """文字裡「查到的數量」:兩位數以上,或個位數接著計數單位。"""
    text = TIME.sub(' ', text or '')
    out = set()
    for m in NUMBER.finditer(text):
        n = canonical(m.group())
        if len(n.replace('.', '')) >= 2 or _COUNT_UNIT.match(text, m.end()):
            out.add(n)
    return out


def evidence_numbers(text: str) -> set:
    """出處裡的數字:不管幾位、接不接單位都算 (工具結果是 JSON,「"count": 1」後面沒有單位)。"""
    return {canonical(n) for n in NUMBER.findall(TIME.sub(' ', text or ''))}


def derived(n: str, known: set, shown: set = None, no_sum: set = frozenset()) -> bool:
    """答案裡的比率 / 平均是查到的兩個數字算出來的,也算有根據 (25 ÷ 1,362 = 1.8%)。
    只認一位、兩位小數;除數和被除數要是回答自己也寫出來、而且查得到的數字 —— 跟所有查到的數字任兩個比,
    幾十個數字就湊得出任何比率。
    no_sum:不可相加的量值 (語意層宣告的:各種假別的剩餘、比率、平均) 的值 —— 拿它們相加、相減、平均得出的數字不算有根據
    (資料倉儲的半可加 / 不可加量值:跨那個維度加總沒有意義;模型把兩種病假剩餘加成 3,160 小時,原本被當成「兩數相加」放行)。"""
    if '.' not in n:
        # 整數:回答自己寫出來的兩個查到的數字相加、相減、平均;一定要兩個都寫在回答裡,不然幾十個數字隨便湊得出來
        if shown is None:
            return False
        blocked = {canonical(str(x)) for x in no_sum}
        both = [float(k) for k in known & shown if k.replace('.', '').isdigit() and k not in blocked][:60]
        try:
            target = float(n)
        except ValueError:
            return False
        # 相乘也算 (規則的例子「600 × 28 才」模型自己算出 16,800;ns-erp 角色評測 2026-10-29 S02 被標沒根據);兩個都要是回答寫出來、查得到的
        if any(abs(a + b - target) < 0.5 or abs(a - b - target) < 0.5 or abs((a + b) / 2 - target) < 1
               or (a >= 2 and b >= 2 and abs(a * b - target) < 0.5)
               for i, a in enumerate(both) for b in both[i + 1:] + both[:i]):
            return True
        # 三個佔比加起來 (32.6 + 27.2 + 24.3 = 84%);回答寫出來的數字少才比,免得湊巧
        small = [float(k) for k in known & shown if '.' in k and k not in blocked][:12]
        return any(abs(sum(c) - target) < 0.6 for c in combinations(small, 3))
    try:
        target = float(n)
    except ValueError:
        return False
    pool = known
    if shown is not None:
        # 回答自己寫了兩個以上查到的數字:只用那些;沒寫出來的話,查到的數字少 (≤ 12 個) 才拿全部比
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
    """「1,397 萬」是查到的 13,972,762 以萬為單位四捨五入或無條件捨去。"""
    try:
        target = float(n)
    except ValueError:
        return False
    step = 10 ** -len(n.split('.')[1]) if '.' in n else 1
    return any(abs(float(k) / 10000 - target) < step for k in known
               if k.replace('.', '').isdigit() and float(k) >= 10000)


def known_page(name: str, pages: set) -> bool:
    """頁名對得到系統的頁:一模一樣、是某頁的簡稱,或包含某個 4 字以上的頁名 (「編輯工務登錄」含「工務登錄」);
    兩三個字的通稱 (「報表」) 不能幫「成本報表」背書。"""
    return any(name == p or name in p or (len(p) >= 4 and p in name) for p in pages)


def ungrounded(answer: str, evidence: str, pages: set = frozenset(), results: str = None,
               fields=FIELD_NAMES, no_sum: set = frozenset(), user_text: str = '') -> list:
    """回答裡在根據找不到的數字、頁名、欄位值。evidence:工具結果、對話記憶、先前的回答 (後端存的那份);
    pages:系統的頁名清單;results:只有工具結果和記憶 —— 頁名只認系統的頁和查到的東西,不認使用者自己講的
    (問「庫存還剩多少」,回答「到〈庫存〉頁看」不能因為問句有「庫存」就放行)。
    user_text:使用者自己講的話 —— 只給欄位值用 (他講了客戶是誰,回答寫「客戶:…」不算編);數字不算根據:
    使用者說「我上個月出了 50 張吧」,模型跟著講 50 張也是沒查就講 (2026-10-31 評估)。
    no_sum:不可相加的值 (見 derived),它們加出來的數字不算有根據。"""
    page_src = evidence if results is None else results
    known = evidence_numbers(evidence)
    shown = evidence_numbers(answer)
    wan = {canonical(m.group(1)) for m in _WAN.finditer(answer or '')}
    # 編號 (0012、A002、SO-…) 下面整串比,不再拆成數量比 (「0012 是嚴心伶」的 12 不是數量)
    plain = _CODE.sub(' ', answer or '')
    out = [n for n in sorted(numbers(plain)) if n not in known and not derived(n, known, shown, no_sum)
           and not (n in wan and wan_rounded(n, known))]
    low_ev, low_user = (evidence or '').lower(), (user_text or '').lower()
    for code in dict.fromkeys(_CODE.findall(answer or '')):
        # 使用者自己講的編號 (「0012 是誰」) 照抄不算編
        if code.lower() not in low_ev and code.lower() not in low_user and code not in out:
            out.append(code)
    names = [m.group(1) or m.group(2) or m.group(3) or m.group(4) or '' for m in _PAGE.finditer(answer or '')]
    for m in _QUOTED_PAGES.finditer(answer or ''):
        # 引號接著「頁 / 頁面」、或前面是「到 / 進入 / 前往」的也是頁名,幾個用「或」連著的都算
        # (「到「出貨管理」或「銷貨單」那一頁」「進入系統中的「請假」頁面」;ns-erp 矩陣評測 2026-10-31 編了頁名沒抓到)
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
# 「篩不出只有五金的單,只能看全部 476 張」:講那個東西做不到,數字不是它的
_NEGATED = re.compile(r'篩不出|分不出|查不到|查不出|沒辦法|無法|不能篩|不支援')


def unqueried_items(answer, items, tools, results='') -> list:
    """問題講了某個東西 (品項、框型),回答在同一句給了它的數字,但沒有任何成功的查詢篩它、結果裡也沒有它
    → 那個數字是別的東西的 (把這個月全部 101 張講成「LD框單」;數字本身在工具結果裡,數字檢查抓不到)。
    只比參數會誤判 (依門型分組,結果列裡就有它),也會擋到沒給數字的老實回答 → 看結果、只看有數字的句子。
    tools:這一題叫過的工具 [{'args', 'error'}]。"""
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
