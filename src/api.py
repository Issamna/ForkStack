import logging
import os
import sys
import uuid

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from mangum import Mangum

from services import (
    feedback_service,
    recipe_service,
    user_service,
    tag_service,
    ingredient_service,
    meal_plan_service,
    shopping_list_service,
    shared_service,
)

logger = logging.getLogger()
logger.setLevel(logging.INFO)

if not logger.handlers:
    handler = logging.StreamHandler(sys.stdout)
    formatter = logging.Formatter("%(asctime)s - %(levelname)s - %(message)s")
    handler.setFormatter(formatter)
    logger.addHandler(handler)

# debug=False: never return stack traces / internal state to clients (details
# still go to CloudWatch). Interactive docs and the OpenAPI schema are disabled
# so the full API surface isn't exposed unauthenticated.
app = FastAPI(debug=False, docs_url=None, redoc_url=None, openapi_url=None)
app.include_router(recipe_service.router, prefix="/recipes", tags=["recipes"])
app.include_router(user_service.router, prefix="/users", tags=["users"])
app.include_router(tag_service.router, prefix="/tags", tags=["tags"])
app.include_router(ingredient_service.router, prefix="/ingredients", tags=["ingredients"])
app.include_router(meal_plan_service.router, prefix="/meal-plan", tags=["meal-plan"])
app.include_router(
    shopping_list_service.router, prefix="/shopping-list", tags=["shopping-list"]
)
app.include_router(feedback_service.router, prefix="/feedback", tags=["feedback"])
# The one route group with no sign-in on its read path (share links).
app.include_router(shared_service.router, prefix="/shared", tags=["shared"])


def _request_id(request: Request) -> str:
    """API Gateway's request id when running under Mangum, else a fresh one."""
    event = request.scope.get("aws.event") or {}
    return (event.get("requestContext") or {}).get("requestId") or str(uuid.uuid4())


@app.exception_handler(Exception)
async def log_unhandled(request: Request, exc: Exception):
    # Without this, an unhandled error becomes a bare 500 with nothing in the
    # logs to find it by. The id is returned so a user report can be matched
    # to the log line; the error itself is never sent to the client.
    request_id = _request_id(request)
    logger.exception(
        "unhandled error request_id=%s method=%s path=%s",
        request_id,
        request.method,
        request.url.path,
    )
    return JSONResponse(
        status_code=500,
        content={"detail": "Something went wrong on our side.", "request_id": request_id},
    )


# Comma-separated list of allowed origins; defaults to the Angular dev server.
allowed_origins = [
    origin.strip()
    for origin in os.environ.get("ALLOWED_ORIGINS", "http://localhost:4200").split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    # Auth uses bearer tokens in the Authorization header, not cookies, so
    # credentialed requests are unnecessary (and incompatible with "*").
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)

handler = Mangum(app)
