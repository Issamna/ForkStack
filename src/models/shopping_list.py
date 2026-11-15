from typing import List, Optional

from pydantic import BaseModel


class ShoppingItem(BaseModel):
    name: str
    unit: str = ""
    quantity: str = ""  # display string, e.g. "5" or "1.5" ("" when not summable)
    sources: List[str] = []  # recipe titles that need this ingredient
    checked: bool = False
    custom: bool = False  # user-added item; survives regenerate untouched
    removed: bool = False  # hidden from the list; stays hidden on regenerate
    category: str = "other"  # grocery aisle, assigned server-side


class ShoppingListIn(BaseModel):
    items: List[ShoppingItem] = []
    # See MealPlanIn.version.
    version: Optional[int] = None


class ShoppingListOut(BaseModel):
    week: str
    items: List[ShoppingItem] = []
    version: int = 0
