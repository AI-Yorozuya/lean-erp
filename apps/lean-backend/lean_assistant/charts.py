"""
分析圖:照問句的意圖、資料的分析宣告 (系統架構 analyses) 決定附哪幾張、畫成哪種、講什麼結論。

純函式,不碰資料庫、不叫模型:專案負責把數字算好 (哪一組多少),這裡負責
  1. 意圖:問整體 / 排名 / 佔比 / 趨勢 / 比較 / 名單 / 判斷不出來 (intent_from_text 是 AI 分類失敗時的備案)
  2. 選圖 (select):這個意圖附哪幾種東西 —— 指標卡、主圖、分析圖、給不給「畫成圖表」按鈕
  3. 畫法 (form_chart、kpi_card):要回答的是什麼 (form) + 資料長相 → 圖型
     前幾名 → 長條 (名字長或多就橫的);佔比 → 2 塊用分段條、3~6 塊用圓餅、多的併「其他」;趨勢 → 折線
     長條最多 CHART_MAX_BARS 個、圓餅最多 PIE_MAX_SLICES 塊,畫不完的寫在副標;只有一組不畫
  4. 結論 (findings):前 1 名佔幾成、前 3 名合計、最大的一塊、比上一期多少 —— 算好給模型講,模型不自己算

圖的格式 (前端 AiChart、匯出 PDF 照這個畫):
  {'type': 'kpi', 'title', 'subtitle', 'items': [{'name', 'value', 'unit', 'prev', 'delta', 'delta_pct', 'partial', 'note'?}]}
  {'type': 'bar', 'orient': 'h' | 'v', 'title', 'subtitle', 'categories', 'series': [{'name', 'unit', 'data'}],
   'highlight': [索引...] (選填), 'total', 'count'}
  {'type': 'line' | 'pie' | 'split', 'title', 'subtitle', 'categories', 'series', 'total', 'count'}
2026-10-30 ns-erp:Nolan「以營運或主管角度思考;長條多到一定程度看不清楚,設上限要明講只畫幾個」
"""
import re

CHART_MAX_BARS = 10
PIE_MAX_SLICES = 6
LONG_LABEL = 4          # 分類名字超過幾個字就畫橫條 (客戶、業務名斜著放很難讀)

INTENTS = ('overall', 'rank', 'share', 'trend', 'compare', 'list', 'unclear')
# 給分類模型看的定義:照「要的答案長什麼樣」分,不照字面 (評測 2026-10-30:「還有多少」「幾張」被分成名單 —— 原本的定義
# 名單寫「明細、是誰」、整體寫「多少」,模型分不出「要一個數」和「要一筆一筆」)
INTENT_NAMES = {'overall': '要一個總數或整體概況:多少、還有多少、幾張、幾天、如何、狀況、表現 (答案是數字和概況)',
                'rank': '要排名:誰最多 / 最少、前幾名、哪個最好 / 最差、最嚴重',
                'share': '要組成:佔比、比例、分布、各佔多少、大部分是什麼',
                'trend': '要一段時間怎麼變化:走勢、趨勢、每月的變化 (看很多期)',
                'compare': '要兩期比較:跟上個月 / 去年比、多了還是少了、有沒有掉、撐不撐得住',
                'list': '要一筆一筆的清單:列出、名單、是哪些人 / 哪幾張單 / 哪幾家、明細 (答案是名字或單號,不是數量)',
                'unclear': '看不出要哪種,或不是在問數字'}

# ── 1. 意圖:AI 分類失敗時的備案 (關鍵字) ──
_SHARE = re.compile(r'佔比|占比|比例|比重|分布|分佈|組成|結構|各佔|佔多少|占多少|佔全|占全|佔了|佔整體')
_TREND = re.compile(r'趨勢|走勢|每個?月|逐月|各月|變化|成長|衰退')
_COMPARE = re.compile(r'(跟|和|與|比)(上個?月|上一期|上期|去年|前一個?月)|比上|比去年|同期|月增|年增|差多少|掉了|下滑|變少了|變多了')
_RANK = re.compile(r'排名|排行|前\s*\d+|前[一二三四五六七八九十兩]+\s*(名|大|個)|前幾|哪(個|位|一個|家|些)[^。？?\n]{0,10}(最|比較)|誰[^。？?\n]{0,10}最'
                   r'|最(多|少|高|低|強|好|差)|比較|各(業務|客戶|部門|組織|縣市|分公司|品項)')
