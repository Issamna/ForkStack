"""End-to-end API tests against a real (mocked) AWS.

The unit tests patch each service's `table` object, which proves the routing
and the ownership rules but never exercises a real DynamoDB round-trip: item
shapes, Decimal coercion, `scan_all` pagination and the S3 presigning all go
untested there. These run the same FastAPI app against moto, so the whole path
from request to stored item is covered.

Tables and the bucket are created per-test, so nothing leaks between cases.
"""

import importlib
import os

import boto3
import pytest
from fastapi.testclient import TestClient
from moto import mock_aws

from utils.db import TABLE_KEYS, table_definition

TABLES = list(TABLE_KEYS)
BUCKET = "forkstack-test-photos"
USER = "user_integration"
OTHER_USER = "user_someone_else"


@pytest.fixture
def client():
    """App wired to a fresh mocked AWS, with auth stubbed to a known user."""
    with mock_aws():
        os.environ.update(
            {
                "AWS_ACCESS_KEY_ID": "test",
                "AWS_SECRET_ACCESS_KEY": "test",
                "AWS_DEFAULT_REGION": "us-east-1",
                "RECIPE_TABLE": "RecipeTable",
                "RECIPE_TAG_TABLE": "RecipeTagTable",
                "MEAL_PLAN_TABLE": "MealPlanWeekTable",
                "SHOPPING_LIST_TABLE": "ShoppingListWeekTable",
                "SAVED_RECIPE_TABLE": "SavedRecipeTable",
                "RECIPE_PHOTO_BUCKET": BUCKET,
            }
        )

        ddb = boto3.client("dynamodb", region_name="us-east-1")
        for name in TABLES:
            ddb.create_table(**table_definition(name))
        boto3.client("s3", region_name="us-east-1").create_bucket(Bucket=BUCKET)

        # Services bind their table handle at import time, so they must be
        # imported *inside* the mock for the handles to point at it.
        import api
        import dependencies
        from services import (
            meal_plan_service,
            public_service,
            recipe_service,
            shopping_list_service,
            tag_service,
            user_service,
        )
        from utils import photos

        for module in (
            photos,
            recipe_service,
            public_service,
            tag_service,
            meal_plan_service,
            shopping_list_service,
            user_service,
            api,
        ):
            importlib.reload(module)

        api.app.dependency_overrides[dependencies.get_current_user] = lambda: USER
        yield TestClient(api.app)
        api.app.dependency_overrides.clear()


def make_recipe(**overrides):
    return {
        "title": "Test Pasta",
        "ingredients": [
            {"name": "rigatoni", "quantity": "250", "measurement_type": "g"},
            {"name": "cream cheese", "quantity": "75", "measurement_type": "g"},
        ],
        "instructions": [{"step_number": 1, "text": "Boil, stir, serve."}],
        "servings": 4,
        "total_time": 35,
        **overrides,
    }


class TestRecipeRoundTrip:
    def test_create_then_read_back(self, client):
        created = client.post("/recipes", json=make_recipe()).json()
        assert created["total_time"] == 35

        fetched = client.get(f"/recipes/{created['recipe_id']}").json()
        assert fetched["title"] == "Test Pasta"
        assert fetched["servings"] == 4
        assert fetched["total_time"] == 35
        assert len(fetched["ingredients"]) == 2

    def test_update_persists(self, client):
        rid = client.post("/recipes", json=make_recipe()).json()["recipe_id"]
        client.put(f"/recipes/{rid}", json=make_recipe(title="Renamed", total_time=50))

        fetched = client.get(f"/recipes/{rid}").json()
        assert fetched["title"] == "Renamed"
        assert fetched["total_time"] == 50

    def test_delete_removes_it(self, client):
        rid = client.post("/recipes", json=make_recipe()).json()["recipe_id"]
        assert client.delete(f"/recipes/{rid}").status_code == 200
        assert client.get(f"/recipes/{rid}").status_code == 404

    def test_list_excludes_other_peoples_private_recipes(self, client):
        client.post("/recipes", json=make_recipe(title="Mine"))

        # Write another user's private recipe straight to the table.
        boto3.resource("dynamodb", region_name="us-east-1").Table(
            "RecipeTable"
        ).put_item(
            Item={
                "recipe_id": "other-1",
                "owner_id": OTHER_USER,
                "title": "Theirs",
                "ingredients": [],
                "instructions": [],
            }
        )

        titles = [r["title"] for r in client.get("/recipes").json()]
        assert "Mine" in titles
        assert "Theirs" not in titles


