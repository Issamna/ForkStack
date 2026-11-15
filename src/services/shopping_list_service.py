import os

import boto3
from fastapi import APIRouter, Depends, HTTPException, Query

from dependencies import get_current_user
from models.shopping_list import ShoppingListIn, ShoppingListOut
from utils import weeks
from utils.categories import categorize
from utils.ingredients import canonical_name, canonical_unit, clean_name
from utils.quantity import format_quantity, parse_quantity, parse_servings

dynamodb = boto3.resource("dynamodb")
table = dynamodb.Table(os.environ.get("SHOPPING_LIST_TABLE", "ShoppingListWeekTable"))
meal_plan_table = dynamodb.Table(os.environ.get("MEAL_PLAN_TABLE", "MealPlanWeekTable"))
recipe_table = dynamodb.Table(os.environ.get("RECIPE_TABLE", "RecipeTable"))

router = APIRouter()

WeekParam = Query(..., pattern=r"^\d{4}-\d{2}-\d{2}$")


def _generate_items(user_id: str, week: str, prev_items: list) -> list:
    entries, _ = weeks.read(meal_plan_table, user_id, week, "entries")

    # Carry user-added items through untouched; remember checked/removed state
    # for recipe-derived items by canonical name + unit.
    customs = []
    prev_state: dict = {}
    for i in prev_items:
        if i.get("custom"):
            customs.append({**i, "category": categorize(i.get("name", ""))})
            continue
        key = (canonical_name(i.get("name", "")), canonical_unit(i.get("unit", "")))
        state = prev_state.setdefault(key, {"checked": False, "removed": False})
        state["checked"] = state["checked"] or bool(i.get("checked"))
        state["removed"] = state["removed"] or bool(i.get("removed"))

    agg: dict = {}
    for entry in entries:
        if not entry.get("recipe_id") or entry.get("eat_out"):
            continue
        recipe = recipe_table.get_item(
            Key={"recipe_id": entry["recipe_id"]}
        ).get("Item")
        # Plan entries carry a client-supplied recipe_id, so only read recipes
        # the caller can open: their own, or public ones (saved or not). A
        # recipe its owner has since made private drops off the list.
        if not recipe or not (
            recipe.get("owner_id") == user_id or recipe.get("is_shareable") is True
        ):
            continue

        base = parse_servings(recipe.get("servings"))
        want = parse_servings(entry.get("servings")) or base
        scale = (want / base) if (base and want and base > 0) else 1.0
        title = recipe.get("title", "Recipe")

        for ing in recipe.get("ingredients", []):
            name = (ing.get("name") or "").strip()
            if not name:
                continue
            cname = canonical_name(name)
            if not cname:
                continue
            unit = canonical_unit(ing.get("measurement_type") or "")
            key = (cname, unit)
            slot = agg.setdefault(
                key,
                {
                    "name": clean_name(name),
                    "unit": unit,
                    "total": 0.0,
                    "num": False,
                    "sources": [],
                },
            )
            # Stored amounts (derived on save); a range buys its upper bound.
            # Recipes saved before amounts existed are parsed here instead.
            stored = ing.get("amount_max") or ing.get("amount")
            qty = float(stored) if stored is not None else parse_quantity(ing.get("quantity"))
            if qty is not None:
                slot["total"] += qty * scale
                slot["num"] = True
            if title not in slot["sources"]:
                slot["sources"].append(title)

    items = [
        {
            "name": v["name"],
            "unit": v["unit"],
            "quantity": format_quantity(v["total"]) if v["num"] else "",
            "sources": v["sources"],
            "checked": prev_state.get(key, {}).get("checked", False),
            "custom": False,
            "removed": prev_state.get(key, {}).get("removed", False),
            "category": categorize(v["name"]),
        }
        for key, v in agg.items()
    ]
    items.extend(customs)
    items.sort(key=lambda i: i.get("name", "").lower())
    return items


@router.post("/generate", response_model=ShoppingListOut)
def generate(week: str = WeekParam, user_id: str = Depends(get_current_user)):
    # Conditional on what was read, so a tick saved meanwhile is not lost.
    # On a collision (another save or generate landed first) read again and
    # rebuild from that: regenerating is safe to repeat, so the caller never
    # sees a conflict from it.
    for attempt in range(3):
        prev, version = weeks.read(table, user_id, week, "items")
        items = _generate_items(user_id, week, prev)
        try:
            version = weeks.write(table, user_id, week, "items", items, version)
        except HTTPException as e:
            if e.status_code == 409 and attempt < 2:
                continue
            raise
        return {"week": week, "items": items, "version": version}


@router.get("", response_model=ShoppingListOut)
def get_list(week: str = WeekParam, user_id: str = Depends(get_current_user)):
    items, version = weeks.read(table, user_id, week, "items")
    return {"week": week, "items": items, "version": version}


@router.put("", response_model=ShoppingListOut)
def save_list(
    payload: ShoppingListIn,
    week: str = WeekParam,
    user_id: str = Depends(get_current_user),
):
    # Categories are always assigned server-side so user-added items get an
    # aisle the moment they're saved.
    items = [
        {**i.dict(), "category": categorize(i.name)} for i in payload.items
    ]
    version = weeks.write(table, user_id, week, "items", items, payload.version)
    return {"week": week, "items": items, "version": version}
