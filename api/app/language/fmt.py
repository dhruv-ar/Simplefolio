"""Formatting helpers: turn numbers into the words and figures a beginner reads easily."""

from __future__ import annotations

from datetime import date, datetime


def money(x: float, cents: bool | None = None) -> str:
    """$142.10, $1,092, -$35. Cents are shown below $1,000 unless told otherwise."""
    show_cents = abs(x) < 1000 if cents is None else cents
    body = f"{abs(x):,.2f}" if show_cents else f"{abs(x):,.0f}"
    return f"-${body}" if x < 0 else f"${body}"


def money_whole(x: float) -> str:
    """Whole dollars for prices of $20 and up, cents below."""
    return money(x, cents=abs(x) < 20)


def big_money(x: float) -> str:
    """$3.7 trillion, $215.9 billion, $4.2 million."""
    sign = "-" if x < 0 else ""
    a = abs(x)
    for size, word in ((1e12, "trillion"), (1e9, "billion"), (1e6, "million")):
        if a >= size:
            return f"{sign}${a / size:.1f} {word}"
    return f"{sign}${a:,.0f}"


def pct(x: float, digits: int = 0) -> str:
    """Magnitude only: 0.123 -> '12%'. Callers supply 'up' or 'down'."""
    return f"{abs(x) * 100:.{digits}f}%"


def signed_pct(x: float, digits: int = 1) -> str:
    return f"{'+' if x >= 0 else '-'}{abs(x) * 100:.{digits}f}%"


def cents_per_dollar(margin: float) -> str:
    """0.55 -> '55 cents'."""
    n = round(abs(margin) * 100)
    return f"{n} cent" if n == 1 else f"{n} cents"


def times_as_much(ratio: float) -> str:
    """Compare movement with the market in everyday words."""
    if ratio < 0.8:
        return "less than"
    if ratio < 1.2:
        return "about as much as"
    if ratio < 1.7:
        return "about one and a half times as much as"
    if ratio < 2.4:
        return "about twice as much as"
    if ratio < 3.4:
        return "about three times as much as"
    return f"about {round(ratio)} times as much as"


def short_date(d: date | datetime, today: date | None = None) -> str:
    """'Feb 26', with the year added when it is not this year."""
    today = today or date.today()
    text = f"{d:%b} {d.day}"
    return text if d.year == today.year else f"{text}, {d.year}"


def month_year(d: date | datetime, today: date | None = None) -> str:
    """'March', or 'March 2027' when it is not this year."""
    today = today or date.today()
    return f"{d:%B}" if d.year == today.year else f"{d:%B} {d.year}"


def months_words(months: float) -> str:
    n = max(1, round(months))
    if n >= 24:
        return f"{n / 12:.1f}".rstrip("0").rstrip(".") + " years"
    return "1 month" if n == 1 else f"{n} months"


def up_down(x: float, up: str = "up", down: str = "down") -> str:
    return up if x >= 0 else down
