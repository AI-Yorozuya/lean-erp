"""
智能助理評測:照題目用指定角色的身分問助理,自動判分。專案的管理指令 (assistant_eval) 只管找人、接自己的助理。

每題跑 repeat 次,全部都過才算這題過 (pass^k —— 同一題問三次答案不一樣,使用者就不會信它)。

題目檔是 JSON 陣列,放 repo 外 (標準答案是真實數字):
  [{"id": "usage_3m", "role": "ops",
    "turns": ["最近三個月LD框用量", "哪個月最多"],
    "checks": [                                   # 每一輪一個
      {"must_include": ["369", ["86.8", "86.8 米"]], "must_not_say": ["手冊沒"]},
      {"must_include": ["9月"], "must_not_say": ["單買.{0,10}9月最多"]}
    ]}]
  must_include:每一項都要出現;一項是陣列就是「其中一個出現就好」。比對前會拿掉千分位逗號和空白。
  must_not_say:正規表示式,任何一個對到就不過 (原文和拿掉空白的版本都比,「9 月」「9月」都抓得到)。
  expect:沒有自動判分的題目 (後台加進評測集的),結果標 needs_judge 給人或 Claude 對照判。

自動判分只看有沒有講到數字,講對講錯要評審看 (auto-grade 永遠全過不代表答對)。
"""
import json
import re
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor

_local = threading.local()


def norm(text: str) -> str:
    return re.sub(r'(?<=\d),(?=\d{3})', '', text or '').replace(' ', '').replace('　', '')


def grade(answer: str, check: dict) -> list:
    """回不過的原因;空陣列 = 過。"""
    text, problems = norm(answer), []
    for need in check.get('must_include') or []:
        options = need if isinstance(need, list) else [need]
        if not any(norm(o) in text for o in options):
            problems.append(f'少了「{" / ".join(options)}」')
    for pattern in check.get('must_not_say') or []:
        if re.search(pattern, answer or '') or re.search(pattern, text):
            problems.append(f'說了不該說的「{pattern}」')
    return problems


def p95(values):
    if not values:
        return None
    values = sorted(values)
    return values[min(len(values) - 1, int(len(values) * 0.95))]


def recording(original):
    """包住專案執行工具的函式 (name, args, ...):每條執行緒記自己這一輪叫了哪些工具
    (同時跑好幾題,不能各自去換全域函式)。"""
    def run(name, args, *rest, **kw):
        calls = getattr(_local, 'calls', None)
        if calls is not None:
            calls.append({'tool': name, 'args': args})
        return original(name, args, *rest, **kw)
    return run


def run_case(case, run_no, ask, errors=(Exception,), trace_of=None):
    """一題跑一次:新的對話 id,一輪一輪問,每輪照 checks 判分。
    ask(messages, conversation_id) → 助理的回覆 dict;errors:算成「這一輪失敗」的例外 (叫模型失敗);
    trace_of(res) → 這一輪的經過 (被擋下的呼叫、退回重答…),附進結果。"""
    cid = f'eval-{uuid.uuid4().hex[:16]}'
    messages, turns, passed = [], [], True
    checks = case.get('checks') or []
    for i, question in enumerate(case['turns']):
        messages.append({'role': 'user', 'content': question})
        calls = _local.calls = []
        started = time.monotonic()
        try:
            res = ask(messages, cid)
            answer = res.get('answer') or json.dumps(res.get('preview') or {}, ensure_ascii=False)
            error = ''
        except errors as e:
            res, answer, error = {}, '', str(e)
        seconds = round(time.monotonic() - started, 1)
        problems = ([f'錯誤:{error}'] if error else []) + grade(answer, checks[i] if i < len(checks) else {})
        passed = passed and not problems
        turns.append({'q': question, 'answer': answer, 'type': res.get('type'), 'tools': calls,
                      'route': res.get('route'), **((trace_of(res) or {}) if trace_of else {}),
                      'seconds': seconds, 'problems': problems,
                      'tokens': (res.get('usage') or {}).get('total_tokens')})
        messages.append({'role': 'assistant', 'content': answer})
    return {'id': case['id'], 'run': run_no, 'passed': passed, 'turns': turns}


def run_all(cases, ask_for, repeat=3, workers=1, variant='', **kw) -> dict:
    """ask_for(case) → 那一題用的 ask(messages, conversation_id) (照題目的 role 換人)。回 {'summary', 'results'}。"""
    jobs = [(c, i) for c in cases for i in range(repeat)]
    with ThreadPoolExecutor(max_workers=workers) as pool:
        runs = list(pool.map(lambda job: run_case(job[0], job[1], ask_for(job[0]), **kw), jobs))
    results = []
    for c in cases:
        mine = [r for r in runs if r['id'] == c['id']]
        results.append({'id': c['id'], 'role': c['role'], 'turns': c['turns'],
                        **({'expect': c['expect'], 'needs_judge': True} if c.get('expect') else {}),
                        'passed_all': all(r['passed'] for r in mine),
                        'passed_runs': sum(r['passed'] for r in mine), 'runs': mine})
    summary = {
        'variant': variant, 'cases': len(results), 'repeat': repeat,
        'pass_k': sum(r['passed_all'] for r in results),
        'pass_1_rate': round(sum(r['passed'] for r in runs) / max(len(runs), 1), 3),
        'p95_turn_seconds': p95([t['seconds'] for r in runs for t in r['turns']]),
    }
    return {'summary': summary, 'results': results}
