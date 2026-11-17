import json
import re
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor

_local = threading.local()


def norm(text: str) -> str:
    text = re.sub(r'(?<=\d),(?=\d{3})', '', text or '')
    text = re.sub(r'(?<=\d)[ 　]+(?=\d)', '|', text)
    return text.replace(' ', '').replace('　', '')


def grade(answer: str, check: dict) -> list:
    text, problems = norm(answer), []

    def found(o):
        o = norm(o)
        if re.fullmatch(r'[\d,]+(?:\.\d+)?', o):
            return re.search(r'(?<![\d.,])' + re.escape(o) + r'(?![\d.,])', text) is not None
        return o in text

    for need in check.get('must_include') or []:
        options = need if isinstance(need, list) else [need]
        if not any(found(o) for o in options):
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
    def run(name, args, *rest, **kw):
        calls = getattr(_local, 'calls', None)
        if calls is not None:
            calls.append({'tool': name, 'args': args})
        return original(name, args, *rest, **kw)
    return run


def run_case(case, run_no, ask, errors=(Exception,), trace_of=None):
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
    jobs = [(c, i) for c in cases for i in range(repeat)]
    with ThreadPoolExecutor(max_workers=workers) as pool:
        runs = list(pool.map(lambda job: run_case(job[0], job[1], ask_for(job[0]), **kw), jobs))
    results = []
    for c in cases:
        mine = [r for r in runs if r['id'] == c['id']]
        results.append({'id': c['id'], 'role': c['role'], 'turns': c['turns'], 'checks': c.get('checks') or [],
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


def judge_pack(out: dict) -> list:
    pack = []
    for r in out.get('results') or []:
        checks = r.get('checks') or []
        for run in r.get('runs') or []:
            for i, t in enumerate(run.get('turns') or []):
                check = checks[i] if i < len(checks) else {}
                pack.append({'key': f"{r['id']}/{run['run']}/{i}", 'id': r['id'], 'run': run['run'], 'turn': i,
                             'q': t['q'], 'answer': t.get('answer') or '', 'expect': r.get('expect') or '',
                             'must_include': check.get('must_include') or [], 'must_not_say': check.get('must_not_say') or [],
                             'auto': 'pass' if not t.get('problems') else 'fail'})
    return pack


def merge_grades(out: dict, grades: list) -> dict:
    by_key = {g['key']: g for g in grades if g.get('key')}
    judged, disagree = 0, 0
    for r in out.get('results') or []:
        all_ok, any_judged = True, False
        for run in r.get('runs') or []:
            for i, t in enumerate(run.get('turns') or []):
                g = by_key.get(f"{r['id']}/{run['run']}/{i}")
                if g is None:
                    all_ok = False
                    continue
                any_judged = True
                t['judge'] = {'pass': bool(g.get('pass')), 'why': g.get('why') or ''}
                if not g.get('pass'):
                    all_ok = False
                    if not t.get('problems'):
                        disagree += 1
        if any_judged:
            r['judged_all'] = all_ok
            judged += all_ok
    out.setdefault('summary', {}).update(judge_pass=judged, judge_auto_disagree=disagree, judged=len(by_key))
    return out
