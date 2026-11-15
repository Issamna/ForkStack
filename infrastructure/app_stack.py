from aws_cdk import (
    Duration,
    Stack,
    aws_lambda as lambda_,
    aws_lambda_python_alpha as lambda_python,
    aws_apigateway as apigateway,
    aws_dynamodb as dynamodb,
    aws_s3 as s3,
    aws_iam as iam,
    aws_logs as logs,
    aws_cloudwatch as cloudwatch,
    aws_cloudwatch_actions as cw_actions,
    aws_sns as sns,
    aws_sns_subscriptions as subs,
    RemovalPolicy,
)
from constructs import Construct
from pathlib import Path
import os


class AppStack(Stack):
    def __init__(self, scope: Construct, id: str, **kwargs):
        super().__init__(scope, id, **kwargs)

        # User identity lives in Clerk now -- no UserTable. App data is keyed by
        # the Clerk user id (the token `sub`).

        # All tables are PAY_PER_REQUEST. CDK's default is PROVISIONED at 5 RCU +
        # 5 WCU per table, which bills 24/7 whether or not anything reads or
        # writes -- with five tables that is 25+25 units of idle capacity, right
        # at the always-free ceiling, and any sixth table tips the whole account
        # into charges. On-demand costs nothing when idle. Don't switch back.
        recipe_table = dynamodb.Table(
            self,
            "RecipeTable",
            partition_key=dynamodb.Attribute(
                name="recipe_id", type=dynamodb.AttributeType.STRING
            ),
            point_in_time_recovery=True,
            billing_mode=dynamodb.BillingMode.PAY_PER_REQUEST,
            removal_policy=RemovalPolicy.RETAIN,
        )
        # A user's recipes are a query on this index instead of a scan of every
        # user's recipes. Name must match RECIPE_OWNER_INDEX in src/utils/db.py.
        # On-demand like its table; ALL projection because lists return whole
        # recipes.
        recipe_table.add_global_secondary_index(
            index_name="OwnerIndex",
            partition_key=dynamodb.Attribute(
                name="owner_id", type=dynamodb.AttributeType.STRING
            ),
            projection_type=dynamodb.ProjectionType.ALL,
        )
        recipe_tag_table = dynamodb.Table(
            self,
            "RecipeTagTable",
            partition_key=dynamodb.Attribute(
                name="id", type=dynamodb.AttributeType.STRING
            ),
            point_in_time_recovery=True,
            billing_mode=dynamodb.BillingMode.PAY_PER_REQUEST,
            removal_policy=RemovalPolicy.RETAIN,
        )
        # MealPlanTable and ShoppingListTable are the old layout: one item per
        # user holding every week. They are kept (no Lambda access) until the
        # owner has run scripts/migrate_per_week.py and checked the result;
        # then delete these two definitions (RETAIN leaves the tables in AWS
        # to remove by hand).
        old_meal_plan_table = dynamodb.Table(
            self,
            "MealPlanTable",
            partition_key=dynamodb.Attribute(
                name="user_id", type=dynamodb.AttributeType.STRING
            ),
            point_in_time_recovery=True,
            billing_mode=dynamodb.BillingMode.PAY_PER_REQUEST,
            removal_policy=RemovalPolicy.RETAIN,
        )
        old_shopping_list_table = dynamodb.Table(
            self,
            "ShoppingListTable",
            partition_key=dynamodb.Attribute(
                name="user_id", type=dynamodb.AttributeType.STRING
            ),
            point_in_time_recovery=True,
            billing_mode=dynamodb.BillingMode.PAY_PER_REQUEST,
            removal_policy=RemovalPolicy.RETAIN,
        )

        # One item per user per week (src/utils/weeks.py), so a save writes
        # one week instead of rewriting every week, and old weeks expire.
        def week_table(id_: str) -> dynamodb.Table:
            return dynamodb.Table(
                self,
                id_,
                partition_key=dynamodb.Attribute(
                    name="user_id", type=dynamodb.AttributeType.STRING
                ),
                sort_key=dynamodb.Attribute(
                    name="week", type=dynamodb.AttributeType.STRING
                ),
                time_to_live_attribute="expires_at",
                point_in_time_recovery=True,
                billing_mode=dynamodb.BillingMode.PAY_PER_REQUEST,
                removal_policy=RemovalPolicy.RETAIN,
            )

        meal_plan_table = week_table("MealPlanWeekTable")
        shopping_list_table = week_table("ShoppingListWeekTable")

        # Other users' public recipes a user saved to their list. A row is
        # only a pointer: the recipe stays its owner's.
        saved_recipe_table = dynamodb.Table(
            self,
            "SavedRecipeTable",
            partition_key=dynamodb.Attribute(
                name="user_id", type=dynamodb.AttributeType.STRING
            ),
            sort_key=dynamodb.Attribute(
                name="recipe_id", type=dynamodb.AttributeType.STRING
            ),
            point_in_time_recovery=True,
            billing_mode=dynamodb.BillingMode.PAY_PER_REQUEST,
            removal_policy=RemovalPolicy.RETAIN,
        )

        # Clerk owns auth. The backend only needs the issuer URL to fetch Clerk's
        # public keys (JWKS) for token verification -- no secret. The publishable
        # key is public and lives in the frontend build. Both values are
        # non-sensitive, so they're plain env config here.
        clerk_issuer = "https://mint-chow-13.clerk.accounts.dev"
        frontend_origins = (
            "https://issamna.github.io,"
            "https://ds0s04vkdxys7.cloudfront.net,"
            "http://localhost:5173"
        )

        # User-uploaded recipe photos. Private: the browser reaches it only
        # through presigned URLs the API mints, so no public access and no
        # CloudFront distribution of its own. CORS is needed because uploads go
        # browser -> S3 directly (presigned POST) rather than through Lambda.
        photo_bucket = s3.Bucket(
            self,
            "RecipePhotoBucket",
            block_public_access=s3.BlockPublicAccess.BLOCK_ALL,
            encryption=s3.BucketEncryption.S3_MANAGED,
            enforce_ssl=True,
            removal_policy=RemovalPolicy.RETAIN,
            cors=[
                s3.CorsRule(
                    allowed_methods=[s3.HttpMethods.POST, s3.HttpMethods.GET],
                    allowed_origins=frontend_origins.split(","),
                    allowed_headers=["*"],
                    max_age=3000,
                )
            ],
            lifecycle_rules=[
                s3.LifecycleRule(
                    abort_incomplete_multipart_upload_after=Duration.days(1)
                )
            ],
        )

        feedback_token_param = "/forkstack/github-feedback-token"

        entry = Path(__file__).resolve().parent.parent / "src"

        lambda_fn = lambda_python.PythonFunction(
            self,
            "FastApiHandler",
            entry=str(entry),
            index="api.py",
            handler="handler",
            runtime=lambda_.Runtime.PYTHON_3_12,
            # Recipe import fetches and parses external pages; the 3s default is
            # far too short. 29s aligns with the API Gateway integration cap.
            timeout=Duration.seconds(29),
            memory_size=512,
            # Log groups default to never expiring: unbounded cost and
            # unbounded retention of request data.
            log_retention=logs.RetentionDays.ONE_MONTH,
            environment={
                "RECIPE_TABLE": recipe_table.table_name,
                "RECIPE_TAG_TABLE": recipe_tag_table.table_name,
                "MEAL_PLAN_TABLE": meal_plan_table.table_name,
                "SHOPPING_LIST_TABLE": shopping_list_table.table_name,
                "SAVED_RECIPE_TABLE": saved_recipe_table.table_name,
                "CLERK_ISSUER": clerk_issuer,
                "CLERK_AUTHORIZED_PARTIES": frontend_origins,
                "ALLOWED_ORIGINS": frontend_origins,
                "RECIPE_PHOTO_BUCKET": photo_bucket.bucket_name,
                # In-app feedback opens GitHub issues. The token is a
                # SecureString in Parameter Store (free, unlike Secrets
                # Manager) created out of band -- see DEPLOY.md -- so it never
                # lands in the template or in git.
                "GITHUB_FEEDBACK_PARAM": feedback_token_param,
                "GITHUB_FEEDBACK_REPO": "Issamna/ForkStack",
            },
        )

        lambda_fn.add_to_role_policy(
            iam.PolicyStatement(
                actions=["ssm:GetParameter"],
                resources=[
                    f"arn:aws:ssm:{self.region}:{self.account}:parameter"
                    f"{feedback_token_param}"
                ],
            )
        )

        photo_bucket.grant_read_write(lambda_fn)

        recipe_table.grant_read_write_data(lambda_fn)
        recipe_tag_table.grant_read_write_data(lambda_fn)
        meal_plan_table.grant_read_write_data(lambda_fn)
        shopping_list_table.grant_read_write_data(lambda_fn)
        saved_recipe_table.grant_read_write_data(lambda_fn)

        # With a handful of users and no monitoring, the way you learn the API
        # is broken is by trying to use it. These alarms close that gap.
        # The address comes from configuration, not code: `cdk deploy -c
        # alarm_email=...` or the ALARM_EMAIL env var (a repo variable in
        # deploy.yml). It is required, because deploying without it would
        # silently drop the existing subscription.
        alarm_email = self.node.try_get_context("alarm_email") or os.environ.get(
            "ALARM_EMAIL"
        )
        if not alarm_email:
            raise ValueError(
                "Set the alarm address: cdk ... -c alarm_email=you@example.com, "
                "or export ALARM_EMAIL."
            )
        alarm_topic = sns.Topic(self, "AlarmTopic", display_name="ForkStack alarms")
        alarm_topic.add_subscription(subs.EmailSubscription(alarm_email))
        alarm_action = cw_actions.SnsAction(alarm_topic)

        def alarm(id_: str, metric: cloudwatch.IMetric, description: str, threshold: float):
            metric.create_alarm(
                self,
                id_,
                alarm_description=description,
                threshold=threshold,
                evaluation_periods=1,
                comparison_operator=cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
                treat_missing_data=cloudwatch.TreatMissingData.NOT_BREACHING,
            ).add_alarm_action(alarm_action)

        five_min = Duration.minutes(5)
        # Lambda errors are crashes and timeouts. An exception inside a route
        # is caught by FastAPI and returned as a 500, so it shows up in the
        # API Gateway 5XX alarm below instead.
        alarm(
            "ApiErrorAlarm",
            lambda_fn.metric_errors(period=five_min),
            "ForkStack Lambda crashed or timed out",
            1,
        )
        alarm(
            "LambdaThrottleAlarm",
            lambda_fn.metric_throttles(period=five_min),
            "ForkStack Lambda was throttled (account concurrency limit)",
            1,
        )
        # The timeout is 29s; slow runs near it are imports about to fail.
        alarm(
            "LambdaSlowAlarm",
            lambda_fn.metric_duration(period=five_min, statistic="Maximum"),
            "A ForkStack request ran for over 25 seconds",
            25_000,
        )

        apigw = apigateway.LambdaRestApi(
            self,
            "ForkStackEndpoint",
            handler=lambda_fn,
            proxy=True,
            # Account-safety throttle across all methods: caps steady request
            # rate + burst so a runaway/abusive client can't drive Lambda cost
            # or exhaust capacity. This is a global bucket (not per-IP) -- the
            # free option. Per-IP rate limiting would need WAF (~$6/mo fixed),
            # which isn't worth it here; Clerk handles login/bot protection.
            deploy_options=apigateway.StageOptions(
                throttling_rate_limit=25,
                throttling_burst_limit=50,
            ),
        )

        # Any 500 the app returns, including errors FastAPI caught and logged.
        alarm(
            "Api5xxAlarm",
            apigw.metric_server_error(period=five_min),
            "ForkStack API returned 5XX responses",
            1,
        )
        # REST APIs publish no separate 429 metric: stage throttling counts
        # under 4XXError, mixed in with ordinary 401/404s. A sustained burst
        # well beyond normal use is the signal to look for throttling.
        alarm(
            "Api4xxBurstAlarm",
            apigw.metric_client_error(period=five_min),
            "ForkStack API returned over 200 4XX responses in 5 minutes (possible throttling or abuse)",
            200,
        )
