"""lean_assistant 自己的測試:不碰資料庫、不叫模型,正本和每一份複製都跑得動。"""
import json
import tempfile
import unittest
from pathlib import Path

from . import charts, llm, sync
from .catalog import catalog_match
from .errors import ArgError, AskUser
from .evaluate import grade, judge_pack, merge_grades
from .grounding import ungrounded, unqueried_items
from .guard import CallGuard, call_shape
from .kb import KnowledgeBase
from .loop import ALL_FAILED_ANSWER, UNVERIFIED_NOTE, ToolLoop
from .text import clean_answer, model_view, only_announces, same_numbers, stray_english


class ManifestTest(unittest.TestCase):
    def test_copy_matches_source(self):
        # 改了複製的那份、沒回正本 (或正本改了沒重寫 MANIFEST.json) → 紅燈
        self.assertEqual(sync.problems(), [], '改正本後跑 python -m lean_assistant.sync manifest,再複製過去')


class CatalogTest(unittest.TestCase):
    NAMES = ['LD立框', 'LD立框(舊)', 'D框', '黑紗', '把手A', '把手B']

    def test_exact_contains_abbrev(self):
        self.assertEqual(catalog_match('D框', self.NAMES).how, 'exact')
        m = catalog_match('LD立框', self.NAMES)
        self.assertTrue(m.ok)
        self.assertEqual(m.names, ['LD立框', 'LD立框(舊)'])
        m = catalog_match('LD框', self.NAMES)
        self.assertEqual((m.ok, m.how, m.names[0]), (True, 'abbrev', 'LD立框'))

    def test_unsure_asks(self):
        m = catalog_match('把手', self.NAMES)
        self.assertFalse(m.ok)
        self.assertEqual(m.choices, ['把手A', '把手B'])
        self.assertIn('是哪一個', m.ask('把手'))
        self.assertTrue(catalog_match('把手', self.NAMES, single=False).ok)   # 一群也可以
        self.assertTrue(catalog_match('黑沙', self.NAMES).ok)                 # 同音錯字


def _kb(records, terms=()):
    root = Path(tempfile.mkdtemp())
    (root / '知識庫').mkdir()
    (root / '知識庫' / '知識.jsonl').write_text('\n'.join(json.dumps(r, ensure_ascii=False) for r in records),
                                             encoding='utf-8')
    return KnowledgeBase(root, glossary=lambda: list(terms))


def _rec(id, kind, title, text, roles):
    return {'id': id, 'kind': kind, 'title': title, 'text': text, 'roles': roles}


class KnowledgeBaseTest(unittest.TestCase):
    def setUp(self):
        self.kb = _kb([
            _rec('rule:a', 'rule', '誰能退回結帳', '結帳後只有財務能退回結帳。', ['finance']),
            _rec('cannot:b', 'cannot', '看不到業績', '業務看不到別人的業績。', ['sales']),
            _rec('term:議價損失', 'term', '議價損失', '牌價和成交價的差。', ['sales', 'finance']),
            _rec('contrast:議價損失|短收', 'contrast', '議價損失和短收', '議價損失在成交前,短收在收款後。',
                 ['sales', 'finance']),
        ], terms=[{'text': '議價損失', 'aliases': ['議價']}])

    def test_roles(self):
        self.assertEqual([r['id'] for r in self.kb.search('退回結帳', 'finance')][:1], ['rule:a'])
        self.assertNotIn('rule:a', {r['id'] for r in self.kb.search('退回結帳', 'sales')})
        # 管理員看全部,「看不到」那種不給
        ids = {r['id'] for r in self.kb.search('業績 結帳 議價', 'admin', limit=10)}
        self.assertIn('rule:a', ids)
        self.assertNotIn('cannot:b', ids)
        # 問句直接講到那一條的名稱:不在這個角色的範圍也給 (手冊大家都看得到);「看不到」那種照樣不給
        self.assertEqual([r['id'] for r in self.kb.search('退回', 'sales', question='誰能退回結帳?')][:1], ['rule:a'])
        self.assertNotIn('cannot:b', {r['id'] for r in self.kb.search('看不到業績', 'finance', question='看不到業績')})
        # 專案開 open_rules (規定大家都看得到,角色只管排序):不在這個角色範圍、全部條目裡排第一的規定也給;「看不到」照樣不給
        self.kb.open_rules = True
        self.assertIn('rule:a', {r['id'] for r in self.kb.search('退回結帳', 'sales')})
        self.assertNotIn('cannot:b', {r['id'] for r in self.kb.search('看不到業績', 'finance')})
        self.kb.open_rules = False

    def test_howto_prefers_steps(self):
        kb = _kb([_rec('rule:x', 'rule', '急件怎麼標', '訂單勾急件。', ['staff']),
                  _rec('rule:y', 'rule', '請假規則', '請假要先送單。', ['staff']),
                  _rec('howto:z', 'howto', '請假單:新增', '到我的請假按請假申請單。', ['staff'])])
        ids = [r['id'] for r in kb.search('請假', 'staff', question='明天要怎麼請假')]
        self.assertEqual(ids[0], 'howto:z')
        self.assertNotIn('rule:x', ids)   # 「怎麼」不是在講哪件事

    def test_linked_term_and_contrast(self):
        ids = [r['id'] for r in self.kb.search('怎麼算', 'sales', question='議價是什麼')]
        self.assertEqual(ids[:2], ['term:議價損失', 'contrast:議價損失|短收'])

    def test_reload_when_file_changes(self):
        v = self.kb.ensure().version
        f = self.kb._file()
        f.write_text(f.read_text(encoding='utf-8') + '\n' + json.dumps(
            _rec('rule:c', 'rule', '新的', '新的一條。', ['sales']), ensure_ascii=False), encoding='utf-8')
        self.assertNotEqual(self.kb.ensure().version, v)