class TestStepIngredients:
    """Per-step ingredient links: None means "never curated", [] means "none"."""

    def test_links_round_trip(self, client):
        payload = make_recipe()
        payload["instructions"] = [
            {"step_number": 1, "text": "Boil the pasta.", "ingredients": [0]},
            {"step_number": 2, "text": "Stir it through.", "ingredients": [0, 1]},
        ]
        rid = client.post("/recipes", json=payload).json()["recipe_id"]

        steps = client.get(f"/recipes/{rid}").json()["instructions"]
        assert steps[0]["ingredients"] == [0]
        assert steps[1]["ingredients"] == [0, 1]

    def test_uncurated_steps_stay_null(self, client):
        """None has to survive: it's what tells readers to fall back to
        matching the step text rather than showing nothing."""
        rid = client.post("/recipes", json=make_recipe()).json()["recipe_id"]
        steps = client.get(f"/recipes/{rid}").json()["instructions"]
        assert steps[0]["ingredients"] is None

    def test_empty_list_is_not_null(self, client):
        payload = make_recipe()
        payload["instructions"] = [
            {"step_number": 1, "text": "Preheat the oven.", "ingredients": []}
        ]
        rid = client.post("/recipes", json=payload).json()["recipe_id"]
        assert client.get(f"/recipes/{rid}").json()["instructions"][0]["ingredients"] == []


class TestStepTimers:
    def test_duration_round_trips(self, client):
        payload = make_recipe()
        payload["instructions"] = [
            {"step_number": 1, "text": "Simmer for 20 minutes.", "duration_seconds": 1200}
        ]
        rid = client.post("/recipes", json=payload).json()["recipe_id"]
        step = client.get(f"/recipes/{rid}").json()["instructions"][0]
        assert step["duration_seconds"] == 1200

    def test_absent_duration_stays_null(self, client):
        """None is what tells cook mode to read a duration out of the text."""
        rid = client.post("/recipes", json=make_recipe()).json()["recipe_id"]
        assert client.get(f"/recipes/{rid}").json()["instructions"][0]["duration_seconds"] is None

    def test_zero_means_no_timer_and_survives(self, client):
        """Regression: 0 and None both used to be "no duration", so clearing a
        timer fell back to parsing the step text and the timer came back."""
        payload = make_recipe()
        payload["instructions"] = [
            {
                "step_number": 1,
                # The text still states a duration; the 0 must win.
                "text": "Roast for 25 minutes.",
                "duration_seconds": 0,
            }
        ]
        rid = client.post("/recipes", json=payload).json()["recipe_id"]
        assert client.get(f"/recipes/{rid}").json()["instructions"][0]["duration_seconds"] == 0

    def test_absurd_durations_are_refused(self, client):
        for bad in (-60, 25 * 3600):
            payload = make_recipe()
            payload["instructions"] = [
                {"step_number": 1, "text": "Wait.", "duration_seconds": bad}
            ]
            assert client.post("/recipes", json=payload).status_code == 422, bad


class TestPhotos:
    def test_presigned_post_targets_the_bucket(self, client):
        body = client.post(
            "/recipes/photo-upload", json={"content_type": "image/jpeg"}
        ).json()
        assert body["image_key"].startswith(f"recipes/{USER}/")
        assert BUCKET in body["url"] or BUCKET in body["fields"].get("key", "")

    def test_recipe_with_photo_gets_a_view_url(self, client):
        key = client.post(
            "/recipes/photo-upload", json={"content_type": "image/jpeg"}
        ).json()["image_key"]

        created = client.post("/recipes", json=make_recipe(image_key=key)).json()
        assert created["image_key"] == key
        assert created["image_url"] and BUCKET in created["image_url"]

    def test_another_users_key_is_refused(self, client):
        payload = make_recipe(
            image_key=f"recipes/{OTHER_USER}/3f2a1c8e-1b2d-4f6a-9c0e-7d8b5a4e3f21.jpg"
        )
        assert client.post("/recipes", json=payload).status_code == 400


