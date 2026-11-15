import base64
import boto3
import logging
import os
import re
import secrets
import uuid

from boto3.dynamodb.conditions import Key
from fastapi import APIRouter, HTTPException, Depends
from typing import List
from urllib.parse import urlparse

from dependencies import get_current_user
from models.recipe import (
    PhotoUploadIn,
    PhotoUploadOut,
    RecipeIn,
    RecipeOut,
    HTMLIn,
    ShareOut,
    TextIn,
    URLIn,
)
from utils import photos
from utils.db import RECIPE_OWNER_INDEX, query_all
from utils.ingredients import structure
from utils.parser import ImportFailed, parse, parse_text, recipe_scraper
from utils.pdf import build_recipe_pdf


dynamodb = boto3.resource("dynamodb")
table = dynamodb.Table(os.environ.get("RECIPE_TABLE", "RecipesTable"))

router = APIRouter()


def _with_photo(item: dict) -> dict:
    """Attach a short-lived view URL for the stored photo key."""
    return {**item, "image_url": photos.view_url(item.get("image_key"))}


def _accepted_key(recipe: RecipeIn, owner_id: str) -> str | None:
    """Take the submitted photo key only if it belongs to this user.

    `image_key` arrives from the client, so an unchecked value would let anyone
    attach (and then read, via the presigned URL) another user's object.
    """
    key = recipe.image_key
    if key and not photos.owns_key(owner_id, key):
        raise HTTPException(status_code=400, detail="Invalid image reference")
    return key


@router.post("", response_model=RecipeOut)
def create(recipe: RecipeIn, current_user_id: str = Depends(get_current_user)):
    recipe_id = str(uuid.uuid4())
    item = {
        "recipe_id": recipe_id,
        "title": recipe.title,
        "ingredients": [structure(i.dict()) for i in recipe.ingredients],
        "instructions": [s.dict() for s in recipe.instructions],
        "owner_id": current_user_id,
        "import_source_url": recipe.import_source_url,
        "recipe_tags": recipe.recipe_tags,
        "servings": recipe.servings,
        "total_time": recipe.total_time,
        "image_key": _accepted_key(recipe, current_user_id),
    }
    table.put_item(Item=item)
    return _with_photo(item)


@router.post("/photo-upload", response_model=PhotoUploadOut)
def photo_upload(
    payload: PhotoUploadIn, current_user_id: str = Depends(get_current_user)
):
    """Presigned POST so the browser can upload a photo directly to S3."""
    if payload.content_type not in photos.EXTENSIONS:
        raise HTTPException(status_code=400, detail="Unsupported image type")
    return photos.presigned_upload(current_user_id, payload.content_type)


def owned_by(user_id: str, **kwargs) -> list:
    """Every recipe this user owns, read from the owner index (no scan)."""
    return query_all(
        table,
        IndexName=RECIPE_OWNER_INDEX,
        KeyConditionExpression=Key("owner_id").eq(user_id),
        **kwargs,
    )


def _owned_item(recipe_id: str, user_id: str) -> dict:
    """The recipe if it exists and the caller owns it, else 404/403."""
    item = table.get_item(Key={"recipe_id": recipe_id}).get("Item")
    if not item:
        raise HTTPException(status_code=404, detail="Recipe not found")
    if item.get("owner_id") != user_id:
        raise HTTPException(status_code=403, detail="Access denied")
    return item


@router.get("", response_model=List[RecipeOut])
def list_all(current_user_id: str = Depends(get_current_user)):
    return [_with_photo(item) for item in owned_by(current_user_id)]


@router.get("/search", response_model=List[RecipeOut])
def search(title: str, current_user_id: str = Depends(get_current_user)):
    return [
        _with_photo(item)
        for item in owned_by(current_user_id)
        if title.lower() in item["title"].lower()
    ]


@router.get("/{recipe_id}", response_model=RecipeOut)
def get(recipe_id: str, user_id: str = Depends(get_current_user)):
    return _with_photo(_owned_item(recipe_id, user_id))


@router.get("/{recipe_id}/pdf")
def get_pdf(recipe_id: str, user_id: str = Depends(get_current_user)):
    item = _owned_item(recipe_id, user_id)

    pdf_bytes = build_recipe_pdf(item)
    slug = re.sub(r"[^a-z0-9]+", "-", (item.get("title") or "recipe").lower()).strip("-")
    return {
        "filename": f"{slug or 'recipe'}.pdf",
        "content_base64": base64.b64encode(pdf_bytes).decode("ascii"),
    }


