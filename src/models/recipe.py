import re
from pydantic import BaseModel, Field, field_validator
from typing import List, Optional


class Ingredient(BaseModel):
    name: str
    # What the cook typed ("1 1/2", "1-2", "a pinch"), shown as written.
    quantity: str
    measurement_type: Optional[str] = ""
    # Derived by the server from quantity and measurement_type on every save
    # (utils.ingredients.structure); anything a client sends is replaced.
    # amount_max is set only for ranges; unit is "" when it isn't one of
    # utils.ingredients.UNITS.
    amount: Optional[float] = None
    amount_max: Optional[float] = None
    unit: Optional[str] = None


class InstructionStep(BaseModel):
    step_number: int
    text: str
    # Indices into the recipe's ingredient list that this step uses. None means
    # the cook never curated it, and readers fall back to matching the step text
    # -- an empty list means "deliberately none", which is a different thing.
    ingredients: Optional[List[int]] = None
    # Timer length in seconds. None means never set, and readers fall back to
    # reading a duration out of the step text; 0 means the cook deliberately
    # wants no timer here -- without that distinction a cleared timer would be
    # re-derived from the text and reappear.
    duration_seconds: Optional[int] = Field(default=None, ge=0, le=24 * 3600)


class RecipeIn(BaseModel):
    title: str
    ingredients: List[Ingredient]
    instructions: List[InstructionStep]
    # Public: anyone can read it, without an account, and it is listed on
    # /public/recipes. Shown as Public/Private in the app.
    is_shareable: bool = False
    owner_id: Optional[str] = None
    import_source_url: Optional[str] = None
    recipe_tags: Optional[list[str]] = []
    servings: Optional[int] = None
    # Total time in minutes. Optional: hand-entered recipes often omit it and
    # not every imported page publishes one, so every surface must tolerate None.
    total_time: Optional[int] = None
    # S3 object key for a user-uploaded photo; None falls back to the
    # tag-based placeholder the frontend picks.
    image_key: Optional[str] = None

    @field_validator("import_source_url")
    def validate_url(cls, v):
        if v and not re.match(r"^https?://", v):
            raise ValueError("URL must start with http:// or https://")
        return v


class RecipeOut(RecipeIn):
    recipe_id: str
    # Presigned GET minted per response -- short-lived, so never persisted.
    image_url: Optional[str] = None
    # True when this is another user's public recipe the caller saved. Their
    # list shows it, read-only; owner_id is left out for recipes not theirs.
    saved: bool = False


class PublicRecipeSummary(BaseModel):
    """One row of the public list. No owner."""

    recipe_id: str
    title: str
    recipe_tags: Optional[list[str]] = []
    servings: Optional[int] = None
    total_time: Optional[int] = None
    image_url: Optional[str] = None


class PublicRecipeOut(PublicRecipeSummary):
    """A public recipe as anyone sees it, signed in or not. No owner."""

    ingredients: List[Ingredient]
    instructions: List[InstructionStep]
    import_source_url: Optional[str] = None


class PhotoUploadIn(BaseModel):
    content_type: str


class PhotoUploadOut(BaseModel):
    image_key: str
    url: str
    fields: dict


class URLIn(BaseModel):
    url: str


class TextIn(BaseModel):
    """Recipe text the user pasted (the last-resort import)."""

    text: str = Field(..., min_length=1, max_length=50_000)


class HTMLIn(BaseModel):
    """A page the user's own browser already loaded (the bookmarklet route,
    for sites that block the server's fetch)."""

    url: str
    # Same ceiling as a server-side fetch (utils.parser._MAX_HTML_BYTES).
    html: str = Field(..., max_length=3_000_000)

    @field_validator("url")
    def validate_url(cls, v):
        if not re.match(r"^https?://", v):
            raise ValueError("URL must start with http:// or https://")
        return v


class RecipeTag(BaseModel):
    id: Optional[str] = None
    name: str
