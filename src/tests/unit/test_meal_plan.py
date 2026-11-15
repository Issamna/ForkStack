from unittest.mock import patch

from fastapi.testclient import TestClient

from api import app
from tests.helpers import auth

client = TestClient(app)
USER = "mp-user"
AUTH = auth(USER)

ENTRY = {
    "id": "e1",
    "recipe_id": "r1",
    "title": "Tacos",
    "tags": ["Dinner"],
    "day": "mon",
    "meal": "dinner",
    "who": "Kids",
    "eat_out": False,
}


WEEK = "2026-06-22"


@patch("services.meal_plan_service.table")
class TestMealPlan:
    def test_get_empty(self, mock_table):
        mock_table.get_item.return_value = {}
        r = client.get(f"/meal-plan?week={WEEK}", headers=AUTH)
        assert r.status_code == 200
        assert r.json() == {"week": WEEK, "entries": [], "version": 0}

    def test_get_existing_week(self, mock_table):
        mock_table.get_item.return_value = {
            "Item": {"user_id": USER, "week": WEEK, "entries": [ENTRY], "version": 3}
        }
        r = client.get(f"/meal-plan?week={WEEK}", headers=AUTH)
        assert r.status_code == 200
        assert r.json()["entries"][0]["title"] == "Tacos"
        assert r.json()["version"] == 3
        mock_table.get_item.assert_called_once_with(Key={"user_id": USER, "week": WEEK})

    def test_save(self, mock_table):
        mock_table.update_item.return_value = {"Attributes": {"version": 1}}
        quick = {"id": "e2", "title": "Pizza out", "eat_out": True}
        r = client.put(
            f"/meal-plan?week={WEEK}", json={"entries": [ENTRY, quick]}, headers=AUTH
        )
        assert r.status_code == 200
        assert len(r.json()["entries"]) == 2
        assert r.json()["entries"][1]["eat_out"] is True
        assert r.json()["version"] == 1
        _, kwargs = mock_table.update_item.call_args
        assert kwargs["Key"] == {"user_id": USER, "week": WEEK}
        # No version sent: the save is unconditional.
        assert "ConditionExpression" not in kwargs

    def test_bad_week_rejected(self, mock_table):
        assert client.get("/meal-plan?week=nonsense", headers=AUTH).status_code == 422


class TestMealPlanAuth:
    def test_requires_auth(self):
        assert client.get(f"/meal-plan?week={WEEK}").status_code == 401