@router.put("/{recipe_id}", response_model=RecipeOut)
def update(
    recipe_id: str, recipe: RecipeIn, current_user_id: str = Depends(get_current_user)
):
    response = table.get_item(Key={"recipe_id": recipe_id})
    item = response.get("Item")
    if not item:
        raise HTTPException(status_code=404, detail="Recipe not found")
    if item.get("owner_id") != current_user_id:
        raise HTTPException(
            status_code=403, detail="Not authorized to update this recipe"
        )

    new_key = _accepted_key(recipe, current_user_id)
    updated = {
        "recipe_id": recipe_id,
        "title": recipe.title,
        "ingredients": [structure(i.dict()) for i in recipe.ingredients],
        "instructions": [s.dict() for s in recipe.instructions],
        "owner_id": current_user_id,
        "import_source_url": recipe.import_source_url,
        "recipe_tags": recipe.recipe_tags,
        "servings": recipe.servings,
        "total_time": recipe.total_time,
        "image_key": new_key,
    }
    # The PUT body can't carry the share link; keep the one the recipe has.
    if item.get("share_token"):
        updated["share_token"] = item["share_token"]
    table.put_item(Item=updated)
    # Swapping or clearing the photo orphans the old object, which nothing else
    # would ever collect.
    old_key = item.get("image_key")
    if old_key and old_key != new_key:
        photos.delete(old_key)
    return _with_photo(updated)


@router.post("/{recipe_id}/share", response_model=ShareOut)
def share(recipe_id: str, current_user_id: str = Depends(get_current_user)):
    """Turn on the share link (idempotent: an existing link is kept)."""
    item = _owned_item(recipe_id, current_user_id)
    token = item.get("share_token")
    if not token:
        # 128 bits: links are unguessable, so they can't be enumerated.
        token = secrets.token_urlsafe(16)
        table.update_item(
            Key={"recipe_id": recipe_id},
            UpdateExpression="SET share_token = :t",
            ExpressionAttributeValues={":t": token},
        )
    return {"share_token": token}


@router.delete("/{recipe_id}/share")
def unshare(recipe_id: str, current_user_id: str = Depends(get_current_user)):
    """Turn off the share link. The old link stops working at once."""
    _owned_item(recipe_id, current_user_id)
    table.update_item(
        Key={"recipe_id": recipe_id}, UpdateExpression="REMOVE share_token"
    )
    return {"message": "Sharing turned off"}


@router.delete("/{recipe_id}")
def delete(recipe_id: str, current_user_id: str = Depends(get_current_user)):
    response = table.get_item(Key={"recipe_id": recipe_id})
    item = response.get("Item")
    if not item:
        raise HTTPException(status_code=404, detail="Recipe not found")
    if item.get("owner_id") != current_user_id:
        raise HTTPException(
            status_code=403, detail="Not authorized to delete this recipe"
        )

    table.delete_item(Key={"recipe_id": recipe_id})
    photos.delete(item.get("image_key"))
    return {"message": "Recipe deleted"}


logger = logging.getLogger(__name__)


@router.post("/parse-url")
def parse_recipe_url(data: URLIn, current_user_id: str = Depends(get_current_user)):
    # Log the domain only (never the full URL or the user) so import failures
    # can be counted per site.
    domain = (urlparse(data.url).hostname or "").lower()
    try:
        result = recipe_scraper(data.url)
    except ImportFailed as e:
        logger.info("import domain=%s outcome=%s", domain, e.reason)
        raise HTTPException(status_code=e.status, detail=e.detail)
    except Exception:
        logger.exception("import domain=%s outcome=error", domain)
        raise HTTPException(
            status_code=400, detail="Couldn't read a recipe from that page."
        )
    logger.info("import domain=%s outcome=%s", domain, result["source"])
    return result


@router.post("/parse-html")
def parse_recipe_html(data: HTMLIn, current_user_id: str = Depends(get_current_user)):
    """Parse a page the browser already has. No outbound request is made, so
    none of the fetch's SSRF concerns apply; only the parse half runs."""
    domain = (urlparse(data.url).hostname or "").lower()
    try:
        result = parse(data.html, data.url)
    except ImportFailed as e:
        logger.info("import via=browser domain=%s outcome=%s", domain, e.reason)
        raise HTTPException(status_code=e.status, detail=e.detail)
    except Exception:
        logger.exception("import via=browser domain=%s outcome=error", domain)
        raise HTTPException(
            status_code=400, detail="Couldn't read a recipe from that page."
        )
    logger.info("import via=browser domain=%s outcome=%s", domain, result["source"])
    return result


@router.post("/parse-text")
def parse_recipe_text(data: TextIn, current_user_id: str = Depends(get_current_user)):
    """Split pasted recipe text into a draft. Nothing is fetched or saved."""
    try:
        return parse_text(data.text)
    except ImportFailed as e:
        raise HTTPException(status_code=e.status, detail=e.detail)