_LIST = re.compile(r'名單|有誰|哪些人|是誰|誰(?![^。？?\n]{0,10}最)|哪幾張|哪幾家|哪些單|哪幾筆|有哪些|列出|列一下|明細|清單')
_OVERALL = re.compile(r'狀況|情況|如何|怎麼樣|怎樣|表現|分析|概況|總覽|報告|多少|幾\s*[張個人位次天筆件支片樘米才組]|總共|合計|總額|圖|數字|看一下')


def intent_from_text(question: str) -> str:
    q = question or ''
    for intent, pattern in (('share', _SHARE), ('compare', _COMPARE), ('trend', _TREND), ('rank', _RANK),
                            ('list', _LIST), ('overall', _OVERALL)):
        if pattern.search(q):
            return intent
    return 'unclear'


# ── 2. 選圖:意圖 → 附哪幾種 ──
def select(intent, *, has_main, main_by_time, main_points, main_is_view):
    """回 {'kpi': 要不要指標卡, 'main': 主圖畫成哪種 (None 不畫), 'views': 分析圖畫哪幾種 form, 'offer': 給不給按鈕}。
    主圖 = 照這次查詢的分組畫的那張。依時間分三點以上是趨勢,怎麼問都畫;intent 是 None (MCP、直接呼叫) = 只畫主圖。"""
    trend = has_main and main_by_time and main_points >= 3
    out = {'kpi': False, 'main': None, 'views': (), 'offer': False}
    if intent is None:
        out['main'] = ('trend' if main_by_time else 'rank') if has_main else None
        return out
    if trend:
        out['main'] = 'trend'
    if intent == 'overall':
        # 問整體:指標卡 + 分析圖;這次查詢的分組是分析圖之一 (依業務…) 才留主圖,依員工這種只是名單不畫
        out.update(kpi=True, views=('rank', 'share', 'trend'))
        if has_main and not main_by_time and main_is_view:
            out['main'] = 'view'
    elif intent == 'compare':
        # 跟上一期比:指標卡講多了還是少了,再附前幾名、佔比看是誰撐起來的 (評測 B01「我們組業績怎樣」被分成比較,只剩一張指標卡)
        out.update(kpi=True, views=('rank', 'share'))
        if has_main and not out['main']:
            out['main'] = 'trend' if main_by_time else 'rank'
    elif intent in ('rank', 'share'):
        if has_main and not main_by_time:
            out['main'] = intent
        elif not out['main']:
            out['views'] = (intent,)
    elif intent == 'trend':
        if not out['main']:
            out['views'] = ('trend',)
    elif intent == 'unclear':
        out['offer'] = not out['main']
    return out


# ── 3. 畫法 ──
def _clean(v):
    return int(v) if isinstance(v, float) and v.is_integer() else (round(v, 2) if isinstance(v, float) else v)


