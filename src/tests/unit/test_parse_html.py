"""parse() against small hand-written pages. No network, nothing mocked."""
from pathlib import Path

import pytest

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


class TestArticleMistakenForRecipe:
    """Parser weakness, pinned so a change to it is noticed.

    The heuristic keeps any <li> containing a word from MEASURE_UNITS, and
    that set includes "can". An article whose list says "a starter can be
    kept..." is therefore returned as a recipe, with sentences as ingredients
    and history paragraphs as steps. This is the case the UI's best-guess
    warning exists for.
    """

    def test_article_is_returned_as_a_heuristic_result(self):
        result = parse(load("wikipedia_article.html"), URL)

        assert result["source"] == "heuristic"
        assert len(result["ingredients"]) == 2
        # Sentences, not ingredients: nothing was split into quantity or unit.
        assert all(i["quantity"] == "" and i["measurement_type"] == "" for i in result["ingredients"])
        assert result["ingredients"][0]["name"] == "A starter can be kept alive for many years."
        # History paragraphs became "steps".
        assert len(result["instructions"]) == 3