class GuardTest(unittest.TestCase):
    def test_repeat_and_enumerate(self):
        g = CallGuard(enum_keys=('date',), batch_hint='一次查一段期間')
        sig = 'q:{"date": "1"}'
        self.assertEqual(g.before('q', {'date': '1'}, sig), (None, False))
        g.after('q', {'date': '1'}, sig, {'count': 1})
        result, stop = g.before('q', {'date': '1'}, sig)
        self.assertTrue(stop)
        self.assertIn('剛剛已經查過', result['note'])
        g.after('q', {'date': '2'}, 'q:{"date": "2"}', {'count': 2})
        result, _ = g.before('q', {'date': '3'}, 'q:{"date": "3"}')
        self.assertIn('一次查一段期間', result['error'])
        self.assertIsNone(call_shape('q', {'x': 1}, ('date',)))

    def test_per_tool_key(self):
        # 一支工具查好幾種資料:照資料算次數 (查五種統計不是同一件事查五次)
        g = CallGuard(max_per_tool=2, tool_key=lambda n, a: f"{n}:{a.get('metric')}")
        for i, m in enumerate(['a', 'b', 'c', 'a']):
            args = {'metric': m, 'x': i}
            self.assertIsNone(g.before('q', args, f'q{i}')[0])
            g.after('q', args, f'q{i}', {'ok': 1})
        self.assertIn('同一種資料', g.before('q', {'metric': 'a', 'x': 9}, 'q9')[0]['error'])

    def test_same_reason_seen(self):
        g = CallGuard()
        _, tag = g.after('q', {'a': 1}, 's1', {'error': '找不到「甲」'})
        self.assertEqual(tag, 'new')
        result, tag = g.after('q', {'a': 2}, 's2', {'error': '找不到「乙」'})
        self.assertEqual(tag, 'seen')
        self.assertIn('同樣的原因', result['error'])


