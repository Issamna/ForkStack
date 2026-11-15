"""The quantity rules both the backend and the frontend follow.

shared/quantity-cases.json is also read by web/e2e (quantity.spec.ts), so a
change to either implementation that isn't made to both fails one suite.
"""
import json
from decimal import Decimal
from pathlib import Path

import pytest

from utils.ingredients import UNITS, structure
from utils.quantity import format_quantity, parse_amount, parse_quantity

CASES = json.loads(
    (Path(__file__).resolve().parents[3] / "shared" / "quantity-cases.json").read_text()
)


@pytest.mark.parametrize("text,expected", CASES["parse"])
def test_parse(text, expected):
    low, high = parse_amount(text)
    assert low == pytest.approx(expected[0]) if expected[0] is not None else low is None
    assert high == pytest.approx(expected[1]) if expected[1] is not None else high is None


@pytest.mark.parametrize("value,text", CASES["format"])
def test_format(value, text):
    assert format_quantity(value) == text


class TestParseQuantity:
    def test_to_inside_a_word_is_not_a_range(self):
        assert parse_quantity("1 potato") == 1.0
        assert parse_quantity("2 tomatoes 1/2") == 2.5

    def test_to_between_numbers_is_a_range(self):
        assert parse_quantity("1 to 2") == 2.0


class TestStructure:
    def test_range_and_unit(self):
        s = structure({"name": "eggs", "quantity": "1-2", "measurement_type": ""})
        assert (s["amount"], s["amount_max"], s["unit"]) == (Decimal("1"), Decimal("2"), "")

    def test_unit_is_canonical_or_blank(self):
        assert structure({"name": "flour", "quantity": "1 1/2", "measurement_type": "Cups"})["unit"] == "cup"
        assert structure({"name": "x", "quantity": "2", "measurement_type": "handfuls"})["unit"] == "handful"
        assert structure({"name": "x", "quantity": "2", "measurement_type": "thingies"})["unit"] == ""
        assert "g" in UNITS and "tbsp" in UNITS

    def test_client_values_are_replaced(self):
        s = structure({"name": "x", "quantity": "a pinch", "measurement_type": "", "amount": 99})
        assert s["amount"] is None
