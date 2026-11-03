"""
一次提問的工具循環:問模型 → 模型要叫工具就執行 → 結果送回模型 → 直到它回答。

ToolLoop 管流程 (什麼時候一定要叫工具、什麼時候逼它回答、回空白怎麼辦、沒根據退回一次、叫工具的保險絲);
業務的事由專案繼承後覆寫這幾個掛勾:

  step(convo, tools, think, **kw)   叫模型 (專案自己的 chat;要開思考就用 think.answer_step)
  openai_tools(names)               工具名稱 → OpenAI tools 宣告
  execute(name, args)               執行一支查詢 / 待辦工具,回給模型看的 dict;要使用者挑的回 {'ask', 'choices'}
  prepare_args(name, args)          執行前補參數 (問句講了期間、模型沒帶)
  misuse(name, args)                問題跟查法明顯對不上時回一句指路的話 (擋下不執行)
  decorate(name, args, result)      結果送回模型前加註 (例:問的是系統沒有的資料)
  check(text, evidence, results)    回答裡沒根據的東西 (grounding.ungrounded 等);回清單
  finish(text)                      送出前最後一手 (稱呼)
  prepare_write / preview_write     寫入工具:不執行,先出預覽給使用者按確認
  remember(name, args, result, text) 查到的存進對話記憶

回給前端的格式:
  {'type': 'answer', 'answer': str, 'choices'?: [...], 'charts'?: [...], 'usage': {...}}
  {'type': 'confirm_required', 'tool': str, 'args': {...}, 'preview': {...}, 'usage': {...}}
"""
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
    """查詢全部失敗時回什麼:被擋是因為權限 / 範圍 (errors.Denied) 的,那句話就是答案;其他才回通用的查不到。"""
    return next((t['denied'] for t in reversed(trace.get('tools') or []) if t.get('denied')), ALL_FAILED_ANSWER)