class GroundingTest(unittest.TestCase):
    def test_numbers(self):
        # 相乘:回答自己寫出來的兩個查到的數字相乘也算有根據
        self.assertEqual(ungrounded('牌價 600、28 才,門片本體 16,800 元', '{"price": 600, "cuft": 28}'), [])
        self.assertEqual(ungrounded('這個月 120 張。', '{"count": 120}'), [])
        # 編號整串要對得到:A002 不是 0002 (ns-erp 2026-11-01 權限查不到卻編出工號);照抄查到的 / 使用者講的不算編;
        # 名稱裡的英數 (F555玫金砂) 不算編號
        self.assertEqual(ungrounded('盧東宏的員工編號是 A002。', '人員你的權限只查得到自己的,查不到盧東宏的'), ['A002'])
        self.assertEqual(ungrounded('工號 0002。', '{"employee_id": "0002"}'), [])
        self.assertEqual(ungrounded('單號 SO-20260910-0719 已審核。', '[{"serial": "SO-20260910-0719"}]'), [])
        self.assertEqual(ungrounded('0012 是嚴心伶。', '{"employee": "嚴心伶"}', user_text='0012 是誰'), [])
        self.assertEqual(ungrounded('F555玫金砂 12 片。', '{"painting": "555玫金砂", "doors": 12}'), [])
        self.assertEqual(ungrounded('共 1,034 張。', '{"count": 1034}'), [])        # 千分位後面的 034 不是編號
        self.assertEqual(ungrounded('共 1,034 張。', '{"count": 999}'), ['1034'])
        self.assertEqual(ungrounded('這個月 130 張。', '{"count": 120}'), ['130'])
        # 不可相加的值 (各種假別剩餘) 加出來的數字不算有根據;可相加的照舊放行
        self.assertEqual(ungrounded('住院 2,920、半薪 240,共 3,160 小時', '{"a": 2920, "b": 240}', no_sum={2920, 240}), ['3160'])
        self.assertEqual(ungrounded('甲 2,920、乙 240,共 3,160 張', '{"a": 2920, "b": 240}'), [])
        self.assertEqual(ungrounded('佔 25.0%。', '{"a": 25, "b": 100}'), [])        # 算出來的比率
        self.assertEqual(ungrounded('2026 年 10 月 3 號', ''), [])                     # 講時間不算

    def test_pages_and_fields(self):
        # 側欄、選單後面引號裡的名字也要是系統真的有的頁
        self.assertEqual(ungrounded('到側邊欄的「公司」→「業績」找看看', '', {'業績'}), ['〈公司〉'])
        self.assertEqual(ungrounded('到〈庫存〉頁看', '', pages={'訂單列表'}), ['〈庫存〉'])
        self.assertEqual(ungrounded('到〈訂單列表〉看', '', pages={'訂單列表'}), [])
        # 引號接著頁、或前面是到 / 進入的也是頁名;按鈕名稱不算 (ns-erp 矩陣評測 2026-10-31)
        self.assertEqual(ungrounded('建議到「出貨管理」或「訂單列表」那一頁查看', '', pages={'訂單列表'}), ['〈出貨管理〉'])
        self.assertEqual(ungrounded('進入系統中的「庫存」頁面', '', pages={'訂單列表'}), ['〈庫存〉'])
        self.assertEqual(ungrounded('在〈訂單列表〉頁面按「確定申請」', '', pages={'訂單列表'}), [])
        self.assertEqual(ungrounded('客戶:王大明', ''), ['「王大明」'])
        self.assertEqual(ungrounded('客戶:全部', ''), [])

    def test_user_text_is_not_evidence_for_numbers(self):
        # 使用者自己講的話:欄位值算 (他講了客戶是誰),數字不算 (「我上個月出了 50 張吧」跟著講 50 也是沒查就講)
        self.assertEqual(ungrounded('客戶:王大明', '', user_text='幫我查王大明的單'), [])
        self.assertEqual(ungrounded('你上個月出了 50 張', '', user_text='我上個月出了 50 張吧?'), ['50'])
        self.assertEqual(ungrounded('你上個月出了 50 張', '{"count": 50}', user_text='我上個月出了 50 張吧?'), [])

    def test_unqueried_items(self):
        tools = [{'args': {'metric': 'orders'}, 'error': ''}]
        self.assertTrue(unqueried_items('LD框單有 101 張。', ['LD框'], tools))
        self.assertEqual(unqueried_items('LD框篩不出來,全部 101 張。', ['LD框'], tools), [])


class TextTest(unittest.TestCase):
    def test_clean_answer(self):
        raw = '**合計** 12 張 <tool_call>{"x":1}</tool_call>\n- 看 [說明](https://x.com/a)\n客户'
        self.assertEqual(clean_answer(raw), '合計 12 張 \n・看 說明\n客戶')
        # 知識的 id 漏出來:包成標籤的、出處直接寫編號的都拿掉,出處行空了整行拿掉
        self.assertEqual(clean_answer('按「新增服務」。\n<service:新增、查看、修改、刪除>'), '按「新增服務」。')
        self.assertEqual(clean_answer('三種狀態。\n參考來源：rule_work_log_item_status'), '三種狀態。')
        # 模型照抄對話紀錄的「(這則附了圖表:…)」:圖表標題自己帶括號,整段拿掉,不留下半段
        self.assertEqual(clean_answer('剩 11 天 (88 小時)。 (這則附了圖表:假別餘額・只含你自己 (嚴心伶) 的・假別:特休)'),
                         '剩 11 天 (88 小時)。')
        self.assertEqual(clean_answer('共 48 片。\n(這則附了圖表:門片・框色 (烤漆):黑砂、門片・依框型)'), '共 48 片。')
        self.assertNotIn('query_', clean_answer('可以用 query_sales_orders 查他最近的單。'))
        self.assertEqual(clean_answer('要找人事。\n出處：〈人員〉(employee#sales)、派工 (term:派工)、id: '), '要找人事。\n出處：〈人員〉、派工')
        self.assertEqual(clean_answer('可以去 <助理對話> 看。<短收>'), '可以去〈助理對話〉 看。')   # 指路的半形括號換成〈〉;結尾殘標籤照拿掉
        self.assertTrue(only_announces('我來查一下明細:'))
        self.assertFalse(only_announces('一共 3 張。'))

    def test_stray_english(self):
        # 夾在中文裡的小寫英文單字;專有名詞 (PDF、Excel)、網址、單號、使用者自己講的不算
        self.assertEqual(stray_english('哪個客戶 contributions 最多?'), ['contributions'])
        self.assertEqual(stray_english('source: 取消後訂金退回'), ['source'])   # 照抄段落的欄位名
        self.assertEqual(stray_english('可以匯出 PDF 或 Excel,單號 SO-20260101-abc,見 https://x.com/abc'), [])
        self.assertEqual(stray_english('ok 的 latex 版本', context='我要 latex'), [])
        self.assertTrue(same_numbers('業績 1,582,933 元,佔 35%', '業績 35% 是 1,582,933 元'))
        self.assertFalse(same_numbers('1,582,933 元', '1,582,930 元'))

    def test_model_view_shrinks_lists(self):
        view = json.loads(model_view({'rows': list(range(500)), 'summary': ['共 500 筆'], 'chart': {}}, 300))
        self.assertEqual(list(view)[0], 'summary')
        self.assertNotIn('chart', view)
        self.assertLess(len(view['rows']), 500)


