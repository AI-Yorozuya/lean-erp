"""寫結論那一步要不要先想:思考有預算,用完就接官方收尾句讓模型照想到的直接回答。"""
import time

from .llm import LLMError

# Qwen3 官方的思考預算收尾句 (技術報告 thinking budget):想到預算時接這句,模型就照目前想到的直接回答
THINK_END = ('\n\nConsidering the limited time by the user, I have to give the solution based on the thinking '
             'directly now.\n')
# 想完沒回答 (用完預算、或想了卻沒寫) 要不要接收尾句續寫。
# 2026-11-01 統計 ns-erp 1,702 則對話:續寫 110 次「content 全空」,一度以為續寫從沒成功;同日用 /tokenize 查到真相:
# 範本把 reasoning 放回去時已經接上 </think>,模型生成的其實就是回答,但 vLLM 的 qwen3 reasoning parser 在生成的
# 文字裡找不到 </think>,把整段回答歸到 reasoning 欄 (實抓一例:reasoning 是完整的 182 字回答、content 空)。
# 所以續寫的結果要從 reasoning 欄撿回來 (_salvage)。撿回後 A/B 實測 (預算壓到 300 / 120 token、同 24 題各跑兩邊):
# 續寫 9 次全部撿回完整正確的回答、0 次退路;用完預算的那一步 A (續寫) 3~5 秒、B (改不想重送) 1.8 秒 + 重送 1.5~3 秒,
# 時間打平,但 A 留住想過的內容 (prod 原案例 B 重送花了 12.9 秒)。所以開著。
CONTINUE_ON_BUDGET = True


def _salvage(msg: dict, thought: str) -> bool:
    """續寫回來的訊息:範本已經把 <think>…</think> 關掉,模型生成的全是回答,但 vLLM 的 reasoning parser 在生成文字裡
    找不到 </think>,把回答整段放進 reasoning 欄、content 空。沒叫工具、content 空、reasoning 有字 → 那就是回答,
    搬回 content;reasoning 改放原本想的內容 (對話紀錄照常留思考)。有搬回 True。"""
    if msg.get('tool_calls') or (msg.get('content') or '').strip():
        return False
    text = (msg.get('reasoning') or msg.get('reasoning_content') or '').strip()
    if not text:
        return False
    msg['content'] = text
    msg.pop('reasoning_content', None)
    msg['reasoning'] = thought
    return True


def answer_step(chat, convo, tools, think, trace, **kw) -> dict:
    """chat:專案的 chat(messages, tools, think=, continue_final=, **kw)。think 就先想再答。
    思考用完預算 → 接收尾句讓它接著回答 (不重想);回答寫到一半被切 → 用想好的內容重寫一份;
    連線失敗、續寫也不行 → 同一步改不想再送一次 (不讓員工空等)。每一步的經過記在 trace['think']。"""
    if not think:
        return chat(convo, tools, **kw)
    started = time.monotonic()
    step = {}
    try:
        res = chat(convo, tools, think=True, **kw)
    except LLMError as e:
        step['fallback'] = str(e)[:80]
        res = None
    msg = res['message'] if res is not None else {}
    reasoning = msg.get('reasoning') or msg.get('reasoning_content') or ''
    content = msg.get('content') or ''
    # 用完思考預算 (length),或被重複偵測停在思考裡 (有想、沒回答、沒叫工具) → 收尾續寫
    if res is not None and not msg.get('tool_calls') and (
            res['finish_reason'] == 'length' or (reasoning and not content.strip())) and not CONTINUE_ON_BUDGET:
        # 想完沒回答:不續寫 (從來沒成功過),直接改不想重送;記下想了多少、花多久
        step.update(forced='skipped', think_tokens=(res['usage'] or {}).get('completion_tokens'), finish=res['finish_reason'])
        res = None
    elif res is not None and not msg.get('tool_calls') and (
            res['finish_reason'] == 'length' or (reasoning and not content.strip())):
        step['forced'] = 'answer' if content.strip() else 'thinking'
        # vLLM 只把 reasoning 這個欄位放回範本 (reasoning_content 會被默默丟掉,用 /tokenize 實測)。
        # 回答寫到一半被切:不從半句接 (模型會從頭再寫一遍、前後重複),思考已經想完,
        # 用想好的內容重寫一份完整的回答;還在想就接官方收尾句
        partial = {'role': 'assistant', 'content': '',
                   'reasoning': reasoning + ('' if content.strip() else THINK_END)}
        try:
            more = chat(convo + [partial], tools, think=True, continue_final=True, **kw)
            more['usage'] = {k: (res['usage'] or {}).get(k, 0) + (more['usage'] or {}).get(k, 0)
                             for k in set(res['usage'] or {}) | set(more['usage'] or {})
                             if isinstance((more['usage'] or {}).get(k, 0), int)}
            if _salvage(more['message'], reasoning):
                step['salvaged'] = 'reasoning'
            res = more
        except LLMError as e:
            step['fallback'] = str(e)[:80]
            res = None
    if res is not None and not (res['message'].get('content') or '').strip() and not res['message'].get('tool_calls'):
        # 收尾續寫後還是沒回答、也沒叫工具:改不想再送一次
        step['fallback'] = 'length' if res['finish_reason'] == 'length' else 'empty'
        res = None
    if res is None and step.get('forced') == 'skipped':
        step['fallback'] = 'empty'
    step['seconds'] = round(time.monotonic() - started, 1)
    if res is not None:
        step['tokens'] = (res['usage'] or {}).get('completion_tokens')
        step['finish'] = res['finish_reason']  # 回答被切掉時看得出是誰停的
    trace.setdefault('think', []).append(step)
    return res if res is not None else chat(convo, tools, **kw)
