"""使用者講的名稱 → 清單上的哪一個 (品項、客戶、人名…):有把握就直接用,沒把握就列候選讓使用者挑。

不要讓模型自己挑:名稱對不太到時把錯誤丟回模型,它會自己挑一個或放棄,使用者看不到候選。
沒把握就丟 errors.AskUser(訊息, choices=候選),對話迴圈直接問使用者、候選變按鈕。

順序 (前面的對到就不往下):
1. 一模一樣
2. 字面包含:「LD立框」→ LD立框 + LD立框(舊);包含的有好幾種、又不是同一個品項的新舊版 → 要問
3. 省略講法:字依序出現在名稱裡,挑多出來的字最少的 (「LD框」→ LD立框);一樣少的有好幾個 → 要問
   (不能直接模糊比對 —— 同音那套會把 LD框 對到 D框)
4. 字面 + 同音相似度 (錯字、同音字):≥0.92,或 ≥0.55 且領先第二名 0.08 → 直接用;其他 → 列最接近的幾個問
"""
import difflib
from dataclasses import dataclass, field
from functools import lru_cache

from pypinyin import lazy_pinyin

STRONG = 0.92   # 近乎完美 (同音字、差一兩個字)
ENOUGH = 0.55   # 夠像,而且明顯領先第二名
LEAD = 0.08


@dataclass
class Match:
    ok: bool                                   # True = 有把握,names 就是對到的;False = 要問,choices 是候選
    names: list = field(default_factory=list)  # 對到的型錄名稱 (含舊版)
    choices: list = field(default_factory=list)
    how: str = ''                              # 怎麼對到的:exact / contains / abbrev / fuzzy
    score: float = 1.0                         # 模糊比對時最像的那個的分數 (要不要問:完全不像就不拿無關的候選問)

    def ask(self, word: str, label: str = '品項') -> str:
        """要問使用者時的一句話 (直接給使用者看)。"""
        return f'「{word}」對到好幾個{label},是哪一個?' if self.choices else f'型錄裡找不到「{word}」這個{label}。'


@lru_cache(maxsize=4096)
def _pinyin(s: str) -> str:
    """拼音轉換偏慢,型錄名稱固定 → 快取,不用每次模糊比對都重算整份型錄。"""
    return ''.join(lazy_pinyin(s)).lower()


def similarity(a: str, b: str) -> float:
    """字面 + 拼音兩種相似度取較高:拼音抓同音錯字 (黑沙 ↔ 黑紗)。"""
    raw = difflib.SequenceMatcher(None, a.lower(), b.lower()).ratio()
    pa, pb = _pinyin(a), _pinyin(b)
    pin = difflib.SequenceMatcher(None, pa, pb).ratio() if pa and pb else 0.0
    return max(raw, pin)


def _subsequence(short: str, long: str) -> bool:
    it = iter(long)
    return all(ch in it for ch in short)


def _with_versions(base: str, names: list) -> list:
    """對到一個品項,名稱含它的舊版一起算 (LD立框 → LD立框、LD立框(舊))。"""
    return [n for n in names if base in n]


def catalog_match(word: str, names: list, fuzzy: bool = True, single: bool = True, strict: bool = False) -> Match:
    """word:使用者的講法;names:候選的型錄名稱。fuzzy=False 只認字面和省略講法 (問句辨識用,不猜)。
    single=True 要的是一個品項 (估價),字面包含到好幾種就問;False 可以是一群 (統計「把手」= 各種把手,依品項分列)。
    strict=True 模糊比對只在幾乎一樣 (≥0.92:同音字、差一個字形) 才自動用,其他都問 —— 人名、客戶名只有兩三個字,
    差一個字就有 0.7,用品項的門檻會把不存在的「王小美」對成「王雅美」。"""
    word = (word or '').strip()
    if not word or not names:
        return Match(False)
    if word in names:
        return Match(True, _with_versions(word, names), how='exact')
    kw = word.lower()
    hits = [n for n in names if kw in n.lower()]
    if hits:
        base = min(hits, key=len)
        if not single or all(base in h for h in hits):   # 可以是一群,或都是同一個品項 (含新舊版)
            return Match(True, hits, how='contains')
        return Match(False, choices=hits[:8], how='contains')
    abbrev = [n for n in names if _subsequence(kw, n.lower())]
    if abbrev:
        fewest = min(len(n) for n in abbrev)
        closest = [n for n in abbrev if len(n) == fewest]
        if len(closest) == 1:
            return Match(True, _with_versions(closest[0], names), how='abbrev')
        return Match(False, choices=closest[:8], how='abbrev')
    if not fuzzy:
        return Match(False)
    scored = sorted(((similarity(word, n), n) for n in names), reverse=True)
    top, best = scored[0]
    second = scored[1][0] if len(scored) > 1 else 0.0
    if top >= STRONG or (not strict and top >= ENOUGH and top - second >= LEAD):
        return Match(True, _with_versions(best, names), how='fuzzy', score=top)
    close = [n for s, n in scored if s >= 0.5][:6] or [n for _, n in scored[:6]]
    return Match(False, choices=close, how='fuzzy', score=top)
