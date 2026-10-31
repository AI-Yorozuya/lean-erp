"""寫結論那一步要不要先想:思考有預算,用完就接官方收尾句讓模型照想到的直接回答。"""
import time

from .llm import LLMError

# Qwen3 官方的思考預算收尾句 (技術報告 thinking budget):想到預算時接這句,模型就照目前想到的直接回答
THINK_END = ('\n\nConsidering the limited time by the user, I have to give the solution based on the thinking '
             'directly now.\n')
# 想完沒回答 (用完預算、或想了卻沒寫) 要不要接收尾句續寫:ns-erp 1,702 則對話裡續寫試了 110 次、沒有一次寫出回答
# (98 次回空白、7 次改叫工具、4 次重寫也空白),每次多花 10~15 秒;成功的思考 p90 只有 640 token、超過 1,200 的不到 1%,
# 想到 1,500 預算幾乎都是在打轉。所以預設不續寫、直接改不想重送;vLLM / 範本修好續寫再打開 (2026-11-01 全面統計)
CONTINUE_ON_BUDGET = False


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
