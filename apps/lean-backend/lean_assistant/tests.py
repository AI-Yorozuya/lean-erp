"""lean_assistant 自己的測試:不碰資料庫、不叫模型,正本和每一份複製都跑得動。"""
import json
import tempfile
import unittest
from pathlib import Path

from . import sync
from .catalog import catalog_match
from .errors import ArgError, AskUser
from .evaluate import grade
from .grounding import ungrounded, unqueried_items
from .guard import CallGuard, call_shape
from .kb import KnowledgeBase
from .loop import UNVERIFIED_NOTE, ToolLoop
from .text import clean_answer, model_view, only_announces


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
        self.assertEqual(ungrounded('這個月 130 張。', '{"count": 120}'), ['130'])
        self.assertEqual(ungrounded('佔 25.0%。', '{"a": 25, "b": 100}'), [])        # 算出來的比率
        self.assertEqual(ungrounded('2026 年 10 月 3 號', ''), [])                     # 講時間不算

    def test_pages_and_fields(self):
        # 側欄、選單後面引號裡的名字也要是系統真的有的頁
        self.assertEqual(ungrounded('到側邊欄的「公司」→「業績」找看看', '', {'業績'}), ['〈公司〉'])
        self.assertEqual(ungrounded('到〈庫存〉頁看', '', pages={'訂單列表'}), ['〈庫存〉'])
        self.assertEqual(ungrounded('到〈訂單列表〉看', '', pages={'訂單列表'}), [])
        self.assertEqual(ungrounded('客戶:王大明', ''), ['「王大明」'])
        self.assertEqual(ungrounded('客戶:全部', ''), [])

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
        self.assertNotIn('query_', clean_answer('可以用 query_sales_orders 查他最近的單。'))
        self.assertEqual(clean_answer('要找人事。\n出處：〈人員〉(employee#sales)、派工 (term:派工)、id: '), '要找人事。\n出處：〈人員〉、派工')
        self.assertEqual(clean_answer('可以去 <助理對話> 看。<短收>'), '可以去〈助理對話〉 看。')   # 指路的半形括號換成〈〉;結尾殘標籤照拿掉
        self.assertTrue(only_announces('我來查一下明細:'))
        self.assertFalse(only_announces('一共 3 張。'))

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

    def test_reground_once_then_mark(self):
        loop = FakeLoop([_reply(calls=[_call('q', {})]), _reply('一共 99 張。'), _reply('一共 99 張。')],
                        {'q': {'count': 12}})
        res = loop.run()
        self.assertTrue(res['answer'].endswith(UNVERIFIED_NOTE))
        self.assertEqual(loop.trace['regrounded'], ['99'])

    def test_ask_user(self):
        loop = FakeLoop([_reply(calls=[_call('q', {})])], {'q': {'ask': '是哪一個?', 'choices': ['甲', '乙']}})
        self.assertEqual(loop.run()['choices'], ['甲', '乙'])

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


class GradeTest(unittest.TestCase):
    def test_grade(self):
        self.assertEqual(grade('共 1,234 張', {'must_include': ['1234'], 'must_not_say': ['沒有']}), [])
        self.assertEqual(grade('沒有資料', {'must_include': [['12', '十二']]}), ['少了「12 / 十二」'])


if __name__ == '__main__':
    unittest.main()
