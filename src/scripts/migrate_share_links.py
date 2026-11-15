"""One-off: turn the old "shareable" flag into share links.

Before share links, a recipe marked is_shareable showed up in every user's
Discover tab. The owner chose to keep those recipes reachable: each gets a
share link, and the is_shareable attribute is removed from every recipe.

Dry run by default; pass --apply to write. Point it at a table with
--table (and --endpoint for a local or test DynamoDB). It never runs without
an explicit table name, so it can't hit production by accident.

    python src/scripts/migrate_share_links.py --table RecipeTable \
        --endpoint http://localhost:5001          # dry run, local
    python src/scripts/migrate_share_links.py --table <name> --apply
"""

import argparse
import secrets
import sys

import boto3


def migrate(table, apply: bool) -> dict:
    counts = {"linked": 0, "flag_removed": 0}
    kwargs = {"ProjectionExpression": "recipe_id, is_shareable, share_token"}
    while True:
        page = table.scan(**kwargs)
        for item in page.get("Items", []):
            if "is_shareable" not in item:
                continue
            key = {"recipe_id": item["recipe_id"]}
            if item["is_shareable"] is True and not item.get("share_token"):
                counts["linked"] += 1
                update = {
                    "UpdateExpression": "SET share_token = :t REMOVE is_shareable",
                    "ExpressionAttributeValues": {":t": secrets.token_urlsafe(16)},
                }
            else:
                counts["flag_removed"] += 1
                update = {"UpdateExpression": "REMOVE is_shareable"}
            if apply:
                table.update_item(Key=key, **update)
        if "LastEvaluatedKey" not in page:
            return counts
        kwargs["ExclusiveStartKey"] = page["LastEvaluatedKey"]


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--table", required=True)
    parser.add_argument("--endpoint", default=None)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args(argv)

    ddb = boto3.resource("dynamodb", endpoint_url=args.endpoint)
    counts = migrate(ddb.Table(args.table), args.apply)
    verb = "Updated" if args.apply else "Would update"
    print(
        f"{verb}: {counts['linked']} recipes get a share link; "
        f"{counts['flag_removed']} others lose the old is_shareable flag."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