class TestPlanToShoppingList:
    """The core domain flow: plan a week, generate the list from it."""

    def _plan(self, client, recipe_id, servings=4, eat_out=False):
        return client.put(
            "/meal-plan?week=2026-08-03",
            json={
                "entries": [
                    {
                        "id": "e1",
                        "recipe_id": recipe_id,
                        "title": "Test Pasta",
                        "tags": [],
                        "day": "mon",
                        "meal": "dinner",
                        "who": None,
                        "eat_out": eat_out,
                        "servings": servings,
                    }
                ]
            },
        )

    def test_list_is_generated_from_the_plan(self, client):
        rid = client.post("/recipes", json=make_recipe()).json()["recipe_id"]
        assert self._plan(client, rid).status_code == 200

        items = client.post("/shopping-list/generate?week=2026-08-03").json()["items"]
        names = {i["name"] for i in items}
        assert "rigatoni" in names
        assert all(i["sources"] == ["Test Pasta"] for i in items)

    def test_servings_scale_the_quantities(self, client):
        rid = client.post("/recipes", json=make_recipe()).json()["recipe_id"]
        self._plan(client, rid, servings=8)  # recipe serves 4 -> double

        items = client.post("/shopping-list/generate?week=2026-08-03").json()["items"]
        rigatoni = next(i for i in items if i["name"] == "rigatoni")
        assert rigatoni["quantity"] == "500"

    def test_eating_out_contributes_nothing(self, client):
        rid = client.post("/recipes", json=make_recipe()).json()["recipe_id"]
        self._plan(client, rid, eat_out=True)

        items = client.post("/shopping-list/generate?week=2026-08-03").json()["items"]
        assert items == []

    def test_checked_state_survives_regeneration(self, client):
        rid = client.post("/recipes", json=make_recipe()).json()["recipe_id"]
        self._plan(client, rid)

        items = client.post("/shopping-list/generate?week=2026-08-03").json()["items"]
        items[0]["checked"] = True
        client.put("/shopping-list?week=2026-08-03", json={"items": items})

        regenerated = client.post("/shopping-list/generate?week=2026-08-03").json()
        ticked = [i for i in regenerated["items"] if i["checked"]]
        assert len(ticked) == 1
        assert ticked[0]["name"] == items[0]["name"]

    def test_custom_items_survive_regeneration(self, client):
        rid = client.post("/recipes", json=make_recipe()).json()["recipe_id"]
        self._plan(client, rid)
        items = client.post("/shopping-list/generate?week=2026-08-03").json()["items"]

        items.append(
            {
                "name": "paper towels",
                "unit": "",
                "quantity": "2",
                "sources": [],
                "checked": False,
                "custom": True,
                "removed": False,
            }
        )
        client.put("/shopping-list?week=2026-08-03", json={"items": items})

        regenerated = client.post("/shopping-list/generate?week=2026-08-03").json()
        assert "paper towels" in {i["name"] for i in regenerated["items"]}


def as_user(user_id):
    import api
    import dependencies

    api.app.dependency_overrides[dependencies.get_current_user] = lambda: user_id


def signed_out():
    import api

    api.app.dependency_overrides.clear()