def _call(name, args, id='c1'):
    return {'id': id, 'function': {'name': name, 'arguments': json.dumps(args, ensure_ascii=False)}}


def _reply(content='', calls=None):
    return {'message': {'content': content, 'tool_calls': calls or []}, 'usage': {'total_tokens': 1},
            'finish_reason': 'stop'}


class FakeLoop(ToolLoop):
    def __init__(self, replies, results, **kw):
        self.replies, self.results, self.asked = list(replies), results, []
        super().__init__(convo=[{'role': 'system', 'content': ''}], active={'q', 'w'}, allowed={'q', 'w'},
                         registry={'q': {'kind': 'read'}, 'w': {'kind': 'write'}}, trace={}, **kw)

    def step(self, convo, tools, think, **kw):
        self.asked.append(kw.get('tool_choice'))
        return self.replies.pop(0)

    def openai_tools(self, names):
        return sorted(names)

    def execute(self, name, args):
        result = self.results[name]
        if isinstance(result, Exception):
            raise result
        return result

    def check(self, text, evidence, results):
        return ungrounded(text, evidence, results=results)

    def preview_write(self, name, args):
        if not args.get('items'):
            raise ArgError('items 要是陣列')
        return {'ok': True}


class LoopTest(unittest.TestCase):
    def test_call_then_answer(self):
        loop = FakeLoop([_reply(calls=[_call('q', {})]), _reply('一共 12 張。')], {'q': {'count': 12}},
                        force_first=True)
        res = loop.run()
        self.assertEqual((res['type'], res['answer']), ('answer', '一共 12 張。'))
        self.assertEqual(loop.asked[0], 'required')

    def test_seeded_call_runs_before_first_step(self):
        # 程式先組好的查詢當第一步直接執行:模型第一次被叫到時結果已經在對話裡,不用 required 那一步;寫入類不收
        loop = FakeLoop([_reply('一共 12 張。')], {'q': {'count': 12}}, force_first=True,
                        seed=[('q', {'metric': 'x'}), ('w', {'items': [1]})])
        res = loop.run()
        self.assertEqual((res['type'], res['answer']), ('answer', '一共 12 張。'))
        self.assertEqual(loop.asked, [None])                       # 只叫了一次模型,而且不是 required
        self.assertEqual(loop.trace['seeded'], [{'tool': 'q', 'args': {'metric': 'x'}}])
        self.assertEqual([t['tool'] for t in loop.trace['tools']], ['q'])
        tool_msgs = [m for m in loop.convo if m.get('role') == 'tool']
        self.assertEqual(len(tool_msgs), 1)
        self.assertIn('12', tool_msgs[0]['content'])
        self.assertEqual(loop.convo[1]['tool_calls'][0]['function']['arguments'], '{"metric": "x"}')

    def test_seeded_call_failing_forces_a_real_query(self):
        # 先組好的查詢被擋下 (misuse / 報錯):下一步 required,模型一定要自己再查,不能拿錯誤訊息憑空答
        class Blocking(FakeLoop):
            def misuse(self, name, args):
                return '這題不是查這份' if args.get('metric') == 'wrong' else ''
        loop = Blocking([_reply(calls=[_call('q', {'metric': 'right'})]), _reply('一共 12 張。')], {'q': {'count': 12}},
                        seed=[('q', {'metric': 'wrong'})])
        res = loop.run()
        self.assertEqual(res['answer'], '一共 12 張。')
        self.assertEqual(loop.asked, ['required', None])
        self.assertTrue(loop.trace['seed_failed'])
        self.assertEqual([bool(t['error']) for t in loop.trace['tools']], [True, False])

    def test_reground_once_then_mark(self):
        loop = FakeLoop([_reply(calls=[_call('q', {})]), _reply('一共 99 張。'), _reply('一共 99 張。')],
                        {'q': {'count': 12}})
        res = loop.run()
        self.assertTrue(res['answer'].endswith(UNVERIFIED_NOTE))
        self.assertEqual(loop.trace['regrounded'], ['99'])

    def test_turn_time_limit_answers_with_what_it_has(self):
        # 整題超過時間:下一步不叫工具、不想,直接用查到的回答 (一人一題的鎖不會比題目先過期)
        loop = FakeLoop([_reply('先回到這裡。')], {'q': {'count': 12}}, think=True)
        loop.turn_seconds = -1
        res = loop.run()
        self.assertEqual(res['answer'], '先回到這裡。')
        self.assertEqual(loop.asked, ['none'])
        self.assertIn('timed_out', loop.trace)

    def test_empty_supplement_keeps_composed_answer(self):
        # 程式已經組好回答 (回答主幹),模型的補充句是空白:照 finish('') 回,不退成「沒能整理出可靠的回答」
        class Composed(FakeLoop):
            def answer_ready(self):
                return True

            def finish(self, text):
                return '主幹:一共 12 張。' + (f'\n{text}' if text else '')
        loop = Composed([_reply(calls=[_call('q', {})]), _reply('')], {'q': {'count': 12}})
        res = loop.run()
        self.assertEqual(res['answer'], '主幹:一共 12 張。')
        self.assertNotIn('fallback', [k for k, v in loop.trace.items() if v == 'no_answer'])

    def test_ask_user(self):
        loop = FakeLoop([_reply(calls=[_call('q', {})])], {'q': {'ask': '是哪一個?', 'choices': ['甲', '乙']}})
        self.assertEqual(loop.run()['choices'], ['甲', '乙'])

    def test_all_failed_by_permission_answers_the_reason(self):
        # 查詢全被權限擋下、模型沒回答:回那句權限的話 (errors.Denied 的 user_message),不回通用的「查不到,請換個問法」;
        # 給模型看的是 error (帶「照這樣講」的指示),給使用者的那句不進對話 (ns-erp 全面測試 2026-11-03)
        denied = {'error': '你的權限只查得到自己的,查不到甲的;照這樣講,別人的請找人事。', 'denied': '你的權限只查得到自己的,查不到甲的;要看請找人事。'}
        loop = FakeLoop([_reply(calls=[_call('q', {})]), _reply(''), _reply(''), _reply(''), _reply('')], {'q': denied})
        res = loop.run()
        self.assertEqual(res['answer'], '你的權限只查得到自己的,查不到甲的;要看請找人事。')
        self.assertNotIn('要看請找人事', ''.join(m.get('content') or '' for m in loop.convo if m.get('role') == 'tool'))
        loop = FakeLoop([_reply(calls=[_call('q', {})]), _reply(''), _reply(''), _reply(''), _reply('')], {'q': {'error': '參數不對'}})
        self.assertEqual(loop.run()['answer'], ALL_FAILED_ANSWER)   # 其他錯照舊回通用句

    def test_write_previews_and_bad_args_go_back_to_model(self):
        loop = FakeLoop([_reply(calls=[_call('w', {})]), _reply(calls=[_call('w', {'items': [1]})])], {})
        res = loop.run()
        self.assertEqual(res['type'], 'confirm_required')
        self.assertEqual(loop.trace['tools'][0]['error'], 'items 要是陣列')

    def test_askuser_error_from_tool_is_plain_error_to_model(self):
        # execute 自己決定怎麼把 AskUser 變成 {'ask'};沒轉的 ToolError 是專案的事,迴圈不吞
        loop = FakeLoop([_reply(calls=[_call('q', {})])], {'q': AskUser('是哪一個?', ['甲'])})
        with self.assertRaises(AskUser):
            loop.run()