def summaries_answer(summaries, charts, usage):
    """模型講不出來時的退路:照實說沒整理出回答,附查到的答案句 (只取前 3 句、標明是原始結果,不包裝成回答 ——
    包裝成回答會把不相干的數字當成答案倒出來)。"""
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
    first_keys = None      # 工具結果給模型看時排前面的鍵 (text.model_view);None = 預設
    shrinkable = None
    # 整題的時間上限 (秒;None = 不限):超過就不再查、不再想,下一步直接用查到的回答;
    # think_seconds = 剩不到這麼多秒就這一步不想 (想的那一步要留的時間)。
    # 專案的「一人一題」鎖要比 turn_seconds + 想的一步最壞 + 收尾一步長 (ns-erp 第三次評估:思考步最壞 180 秒 = 鎖的期限)
    turn_seconds = None
    think_seconds = 0
    no_access_answer = '這個功能目前沒有開放給你的部門使用,有需要請聯絡管理員。'

    def __init__(self, convo, active, allowed, registry, trace, question='', evidence=(), memory_text='',
                 force_first=False, think=False, think_every_step=False, guard=None, seed=()):
        """convo:system + 對話;active:這一句給的工具;allowed:這個人能用的全部工具 (錯誤指去別支時補給它);
        registry:工具登記 {名稱: {'kind': 'read' / 'action' / 'write', ...}};evidence:防編造的根據
        (使用者的話、先前的回答、對話記憶);memory_text:對話記憶的文字 (查到的根據也算它);
        force_first:第一步一定要叫工具;think:寫結論那幾步先想;think_every_step:選工具那幾步也想;
        seed:程式先組好、有把握的查詢 [(工具, 參數)]:當成模型第一步叫的工具直接執行 (prepare_args、misuse、guard、
        decorate 走同一條路),模型從結果開始寫,省掉「叫模型把組好的查法抄成工具呼叫」那一步 (ns-erp 架構評估 2.3,2026-11-02);
        只放查詢類,工具照樣開著讓模型補查、換條件。有 seed 時 force_first 不用。"""
        self.convo, self.active, self.allowed, self.registry, self.trace = convo, set(active), allowed, registry, trace
        self.question, self.memory_text = question, memory_text
        self.evidence = list(evidence)
        self.tool_texts = []     # 這一輪的工具結果 (頁名、品項檢查只認這些和記憶,不認使用者自己的話)
        self.force_first, self.think, self.think_every_step = force_first, think, think_every_step
        self.seed = [(n, a) for n, a in seed if (registry.get(n) or {}).get('kind') != 'write']
        self.guard = guard or CallGuard()
        self.usage, self.charts, self.summaries = {}, [], []
        self.tools = self.openai_tools(self.active)

    # ---- 掛勾 (專案覆寫) ----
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
        """回答帶給前端的其他欄位 (圖表、分類)。"""
        return {'charts': self.charts} if self.charts else {}

    def answer_ready(self) -> bool:
        """模型沒寫補充句時,程式這邊已經組好回答了嗎 (回答主幹):是就照 finish('') 回,不退回「沒能整理出回答」。"""
        return False

    # ---- 流程 ----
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
                # 整題超過時間:這一步直接用查到的回答,不再叫工具、不想
                force_answer = True
                trace['timed_out'] = round(time.monotonic() - started, 1)
            think_ok = left > self.think_seconds
            if round_no == 0 and self.seed:
                # 程式先組好的查詢:不叫模型,直接當成它這一步叫的工具 (下面的流程一樣:補參數、擋錯用、執行、記根據)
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
                # 最後一步不能再叫工具,要它用已經查到的回答 —— 不然只能把查到的原始結果整串丟給使用者
                res = self.step(self.convo, self.tools, self.think and round_no > 0 and think_ok, tool_choice='none')
            else:
                res = self.step(self.convo, self.tools, self.think and round_no > 0 and think_ok)
            merge_usage(usage, res['usage'])
            msg = res['message']
            calls = msg.get('tool_calls') or []

            if not calls:
                raw = (msg.get('content') or '').strip()
                if leaked_call(raw) and not nudged and self.tools and round_no < self.max_rounds - 2:
                    # 想叫工具但格式壞了 (呼叫原文寫成文字):提醒一次,下一步一定要正式叫工具
                    nudged = True
                    force_next = True
                    self._nudge('剛才的工具呼叫沒有成功,請用正式的工具呼叫再查一次,不要把呼叫寫進回答。')
                    continue
                text = clean_answer(raw)
                if only_announces(text):
                    text = ''  # 「我來查…:」這種宣告句不是回答,當空白處理
                results_text = '\n'.join(self.tool_texts + [self.memory_text])
                unsupported = self.check(text, '\n'.join(self.evidence), results_text) if text else []
                late = 'timed_out' in trace   # 整題超過時間:不再退回重答、不再提醒重查,照現在有的回
                if unsupported and not regrounded and not late:
                    # 退回去一次:講清楚哪些沒根據,要它先查或拿掉 (只退一次,免得來回卡住)。
                    # 不把剛才那版放回對話:模型看得到自己那版就會道歉、說「我剛才講錯」,使用者根本沒看過
                    regrounded = True
                    trace['regrounded'] = unsupported
                    logger.info('[lean_assistant] 回答有沒根據的 %s,退回重答', unsupported)
                    self.convo.append({'role': 'user', 'content': (
                        f'(系統檢查,不是使用者說的) 回答前注意:這些內容在查到的資料、手冊段落裡找不到,不能講:'
                        f'{"、".join(unsupported)}。數字只講工具給的 (合計、佔比、每月張數工具都有算);頁名只用手冊段落裡的;'
                        '需要就再查,查不到就照實說查不到。現在回答使用者上面那個問題。')})
                    continue
                if unsupported and all_failed(trace):
                    # 查詢全部失敗卻給了數字:那些數字一定不是查到的,不送
                    trace['unverified'] = unsupported
                    trace['fallback'] = 'all_failed'
                    return {'type': 'answer', 'usage': usage, 'answer': failed_answer(trace)}
                if unsupported:
                    # 重答還是沒根據:照原樣送出、附一句請以系統為準,標成待處理給人看 (不拿掉句子、不改寫)
                    logger.info('[lean_assistant] 重答還是沒根據 %s,照送並標記', unsupported)
                    trace['unverified'] = unsupported
                    text = f'{text}\n\n{UNVERIFIED_NOTE}'
                if text or self.answer_ready():
                    # 補充句空白 (模型沒有要補的) 但回答主幹已經組好:照主幹回,不丟掉 (ns-erp 第三次評估)
                    return {'type': 'answer', 'answer': self.finish(text), 'usage': usage, **self.answer_extra()}
                if all_failed(trace) and fail_nudges < 2 and round_no < self.max_rounds - 2 and not late:
                    # 查詢報錯就放棄:要它照錯誤說明改參數再查 —— 最多提醒兩次
                    fail_nudges += 1
                    force_next = True
                    self._nudge('剛才的查詢報錯了,照錯誤訊息的說明改參數再查一次。')
                    continue
                if (self.summaries or any(not t.get('error') for t in trace['tools'])) and not nudged and not late:
                    # 已經查到東西 (含手冊段落) 卻回空白:要它用查到的回答一次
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

            # 寫入工具 → 不執行,先 preview,回 confirm_required (一次只處理一個寫入)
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
                    # 參數格式錯是模型的事:退回給它改了再送 (不讓「items 要是陣列」出現在對話裡)
                    self.convo.append({'role': 'assistant', 'content': msg.get('content') or '', 'tool_calls': [write]})
                    self.convo.append({'role': 'tool', 'tool_call_id': write.get('id') or name,
                                       'content': json.dumps({'error': str(e)}, ensure_ascii=False)})
                    trace['tools'].append({'tool': name, 'args': args, 'error': str(e)})
                    continue
                except ToolError as e:
                    # 要使用者回答的 (缺客戶名、清單挑哪一個):直接問他,附候選按鈕
                    return {'type': 'answer', 'answer': str(e), 'choices': getattr(e, 'choices', []), 'usage': usage}
                return {'type': 'confirm_required', 'tool': name, 'args': args, 'preview': preview, 'usage': usage}

            # 全部是查詢 / 待辦 → 逐一執行,結果塞回對話讓模型彙整
            step = {'role': 'assistant', 'content': msg.get('content') or '', 'tool_calls': calls}
            reasoning = msg.get('reasoning_content') or msg.get('reasoning')
            if reasoning:
                # 開思考時把想過的帶回去,下一步接著想 (範本會放回 <think>);欄位一定要叫 reasoning ——
                # vLLM 不讀 reasoning_content (用 /tokenize 實測)
                step['reasoning'] = reasoning
            self.convo.append(step)
            step_reasons = []  # 這一步每個呼叫:'new' 正常 / 'seen' 同樣的原因剛剛被擋過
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
                    # 查手冊的詞彙對照也看使用者原本的問句 (不放進參數:參數會被檢查、會記進紀錄)
                    token = CURRENT_QUESTION.set(self.question)
                    try:
                        result = ({'error': '參數不是合法的 JSON,請重新呼叫。'} if args is None
                                  else {'error': misuse} if misuse else self.execute(name, args))
                    finally:
                        CURRENT_QUESTION.reset(token)
                    if isinstance(result, dict) and result.get('ask'):
                        # 名稱對到好幾個 / 對不太到:直接問使用者、附候選按鈕,不讓模型自己挑一個
                        trace['tools'].append({'tool': name, 'args': args, 'error': '', 'ask': result['ask']})
                        return {'type': 'answer', 'answer': result['ask'], 'choices': result.get('choices') or [],
                                'usage': usage}
                    result, tag = self.guard.after(name, asked_args, sig, result)
                    if tag:
                        step_reasons.append(tag)
                    if isinstance(result, dict) and result.get('error'):
                        # 錯誤指去別支工具 (這個人有、這一題分類沒給):下一步加給它
                        extra = {t for t in self.allowed if t not in self.active and t in str(result['error'])}
                        if extra:
                            self.active |= extra
                            self.tools = self.openai_tools(self.active)
                            trace.setdefault('added_tools', []).extend(sorted(extra))
                denied = result.pop('denied', '') if isinstance(result, dict) else ''   # 給使用者的那句不給模型看 (它看 error)
                result = self.decorate(name, args, result)
                if isinstance(result, dict):
                    # 一個結果可以附一張 (chart) 或好幾張 (charts:分析圖的前幾名 + 佔比)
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
                # 先組好的查詢全被擋下 / 報錯:下一步一定要模型自己再查 (原本 force_first 保證第一步有真的查詢;
                # 不強迫它會拿錯誤訊息憑空回答)
                force_next = True
                trace['seed_failed'] = True
            if step_reasons and all(r == 'seen' for r in step_reasons):
                # 這一步每個呼叫都是同一個錯重犯:下一步不給再叫工具,用查到的回答
                force_answer = True

        # 工具叫了好幾輪還沒講出來:有查到的就直接列,不丟一句「未能彙整」
        trace['fallback'] = 'max_rounds'
        if self.summaries and not all_failed(trace):
            return summaries_answer(self.summaries, self.charts, usage)
        return {'type': 'answer', 'answer': '查詢完成,但 AI 未能彙整出回覆,請換個方式再問一次。', 'usage': usage}
