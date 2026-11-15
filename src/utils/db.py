"""DynamoDB access helpers."""


def scan_all(table, **kwargs) -> list:
    """Return every item from a table scan, following pagination.

    A single ``table.scan()`` returns at most 1 MB of data and a
    ``LastEvaluatedKey`` when more remains. Reading only the first page (the
    common ``.scan().get("Items")`` pattern) silently drops items once a table
    grows past that limit -- recipes vanish from lists, and a user whose record
    falls on a later page can't be found at login. This loops until the scan is
    exhausted. Extra kwargs (e.g. ``FilterExpression``, ``ProjectionExpression``)
    are forwarded to each page.
    """
    items = []
    response = table.scan(**kwargs)
    items.extend(response.get("Items", []))
    while "LastEvaluatedKey" in response:
        response = table.scan(ExclusiveStartKey=response["LastEvaluatedKey"], **kwargs)
        items.extend(response.get("Items", []))
    return items


def query_all(table, **kwargs) -> list:
    """Return every item from a query, following pagination (see scan_all)."""
    items = []
    response = table.query(**kwargs)
    items.extend(response.get("Items", []))
    while "LastEvaluatedKey" in response:
        response = table.query(ExclusiveStartKey=response["LastEvaluatedKey"], **kwargs)
        items.extend(response.get("Items", []))
    return items


# Global secondary index on RecipeTable by owner, so a user's recipes are a
# query instead of a scan of everyone's. Mirrors infrastructure/app_stack.py.
RECIPE_OWNER_INDEX = "OwnerIndex"
# Sparse index on share_token: only recipes with a share link are in it.
SHARE_TOKEN_INDEX = "ShareTokenIndex"


def table_definition(name: str, key: str) -> dict:
    """create_table kwargs for local and test tables (moto), matching the
    key schema and indexes AppStack deploys."""
    definition = {
        "TableName": name,
        "KeySchema": [{"AttributeName": key, "KeyType": "HASH"}],
        "AttributeDefinitions": [{"AttributeName": key, "AttributeType": "S"}],
        "BillingMode": "PAY_PER_REQUEST",
    }
    if name == "RecipeTable":
        definition["AttributeDefinitions"] += [
            {"AttributeName": "owner_id", "AttributeType": "S"},
            {"AttributeName": "share_token", "AttributeType": "S"},
        ]
        definition["GlobalSecondaryIndexes"] = [
            {
                "IndexName": index,
                "KeySchema": [{"AttributeName": attr, "KeyType": "HASH"}],
                "Projection": {"ProjectionType": "ALL"},
            }
            for index, attr in (
                (RECIPE_OWNER_INDEX, "owner_id"),
                (SHARE_TOKEN_INDEX, "share_token"),
            )
        ]
    return definition