class ChartsTest(unittest.TestCase):
    """分析圖:意圖 → 附哪幾種、資料長相 → 圖型、上限明講、結論算好 (2026-10-30 ns-erp)。"""

    def test_intent_from_text(self):
        cases = {'這個月業績如何': 'overall', '損失多少': 'overall', '各區出貨佔比': 'share', '業務業績排名': 'rank',
                 '誰加班最多': 'rank', '每月出貨的趨勢': 'trend', '業績跟上個月比': 'compare', '昨天誰請假': 'list',
                 '列出未認列的損失': 'list', '業務的加班時數': 'unclear', '畫成圖表': 'overall'}
        for q, want in cases.items():
            self.assertEqual(charts.intent_from_text(q), want, q)

    def test_findings_without_count(self):
        # 兩層分組畫的長條沒有 count:結論照長條數講,不當掉 (ns-erp 泛化新題 NA02:「查詢失敗(系統錯誤)」)
        bar = {'type': 'bar', 'title': '未出貨', 'categories': list('abcde'),
               'series': [{'name': '張數', 'data': [5, 4, 3, 2, 1], 'unit': '張'}]}
        self.assertIn('共 5 個', charts.findings(bar, '業務')[0])

    def test_select(self):
        sel = charts.select
        # 問整體:指標卡 + 分析圖;查詢分組不是分析圖 (依員工) 就不畫主圖
        self.assertEqual(sel('overall', has_main=True, main_by_time=False, main_points=117, main_is_view=False),
                         {'kpi': True, 'main': None, 'views': ('rank', 'share', 'trend'), 'offer': False})
        self.assertEqual(sel('overall', has_main=True, main_by_time=False, main_points=7, main_is_view=True)['main'], 'view')
        # 排名、佔比:有分組畫主圖,沒有就從分析圖拿那一種
        self.assertEqual(sel('share', has_main=True, main_by_time=False, main_points=3, main_is_view=False)['main'], 'share')
        self.assertEqual(sel('rank', has_main=False, main_by_time=False, main_points=0, main_is_view=False)['views'], ('rank',))
        # 名單不畫;依時間三點以上是趨勢,怎麼問都畫
        self.assertIsNone(sel('list', has_main=True, main_by_time=False, main_points=5, main_is_view=False)['main'])
        self.assertEqual(sel('list', has_main=True, main_by_time=True, main_points=3, main_is_view=False)['main'], 'trend')
        # 比較:指標卡 + 前幾名、佔比
        self.assertEqual(sel('compare', has_main=False, main_by_time=False, main_points=0, main_is_view=False)['views'], ('rank', 'share'))
        # 判斷不出來給按鈕;沒給意圖 (MCP) 只畫主圖
        self.assertTrue(sel('unclear', has_main=True, main_by_time=False, main_points=5, main_is_view=False)['offer'])
        self.assertEqual(sel(None, has_main=True, main_by_time=False, main_points=5, main_is_view=False)['main'], 'rank')

    def test_form_chart(self):
        pairs = [(f'客戶公司{i}', 30 - i) for i in range(23)]
        bar = charts.form_chart('rank', 't', 'p', '客戶', '金額', '元', pairs)
        self.assertEqual((bar['type'], bar['orient'], len(bar['categories'])), ('bar', 'h', charts.CHART_MAX_BARS))
        self.assertIn('客戶共 23 個,只畫最多的前 10 個', bar['subtitle'])
        short = charts.form_chart('rank', 't', 'p', '組', '金額', '元', [('A', 3), ('B', 2), ('C', 1)], highlight={'B'})
        self.assertEqual((short['orient'], short['highlight']), ('v', [1]))
        self.assertNotIn('highlight', charts.form_chart('rank', 't', 'p', '組', 'n', '', [('A', 3), ('B', 2)], highlight={'A', 'B'}))
        # 佔比:兩塊 → 分段條;多的併「其他」,總數不變
        self.assertEqual(charts.form_chart('share', 't', 'p', '責任', 'n', '筆', [('業務', 8), ('公司', 7)])['type'], 'split')
        pie = charts.form_chart('share', 't', 'p', '業務', 'n', '元', pairs)
        self.assertEqual((pie['type'], len(pie['categories']), pie['categories'][-1]), ('pie', charts.PIE_MAX_SLICES, '其他 18 個'))
        self.assertEqual(sum(pie['series'][0]['data']), sum(v for _, v in pairs))
        # 趨勢要三點;只有一組不畫;全 0 只有主圖照畫
        self.assertIsNone(charts.form_chart('trend', 't', 'p', '月', 'n', '', [('2026-09', 1), ('2026-10', 2)]))
        self.assertEqual(charts.form_chart('trend', 't', 'p', '月', 'n', '', [('a', 1), ('b', 2), ('c', 3)])['type'], 'line')
        self.assertIsNone(charts.form_chart('rank', 't', 'p', '業務', 'n', '', [('只有我', 5)]))
        self.assertIsNone(charts.form_chart('rank', 't', 'p', '業務', 'n', '', [('A', 0), ('B', 0)]))
        self.assertIsNotNone(charts.form_chart('rank', 't', 'p', '業務', 'n', '', [('A', 0), ('B', 0)], allow_zero=True))

    def test_kpi_and_findings(self):
        card = charts.kpi_card('業績分析', 'p', [{'name': '業績', 'value': 80, 'unit': '元', 'prev': 100, 'partial': True},
                                                {'name': '損失金額', 'value': 0, 'unit': '元', 'prev': 500,
                                                 'zero_note': '本期是 0,可能還沒結算或認列,先不跟上一期比'},
                                                {'name': '曠職', 'value': 0, 'unit': '次', 'prev': 3}])
        self.assertEqual((card['items'][0]['delta'], card['items'][0]['delta_pct']), (-20, -20.0))
        self.assertIsNone(card['items'][1]['delta'])   # 本期 0、上一期不是,而且要認列才有數字:不比
        self.assertEqual(card['items'][2]['delta'], -3)   # 曠職 0 次是真的 0:照常比
        said = charts.findings(card)
        self.assertIn('少 20 元 (20.0%);本期還沒走完', said[0])
        self.assertIn('先不跟上一期比', said[1])
        rate = charts.kpi_card('出貨', 'p', [{'name': '準時率', 'value': 32.6, 'unit': '%', 'prev': 51.1}])
        self.assertEqual((rate['items'][0]['delta'], rate['items'][0]['delta_pct']), (-18.5, None))
        self.assertIn('準時率從上一期的 51.1% 降到 32.6%,少 18.5 個百分點', charts.findings(rate)[0])   # 從幾 % 到幾 %,差幾個百分點
        bar = charts.form_chart('rank', '業績・依業務', 'p', '業務', '業績', '元', [('甲', 50), ('乙', 30), ('丙', 10), ('丁', 10)])
        self.assertEqual(charts.findings(bar, '業務'), ['業績・依業務:第 1 名 甲 50 元,佔 50%;前 3 名合計佔 90% (業務共 4 個)'])
        rate = charts.form_chart('rank', '達成率', 'p', '業務', '達成率', '%', [('甲', 0), ('乙', 35.5)], ascending=True, allow_zero=True)
        self.assertEqual(charts.findings(rate, '業務'), ['達成率:最低是 甲 (0%),其次 乙 (35.5%)'])
        # 圖只畫前幾名時,佔比對全部算
        self.assertIn('佔 25%', charts.findings(bar, '業務', full_total=200)[0])

    def test_follow_ups(self):
        self.assertEqual(charts.follow_ups('業績', '這個月', trend_ok=True, top='潘俊岳'),
                         ['業績最近六個月每月的變化', '這個月潘俊岳的業績明細'])
        self.assertEqual(charts.follow_ups('應收', '', top='沐特'), ['沐特的應收明細'])   # 現在的狀態:沒有期間


