import difflib
from dataclasses import dataclass, field
from functools import lru_cache

from pypinyin import lazy_pinyin

STRONG = 0.92
ENOUGH = 0.55
LEAD = 0.08


@dataclass
class Match:
    ok: bool
    names: list = field(default_factory=list)
    choices: list = field(default_factory=list)
    how: str = ''
    score: float = 1.0

    def ask(self, word: str, label: str = '品項') -> str:
        return f'「{word}」對到好幾個{label},是哪一個?' if self.choices else f'型錄裡找不到「{word}」這個{label}。'


@lru_cache(maxsize=4096)
def _pinyin(s: str) -> str:
    return ''.join(lazy_pinyin(s)).lower()


def similarity(a: str, b: str) -> float:
    raw = difflib.SequenceMatcher(None, a.lower(), b.lower()).ratio()
    pa, pb = _pinyin(a), _pinyin(b)
    pin = difflib.SequenceMatcher(None, pa, pb).ratio() if pa and pb else 0.0
    return max(raw, pin)


def _subsequence(short: str, long: str) -> bool:
    it = iter(long)
    return all(ch in it for ch in short)


def _with_versions(base: str, names: list) -> list:
    return [n for n in names if base in n]


def catalog_match(word: str, names: list, fuzzy: bool = True, single: bool = True, strict: bool = False) -> Match:
    word = (word or '').strip()
    if not word or not names:
        return Match(False)
    if word in names:
        return Match(True, _with_versions(word, names), how='exact')
    kw = word.lower()
    hits = [n for n in names if kw in n.lower()]
    if hits:
        base = min(hits, key=len)
        if not single or all(base in h for h in hits):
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
