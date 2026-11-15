"""parse() against small hand-written pages. No network, nothing mocked."""
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from api import app
from tests.helpers import auth
from utils.parser import ImportFailed, parse

FIXTURES = Path(__file__).resolve().parent.parent / "fixtures" / "import"
URL = "https://example.com/recipes/x"


def load(name: str) -> str:
    return (FIXTURES / name).read_text(encoding="utf-8")


class TestStructuredPage:
    def test_reads_schema_org_recipe(self):
        result = parse(load("structured_recipe.html"), URL)

        assert result["source"] == "structured"
        assert result["title"] == "Simple Tomato Pasta"
        assert result["servings"] == 4
        assert result["total_time"] == 45
        assert len(result["ingredients"]) == 5
        assert len(result["instructions"]) == 4

    def test_ingredient_quantities_and_units(self):
        ingredients = parse(load("structured_recipe.html"), URL)["ingredients"]

        assert ingredients[0] == {
            "name": "olive oil",
            "quantity": "2",
            "measurement_type": "tablespoons",
        }
        assert ingredients[2]["quantity"] == "1 1/2"
        assert ingredients[2]["measurement_type"] == "cups"
        assert ingredients[3]["quantity"] == "200"
        assert ingredients[3]["measurement_type"] == "g"
        # No amount: the whole line stays in the name.
        assert ingredients[4] == {
            "name": "Salt and pepper to taste",
            "quantity": "",
            "measurement_type": "",
        }

    def test_steps_are_numbered_from_one(self):
        steps = parse(load("structured_recipe.html"), URL)["instructions"]

        assert [s["step_number"] for s in steps] == [1, 2, 3, 4]
        assert steps[0]["text"].startswith("Boil the spaghetti")


class TestHeuristicPage:
    def test_page_without_structured_data_is_a_best_guess(self):
        result = parse(load("heuristic_recipe.html"), URL)

        assert result["source"] == "heuristic"
        assert result["title"] == "Grandma's Pancakes"
        assert result["total_time"] is None
        assert [i["name"] for i in result["ingredients"]] == [
            "flour",
            "sugar",
            "baking powder",
            "milk",
        ]
        assert result["ingredients"][3]["quantity"] == "1 1/2"
        assert result["ingredients"][3]["measurement_type"] == "cups"
        assert len(result["instructions"]) == 3


class TestPagesWithNoRecipe:
    def test_bot_challenge_served_with_status_200(self):
        with pytest.raises(ImportFailed) as excinfo:
            parse(load("bot_challenge.html"), URL)

        assert excinfo.value.reason == "no_recipe"
        assert excinfo.value.status == 422

    def test_paywalled_page_with_hidden_ingredients(self):
        with pytest.raises(ImportFailed) as excinfo:
            parse(load("paywalled.html"), URL)

        assert excinfo.value.reason == "no_recipe"

    def test_article_with_no_list_items_that_look_like_ingredients(self):
        with pytest.raises(ImportFailed) as excinfo:
            parse(load("wikipedia_article_plain.html"), URL)

        assert excinfo.value.reason == "no_recipe"


class TestArticleIsNotARecipe:
    """An article whose list says "a starter can be kept..." used to come back
    as a recipe, because the heuristic kept any <li> containing a unit word
    such as "can". Ingredient lines must now start with an amount or a unit.
    """

    def test_article_with_unit_words_in_sentences_is_rejected(self):
        with pytest.raises(ImportFailed) as excinfo:
            parse(load("wikipedia_article.html"), URL)
        assert excinfo.value.reason == "no_recipe"


class TestParseHtmlRoute:
    """POST /recipes/parse-html: the page comes from the user's browser."""

    # The app is imported at module load, like the other unit tests: the
    # integration tests reload `api`, and a reloaded app has no auth override.
    client = TestClient(app)
    auth = auth("u1")

    def test_parses_a_page_without_fetching(self, monkeypatch):
        import utils.parser

        def no_network(*args, **kwargs):
            raise AssertionError("parse-html must not fetch")

        monkeypatch.setattr(utils.parser, "_fetch_html", no_network)
        r = self.client.post(
            "/recipes/parse-html",
            json={"url": URL, "html": load("structured_recipe.html")},
            headers=self.auth,
        )
        assert r.status_code == 200
        assert r.json()["source"] == "structured"
        assert r.json()["title"] == "Simple Tomato Pasta"

    def test_no_recipe_is_a_422_with_the_message(self):
        r = self.client.post(
            "/recipes/parse-html",
            json={"url": URL, "html": load("bot_challenge.html")},
            headers=self.auth,
        )
        assert r.status_code == 422
        assert r.json()["detail"] == "Couldn't find a recipe on that page."

    def test_rejects_oversized_pages_and_bad_urls(self):
        big = {"url": URL, "html": "x" * 3_000_001}
        assert self.client.post("/recipes/parse-html", json=big, headers=self.auth).status_code == 422
        bad = {"url": "javascript:alert(1)", "html": "<p>hi</p>"}
        assert self.client.post("/recipes/parse-html", json=bad, headers=self.auth).status_code == 422

    def test_requires_sign_in(self):
        r = self.client.post("/recipes/parse-html", json={"url": URL, "html": "<p></p>"})
        assert r.status_code == 401


class TestParseText:
    def test_with_headings(self):
        from utils.parser import parse_text

        text = """Lemon Rice

        Ingredients
        - 200 g basmati rice
        - 1 lemon, zested
        - Salt

        Method
        1. Rinse the rice and cook it in salted water for 12 minutes.
        2. Stir in the zest.
        """
        r = parse_text(text)
        assert r["title"] == "Lemon Rice"
        assert r["source"] == "text"
        assert [i["name"] for i in r["ingredients"]] == ["basmati rice", "lemon, zested", "Salt"]
        assert r["ingredients"][0]["quantity"] == "200"
        assert [s["text"] for s in r["instructions"]] == [
            "Rinse the rice and cook it in salted water for 12 minutes.",
            "Stir in the zest.",
        ]

    def test_without_headings(self):
        from utils.parser import parse_text

        text = "Toast\n2 slices bread\n1 tbsp butter\nToast the bread until golden, then spread the butter on it."
        r = parse_text(text)
        assert r["title"] == "Toast"
        assert len(r["ingredients"]) == 2
        assert len(r["instructions"]) == 1

    def test_route_and_empty_text(self):
        r = TestParseHtmlRoute.client.post(
            "/recipes/parse-text", json={"text": "hello"}, headers=TestParseHtmlRoute.auth
        )
        assert r.status_code == 422
        assert r.json()["detail"] == "Couldn't find ingredients or steps in that text."