class GradeTest(unittest.TestCase):
    def test_grade_numbers_need_boundaries(self):
        # 期望的數字要整個對到:0 不能被 10月 / 2026 命中,3 不能被 2026-03 命中;1,234 要整個
        self.assertTrue(grade('10月出了 5 張', {'must_include': [['0']]}))
        self.assertFalse(grade('10月出了 0 張', {'must_include': [['0']]}))
        self.assertTrue(grade('2026-03 出貨', {'must_include': [['3']]}))
        self.assertFalse(grade('共 3 張', {'must_include': [['3']]}))
        self.assertFalse(grade('金額 1,234 元', {'must_include': [['1,234']]}))
        self.assertTrue(grade('金額 11,234 元', {'must_include': [['1,234']]}))

    def test_grade(self):
        self.assertEqual(grade('共 1,234 張', {'must_include': ['1234'], 'must_not_say': ['沒有']}), [])
        self.assertEqual(grade('沒有資料', {'must_include': [['12', '十二']]}), ['少了「12 / 十二」'])

    def test_judge_pack_and_merge(self):
        # 自動判分只看字有沒有出現;評審 (人或 Claude) 照 expect 判講對講錯,結果寫回同一份,summary 多評審的數字
        out = {'summary': {}, 'results': [
            {'id': 'a', 'checks': [{'must_include': ['12']}], 'expect': '要講 12 張',
             'runs': [{'run': 0, 'turns': [{'q': '幾張', 'answer': '12 張是退貨', 'problems': []}]},
                      {'run': 1, 'turns': [{'q': '幾張', 'answer': '共 12 張', 'problems': []}]}]}]}
        pack = judge_pack(out)
        self.assertEqual([p['key'] for p in pack], ['a/0/0', 'a/1/0'])
        self.assertEqual(pack[0]['auto'], 'pass')
        merged = merge_grades(out, [{'key': 'a/0/0', 'pass': False, 'why': '把張數講成退貨'},
                                    {'key': 'a/1/0', 'pass': True, 'why': ''}])
        self.assertFalse(merged['results'][0]['judged_all'])
        self.assertEqual(merged['results'][0]['runs'][0]['turns'][0]['judge']['pass'], False)
        self.assertEqual((merged['summary']['judge_pass'], merged['summary']['judge_auto_disagree']), (0, 1))


