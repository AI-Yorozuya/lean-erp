import re

CHART_MAX_BARS = 10
PIE_MAX_SLICES = 6
LONG_LABEL = 4

INTENTS = ('overall', 'rank', 'share', 'trend', 'compare', 'list', 'unclear')
INTENT_NAMES = {'overall': '要一個總數或整體概況:多少、還有多少、幾張、幾天、如何、狀況、表現 (答案是數字和概況)',
                'rank': '要排名:誰最多 / 最少、前幾名、哪個最好 / 最差、最嚴重',
                'share': '要組成:佔比、比例、分布、各佔多少、大部分是什麼',
                'trend': '要一段時間怎麼變化:走勢、趨勢、每月的變化 (看很多期)',
                'compare': '要兩期比較:跟上個月 / 去年比、多了還是少了、有沒有掉、撐不撐得住',
                'list': '要一筆一筆的清單:列出、名單、是哪些人 / 哪幾張單 / 哪幾家、明細 (答案是名字或單號,不是數量)',
                'unclear': '看不出要哪種,或不是在問數字'}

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


def select(intent, *, has_main, main_by_time, main_points, main_is_view):
    trend = has_main and main_by_time and main_points >= 3
    out = {'kpi': False, 'main': None, 'views': (), 'offer': False}
    if intent is None:
        out['main'] = ('trend' if main_by_time else 'rank') if has_main else None
        return out
    if trend:
        out['main'] = 'trend'
    if intent == 'overall':
        out.update(kpi=True, views=('rank', 'share', 'trend'))
        if has_main and not main_by_time and main_is_view:
            out['main'] = 'view'
    elif intent == 'compare':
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


def _clean(v):
    return int(v) if isinstance(v, float) and v.is_integer() else (round(v, 2) if isinstance(v, float) else v)


def form_chart(form, title, subtitle, dim_label, name, unit, pairs, *, total_count=None, highlight=(),
               allow_zero=False, ascending=False):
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
        return {**base, 'title': f'{title}・佔比', 'type': 'split' if len(parts) == 2 else 'pie',
                'categories': [k for k, _ in parts], 'series': [{'name': name, 'unit': unit, 'data': [v for _, v in parts]}]}
    if n > CHART_MAX_BARS:
        pairs = pairs[:CHART_MAX_BARS]
        base['subtitle'] += f'・{dim_label}共 {n} 個,只畫{"最少" if ascending else "最多"}的前 {CHART_MAX_BARS} 個'
    cats = [k for k, _ in pairs]
    chart = {**base, 'type': 'bar', 'orient': 'h' if len(cats) > 6 or any(len(c) > LONG_LABEL for c in cats) else 'v',
             'categories': cats, 'series': [{'name': name, 'unit': unit, 'data': [v for _, v in pairs]}]}
    marks = [i for i, c in enumerate(cats) if c in set(highlight or ())]
    if marks and len(marks) < len(cats):
        chart['highlight'] = marks
    return chart


def kpi_card(title, subtitle, items):
    out = []
    for it in items:
        v, p = it.get('value'), it.get('prev')
        if not isinstance(v, (int, float)):
            continue
        row = {'name': it['name'], 'value': _clean(v), 'unit': it.get('unit', ''), 'prev': None, 'delta': None,
               'delta_pct': None, 'partial': bool(it.get('partial'))}
        if isinstance(p, (int, float)) and v == 0 and p and it.get('zero_note'):
            row.update(prev=_clean(p), note=it['zero_note'])
        elif isinstance(p, (int, float)):
            row.update(prev=_clean(p), delta=_clean(round(v - p, 1) if row['unit'] == '%' else v - p),
                       delta_pct=None if row['unit'] == '%' or not p else round((v - p) / p * 100, 1))
        out.append(row)
    return {'type': 'kpi', 'title': title, 'subtitle': subtitle, 'items': out} if out else None


def _fmt(v, unit=''):
    s = f'{v:,.1f}' if isinstance(v, float) and not float(v).is_integer() else f'{round(v):,}'
    return f'{s}{unit}' if unit == '%' else (f'{s} {unit}' if unit else s)


def findings(chart, dim_label='', full_total=None):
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
                move = '升到' if it['delta'] > 0 else '降到' if it['delta'] < 0 else '一樣是'
                line = (f'{it["name"]}從上一期的 {_fmt(it["prev"], "%")} {move} {_fmt(it["value"], "%")}'
                        + (f',{word} {abs(it["delta"]):.1f} 個百分點' if it['delta'] else ''))
            else:
                line = (f'{it["name"]} {_fmt(it["value"], it["unit"])},比上一期 ({_fmt(it["prev"], it["unit"])}) '
                        + (f'{word} {_fmt(abs(it["delta"]), it["unit"])}{pct}' if it['delta'] else '一樣'))
            out.append(line + (';本期還沒走完,不能直接說成下滑' if it['partial'] and it['delta'] < 0 else ''))
        return out
    if len(chart.get('series') or []) > 1:
        return []
    data = (chart.get('series') or [{}])[0].get('data') or []
    unit = (chart.get('series') or [{}])[0].get('unit', '')
    cats = chart.get('categories') or []
    if not data or chart['type'] == 'line':
        if chart['type'] == 'line' and len(data) >= 2:
            hi = max(range(len(data)), key=lambda i: data[i] or 0)
            return [f'{chart["title"]}:最高是 {cats[hi]} ({_fmt(data[hi], unit)}),最近一期 {cats[-1]} {_fmt(data[-1], unit)}']
        return []
    if unit == '%':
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


def follow_ups(label, period, *, trend_ok=False, top=None, last_year_ok=False, limit=3):
    out = []
    if trend_ok:
        out.append(f'{label}最近六個月每月的變化')
    if top:
        out.append(f'{period}{top}的{label}明細')
    if last_year_ok and period:
        out.append(f'{period}{label}跟去年同期比')
    return out[:limit]
