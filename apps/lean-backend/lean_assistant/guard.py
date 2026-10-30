"""一題裡叫工具的保險絲。"""
import json
import re

MAX_ATTEMPTS = 12       # 一題所有查詢 (成功、失敗、被擋) 的保險絲,正常題目碰不到
MAX_CALLS_PER_TOOL = 3  # 同一支工具一題最多成功幾次
# 逐天、逐人列舉時會換的參數:拿掉這些後一樣的查法第 3 次就擋 (改用期間 + 分組一次查)
ENUM_KEYS = ('date', 'day', 'start_date', 'end_date', 'month', 'months', 'period')
# 被擋時教模型怎麼一次查完 (專案換成自己的統計工具)
BATCH_HINT = '一段期間、依日期 / 人分,用一次查詢帶期間和分組查完'


def reason_key(error: str) -> str:
    """失敗原因的樣子:拿掉引號裡的值和數字 (「LD框」「2026-10-03」),同一條規則擋的就是同一個 key。"""
    text = re.sub(r'「[^」]*」|"[^"]*"|\d+', '', str(error))
    return text[:60]


def call_shape(name, args, enum_keys=ENUM_KEYS):
    """拿掉日期、人名後的查法;沒有這些參數就是 None (不是列舉)。"""
    if not isinstance(args, dict) or not any(k in args for k in enum_keys):
        return None
    rest = {k: v for k, v in args.items() if k not in enum_keys}
    return f'{name}:{json.dumps(rest, ensure_ascii=False, sort_keys=True)}'


class CallGuard:
    """一題裡叫工具的保險絲,一個地方決定:照常執行 / 回同一份結果 / 擋下並講原因 / 之後強制回答。
    總次數 max_attempts · 一模一樣的呼叫剛成功過 → 同一份結果 + 強制回答 · 同參數剛錯過 ·
    同一個查法只換日期 / 人名第 3 次 = 列舉 · 同一支工具成功太多次 · 同一個原因 (不看參數) 又錯 → 短講、標 seen。"""

    def __init__(self, enum_keys=ENUM_KEYS, max_attempts=MAX_ATTEMPTS, max_per_tool=MAX_CALLS_PER_TOOL,
                 batch_hint=BATCH_HINT, per_tool_hint=None, tool_key=None):
        """batch_hint:列舉被擋時教它怎麼一次查完;per_tool_hint:同一支叫太多次時的說法 (沒給就用 batch_hint);
        tool_key:(name, args) → 算「同一支」的鍵 (沒給就是工具名)。一支工具查好幾種資料時照資料算:
        問「這個月整體狀況」要查出貨、接單、未出貨、應收、損失五種,不是同一件事查五次 (2026-10-30 ns-erp 角色評測 O01)"""
        self.enum_keys, self.max_attempts, self.max_per_tool = enum_keys, max_attempts, max_per_tool
        self.tool_key = tool_key or (lambda name, args: name)
        self.batch_hint, self.per_tool_hint = batch_hint, per_tool_hint or batch_hint
        self.done, self.failed, self.fail_reasons, self.shapes, self.per_tool = {}, {}, {}, {}, {}
        self.attempts = 0

    def before(self, name, args, sig):
        """回 (擋下時給模型的結果 或 None, 之後要不要強制回答)。"""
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
        """執行完記下來,回 (給模型的結果, 'new' / 'seen' / None)。次數只算成功的 (錯三次還沒照說明改就撞上限);
        失敗訊息整段留著 (切掉會剛好切掉後半段的查法)。"""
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
