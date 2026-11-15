# Households: proposed design

Phase 13 of `docs/implementation-plan.md`. Written 2026-11-15 for the owner to agree or change before any of it is built. Nothing here is built yet.

## What it is for

Two or more people who cook for the same home plan one week and shop from one list. Today each account has its own plan and list, so a couple has to pick one account or keep two plans in step by hand.

## Proposal

**One household per person, optional.** Someone who never creates or joins a household sees no change.

**Shared:** the week's meal plan and the shopping list. Ticking an item on one phone shows on the other after a reload. (The version check from phase 12 already stops two people overwriting each other's changes; the second save gets "This week was changed in another tab or device".)

**Not shared by default:** recipes. Each person keeps their own recipes. A plan entry can point at any member's recipe, and the shopping list reads ingredients from it. A member opens another member's recipe from the plan in read-only form, with "Save a copy" (the same copy action share links use).

**Joining:** a member creates an invite link (a random token, like share links, valid for 7 days, usable once). The other person opens it, signs in or signs up, and confirms. They join with an empty slate: their own past plans and lists stay stored under their account but are not shown while they are in the household.

**Leaving:** the household keeps its plans and lists. The person who leaves gets their own (old) plans and lists back. The last member to leave deletes the household and its plans and lists.

**Deleting an account:** the same as leaving, then the usual deletion of that person's own data.

## Data

| Table | Key | Holds |
|---|---|---|
| `HouseholdTable` (new) | `household_id` | member user ids, created date |
| `HouseholdMemberTable` (new) | `user_id` | the household id the user belongs to |
| `HouseholdInviteTable` (new) | `token` | household id, expiry (TTL) |
| `MealPlanWeekTable`, `ShoppingListWeekTable` | `(user_id, week)` unchanged | the partition key holds the household id (`hh_…`) for a household's weeks |

Every new table is `PAY_PER_REQUEST`, as the rule in `CLAUDE.md` requires.

Every plan and list route works out a "plan owner" first: the caller's household id if they have one, otherwise their user id. That is one `get_item` on `HouseholdMemberTable` per request.

## Routes

- `POST /household`: create one with the caller as the only member.
- `GET /household`: members (display names come from Clerk on the frontend).
- `POST /household/invites`: create an invite link.
- `POST /household/join/{token}`: join.
- `DELETE /household/me`: leave.
- Recipe reads: allow a member of the same household as the owner, read-only. `owner_id` checks in `recipe_service` gain a `same_household` check for `GET` only. Edit and delete stay owner-only.

## What changes for the shopping list

`shopping_list_service._generate_items` currently skips recipes the caller does not own (phase 1). It would allow recipes owned by any member of the plan's household.

## Questions for the owner

1. Should recipes be shared within a household by default, instead of only being readable from the plan?
2. Is "one household per person" enough?
3. When someone joins, should their current week's plan move into the household instead of being set aside?
4. Is a 7-day, single-use invite right?

## Effort

About a week, as the plan estimated: the three tables and routes, the plan-owner lookup in two services, the recipe read rule, an account page section (members, invite, leave), and tests for every membership change.
