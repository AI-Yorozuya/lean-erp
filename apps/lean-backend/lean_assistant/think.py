import time

from .llm import LLMError

# 外部限制：Qwen3 的思考預算收尾句，照技術報告原文，模型讀到就停止思考、直接回答 https://arxiv.org/abs/2505.09388
THINK_END = ('\n\nConsidering the limited time by the user, I have to give the solution based on the thinking '
             'directly now.\n')


# 外部限制：續寫時範本已經接上 </think>，vLLM 的 qwen3 reasoning parser 在生成的文字裡找不到 </think>，把整段回答放進 reasoning 欄、content 留空
def _salvage(msg: dict, thought: str) -> bool:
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
    if res is not None and not msg.get('tool_calls') and (
            res['finish_reason'] == 'length' or (reasoning and not content.strip())):
        step['forced'] = 'answer' if content.strip() else 'thinking'
        # 外部限制：vLLM 只把 reasoning 欄放回範本，reasoning_content 會被默默丟掉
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
        step['fallback'] = 'length' if res['finish_reason'] == 'length' else 'empty'
        res = None
    step['seconds'] = round(time.monotonic() - started, 1)
    if res is not None:
        step['tokens'] = (res['usage'] or {}).get('completion_tokens')
        step['finish'] = res['finish_reason']
    trace.setdefault('think', []).append(step)
    return res if res is not None else chat(convo, tools, **kw)
