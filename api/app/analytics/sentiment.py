"""News sentiment labels.

When the news API supplies a sentiment score (Alpha Vantage does), that score
is used. Otherwise headlines are scored with a small fixed word list. That
fallback is a rule, not a model: it counts positive and negative finance
words and is labelled as such in the response.
"""

from __future__ import annotations

import re

POSITIVE = frozenset(
    """beat beats beating surge surges surged soar soars soared jump jumps jumped rally rallies
    rallied gain gains gained rise rises rose climb climbs climbed record upgrade upgrades upgraded
    outperform outperforms strong stronger strongest growth growing boost boosts boosted raise
    raises raised profit profits profitable win wins won breakthrough bullish optimistic tops
    topped exceed exceeds exceeded expands expansion rebound rebounds rebounded recover recovers
    recovery approval approved buyback dividend hike momentum best higher high""".split()
)
NEGATIVE = frozenset(
    """miss misses missed fall falls fell drop drops dropped plunge plunges plunged slump slumps
    slumped slide slides slid sink sinks sank tumble tumbles tumbled crash crashes crashed loss
    losses lose loses lost cut cuts downgrade downgrades downgraded underperform weak weaker
    weakest decline declines declined warning warns warned lawsuit sued probe investigation
    recall layoffs layoff bearish fear fears concern concerns risk risks worst lower low slowdown
    slowing delay delays delayed ban bans banned fraud fine fined bankruptcy default selloff
    shortfall disappoint disappoints disappointing halts halted""".split()
)
_WORD = re.compile(r"[a-z']+")
THRESHOLD = 0.15


def lexicon_score(text: str) -> float:
    """Score in [-1, 1]: (positive words - negative words) / (matched words + 1)."""
    words = _WORD.findall(text.lower())
    pos = sum(1 for w in words if w in POSITIVE)
    neg = sum(1 for w in words if w in NEGATIVE)
    if pos + neg == 0:
        return 0.0
    return (pos - neg) / (pos + neg + 1)


def label(score: float | None) -> str:
    """Positive / Neutral / Negative."""
    if score is None:
        return "Neutral"
    if score >= THRESHOLD:
        return "Positive"
    if score <= -THRESHOLD:
        return "Negative"
    return "Neutral"
