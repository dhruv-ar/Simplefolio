"""The Plainly Score (0-100) and the four verdict states.

The score is a weighted average of the five vital-sign scores using the
weights in `config/scoring.toml`. The verdict starts from the score and is
then capped or lifted by a short list of explicit rules, each of which has an
id that is returned with the verdict so the result can always be explained.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from .util import is_num

VITALS = ("track_record", "price_tag", "momentum", "business_health", "bumpiness")
VERDICT_ORDER = ("stretched", "wait", "fair", "attractive")  # worst to best

VERDICT_LABELS = {
    "attractive": "Looks attractive",
    "fair": "Fair, consider buying gradually",
    "wait": "Wait for a better price",
    "stretched": "Stretched, higher risk right now",
}
VERDICT_TONES = {
    "attractive": "positive",
    "fair": "fair",
    "wait": "caution",
    "stretched": "negative",
}
STATUS_TONES = {4: "positive", 3: "fair", 2: "caution", 1: "negative"}
BUMPINESS_LEVELS = {"Calm": 4, "Normal": 3, "Bumpy": 2, "Very bumpy": 1}
PRICE_LEVELS = {"Cheap": 4, "Fair": 3, "Pricey": 2, "Very pricey": 1}


def status_for(score: float | None, thresholds: dict[str, float]) -> tuple[str, int] | None:
    """Map a 0-100 vital-sign score to (status word, level 1-4)."""
    if score is None or not is_num(score):
        return None
    if score >= thresholds["strong"]:
        return "Strong", 4
    if score >= thresholds["good"]:
        return "Good", 3
    if score >= thresholds["mixed"]:
        return "Mixed", 2
    return "Weak", 1


def plainly_score(scores: dict[str, float | None], weights: dict[str, float]) -> float | None:
    """Weighted average of the vital signs that have a score.

    Weights are re-scaled over the available signs. With fewer than three
    signs there is not enough to stand behind a number, so the result is None.
    """
    have = {k: v for k, v in scores.items() if v is not None and is_num(v)}
    if len(have) < 3:
        return None
    total_weight = sum(weights[k] for k in have)
    return sum(float(v) * weights[k] for k, v in have.items()) / total_weight


@dataclass
class VerdictInputs:
    score: float | None
    price_label: str | None  # Cheap | Fair | Pricey | Very pricey
    health_level: int | None  # 1-4
    momentum_level: int | None
    bumpiness_level: int | None
    rsi: float | None = None
    in_zone: bool = False
    partial_data: bool = False  # some checks could not be run


@dataclass
class Verdict:
    state: str | None  # attractive | fair | wait | stretched, or None when there is too little data
    rules: list[str] = field(default_factory=list)

    @property
    def label(self) -> str | None:
        return VERDICT_LABELS.get(self.state) if self.state else None

    @property
    def tone(self) -> str:
        return VERDICT_TONES.get(self.state or "", "neutral")


def decide_verdict(inp: VerdictInputs, thresholds: dict[str, Any]) -> Verdict:
    """Score bands first, then explicit rules. Caps always win over lifts."""
    if inp.score is None:
        return Verdict(None, ["not_enough_data"])

    if inp.score >= thresholds["attractive"]:
        rank = 3
    elif inp.score >= thresholds["fair"]:
        rank = 2
    elif inp.score >= thresholds["wait"]:
        rank = 1
    else:
        rank = 0
    rules = [f"score_band_{VERDICT_ORDER[rank]}"]

    def cap(limit: int, rule: str) -> None:
        nonlocal rank
        if rank > limit:
            rank = limit
            rules.append(rule)

    # Lift: a sound business at a fair price that is already in its good price zone.
    if inp.in_zone and inp.price_label in ("Cheap", "Fair") and (inp.health_level or 0) >= 3 and rank < 2:
        rank = 2
        rules.append("lift_in_zone_sound_business")

    overheated = inp.rsi is not None and inp.rsi > 70
    fragile = (inp.momentum_level == 1) or (inp.bumpiness_level == 1) or (inp.health_level == 1)
    if inp.price_label == "Very pricey":
        if fragile:
            cap(0, "very_pricey_and_fragile")
        else:
            cap(1, "very_pricey_overheated" if overheated else "very_pricey")
    elif inp.price_label == "Pricey":
        cap(1 if overheated else 2, "pricey_overheated" if overheated else "pricey")
    elif inp.price_label is None:
        cap(2, "price_unknown")

    if inp.partial_data:
        cap(2, "partial_data")  # never call a stock attractive on an incomplete check-up
    if inp.bumpiness_level == 1:
        cap(2, "very_bumpy")  # too wild to call attractive outright: buy gradually at most
    if inp.health_level == 1:
        cap(1, "weak_business")
    if inp.momentum_level == 1 and (inp.health_level or 0) < 4:
        cap(2, "falling_trend")

    return Verdict(VERDICT_ORDER[rank], rules)
