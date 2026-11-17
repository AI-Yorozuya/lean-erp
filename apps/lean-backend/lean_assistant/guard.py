import json
import re

MAX_ATTEMPTS = 12
MAX_CALLS_PER_TOOL = 3
ENUM_KEYS = ('date', 'day', 'start_date', 'end_date', 'month', 'months', 'period')
BATCH_HINT = '一段期間、依日期 / 人分,用一次查詢帶期間和分組查完'


def reason_key(error: str) -> str:
    text = re.sub(r'「[^」]*」|"[^"]*"|\d+', '', str(error))
    return text[:60]


def call_shape(name, args, enum_keys=ENUM_KEYS):
    if not isinstance(args, dict) or not any(k in args for k in enum_keys):
        return None
    rest = {k: v for k, v in args.items() if k not in enum_keys}
    return f'{name}:{json.dumps(rest, ensure_ascii=False, sort_keys=True)}'


class CallGuard:
    def __init__(self, enum_keys=ENUM_KEYS, max_attempts=MAX_ATTEMPTS, max_per_tool=MAX_CALLS_PER_TOOL,
                 batch_hint=BATCH_HINT, per_tool_hint=None, tool_key=None):
        self.enum_keys, self.max_attempts, self.max_per_tool = enum_keys, max_attempts, max_per_tool
        self.tool_key = tool_key or (lambda name, args: name)
        self.batch_hint, self.per_tool_hint = batch_hint, per_tool_hint or batch_hint
        self.done, self.failed, self.fail_reasons, self.shapes, self.per_tool = {}, {}, {}, {}, {}
        self.attempts = 0

    def before(self, name, args, sig):
        self.attempts += 1
        shape = call_shape(name, args, self.enum_keys)
        seen = self.shapes.get(shape, set()) if shape else set()
        if self.attempts > self.max_attempts:
            return {'error': f'這一題已經查了 {self.max_attempts} 次,不要再查;用已經查到的資料回答,查不到的部分照實說。'}, True
        if sig in self.done:
            return {**self.done[sig], 'note': '這個查詢剛剛已經查過,結果一樣;用已經查到的直接回答。'}, True
        if sig in self.failed:
            return {'error': f'這個呼叫剛剛已經失敗過 ({self.failed[sig]}),一樣的參數不會有不同結果。'
                             '照錯誤說明換參數再查;做不到就直接照實回答使用者。'}, False
        if shape and sig not in seen and len(seen) >= 2:
            return {'error': f'同一個查法換日期或人名已經查第 3 次了,不要一個一個列舉:{self.batch_hint};'
                             '已經查到的夠回答就直接回答。'}, False
        if self.per_tool.get(self.tool_key(name, args or {}), 0) >= self.max_per_tool:
            return {'error': f'{name} 這一題同一種資料已經查了 {self.max_per_tool} 次。不要逐日、逐人一筆一筆查:'
                             f'{self.per_tool_hint};已經查到的夠回答就直接回答。'}, False
        return None, False

    def after(self, name, args, sig, result):
        tag = None
        if isinstance(result, dict) and result.get('error'):
            self.failed[sig] = str(result['error'])
            reason = (name, reason_key(result['error']))
            if reason in self.fail_reasons:
                result = {'error': f'這個查法剛剛已經因為同樣的原因被擋:{self.fail_reasons[reason]} '
                                   '換日期、換名字也一樣;照那個說明改查法,或直接用已經查到的回答。'}
                tag = 'seen'
            else:
                self.fail_reasons[reason] = str(result['error'])[:300]
                tag = 'new'
        elif isinstance(result, dict):
            self.done[sig] = result
            key = self.tool_key(name, args or {})
            self.per_tool[key] = self.per_tool.get(key, 0) + 1
            tag = 'new'
        shape = call_shape(name, args, self.enum_keys)
        if shape:
            self.shapes.setdefault(shape, set()).add(sig)
        return result, tag
