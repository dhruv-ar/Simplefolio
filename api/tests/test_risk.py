"""Risk math checked against closed-form values and a simulated GARCH process."""

import math

import numpy as np
import pandas as pd
import pytest

from app.analytics import risk


def test_annualized_volatility_known_value():
    # Daily returns alternating +1% / -1% have a standard deviation of ~1%.
    r = pd.Series([0.01, -0.01] * 126)
    assert risk.annualized_volatility(r) == pytest.approx(0.01 * math.sqrt(252), rel=0.01)
    assert risk.annualized_volatility(r.head(5)) is None


def test_beta_recovers_a_known_multiple():
    rng = np.random.default_rng(0)
    idx = pd.bdate_range("2022-01-03", periods=500)
    market = pd.Series(rng.normal(0, 0.01, 500), index=idx)
    assert risk.beta(2 * market, market) == pytest.approx(2.0)
    assert risk.beta(-0.5 * market, market) == pytest.approx(-0.5)
    assert risk.beta(market.head(10), market.head(10)) is None


def test_garch_variance_path_formula():
    path = risk.garch_variance_path(next_variance=4e-4, long_run_variance=1e-4, persistence=0.9, horizon=3)
    assert path == pytest.approx([4e-4, 1e-4 + 0.9 * 3e-4, 1e-4 + 0.81 * 3e-4])
    far = risk.garch_variance_path(4e-4, 1e-4, 0.9, 400)
    assert far[-1] == pytest.approx(1e-4, rel=1e-6)  # converges to the long-run level


def test_value_at_risk_closed_form():
    # 20% yearly volatility over 21 days: sigma = 0.2 * sqrt(21/252) = 0.057735
    # 95% loss = 1 - exp(-1.64485 * 0.057735) = 9.06% -> $90.6 per $1,000.
    sigma = 0.2 * math.sqrt(21 / 252)
    assert risk.value_at_risk(sigma) == pytest.approx(90.6, abs=0.1)
    assert risk.value_at_risk(0.0) == 0.0


def simulate_garch(n, omega, alpha, beta, seed):
    rng = np.random.default_rng(seed)
    h = omega / (1 - alpha - beta)
    out = np.empty(n)
    for i in range(n):
        e = math.sqrt(h) * rng.standard_normal()
        out[i] = e
        h = omega + alpha * e * e + beta * h
    return pd.Series(out, index=pd.bdate_range("2005-01-03", periods=n))


def test_fit_garch_recovers_simulated_parameters():
    omega, alpha, beta = 2e-6, 0.08, 0.90  # long-run daily variance 1e-4 (about 16% a year)
    r = simulate_garch(4000, omega, alpha, beta, seed=42)
    fit = risk.fit_garch(r, max_obs=4000)
    assert fit.method == "garch"
    assert fit.alpha == pytest.approx(alpha, abs=0.03)
    assert fit.beta == pytest.approx(beta, abs=0.04)
    assert fit.long_run_variance == pytest.approx(1e-4, rel=0.35)
    assert fit.std_resid is not None and abs(np.std(fit.std_resid) - 1) < 0.05
    assert risk.horizon_sigma(fit, 21) > 0


def test_fit_garch_asymmetric_adds_a_non_negative_gamma():
    r = simulate_garch(1500, 2e-6, 0.08, 0.90, seed=1)
    fit = risk.fit_garch(r, asymmetric=True)
    assert fit.method == "gjr" and fit.gamma >= 0
    assert fit.persistence == pytest.approx(fit.alpha + fit.beta + fit.gamma / 2)


def test_fit_garch_falls_back_for_short_history_and_gives_up_when_tiny():
    r = simulate_garch(150, 2e-6, 0.08, 0.90, seed=3)
    assert risk.fit_garch(r).method == "ewma"
    assert risk.fit_garch(r.head(30)) is None


def test_bumpiness_levels_and_score_direction():
    cfg = {"calm_below": 0.18, "normal_below": 0.30, "bumpy_below": 0.50}
    assert [risk.bumpiness_level(v, cfg) for v in (0.10, 0.25, 0.40, 0.70)] == [
        "Calm",
        "Normal",
        "Bumpy",
        "Very bumpy",
    ]
    assert risk.bumpiness_level(None, cfg) is None
    assert risk.score_bumpiness(0.12, -0.15) > risk.score_bumpiness(0.60, -0.70)


def test_histogram_shares_sum_to_one():
    rng = np.random.default_rng(1)
    h = risk.histogram(pd.Series(rng.normal(0, 0.03, 500)), pd.Series(rng.normal(0, 0.01, 500)))
    assert sum(h["stock"]) == pytest.approx(1, abs=1e-3) and sum(h["market"]) == pytest.approx(1, abs=1e-3)
    assert len(h["bins"]) == len(h["stock"]) == len(h["market"])


def test_analyze_risk_on_a_stock_twice_as_wild_as_the_market():
    rng = np.random.default_rng(5)
    idx = pd.bdate_range("2019-01-01", periods=1500)
    m = pd.Series(rng.normal(0.0003, 0.01, 1500), index=idx)
    market = np.exp(m.cumsum()) * 100
    stock = np.exp((2 * m).cumsum()) * 100
    out = risk.analyze_risk(stock, market, {"calm_below": 0.18, "normal_below": 0.30, "bumpy_below": 0.50})
    assert out.vol_ratio == pytest.approx(2.0, rel=0.01)
    assert out.beta == pytest.approx(2.0, rel=0.01)
    assert out.level == "Bumpy" and 100 < out.var_1m_dollars < 200
