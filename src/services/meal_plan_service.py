import os

import boto3
from fastapi import APIRouter, Depends, Query

from dependencies import get_current_user
from models.meal_plan import MealPlanIn, MealPlanOut
from utils import weeks

dynamodb = boto3.resource("dynamodb")
table = dynamodb.Table(os.environ.get("MEAL_PLAN_TABLE", "MealPlanWeekTable"))

router = APIRouter()

# One item per user per week, keyed by the week's Monday (ISO); see utils/weeks.
WeekParam = Query(..., pattern=r"^\d{4}-\d{2}-\d{2}$", description="Monday of the week, YYYY-MM-DD")


@router.get("", response_model=MealPlanOut)
def get_plan(week: str = WeekParam, user_id: str = Depends(get_current_user)):
    entries, version = weeks.read(table, user_id, week, "entries")
    return {"week": week, "entries": entries, "version": version}


@router.put("", response_model=MealPlanOut)
def save_plan(
    plan: MealPlanIn,
    week: str = WeekParam,
    user_id: str = Depends(get_current_user),
):
    entries = [e.dict() for e in plan.entries]
    version = weeks.write(table, user_id, week, "entries", entries, plan.version)
    return {"week": week, "entries": entries, "version": version}
