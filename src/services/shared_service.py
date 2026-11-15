"""Share links: read a recipe by its share token, and save a copy.

GET needs no sign-in; anyone holding the link can read the recipe. The token
is 128 random bits, so links can't be guessed or enumerated. Reads go through
a sparse index on share_token, so unshared recipes are not even in it.
"""

import os
import re
import uuid

import boto3
from boto3.dynamodb.conditions import Key
from fastapi import APIRouter, Depends, HTTPException, Path

from dependencies import get_current_user
from models.recipe import RecipeOut, SharedRecipeOut
from utils import photos
from utils.db import SHARE_TOKEN_INDEX
from utils.ingredients import structure

dynamodb = boto3.resource("dynamodb")
table = dynamodb.Table(os.environ.get("RECIPE_TABLE", "RecipesTable"))

router = APIRouter()

TokenParam = Path(..., pattern=r"^[A-Za-z0-9_-]{16,64}$")

NOT_FOUND = HTTPException(
    status_code=404, detail="This link doesn't work. The recipe may no longer be shared."
)


def _by_token(token: str) -> dict:
    items = table.query(
        IndexName=SHARE_TOKEN_INDEX,
        KeyConditionExpression=Key("share_token").eq(token),
        Limit=1,
    ).get("Items", [])
    if not items:
        raise NOT_FOUND
    return items[0]


@router.get("/{token}", response_model=SharedRecipeOut)
def read_shared(token: str = TokenParam):
    item = _by_token(token)
    # Only the fields a visitor should see: no recipe id, owner or token.
    return {
        "title": item.get("title", ""),
        "ingredients": item.get("ingredients", []),
        "instructions": item.get("instructions", []),
        "recipe_tags": item.get("recipe_tags") or [],
        "servings": item.get("servings"),
        "total_time": item.get("total_time"),
        "import_source_url": item.get("import_source_url"),
        "image_url": photos.view_url(item.get("image_key")),
    }


@router.post("/{token}/save", response_model=RecipeOut)
def save_copy(token: str = TokenParam, current_user_id: str = Depends(get_current_user)):
    """Copy a shared recipe into the caller's own recipes."""
    item = _by_token(token)
    copy = {
        "recipe_id": str(uuid.uuid4()),
        "owner_id": current_user_id,
        "title": item.get("title", ""),
        "ingredients": [structure(i) for i in item.get("ingredients", [])],
        "instructions": item.get("instructions", []),
        "recipe_tags": item.get("recipe_tags") or [],
        "servings": item.get("servings"),
        "total_time": item.get("total_time"),
        "import_source_url": item.get("import_source_url"),
        "image_key": photos.copy_for(current_user_id, item.get("image_key")),
    }
    table.put_item(Item=copy)
    return {**copy, "image_url": photos.view_url(copy["image_key"])}
