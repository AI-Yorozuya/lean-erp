import json
import logging
import time

from .errors import ArgError, ToolError
from .guard import CallGuard
from .kb import CURRENT_QUESTION
from .text import clean_answer, leaked_call, model_view, only_announces

logger = logging.getLogger(__name__)

MAX_TOOL_ROUNDS = 6
MAX_TOOL_RESULT_CHARS = 6000
ALL_FAILED_ANSWER = '這個問題我用現有的查詢查不到 (查詢條件都不適用),請換個問法,或到系統對應的頁面看。'
UNVERIFIED_NOTE = '(這則回答有些內容助理對不到查詢結果,請以系統畫面為準;已回報給管理員檢查。)'


def parse_args(raw):
    if isinstance(raw, dict):
        return raw
    try:
        value = json.loads(raw or '{}')
        return value if isinstance(value, dict) else {}
    except (TypeError, ValueError):
        return None


def merge_usage(total, usage):
    for k in ('prompt_tokens', 'completion_tokens', 'total_tokens'):
        total[k] = total.get(k, 0) + (usage.get(k) or 0)


def all_failed(trace) -> bool:
    tools = trace.get('tools') or []
    return bool(tools) and all(t.get('error') for t in tools)


def failed_answer(trace) -> str:
    return next((t['denied'] for t in reversed(trace.get('tools') or []) if t.get('denied')), ALL_FAILED_ANSWER)


def summaries_answer(summaries, charts, usage):
    lines = list(dict.fromkeys(summaries))[:3]
    answer = {'type': 'answer', 'usage': usage,
              'answer': '這題我沒能整理出可靠的回答,請換個問法再問一次。我查過的資料 (不一定是你要的):\n'
                        + '\n'.join(f'・{x}' for x in lines)}
    if charts:
        answer['charts'] = charts
    return answer