class TestPublicRecipes:
    def _public(self, client, **overrides):
        return client.post(
            "/recipes", json=make_recipe(is_shareable=True, **overrides)
        ).json()["recipe_id"]

    def test_public_recipe_is_readable_without_sign_in(self, client):
        rid = self._public(client)
        signed_out()
        r = client.get(f"/public/recipes/{rid}")
        assert r.status_code == 200
        body = r.json()
        assert body["title"] == "Test Pasta"
        assert len(body["ingredients"]) == 2
        assert "owner_id" not in body

    def test_private_recipe_is_not(self, client):
        rid = client.post("/recipes", json=make_recipe()).json()["recipe_id"]
        signed_out()
        assert client.get(f"/public/recipes/{rid}").status_code == 404
        assert client.get("/public/recipes/not-a-recipe").status_code == 404
        assert client.get("/public/recipes/bad..id").status_code == 422

    def test_public_list_shows_only_public_recipes(self, client):
        from services import public_service

        self._public(client, title="Shown")
        client.post("/recipes", json=make_recipe(title="Hidden"))
        public_service._cache["items"] = None
        signed_out()
        rows = client.get("/public/recipes").json()
        assert [r["title"] for r in rows] == ["Shown"]
        assert "owner_id" not in rows[0]

    def test_making_it_private_stops_the_public_read(self, client):
        rid = self._public(client)
        client.put(f"/recipes/{rid}", json=make_recipe(is_shareable=False))
        signed_out()
        assert client.get(f"/public/recipes/{rid}").status_code == 404

    def test_signed_in_users_can_open_others_public_recipes_only(self, client):
        public = self._public(client)
        private = client.post("/recipes", json=make_recipe()).json()["recipe_id"]
        as_user(OTHER_USER)
        body = client.get(f"/recipes/{public}").json()
        assert body["owner_id"] is None and body["saved"] is False
        assert client.get(f"/recipes/{private}").status_code == 403
        # Read-only: the owner's rules for edits still apply.
        assert client.put(f"/recipes/{public}", json=make_recipe()).status_code == 403


class TestSavedRecipes:
    def _public(self, client, **overrides):
        return client.post(
            "/recipes", json=make_recipe(is_shareable=True, **overrides)
        ).json()["recipe_id"]

    def test_saved_recipe_appears_in_the_list_and_follows_the_owner(self, client):
        rid = self._public(client)
        as_user(OTHER_USER)
        assert client.post(f"/recipes/{rid}/save").json()["saved"] is True
        listed = client.get("/recipes").json()
        assert [(r["title"], r["saved"]) for r in listed] == [("Test Pasta", True)]
        assert client.get(f"/recipes/{rid}").json()["saved"] is True

        as_user(USER)
        client.put(f"/recipes/{rid}", json=make_recipe(title="Renamed", is_shareable=True))
        as_user(OTHER_USER)
        assert [r["title"] for r in client.get("/recipes").json()] == ["Renamed"]

    def test_it_disappears_when_the_owner_makes_it_private_or_deletes_it(self, client):
        a = self._public(client, title="A")
        b = self._public(client, title="B")
        as_user(OTHER_USER)
        client.post(f"/recipes/{a}/save")
        client.post(f"/recipes/{b}/save")

        as_user(USER)
        client.put(f"/recipes/{a}", json=make_recipe(title="A"))  # now private
        client.delete(f"/recipes/{b}")
        as_user(OTHER_USER)
        assert client.get("/recipes").json() == []

    def test_cannot_save_private_or_own_recipes(self, client):
        private = client.post("/recipes", json=make_recipe()).json()["recipe_id"]
        own = self._public(client)
        assert client.post(f"/recipes/{own}/save").status_code == 404
        as_user(OTHER_USER)
        assert client.post(f"/recipes/{private}/save").status_code == 404

    def test_remove_takes_it_off_the_list_only(self, client):
        rid = self._public(client)
        as_user(OTHER_USER)
        client.post(f"/recipes/{rid}/save")
        assert client.delete(f"/recipes/{rid}/save").status_code == 200
        assert client.get("/recipes").json() == []
        as_user(USER)
        assert client.get(f"/recipes/{rid}").status_code == 200

    def test_editing_makes_an_own_copy_that_replaces_the_saved_one(self, client):
        rid = self._public(client)
        as_user(OTHER_USER)
        client.post(f"/recipes/{rid}/save")
        copy = client.post(f"/recipes/{rid}/copy").json()
        assert copy["recipe_id"] != rid
        assert copy["owner_id"] == OTHER_USER
        assert copy["is_shareable"] is False
        listed = client.get("/recipes").json()
        assert [(r["recipe_id"], r["saved"]) for r in listed] == [(copy["recipe_id"], False)]
        # The copy is theirs to edit; the original is not.
        assert client.put(f"/recipes/{copy['recipe_id']}", json=make_recipe(title="Mine")).status_code == 200
        as_user(USER)
        assert client.get(f"/recipes/{rid}").json()["title"] == "Test Pasta"

    def test_copy_gets_its_own_photo(self, client):
        from utils import photos

        s3 = boto3.client("s3", region_name="us-east-1")
        key = photos.presigned_upload(USER, "image/jpeg")["image_key"]
        s3.put_object(Bucket=BUCKET, Key=key, Body=b"jpeg")
        rid = self._public(client, image_key=key)

        as_user(OTHER_USER)
        copy_key = client.post(f"/recipes/{rid}/copy").json()["image_key"]
        assert copy_key != key
        assert photos.owns_key(OTHER_USER, copy_key)
        assert s3.get_object(Bucket=BUCKET, Key=copy_key)["Body"].read() == b"jpeg"

    def test_account_deletion_removes_saved_rows(self, client):
        rid = self._public(client)
        as_user(OTHER_USER)
        client.post(f"/recipes/{rid}/save")
        client.delete("/users/me")
        table = boto3.resource("dynamodb", region_name="us-east-1").Table("SavedRecipeTable")
        assert table.scan()["Items"] == []


