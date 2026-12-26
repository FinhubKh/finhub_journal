# Tiers foundation (Finhub Desk)

Decided with the team lead on 2026-12-17. This only decides who has which plan; paying for one is
in [the payments spec](2026-12-20-tier-payments-cutluy.md).

## Plans

| Key | Name | Price (list -> charged) | Accounts |
|---|---|---|---|
| `basic` | Basic (free) | $0 | 2 |
| `pro` | Pro | $20 -> $9.99 | 5 |
| `ultra` | Ultra | $250 -> $199.99 | unlimited |

Pro and Ultra are sold monthly or yearly; current prices are in [the payments spec](2026-12-20-tier-payments-cutluy.md).

Same on every plan: Trade Terminal (kept open for retention), unlimited trade history, calendar, heatmap,
news and macro. No history limit.

Limits live in `plans.limits` (JSON `null` = unlimited). **Enforced:**
- `accounts` and `backtests`, through the existing limits system (`effective_user_limits`, 2026-10-23):
  per-user override, else the plan, else the old default.
- `ai_credits_per_day` (2026-12-18): the daily Analyze credits.
- `chart_layouts` = symbols with saved drawings, `chart_indicators` = indicators saved on one chart, and
  `trade_images` = screenshots in total (2026-12-20, triggers on `chart_layouts` and `trade_images`).

Nothing is removed when a limit is lower than what a user already has: they keep it and cannot add more.
Features such as `ai_advisor_extras` are stored but **not gated yet**.

| Limit | Basic | Pro | Ultra |
|---|---|---|---|
| `ai_credits_per_day` | 3 | 20 | 60 |
| `chart_layouts` | 1 | 10 | unlimited |
| `chart_indicators` | 3 | 10 | unlimited |
| `backtests` | 10 | 25 | unlimited |
| `trade_images` | 20 | unlimited | unlimited |

Features: `ai_advisor_extras` (game plan, audit, what-if) is off on Basic; `priority_support` is Ultra only.

## Rules

- Every user without a `subscriptions` row is on Basic. Existing users need no backfill.
- A plan counts only while `status` is `active` or `past_due` and `current_period_end` is empty or in the future.
  Otherwise the user is on Basic.
- Admins (`profiles.role = 'admin'`) get every feature and no limits.
- The server is the source of truth: `my_entitlements()` (RPC) and the existing limit triggers.
  The web app only mirrors it for display.
- Users with more than 2 accounts keep them; the limit only blocks adding more.
- The admin Limits panel (platform defaults) is now only a fallback for users with no plan; per-user overrides still win.
- Admins change a user's plan with `admin_set_user_plan` (Admin > Users). Provider is `manual`; a paid plan has
  provider `cutluy`.

## Paying

KHQR payments through CutLuy (checkout, webhook, sweep) are described in
[the payments spec](2026-12-20-tier-payments-cutluy.md).

## Not built yet

- Enforcing the other limits. AI credits are per plan since `2026-12-18_coach_credits_per_plan.sql`:
  `coach_credit_limit(user)` reads the plan's `ai_credits_per_day` and falls back to 3.