class ToolLoop:
    max_rounds = MAX_TOOL_ROUNDS
    max_result_chars = MAX_TOOL_RESULT_CHARS
    first_keys = None
    shrinkable = None
    turn_seconds = None
    think_seconds = 0
    no_access_answer = '這個功能目前沒有開放給你的部門使用,有需要請聯絡管理員。'

    def __init__(self, convo, active, allowed, registry, trace, question='', evidence=(), memory_text='',
                 force_first=False, think=False, think_every_step=False, guard=None, seed=()):
        self.convo, self.active, self.allowed, self.registry, self.trace = convo, set(active), allowed, registry, trace
        self.question, self.memory_text = question, memory_text
        self.evidence = list(evidence)
        self.tool_texts = []
        self.force_first, self.think, self.think_every_step = force_first, think, think_every_step
        self.seed = [(n, a) for n, a in seed if (registry.get(n) or {}).get('kind') != 'write']
        self.guard = guard or CallGuard()
        self.usage, self.charts, self.summaries = {}, [], []
        self.tools = self.openai_tools(self.active)

    def step(self, convo, tools, think, **kw) -> dict:
        raise NotImplementedError

    def openai_tools(self, names) -> list:
        raise NotImplementedError

    def execute(self, name, args) -> dict:
        raise NotImplementedError

    def prepare_args(self, name, args):
        return args

    def misuse(self, name, args) -> str:
        return ''

    def decorate(self, name, args, result):
        return result

    def check(self, text, evidence, results) -> list:
        return []

    def finish(self, text) -> str:
        return text

    def prepare_write(self, name, args):
        return args

    def preview_write(self, name, args):
        raise ToolError('這個寫入工具沒有預覽。')

    def remember(self, name, args, result, text):
        pass

    def answer_extra(self) -> dict:
        return {'charts': self.charts} if self.charts else {}

    def answer_ready(self) -> bool:
        return False

    def _nudge(self, text):
        self.convo.append({'role': 'user', 'content': f'(系統提醒,不是使用者說的) {text}'})

    def _time_left(self, started) -> float:
        return float('inf') if not self.turn_seconds else self.turn_seconds - (time.monotonic() - started)

    def run(self) -> dict:
        trace, usage = self.trace, self.usage
        trace.setdefault('tools', [])
        force_next = fail_nudges = 0
        force_answer = nudged = regrounded = False
        started = time.monotonic()
        for round_no in range(self.max_rounds):
            left = self._time_left(started)
            if left <= 0 and not force_answer:
                force_answer = True
                trace['timed_out'] = round(time.monotonic() - started, 1)
            think_ok = left > self.think_seconds
            if round_no == 0 and self.seed:
                calls = [{'id': f'seed{i}', 'type': 'function',
                          'function': {'name': n, 'arguments': json.dumps(a, ensure_ascii=False)}}
                         for i, (n, a) in enumerate(self.seed)]
                res = {'usage': {}, 'finish_reason': 'tool_calls',
                       'message': {'role': 'assistant', 'content': '', 'tool_calls': calls}}
                trace['seeded'] = [{'tool': n, 'args': a} for n, a in self.seed]
            elif (round_no == 0 and self.force_first) or force_next:
                force_next = False
                res = self.step(self.convo, self.tools, self.think and self.think_every_step and think_ok, tool_choice='required')
            elif round_no == self.max_rounds - 1 or force_answer:
                res = self.step(self.convo, self.tools, self.think and round_no > 0 and think_ok, tool_choice='none')
            else:
                res = self.step(self.convo, self.tools, self.think and round_no > 0 and think_ok)
            merge_usage(usage, res['usage'])
            msg = res['message']
            calls = msg.get('tool_calls') or []

            if not calls:
                raw = (msg.get('content') or '').strip()
                if leaked_call(raw) and not nudged and self.tools and round_no < self.max_rounds - 2:
                    nudged = True
                    force_next = True
                    self._nudge('剛才的工具呼叫沒有成功,請用正式的工具呼叫再查一次,不要把呼叫寫進回答。')
                    continue
                text = clean_answer(raw)
                if only_announces(text):
                    text = ''
                results_text = '\n'.join(self.tool_texts + [self.memory_text])
                unsupported = self.check(text, '\n'.join(self.evidence), results_text) if text else []
                late = 'timed_out' in trace
                if unsupported and not regrounded and not late:
                    regrounded = True
                    trace['regrounded'] = unsupported
                    logger.info('[lean_assistant] 回答有沒根據的 %s,退回重答', unsupported)
                    self.convo.append({'role': 'user', 'content': (
                        f'(系統檢查,不是使用者說的) 回答前注意:這些內容在查到的資料、手冊段落裡找不到,不能講:'
                        f'{"、".join(unsupported)}。數字只講工具給的 (合計、佔比、每月張數工具都有算);頁名只用手冊段落裡的;'
                        '需要就再查,查不到就照實說查不到。現在回答使用者上面那個問題。')})
                    continue
                if unsupported and all_failed(trace):
                    trace['unverified'] = unsupported
                    trace['fallback'] = 'all_failed'
                    return {'type': 'answer', 'usage': usage, 'answer': failed_answer(trace)}
                if unsupported:
                    logger.info('[lean_assistant] 重答還是沒根據 %s,照送並標記', unsupported)
                    trace['unverified'] = unsupported
                    text = f'{text}\n\n{UNVERIFIED_NOTE}'
                if text or self.answer_ready():
                    return {'type': 'answer', 'answer': self.finish(text), 'usage': usage, **self.answer_extra()}
                if all_failed(trace) and fail_nudges < 2 and round_no < self.max_rounds - 2 and not late:
                    fail_nudges += 1
                    force_next = True
                    self._nudge('剛才的查詢報錯了,照錯誤訊息的說明改參數再查一次。')
                    continue
                if (self.summaries or any(not t.get('error') for t in trace['tools'])) and not nudged and not late:
                    nudged = True
                    self._nudge('上面已經查到資料了,現在直接用查到的資料回答使用者的問題;查不到的部分照實說。')
                    continue
                trace['fallback'] = 'no_answer'
                if self.summaries and not all_failed(trace):
                    return summaries_answer(self.summaries, self.charts, usage)
                if all_failed(trace):
                    return {'type': 'answer', 'usage': usage, 'answer': failed_answer(trace)}
                if res['finish_reason'] == 'length':
                    return {'type': 'answer', 'answer': 'AI 回應太長被截斷了,請把問題問得更具體一點。', 'usage': usage}
                return {'type': 'answer', 'answer': 'AI 暫時沒有回應,請換個說法或再試一次。', 'usage': usage}

            write = next((c for c in calls
                          if (self.registry.get(c['function']['name']) or {}).get('kind') == 'write'), None)
            if write:
                name = write['function']['name']
                if name not in self.allowed:
                    return {'type': 'answer', 'usage': usage, 'answer': self.no_access_answer}
                args = self.prepare_write(name, parse_args(write['function'].get('arguments')) or {})
                try:
                    preview = self.preview_write(name, args)
                except ArgError as e:
                    self.convo.append({'role': 'assistant', 'content': msg.get('content') or '', 'tool_calls': [write]})
                    self.convo.append({'role': 'tool', 'tool_call_id': write.get('id') or name,
                                       'content': json.dumps({'error': str(e)}, ensure_ascii=False)})
                    trace['tools'].append({'tool': name, 'args': args, 'error': str(e)})
                    continue
                except ToolError as e:
                    return {'type': 'answer', 'answer': str(e), 'choices': getattr(e, 'choices', []), 'usage': usage}
                return {'type': 'confirm_required', 'tool': name, 'args': args, 'preview': preview, 'usage': usage}

            step = {'role': 'assistant', 'content': msg.get('content') or '', 'tool_calls': calls}
            reasoning = msg.get('reasoning_content') or msg.get('reasoning')
            if reasoning:
                # 外部限制：vLLM 只把 reasoning 欄放回範本，reasoning_content 會被默默丟掉
                step['reasoning'] = reasoning
            self.convo.append(step)
            step_reasons = []
            for c in calls:
                name = c['function']['name']
                args = parse_args(c['function'].get('arguments'))
                sig = f'{name}:{json.dumps(args, ensure_ascii=False, sort_keys=True)}'
                asked_args = args
                result, stop = self.guard.before(name, args, sig)
                force_answer = force_answer or stop
                if result is None:
                    args = self.prepare_args(name, args)
                    misuse = self.misuse(name, args)
                    token = CURRENT_QUESTION.set(self.question)
                    try:
                        result = ({'error': '參數不是合法的 JSON,請重新呼叫。'} if args is None
                                  else {'error': misuse} if misuse else self.execute(name, args))
                    finally:
                        CURRENT_QUESTION.reset(token)
                    if isinstance(result, dict) and result.get('ask'):
                        trace['tools'].append({'tool': name, 'args': args, 'error': '', 'ask': result['ask']})
                        return {'type': 'answer', 'answer': result['ask'], 'choices': result.get('choices') or [],
                                'usage': usage}
                    result, tag = self.guard.after(name, asked_args, sig, result)
                    if tag:
                        step_reasons.append(tag)
                    if isinstance(result, dict) and result.get('error'):
                        extra = {t for t in self.allowed if t not in self.active and t in str(result['error'])}
                        if extra:
                            self.active |= extra
                            self.tools = self.openai_tools(self.active)
                            trace.setdefault('added_tools', []).extend(sorted(extra))
                denied = result.pop('denied', '') if isinstance(result, dict) else ''
                result = self.decorate(name, args, result)
                if isinstance(result, dict):
                    self.charts += ([result['chart']] if result.get('chart') else []) + list(result.get('charts') or [])
                if isinstance(result, dict) and (result.get('answer') or isinstance(result.get('summary'), list)):
                    self.summaries.append(str(result.get('answer') or result['summary'][0]))
                full = json.dumps(result, ensure_ascii=False, default=str)
                text = model_view(result, self.max_result_chars,
                                  *((self.first_keys, self.shrinkable) if self.first_keys else ()))
                self.convo.append({'role': 'tool', 'tool_call_id': c.get('id') or name, 'content': text})
                self.evidence.append(full)
                self.tool_texts.append(full)
                trace['tools'].append({
                    'tool': name, 'args': args,
                    'error': (result or {}).get('error', '') if isinstance(result, dict) else '',
                    'empty': bool(isinstance(result, dict) and result.get('empty')),
                    'denied': denied,
                    'covers': result.get('covers', '') if isinstance(result, dict) else '',
                    'summary': result.get('summary') if isinstance(result, dict) and isinstance(result.get('summary'), list)
                    else None,
                })
                if args is not None and 'error' not in result:
                    self.remember(name, args, result, text)

            if round_no == 0 and self.seed and calls and all(t.get('error') for t in trace['tools'][-len(calls):]):
                force_next = True
                trace['seed_failed'] = True
            if step_reasons and all(r == 'seen' for r in step_reasons):
                force_answer = True

        trace['fallback'] = 'max_rounds'
        if self.summaries and not all_failed(trace):
            return summaries_answer(self.summaries, self.charts, usage)
        return {'type': 'answer', 'answer': '查詢完成,但 AI 未能彙整出回覆,請換個方式再問一次。', 'usage': usage}
