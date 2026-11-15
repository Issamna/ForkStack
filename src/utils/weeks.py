"""Per-week storage for the meal plan and the shopping list.

Each user has one item per week, keyed (user_id, week), holding that week's
value under one attribute ("entries" or "items"). Every write bumps a
version number. A client that sends the version it last saw gets a 409 if
another tab or device saved the week in between, instead of silently
overwriting it. Writes without a version are unconditional (older clients).

Weeks expire a year after they start (DynamoDB TTL on expires_at), so old
weeks don't pile up forever.
"""

from datetime import date, datetime, time, timedelta, timezone

from boto3.dynamodb.conditions import Key
from botocore.exceptions import ClientError
from fastapi import HTTPException

KEEP_WEEKS_FOR = timedelta(days=365)

CONFLICT = HTTPException(
    status_code=409,
    detail="This week was changed in another tab or device. Reload to see the latest.",
)


def _expires_at(week: str) -> int:
    start = datetime.combine(date.fromisoformat(week), time(), tzinfo=timezone.utc)
    return int((start + KEEP_WEEKS_FOR).timestamp())


def read(table, user_id: str, week: str, field: str) -> tuple[list, int]:
    """The week's value and version ([], 0 when nothing is stored)."""
    item = table.get_item(Key={"user_id": user_id, "week": week}).get("Item") or {}
    return item.get(field, []), int(item.get("version", 0))


def write(table, user_id: str, week: str, field: str, value: list, expected: int | None) -> int:
    """Store the week's value and return the new version.

    `expected` is the version the caller last read; None skips the check.
    """
    kwargs = {
        "Key": {"user_id": user_id, "week": week},
        "UpdateExpression": (
            "SET #f = :v, expires_at = :x, version = if_not_exists(version, :zero) + :one"
        ),
        "ExpressionAttributeNames": {"#f": field},
        "ExpressionAttributeValues": {
            ":v": value,
            ":x": _expires_at(week),
            ":zero": 0,
            ":one": 1,
        },
        "ReturnValues": "UPDATED_NEW",
    }
    if expected is not None:
        kwargs["ConditionExpression"] = (
            "attribute_not_exists(version) OR version = :expected"
            if expected == 0
            else "version = :expected"
        )
        kwargs["ExpressionAttributeValues"][":expected"] = expected
    try:
        result = table.update_item(**kwargs)
    except ClientError as e:
        if e.response.get("Error", {}).get("Code") == "ConditionalCheckFailedException":
            raise CONFLICT
        raise
    return int(result["Attributes"]["version"])


def delete_all(table, user_id: str) -> None:
    """Remove every week stored for a user."""
    kwargs = {
        "KeyConditionExpression": Key("user_id").eq(user_id),
        "ProjectionExpression": "user_id, week",
    }
    with table.batch_writer() as batch:
        while True:
            page = table.query(**kwargs)
            for item in page.get("Items", []):
                batch.delete_item(Key={"user_id": item["user_id"], "week": item["week"]})
            if "LastEvaluatedKey" not in page:
                return
            kwargs["ExclusiveStartKey"] = page["LastEvaluatedKey"]