def form_chart(form, title, subtitle, dim_label, name, unit, pairs, *, total_count=None, highlight=(),
               allow_zero=False, ascending=False):
    """一層分組 → 一張圖。pairs:[(名稱, 值)],排名、佔比要已照值排好 (大的在前),趨勢照時間排。
    total_count:pairs 只是前幾名時,真正有幾組 (寫進「共幾個」)。highlight:要標亮的名稱。"""
    pairs = [(str(k), _clean(v or 0)) for k, v in pairs]
    if len(pairs) < 2 or not (allow_zero or any(v for _, v in pairs)):
        return None
    n = max(total_count or 0, len(pairs))
    total = _clean(sum(v for _, v in pairs if isinstance(v, (int, float))))
    base = {'title': title, 'subtitle': subtitle, 'total': total, 'count': n, 'order': 'asc' if ascending else 'desc'}
    if form == 'trend':
        if len(pairs) < 3:
            return None
        return {**base, 'type': 'line', 'categories': [k for k, _ in pairs],
                'series': [{'name': name, 'unit': unit, 'data': [v for _, v in pairs]}]}
    if form == 'share':
        parts = [(k, v) for k, v in pairs if v]
        if len(parts) < 2 or any(v < 0 for _, v in parts):
            return None
        if len(parts) > PIE_MAX_SLICES:
            rest = parts[PIE_MAX_SLICES - 1:]
            parts = parts[:PIE_MAX_SLICES - 1] + [(f'其他 {len(rest)} 個', _clean(sum(v for _, v in rest)))]
            base['subtitle'] += f'・{dim_label}共 {n} 個,只分出前 {PIE_MAX_SLICES - 1} 個,其餘併成「其他」'
        # 兩塊的圓餅讀不出東西:畫成一條分段條,兩邊寫數字和佔比
        return {**base, 'title': f'{title}・佔比', 'type': 'split' if len(parts) == 2 else 'pie',
                'categories': [k for k, _ in parts], 'series': [{'name': name, 'unit': unit, 'data': [v for _, v in parts]}]}
    # rank
    if n > CHART_MAX_BARS:
        pairs = pairs[:CHART_MAX_BARS]
        base['subtitle'] += f'・{dim_label}共 {n} 個,只畫{"最少" if ascending else "最多"}的前 {CHART_MAX_BARS} 個'
    cats = [k for k, _ in pairs]
    chart = {**base, 'type': 'bar', 'orient': 'h' if len(cats) > 6 or any(len(c) > LONG_LABEL for c in cats) else 'v',
             'categories': cats, 'series': [{'name': name, 'unit': unit, 'data': [v for _, v in pairs]}]}
    marks = [i for i, c in enumerate(cats) if c in set(highlight or ())]
    if marks and len(marks) < len(cats):   # 全部都是自己的就不用標
        chart['highlight'] = marks
    return chart


def kpi_card(title, subtitle, items):
    """指標卡:[{'name', 'value', 'unit', 'prev' (上一期,沒有就 None), 'partial' (本期還沒走完),
    'zero_note' (本期 0 時要講的那句:要結算 / 認列才有數字的量值才給)}] → 算好差多少。"""
    out = []
    for it in items:
        v, p = it.get('value'), it.get('prev')
        if not isinstance(v, (int, float)):
            continue
        row = {'name': it['name'], 'value': _clean(v), 'unit': it.get('unit', ''), 'prev': None, 'delta': None,
               'delta_pct': None, 'partial': bool(it.get('partial'))}
        if isinstance(p, (int, float)) and v == 0 and p and it.get('zero_note'):
            # 本期是 0、上一期不是,而且這個量值要結算 / 認列才有數字 (未認列的損失金額是 0):講成少了 100% 會誤導。
            # 曠職 0 次、出貨 0 張就是真的 0,照常比 (ns-erp 第三次評估:原本一律這樣講)
            row.update(prev=_clean(p), note=it['zero_note'])
        elif isinstance(p, (int, float)):
            # 比率 (%) 的差是百分點,不再算「差幾 %」(準時率 51.1% → 32.6% 是少 18.5 個百分點,不是少 18.5%;角色評測 O11)
            row.update(prev=_clean(p), delta=_clean(round(v - p, 1) if row['unit'] == '%' else v - p),
                       delta_pct=None if row['unit'] == '%' or not p else round((v - p) / p * 100, 1))
        out.append(row)
    return {'type': 'kpi', 'title': title, 'subtitle': subtitle, 'items': out} if out else None


# ── 4. 結論 ──
def _fmt(v, unit=''):
    s = f'{v:,.1f}' if isinstance(v, float) and not float(v).is_integer() else f'{int(round(v)):,}'
    return f'{s}{unit}' if unit == '%' else (f'{s} {unit}' if unit else s)


