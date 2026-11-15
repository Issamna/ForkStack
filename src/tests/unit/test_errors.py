import logging
from unittest.mock import patch

from fastapi.testclient import TestClient

from api import app
from tests.helpers import auth

# raise_server_exceptions=False so the client sees the 500 the app sends,
# as a real caller would.
client = TestClient(app, raise_server_exceptions=False)


@patch("services.meal_plan_service.table")
def test_unhandled_error_is_logged_and_hidden(mock_table, caplog):
    mock_table.get_item.side_effect = RuntimeError("table exploded: secret detail")

    with caplog.at_level(logging.ERROR):
        r = client.get("/meal-plan?week=2026-06-22", headers=auth("u1"))

    assert r.status_code == 500
    body = r.json()
    assert "secret detail" not in r.text
    assert body["request_id"]
    logged = [rec for rec in caplog.records if "unhandled error" in rec.getMessage()]
    assert logged, "the error should be logged"
    assert body["request_id"] in logged[0].getMessage()
    assert "/meal-plan" in logged[0].getMessage()
