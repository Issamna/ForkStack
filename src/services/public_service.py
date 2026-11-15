"""Public recipes: readable by anyone, with no sign-in.

A recipe is public while its owner has it set to Public (`is_shareable`).
These routes never return the owner. Saving or copying a public recipe needs
an account and lives in recipe_service.

The list is a filtered scan of RecipeTable, cached in the Lambda for a
minute, so repeated visits don't each read the table. At a few thousand
recipes this is cheap; past that, a sparse index on a public-only attribute
would replace the scan.
"""

import os
import time

import boto3
from boto3.dynamodb.conditions import Attr
from fastapi import APIRouter, HTTPException, Path
from typing import List

from models.recipe import PublicRecipeOut, PublicRecipeSummary
from utils import photos
from utils.db import scan_all

dynamodb = boto3.resource("dynamodb")
table = dynamodb.Table(os.environ.get("RECIPE_TABLE", "RecipesTable"))

router = APIRouter()

RecipeIdParam = Path(..., pattern=r"^[A-Za-z0-9-]{1,64}$")

CACHE_SECONDS = 60
_cache: dict = {"at": 0.0, "items": None}

_SUMMARY_FIELDS = (
    "recipe_id", "title", "recipe_tags", "servings", "total_time", "image_key"
)


def _public_summaries() -> list:
    now = time.monotonic()
    if _cache["items"] is None or now - _cache["at"] > CACHE_SECONDS:
        names = {f"#{f}": f for f in _SUMMARY_FIELDS}
        items = scan_all(
            table,
            FilterExpression=Attr("is_shareable").eq(True),
            ProjectionExpression=", ".join(names),
            ExpressionAttributeNames=names,
        )
        items.sort(key=lambda i: (i.get("title") or "").lower())
        _cache.update(at=now, items=items)
    return _cache["items"]


@router.get("/recipes", response_model=List[PublicRecipeSummary])
def list_public():
    # Photo URLs are minted per response; the cache holds only the keys.
    return [
        {
            **{k: v for k, v in item.items() if k != "image_key"},
            "image_url": photos.view_url(item.get("image_key")),
        }
        for item in _public_summaries()
    ]


@router.get("/recipes/{recipe_id}", response_model=PublicRecipeOut)
def read_public(recipe_id: str = RecipeIdParam):
    item = table.get_item(Key={"recipe_id": recipe_id}).get("Item")
    # A private recipe reads exactly like a missing one.
    if not item or item.get("is_shareable") is not True:
        raise HTTPException(status_code=404, detail="This recipe isn't public.")
    return {
        "recipe_id": item["recipe_id"],
        "title": item.get("title", ""),
        "ingredients": item.get("ingredients", []),
        "instructions": item.get("instructions", []),
        "recipe_tags": item.get("recipe_tags") or [],
        "servings": item.get("servings"),
        "total_time": item.get("total_time"),
        "import_source_url": item.get("import_source_url"),
        "image_url": photos.view_url(item.get("image_key")),
    }