class TestPerWeekStorage:
    WEEK = "2026-08-03"

    def test_each_save_bumps_the_version(self, client):
        r1 = client.put(f"/meal-plan?week={self.WEEK}", json={"entries": []}).json()
        r2 = client.put(f"/meal-plan?week={self.WEEK}", json={"entries": [], "version": 1}).json()
        assert (r1["version"], r2["version"]) == (1, 2)
        assert client.get(f"/meal-plan?week={self.WEEK}").json()["version"] == 2

    def test_a_stale_save_is_refused(self, client):
        entry = {"id": "e1", "title": "Tacos"}
        client.put(f"/meal-plan?week={self.WEEK}", json={"entries": [entry]})
        # Another tab saved version 1 -> 2 in between.
        client.put(f"/meal-plan?week={self.WEEK}", json={"entries": [], "version": 1})
        r = client.put(f"/meal-plan?week={self.WEEK}", json={"entries": [entry], "version": 1})
        assert r.status_code == 409
        assert client.get(f"/meal-plan?week={self.WEEK}").json()["entries"] == []

    def test_first_save_with_version_zero(self, client):
        r = client.put(f"/shopping-list?week={self.WEEK}", json={"items": [], "version": 0})
        assert r.status_code == 200
        again = client.put(f"/shopping-list?week={self.WEEK}", json={"items": [], "version": 0})
        assert again.status_code == 409

    def test_weeks_are_separate_items_with_an_expiry(self, client):
        client.put(f"/meal-plan?week={self.WEEK}", json={"entries": [{"id": "a", "title": "A"}]})
        client.put("/meal-plan?week=2026-08-10", json={"entries": [{"id": "b", "title": "B"}]})
        table = boto3.resource("dynamodb", region_name="us-east-1").Table("MealPlanWeekTable")
        item = table.get_item(Key={"user_id": USER, "week": self.WEEK})["Item"]
        assert [e["title"] for e in item["entries"]] == ["A"]
        # A year after the week starts.
        from datetime import datetime, timezone

        expected = datetime(2027, 8, 3, tzinfo=timezone.utc).timestamp()
        assert int(item["expires_at"]) == int(expected)

    def test_regenerating_the_list_bumps_its_version(self, client):
        first = client.post(f"/shopping-list/generate?week={self.WEEK}").json()
        second = client.post(f"/shopping-list/generate?week={self.WEEK}").json()
        assert second["version"] == first["version"] + 1

    def test_account_deletion_removes_every_week(self, client):
        for week in (self.WEEK, "2026-08-10", "2026-08-17"):
            client.put(f"/meal-plan?week={week}", json={"entries": []})
            client.put(f"/shopping-list?week={week}", json={"items": []})
        assert client.delete("/users/me").status_code == 200
        ddb = boto3.resource("dynamodb", region_name="us-east-1")
        for name in ("MealPlanWeekTable", "ShoppingListWeekTable"):
            assert ddb.Table(name).scan()["Items"] == []


