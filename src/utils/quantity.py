import math
import re
from typing import Optional

_UNICODE_FRACTIONS = {
    "¼": 0.25, "½": 0.5, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3,
    "⅕": 0.2, "⅖": 0.4, "⅗": 0.6, "⅘": 0.8, "⅙": 1 / 6,
    "⅚": 5 / 6, "⅛": 0.125, "⅜": 0.375, "⅝": 0.625, "⅞": 0.875,
}


def parse_quantity(text) -> Optional[float]:
    """Parse a quantity string to a float.

    Handles ints, decimals, fractions, mixed numbers, unicode fractions, and
    ranges (uses the upper bound so we don't under-buy). Returns None when no
    number is present (e.g. "to taste").
    """
    if text is None:
        return None
    s = str(text).strip().lower()
    if not s:
        return None

    parts = re.split(r"\s*(?:-|–|—|\bto\b)\s*", s)
    if len(parts) > 1:
        vals = [v for v in (parse_quantity(p) for p in parts) if v is not None]
        return max(vals) if vals else None

    total = 0.0
    found = False
    for sym, val in _UNICODE_FRACTIONS.items():
        if sym in s:
            total += val * s.count(sym)
            found = True
            s = s.replace(sym, " ")

    for tok in s.split():
        frac = re.fullmatch(r"(\d+)/(\d+)", tok)
        if frac and int(frac.group(2)):
            total += int(frac.group(1)) / int(frac.group(2))
            found = True
            continue
        if re.fullmatch(r"\d+(?:\.\d+)?", tok):
            total += float(tok)
            found = True

    return total if found else None


def parse_amount(text) -> tuple[Optional[float], Optional[float]]:
    """(low, high) for a quantity string; high is None unless it's a range.

    "1-2" -> (1, 2), "1 1/2" -> (1.5, None), "to taste" -> (None, None).
    """
    if text is None or not str(text).strip():
        return None, None
    parts = re.split(r"\s*(?:-|–|—|\bto\b)\s*", str(text).strip().lower())
    if len(parts) > 1:
        vals = [v for v in (parse_quantity(p) for p in parts) if v is not None]
        if len(vals) >= 2:
            return min(vals), max(vals)
        return (vals[0], None) if vals else (None, None)
    return parse_quantity(text), None


def parse_servings(text) -> Optional[int]:
    """Pull a serving count out of a string like "4 servings" or "Serves 6"."""
    if text is None:
        return None
    if isinstance(text, (int, float)):
        return int(text) or None
    m = re.search(r"\d+", str(text))
    return int(m.group()) if m else None


# Fractions read naturally for small spoon-and-cup amounts; above this,
# amounts are weights and volumes and are rounded to whole units.
_FRACTION_CEILING = 10
_FRACTIONS = [("1/4", 0.25), ("1/3", 1 / 3), ("1/2", 0.5), ("2/3", 2 / 3), ("3/4", 0.75)]


def _round_half_up(val: float) -> int:
    # Python's round() rounds halves to even (12.5 -> 12); the frontend's
    # Math.round rounds them up. The shared cases pin the latter.
    return int(math.floor(val + 0.5))


def format_quantity(val: Optional[float]) -> str:
    """Display text for an amount. Same rules as web/src/lib/quantity.ts,
    pinned by shared/quantity-cases.json."""
    if val is None:
        return ""
    if abs(val - round(val)) < 1e-9:
        return str(int(round(val)))
    if val >= _FRACTION_CEILING:
        return str(_round_half_up(val))
    whole = math.floor(val)
    rest = val - whole
    for label, frac in _FRACTIONS:
        if abs(rest - frac) < 0.02:
            return f"{whole} {label}" if whole else label
    return f"{_round_half_up(val * 100) / 100:g}"


def normalize_name(name) -> str:
    return re.sub(r"\s+", " ", str(name).strip().lower()).strip(" .,")
