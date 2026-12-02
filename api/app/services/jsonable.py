"""Make analytics results safe to send as JSON."""

from __future__ import annotations

import math
from dataclasses import asdict, is_dataclass
from datetime import date, datetime
from typing import Any

import numpy as np
import pandas as pd


def clean(obj: Any, digits: int = 4) -> Any:
    """Recursively convert numpy / pandas / dataclass values; NaN and infinity become null."""
    if obj is None or isinstance(obj, (str, bool)):
        return obj
    if isinstance(obj, (np.bool_,)):
        return bool(obj)
    if isinstance(obj, (int, np.integer)):
        return int(obj)
    if isinstance(obj, (float, np.floating)):
        f = float(obj)
        return None if math.isnan(f) or math.isinf(f) else round(f, digits)
    if isinstance(obj, (pd.Timestamp, datetime)):
        return obj.isoformat()
    if isinstance(obj, date):
        return obj.isoformat()
    if isinstance(obj, dict):
        return {str(k): clean(v, digits) for k, v in obj.items()}
    if isinstance(obj, (list, tuple, set, np.ndarray)):
        return [clean(v, digits) for v in obj]
    if isinstance(obj, pd.Series):
        return [clean(v, digits) for v in obj.tolist()]
    if is_dataclass(obj) and not isinstance(obj, type):
        return clean(asdict(obj), digits)
    return str(obj)