class TestPerWeekMigration:
    def test_copies_old_weeks_once(self, client):
        import importlib.util
        from pathlib import Path

        path = Path(__file__).resolve().parents[2] / "scripts" / "migrate_per_week.py"
        spec = importlib.util.spec_from_file_location("migrate_per_week", path)
        migration = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(migration)

        ddb = boto3.resource("dynamodb", region_name="us-east-1")
        for name in ("OldPlan", "OldList"):
            ddb.create_table(
                TableName=name,
                KeySchema=[{"AttributeName": "user_id", "KeyType": "HASH"}],
                AttributeDefinitions=[{"AttributeName": "user_id", "AttributeType": "S"}],
                BillingMode="PAY_PER_REQUEST",
            )
        entry = {"id": "e1", "title": "Tacos"}
        ddb.Table("OldPlan").put_item(Item={"user_id": USER, "weeks": {"2026-08-03": [entry], "2026-08-10": []}})
        ddb.Table("OldList").put_item(Item={"user_id": USER, "weeks": {"2026-08-03": {"items": [{"name": "salt"}]}}})

        new_plan, new_list = ddb.Table("MealPlanWeekTable"), ddb.Table("ShoppingListWeekTable")
        assert migration.migrate(ddb.Table("OldPlan"), new_plan, "entries", apply=False) == {"copied": 2, "already_there": 0}
        assert new_plan.scan()["Items"] == []

        assert migration.migrate(ddb.Table("OldPlan"), new_plan, "entries", apply=True)["copied"] == 2
        assert migration.migrate(ddb.Table("OldList"), new_list, "items", apply=True)["copied"] == 1
        assert client.get("/meal-plan?week=2026-08-03").json()["entries"][0]["title"] == "Tacos"
        assert client.get("/shopping-list?week=2026-08-03").json()["items"][0]["name"] == "salt"
        # Re-running copies nothing and leaves newer data alone.
        assert migration.migrate(ddb.Table("OldPlan"), new_plan, "entries", apply=True) == {"copied": 0, "already_there": 2}


class TestStructuredQuantities:
    def test_saving_stores_derived_amounts(self, client):
        recipe = make_recipe(
            ingredients=[
                {"name": "eggs", "quantity": "1-2", "measurement_type": ""},
                {"name": "flour", "quantity": "1 1/2", "measurement_type": "cups", "amount": 99},
                {"name": "salt", "quantity": "a pinch", "measurement_type": ""},
            ]
        )
        rid = client.post("/recipes", json=recipe).json()["recipe_id"]
        eggs, flour, salt = client.get(f"/recipes/{rid}").json()["ingredients"]
        assert (eggs["amount"], eggs["amount_max"]) == (1, 2)
        assert (flour["amount"], flour["unit"]) == (1.5, "cup")  # client's 99 ignored
        assert salt["amount"] is None and salt["quantity"] == "a pinch"

    def test_backfill_fills_old_recipes(self, client):
        import importlib.util
        from pathlib import Path

        path = Path(__file__).resolve().parents[2] / "scripts" / "backfill_amounts.py"
        spec = importlib.util.spec_from_file_location("backfill_amounts", path)
        backfill = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(backfill)

        table = boto3.resource("dynamodb", region_name="us-east-1").Table("RecipeTable")
        table.put_item(Item={
            "recipe_id": "old", "owner_id": USER, "title": "Old",
            "ingredients": [{"name": "rice", "quantity": "400", "measurement_type": "grams"}],
            "instructions": [],
        })
        assert backfill.backfill(table, apply=False) == 1
        assert backfill.backfill(table, apply=True) == 1
        rice = client.get("/recipes/old").json()["ingredients"][0]
        assert (rice["amount"], rice["unit"]) == (400, "g")
        assert backfill.backfill(table, apply=True) == 0


class TestGenerateCollisions:
    def test_generate_retries_when_another_write_lands_first(self, client):
        from unittest.mock import patch

        from services import shopping_list_service
        from utils import weeks

        real_write = weeks.write
        calls = {"n": 0}

        def write_after_a_rival(table, user_id, week, field, value, expected):
            calls["n"] += 1
            if calls["n"] == 1:
                # Another tab's generate lands between this one's read and write.
                real_write(table, user_id, week, field, [], None)
            return real_write(table, user_id, week, field, value, expected)

        with patch.object(shopping_list_service.weeks, "write", write_after_a_rival):
            r = client.post("/shopping-list/generate?week=2026-08-03")
        assert r.status_code == 200
        assert calls["n"] == 2