def findings(chart, dim_label='', full_total=None):
    """一張圖 → 一兩句結論 (數字都算好)。full_total:所有組加總 (圖只畫前幾名時,佔比要對全部算)。"""
    if not chart:
        return []
    if chart['type'] == 'kpi':
        out = []
        for it in chart['items']:
            if it.get('note'):
                out.append(f'{it["name"]} {_fmt(it["value"], it["unit"])}:{it["note"]}')
            if it['delta'] is None:
                continue
            word = '多' if it['delta'] > 0 else '少' if it['delta'] < 0 else '一樣'
            pct = f' ({abs(it["delta_pct"]):.1f}%)' if it['delta_pct'] is not None and it['delta'] else ''
            if it['unit'] == '%':
                # 比率:講從幾 % 到幾 %,再講差幾個百分點 (「差 18.5%」會被讀成掉了原本的 18.5%;2026-10-30 Nolan 要講差多少)
                move = '升到' if it['delta'] > 0 else '降到' if it['delta'] < 0 else '一樣是'
                line = (f'{it["name"]}從上一期的 {_fmt(it["prev"], "%")} {move} {_fmt(it["value"], "%")}'
                        + (f',{word} {abs(it["delta"]):.1f} 個百分點' if it['delta'] else ''))
            else:
                line = (f'{it["name"]} {_fmt(it["value"], it["unit"])},比上一期 ({_fmt(it["prev"], it["unit"])}) '
                        + (f'{word} {_fmt(abs(it["delta"]), it["unit"])}{pct}' if it['delta'] else '一樣'))
            out.append(line + (';本期還沒走完,不能直接說成下滑' if it['partial'] and it['delta'] < 0 else ''))
        return out
    if len(chart.get('series') or []) > 1:
        return []   # 兩層分組 (好幾條數列):沒有單一個第 1 名可講
    data = (chart.get('series') or [{}])[0].get('data') or []
    unit = (chart.get('series') or [{}])[0].get('unit', '')
    cats = chart.get('categories') or []
    if not data or chart['type'] == 'line':
        if chart['type'] == 'line' and len(data) >= 2:
            hi = max(range(len(data)), key=lambda i: data[i] or 0)
            return [f'{chart["title"]}:最高是 {cats[hi]} ({_fmt(data[hi], unit)}),最近一期 {cats[-1]} {_fmt(data[-1], unit)}']
        return []
    if unit == '%':
        # 比率 (達成率、準時率):加起來沒有意義,講最低 / 最高的是誰
        word = '最低' if chart.get('order') == 'asc' else '最高'
        return [f'{chart["title"]}:{word}是 {cats[0]} ({_fmt(data[0], "%")})' + (f',其次 {cats[1]} ({_fmt(data[1], "%")})' if len(data) > 1 else '')]
    total = full_total or chart.get('total') or sum(v or 0 for v in data)
    if not total:
        return []
    top = f'{cats[0]} {_fmt(data[0], unit)},佔 {data[0] / total * 100:.0f}%'
    if chart['type'] in ('pie', 'split'):
        return [f'{chart["title"]}:最大的是 {top}']
    line = f'{chart["title"]}:第 1 名 {top}'
    if len(data) >= 4:
        line += f';前 3 名合計佔 {sum(data[:3]) / total * 100:.0f}% ({dim_label}共 {chart.get("count") or len(data)} 個)'
    return [line]


# ── 5. 往下問:答完整體之後,下一步最常想看的 (做成按鈕,按了就是一句新的問題) ──
def follow_ups(label, period, *, trend_ok=False, top=None, last_year_ok=False, limit=3):
    """label:資料名 (業績);period:期間的說法 (這個月;現在的狀態給 '');top:第一張排名圖的第 1 名 (往下看它的明細)。
    trend_ok:這份資料有每月的數字、這次期間不到三個月 (看得出變化);last_year_ok:去年同期 ERP 有資料才給。"""
    out = []
    if trend_ok:
        out.append(f'{label}最近六個月每月的變化')
    if top:
        out.append(f'{period}{top}的{label}明細')
    if last_year_ok and period:
        out.append(f'{period}{label}跟去年同期比')
    return out[:limit]
