"""Simulation checked against the exact lognormal answer."""

import math

import numpy as np
import pandas as pd
import pytest
from scipy.stats import norm

from app.analytics import forecast as fc
from app.analytics.risk import GarchFit, fit_garch, log_returns

DAYS = 63
DAILY_VAR = (0.30**2) / 252  # 30% yearly volatility


def test_expected_drift_is_capm_inside_bounds():
    assert fc.expected_drift(0.04, 1.0, 0.055, 0.03, 0.14) == pytest.approx(0.095)
    assert fc.expected_drift(0.04, 3.0, 0.055, 0.03, 0.14) == 0.14
    assert fc.expected_drift(0.01, -1.0, 0.055, 0.03, 0.14) == 0.03
    assert fc.expected_drift(0.04, None, 0.055, 0.03, 0.14) == pytest.approx(0.095)


def test_gbm_with_zero_volatility_is_pure_drift():
    sims = fc.simulate_gbm(100.0, np.zeros(252), 0.10, 10, np.random.default_rng(0))
    assert sims[:, -1] == pytest.approx(100 * math.exp(0.10))
    assert sims[:, 0] == pytest.approx(100.0)


def test_gbm_percentiles_match_the_lognormal_formula():
    rng = np.random.default_rng(1)
    sims = fc.simulate_gbm(100.0, np.full(DAYS, DAILY_VAR), 0.08, 10_000, rng)
    total_var = DAILY_VAR * DAYS
    for q in (0.10, 0.25, 0.50, 0.75, 0.90):
        exact = fc.lognormal_quantile(100.0, 0.08, total_var, DAYS, q)
        assert np.quantile(sims[:, -1], q) == pytest.approx(exact, rel=0.01)
    # Expected price grows at the drift rate.
    assert sims[:, -1].mean() == pytest.approx(100 * math.exp(0.08 * DAYS / 252), rel=0.005)
    # Chance of ending higher, from the normal distribution of the log return.
    mean = 0.08 * DAYS / 252 - total_var / 2
    assert (sims[:, -1] > 100).mean() == pytest.approx(1 - norm.cdf(-mean / math.sqrt(total_var)), abs=0.01)


def test_lognormal_quantile_median_by_hand():
    # Median = S0 * exp(drift * T - variance / 2)
    assert fc.lognormal_quantile(100, 0.10, 0.04, 252, 0.5) == pytest.approx(100 * math.exp(0.10 - 0.02))


def history(n=1500, vol=0.02, seed=3):
    rng = np.random.default_rng(seed)
    r = rng.standard_t(5, n) * vol / math.sqrt(5 / 3)  # fat tails, daily volatility = vol
    return pd.Series(100 * np.exp(np.cumsum(r)), index=pd.bdate_range("2018-01-01", periods=n))


def test_bootstrap_keeps_history_volatility_and_uses_the_given_drift():
    close = history()
    r = log_returns(close).to_numpy()
    sims = fc.simulate_bootstrap(100.0, r, DAYS, 0.08, 20_000, np.random.default_rng(2), block=10)
    log_end = np.log(sims[:, -1] / 100)
    assert log_end.std() == pytest.approx(r.std() * math.sqrt(DAYS), rel=0.08)
    assert log_end.mean() == pytest.approx((0.08 / 252 - r.var() / 2) * DAYS, abs=0.01)


def test_fhs_matches_gbm_when_shocks_are_normal_and_volatility_is_constant():
    rng = np.random.default_rng(4)
    fit = GarchFit(
        omega=DAILY_VAR,
        alpha=0.0,
        beta=0.0,
        long_run_variance=DAILY_VAR,
        next_variance=DAILY_VAR,
        conditional_vol=pd.Series([math.sqrt(DAILY_VAR)]),
        std_resid=rng.standard_normal(5000),
    )
    sims = fc.simulate_fhs(100.0, fit, DAYS, 0.08, 20_000, rng)
    for q in (0.10, 0.50, 0.90):
        exact = fc.lognormal_quantile(100.0, 0.08, DAILY_VAR * DAYS, DAYS, q)
        assert np.quantile(sims[:, -1], q) == pytest.approx(exact, rel=0.015)


def test_fhs_starts_from_todays_volatility():
    rng = np.random.default_rng(5)
    z = rng.standard_normal(3000)
    calm = GarchFit(1e-6, 0.05, 0.90, 2e-5, 1e-5, pd.Series([0.003]), std_resid=z)
    stormy = GarchFit(1e-6, 0.05, 0.90, 2e-5, 2e-4, pd.Series([0.014]), std_resid=z)
    spread = lambda fit: np.log(fc.simulate_fhs(100.0, fit, 21, 0.0, 5000, rng)[:, -1]).std()  # noqa: E731
    assert spread(stormy) > 1.5 * spread(calm)


def test_summarize_shapes_and_ordering():
    sims = fc.simulate_gbm(50.0, np.full(252, DAILY_VAR), 0.08, 4000, np.random.default_rng(6))
    out = fc.summarize(sims, "gbm", 0.08, sample_paths=20)
    assert out.days[0] == 0 and out.days[-1] == 252 and len(out.days) <= 64
    assert all(len(out.bands[p]) == len(out.days) for p in fc.PERCENTILES)
    assert out.end[10] < out.end[25] < out.end[50] < out.end[75] < out.end[90]
    assert all(out.bands[p][0] == 50.0 for p in fc.PERCENTILES)
    assert len(out.sample_paths) == 20 and out.paths == 4000 and 0 < out.prob_above < 1


def test_run_forecast_methods_and_short_history():
    close = history()
    fit = fit_garch(log_returns(close), asymmetric=True)
    for method in ("gbm", "bootstrap", "fhs"):
        out = fc.run_forecast(close, fit, 63, 0.08, method=method, paths=2000)
        assert out.method == method and out.start == pytest.approx(float(close.iloc[-1]))
        assert out.end[10] < out.start < out.end[90]
    assert fc.run_forecast(close, None, 63, 0.08, method="fhs", paths=500).method == "gbm"
    assert fc.run_forecast(close.head(50), fit, 63, 0.08) is None


def test_run_forecast_is_repeatable():
    close = history()
    fit = fit_garch(log_returns(close))
    a = fc.run_forecast(close, fit, 21, 0.08, method="fhs", paths=1000)
    b = fc.run_forecast(close, fit, 21, 0.08, method="fhs", paths=1000)
    assert a.end == b.end


def test_pinball_loss_by_hand():
    # One quantile at the 10% level, forecast 0, actual +1 -> 0.1; actual -1 -> 0.9.
    assert fc.pinball_loss(np.array([0.0]), 1.0, np.array([0.1])) == pytest.approx(0.1)
    assert fc.pinball_loss(np.array([0.0]), -1.0, np.array([0.1])) == pytest.approx(0.9)


def test_backtest_is_well_calibrated_on_a_process_it_should_understand():
    close = history(n=3000, seed=8)
    bt = fc.backtest_methods(close, 0.0, horizon_days=21, max_windows=100)
    assert bt.best in fc.METHODS and bt.horizon_days == 21
    by_name = {r.method: r for r in bt.results}
    assert by_name["fhs"].windows == 100
    for name in ("bootstrap", "fhs"):
        assert 0.70 <= by_name[name].coverage_80 <= 0.90
        assert 0.38 <= by_name[name].coverage_50 <= 0.62


def test_backtest_needs_enough_history():
    assert fc.backtest_methods(history(n=600), 0.05) is None