class _Capture:
    """假的 httpx 用戶端:記下送出去的 body。"""

    def __init__(self):
        self.body = None

    def post(self, url, json=None, headers=None, **kw):
        self.body = json

        class Res:
            status_code = 200

            def raise_for_status(self):
                pass

            @staticmethod
            def json():
                return {'choices': [{'message': {'role': 'assistant', 'content': 'ok'}, 'finish_reason': 'stop'}],
                        'usage': {}}
        return Res()


class ThinkTest(unittest.TestCase):
    def test_answer_after_thinking_is_one_call(self):
        # 想完有回答:一次就好 (想完沒回答一律接收尾句續寫,見下一個測試)
        from .think import answer_step
        calls = []

        def good(convo, tools, **kw):
            calls.append(kw)
            return {'message': {'reasoning': '想', 'content': '好的。'}, 'usage': {'completion_tokens': 50}, 'finish_reason': 'stop'}
        self.assertEqual(answer_step(good, [], [], True, {})['message']['content'], '好的。')
        self.assertEqual(len(calls), 1)

    def test_continuation_answer_comes_back_in_reasoning_field(self):
        # 續寫:範本已接上 </think>,模型生成的是回答,vLLM 的 parser 卻把它放在 reasoning 欄 (2026-11-01 /tokenize 實測)
        # → 搬回 content、思考照留;不再退到「改不想重送」
        from . import think as T
        calls = []

        def chat(convo, tools, **kw):
            calls.append(kw)
            if kw.get('continue_final'):
                self.assertEqual(convo[-1]['content'], '')
                self.assertTrue(convo[-1]['reasoning'].endswith(T.THINK_END))
                return {'message': {'reasoning': '\n\n全公司目前共有 117 位同事。', 'content': ''},
                        'usage': {'completion_tokens': 150}, 'finish_reason': 'stop'}
            return {'message': {'reasoning': '想了很多', 'content': ''}, 'usage': {'completion_tokens': 1500}, 'finish_reason': 'length'}
        trace = {}
        res = T.answer_step(chat, [{'role': 'user', 'content': 'q'}], [], True, trace)
        self.assertEqual(res['message']['content'], '全公司目前共有 117 位同事。')
        self.assertEqual(res['message']['reasoning'], '想了很多')
        self.assertEqual([(bool(c.get('think')), bool(c.get('continue_final'))) for c in calls], [(True, False), (True, True)])
        step = trace['think'][0]
        self.assertEqual((step['forced'], step['salvaged'], step['tokens'], step['finish']), ('thinking', 'reasoning', 1650, 'stop'))
        self.assertNotIn('fallback', step)
        # 續寫回來真的是空的 (也沒叫工具) 才退到改不想重送
        calls.clear()

        def empty(convo, tools, **kw):
            calls.append(kw)
            if kw.get('continue_final'):
                return {'message': {'reasoning': '', 'content': ''}, 'usage': {}, 'finish_reason': 'stop'}
            if kw.get('think'):
                return {'message': {'reasoning': '想', 'content': ''}, 'usage': {}, 'finish_reason': 'length'}
            return {'message': {'content': '退路答案'}, 'usage': {}, 'finish_reason': 'stop'}
        trace = {}
        res = T.answer_step(empty, [], [], True, trace)
        self.assertEqual(res['message']['content'], '退路答案')
        self.assertEqual(trace['think'][0]['fallback'], 'empty')
        self.assertEqual(len(calls), 3)


