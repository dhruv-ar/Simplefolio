"""Small numeric helpers shared by the analytics modules."""

from __future__ import annotations

import math
from collections.abc import Sequence

import numpy as np


def is_num(x: object) -> bool:
    return isinstance(x, (int, float, np.integer, np.floating)) and math.isfinite(float(x))


def safe_div(a: float | None, b: float | None) -> float | None:
    """a / b, or None when either side is missing or b is zero."""
    if a is None or b is None or not is_num(a) or not is_num(b) or b == 0:
        return None
    return float(a) / float(b)


def interp_score(x: float | None, xs: Sequence[float], ys: Sequence[float]) -> float | None:
    """Piecewise-linear map from a raw measure to a 0-100 score.

    `xs` must be increasing. Values outside the range take the end scores.
    """
    if x is None or not is_num(x):
        return None
    return float(np.interp(float(x), xs, ys))


def weighted_mean(parts: Sequence[tuple[float | None, float]]) -> float | None:
    """Weighted mean over the parts that have a value; None if none do."""
    total = 0.0
    weight = 0.0
    for value, w in parts:
        if value is None or not is_num(value):
            continue
        total += float(value) * w
        weight += w
    return total / weight if weight > 0 else None


def clip(x: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, x))
