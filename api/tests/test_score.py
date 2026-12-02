"""Score weights and verdict rules."""

import pytest

from app.analytics import score as sc
from app.config import get_scoring

CFG = get_scoring()
W, T, V = CFG["weights"], CFG["status_thresholds"], CFG["verdict_thresholds"]


def test_weights_match_the_brief_and_sum_to_one():
    assert W == {"price_tag": 0.30, "business_health": 0.25, "momentum": 0.20, "track_record": 0.15, "bumpiness": 0.10}
    assert sum(W.values()) == pytest.approx(1.0)


def test_status_words():
    assert [sc.status_for(s, T) for s in (90, 75, 60, 40, 10)] == [
        ("Strong", 4),
        ("Strong", 4),
        ("Good", 3),
        ("Mixed", 2),
        ("Weak", 1),
    ]
    assert sc.status_for(None, T) is None


def test_plainly_score_weighted_average_by_hand():
    scores = {"price_tag": 40, "business_health": 80, "momentum": 60, "track_record": 100, "bumpiness": 20}
    # 0.30*40 + 0.25*80 + 0.20*60 + 0.15*100 + 0.10*20 = 61
    assert sc.plainly_score(scores, W) == pytest.approx(61.0)


def test_plainly_score_rescales_when_a_sign_is_missing():
    scores = {"price_tag": None, "business_health": 80, "momentum": 60, "track_record": 100, "bumpiness": 20}
    # (0.25*80 + 0.20*60 + 0.15*100 + 0.10*20) / 0.70 = 70
    assert sc.plainly_score(scores, W) == pytest.approx(70.0)
    assert (
        sc.plainly_score(
            {"price_tag": 50, "momentum": 50, "business_health": None, "track_record": None, "bumpiness": None}, W
        )
        is None
    )


def verdict(**kw):
    base = dict(score=60, price_label="Fair", health_level=3, momentum_level=3, bumpiness_level=3)
    base.update(kw)
    return sc.decide_verdict(sc.VerdictInputs(**base), V)


def test_score_bands():
    assert verdict(score=80).state == "attractive"
    assert verdict(score=60).state == "fair"
    assert verdict(score=45).state == "wait"
    assert verdict(score=30).state == "stretched"


def test_brief_example_strong_business_very_pricey_overheated_means_wait():
    v = verdict(score=72, price_label="Very pricey", health_level=4, rsi=75)
    assert v.state == "wait" and "very_pricey_overheated" in v.rules
    assert v.label == "Wait for a better price" and v.tone == "caution"


def test_very_pricey_and_fragile_is_stretched():
    for kw in ({"momentum_level": 1}, {"bumpiness_level": 1}, {"health_level": 1}):
        v = verdict(score=72, price_label="Very pricey", **kw)
        assert v.state == "stretched" and v.tone == "negative"


def test_pricey_caps_at_fair_and_overheated_pricey_caps_at_wait():
    assert verdict(score=85, price_label="Pricey").state == "fair"
    assert verdict(score=85, price_label="Pricey", rsi=74).state == "wait"


def test_weak_business_and_falling_trend_caps():
    assert verdict(score=80, health_level=1).state == "wait"
    assert verdict(score=80, momentum_level=1, health_level=3).state == "fair"
    assert verdict(score=80, momentum_level=1, health_level=4).state == "attractive"


def test_unknown_price_cannot_be_attractive():
    v = verdict(score=85, price_label=None)
    assert v.state == "fair" and "price_unknown" in v.rules


def test_lift_when_sound_business_is_in_its_price_zone_but_caps_still_win():
    assert verdict(score=45, in_zone=True).state == "fair"
    assert verdict(score=45, in_zone=True, health_level=1).state == "wait"
    assert verdict(score=45, in_zone=True, price_label="Pricey").state == "wait"  # no lift


def test_no_score_means_no_verdict():
    v = verdict(score=None)
    assert v.state is None and v.label is None and v.tone == "neutral"


def test_verdict_labels_never_use_banned_words():
    for label in sc.VERDICT_LABELS.values():
        assert not any(w in label.lower().split() for w in ("buy", "sell", "guaranteed"))


def test_very_bumpy_stock_is_never_attractive_outright():
    v = verdict(score=85, bumpiness_level=1)
    assert v.state == "fair" and "very_bumpy" in v.rules


def test_partial_data_is_never_attractive_outright():
    v = verdict(score=85, partial_data=True)
    assert v.state == "fair" and "partial_data" in v.rules
