"""One-off: copy meal plans and shopping lists into the per-week tables.

The old tables hold one item per user with every week inside it
({"user_id", "weeks": {week: ...}}). The new ones hold one item per user per
week ({"user_id", "week", "entries"|"items", "version", "expires_at"}).

Nothing is deleted: the old tables stay until the owner has checked the new
ones. Weeks already present in the new table are left alone, so the script
can be re-run safely. Dry run by default; pass --apply to write.

    python src/scripts/migrate_per_week.py \
        --old-plan MealPlanTable --new-plan MealPlanWeekTable \
        --old-list ShoppingListTable --new-list ShoppingListWeekTable \
        --endpoint http://localhost:5001          # dry run, local
"""

import argparse
import os
import sys

import boto3

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from utils.weeks import _expires_at  # same expiry as the API writes


def _weeks(old_table):
    """Yield (user_id, week, value) from every old item."""
    kwargs = {}
    while True:
        page = old_table.scan(**kwargs)
        for item in page.get("Items", []):
            for week, value in (item.get("weeks") or {}).items():
                yield item["user_id"], week, value
        if "LastEvaluatedKey" not in page:
            return
        kwargs["ExclusiveStartKey"] = page["LastEvaluatedKey"]


def migrate(old_table, new_table, field: str, apply: bool) -> dict:
    counts = {"copied": 0, "already_there": 0}
    for user_id, week, value in _weeks(old_table):
        # Old plan weeks are a list of entries; old list weeks are {"items": [...]}.
        if field == "items" and isinstance(value, dict):
            value = value.get("items", [])
        key = {"user_id": user_id, "week": week}
        if new_table.get_item(Key=key).get("Item"):
            counts["already_there"] += 1
            continue
        counts["copied"] += 1
        if apply:
            new_table.put_item(
                Item={**key, field: value, "version": 1, "expires_at": _expires_at(week)}
            )
    return counts


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    for flag in ("--old-plan", "--new-plan", "--old-list", "--new-list"):
        parser.add_argument(flag, required=True)
    parser.add_argument("--endpoint", default=None)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args(argv)

    ddb = boto3.resource("dynamodb", endpoint_url=args.endpoint)
    verb = "Copied" if args.apply else "Would copy"
    for label, old, new, field in (
        ("meal plan", args.old_plan, args.new_plan, "entries"),
        ("shopping list", args.old_list, args.new_list, "items"),
    ):
        c = migrate(ddb.Table(old), ddb.Table(new), field, args.apply)
        print(f"{label}: {verb} {c['copied']} weeks; {c['already_there']} already in {new}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
