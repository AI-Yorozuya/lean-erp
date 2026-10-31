"""寫結論那一步要不要先想:思考有預算,用完就接官方收尾句讓模型照想到的直接回答。"""
import time

from .llm import LLMError

# Qwen3 官方的思考預算收尾句 (技術報告 thinking budget):想到預算時接這句,模型就照目前想到的直接回答
THINK_END = ('\n\nConsidering the limited time by the user, I have to give the solution based on the thinking '
             'directly now.\n')
# 收尾續寫最多幾個 token:只剩寫答案,800 夠 (回答平均 200~500);接了收尾句還在想的,到這裡就停、改不想重送
CONTINUE_MAX_TOKENS = 800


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
            res['finish_reason'] == 'length' or (reasoning and not content.strip())):
        step['forced'] = 'answer' if content.strip() else 'thinking'
        # vLLM 只把 reasoning 這個欄位放回範本 (reasoning_content 會被默默丟掉,用 /tokenize 實測)。
        # 回答寫到一半被切:不從半句接 (模型會從頭再寫一遍、前後重複),思考已經想完,
        # 用想好的內容重寫一份完整的回答;還在想就接官方收尾句
        partial = {'role': 'assistant', 'content': '',
                   'reasoning': reasoning + ('' if content.strip() else THINK_END)}
        try:
            # 續寫只給 CONTINUE_MAX_TOKENS:接了收尾句還在想的模型會一路想到上限、最後回空白再改不想重送
            # (ns-erp prod 2026-10-31:一則 24 秒、本機 1,659 則裡 96 則走到這條);上限小,白想的時間就有底
            more = chat(convo + [partial], tools, think=True, continue_final=True,
                        **{**kw, 'max_tokens': min(kw.get('max_tokens') or CONTINUE_MAX_TOKENS, CONTINUE_MAX_TOKENS)})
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
    step['seconds'] = round(time.monotonic() - started, 1)
    if res is not None:
        step['tokens'] = (res['usage'] or {}).get('completion_tokens')
        step['finish'] = res['finish_reason']  # 回答被切掉時看得出是誰停的
    trace.setdefault('think', []).append(step)
    return res if res is not None else chat(convo, tools, **kw)