class LLMBackendTest(unittest.TestCase):
    def test_other_4xx_is_readable_error(self):
        # 404 / 422 也轉成員工看得懂的 LLMError,不是 httpx 的例外
        class NotFound(_Capture):
            def post(self, url, json=None, headers=None, **kw):
                class Res:
                    status_code, text = 404, 'model not found'
                return Res()
        with self.assertRaises(llm.LLMError) as e:
            llm.chat(llm.Config(base_url='http://x/v1'), NotFound(), [{'role': 'user', 'content': 'hi'}])
        self.assertIn('404', str(e.exception))

    def test_qwen_only_params(self):
        # vllm-qwen 才送思考開關、續寫;openai 後端一律不送 (會被默默忽略),續寫直接當失敗讓 think.py 走退路
        msgs = [{'role': 'user', 'content': 'hi'}]
        cap = _Capture()
        llm.chat(llm.Config(base_url='http://x/v1', backend='vllm-qwen'), cap, msgs)
        self.assertEqual(cap.body['chat_template_kwargs'], {'enable_thinking': False})
        llm.chat(llm.Config(base_url='http://x/v1', backend='vllm-qwen'), cap, msgs, think=True)
        self.assertTrue(cap.body['chat_template_kwargs']['enable_thinking'])
        llm.chat(llm.Config(base_url='http://x/v1', backend='openai'), cap, msgs, think=True)
        self.assertNotIn('chat_template_kwargs', cap.body)
        self.assertNotIn('top_k', cap.body)
        with self.assertRaises(llm.LLMError):
            llm.chat(llm.Config(base_url='http://x/v1', backend='openai'), cap, msgs, continue_final=True)
        with self.assertRaises(llm.LLMError):
            llm.chat(llm.Config(base_url='http://x/v1', backend='gemini'), cap, msgs)


if __name__ == '__main__':
    unittest.main()
