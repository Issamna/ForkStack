"""One-off: add the derived amount, amount_max and unit to every ingredient.

Recipes saved before structured quantities existed have only the typed
text. The API derives the numbers on every save; this fills them in for
recipes nobody has edited since. Safe to re-run (it recomputes the same
values). Dry run by default; pass --apply to write.

    python src/scripts/backfill_amounts.py --table RecipeTable \
        --endpoint http://localhost:5001          # dry run, local
"""

import argparse
import os
import sys

import boto3

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from utils.ingredients import structure


def backfill(table, apply: bool) -> int:
    changed = 0
    kwargs = {"ProjectionExpression": "recipe_id, ingredients"}
    while True:
        page = table.scan(**kwargs)
        for item in page.get("Items", []):
            old = item.get("ingredients") or []
            new = [structure(i) for i in old]
            if new == old:
                continue
            changed += 1
            if apply:
                table.update_item(
                    Key={"recipe_id": item["recipe_id"]},
                    UpdateExpression="SET ingredients = :i",
                    ExpressionAttributeValues={":i": new},
                )
        if "LastEvaluatedKey" not in page:
            return changed
        kwargs["ExclusiveStartKey"] = page["LastEvaluatedKey"]


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--table", required=True)
    parser.add_argument("--endpoint", default=None)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args(argv)
    table = boto3.resource("dynamodb", endpoint_url=args.endpoint).Table(args.table)
    n = backfill(table, args.apply)
    print(f"{'Updated' if args.apply else 'Would update'} {n} recipes.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
