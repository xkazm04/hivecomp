# Earnings & Billing — Feature Scout + UI Perfectionist scan
> Total: 5 findings (feature: 3, ui: 2)
> Severity: High 2 · Medium 2 · Low 1
> Files read: ~17

## 1. Smart grouping "List" mode is a dead end — toggling off shows a placeholder, not the alerts
- **Lens**: ui
- **Severity**: High
- **Effort**: S
- **Category**: ui
- **Files**: hive/src/components/dashboard/SmartOpportunityAlertsPanel.tsx (lines ~386-406)
- **Current state**: The header renders a `SmartGroupingToggle` that flips `config.enabled` between "Smart" and "List". When grouping is *enabled*, the `AlertGroupsList` renders correctly. But the `else` branch (the explicit "Legacy List View - Fallback to original behavior" comment) just renders the static text *"Smart grouping is disabled. Enable it for intelligent alert correlation."* — the user's actual opportunity alerts vanish. The toggle's "List" state is therefore non-functional: a user who prefers a flat list sees nothing but a nag message, even though `activeAlerts` is populated and the count badge still shows `activeAlerts.length`.
- **Opportunity**: In the disabled branch, render the flat alert list (the same `AlertItem` rows used by `OpportunityAlertsPanel.tsx`, which already exists and is wired to `dismissAlert`/`actOnAlert`). Either reuse `OpportunityAlertsPanel`'s `AlertItem` or import it; the data (`activeAlerts`, `handleDismissAlert`) is already in scope.
- **User benefit**: The List toggle becomes a real choice. Workers who find grouped/correlated alerts confusing can fall back to a simple, scannable list without losing all opportunity visibility (each row carries a potential-earnings figure and an action button — losing them costs the user money).
- **Implementation sketch**: Replace the placeholder `<div>` with a `.map` over `activeAlerts` rendering the shared `AlertItem` (priority badge, potential earnings, action/dismiss). Extract `AlertItem` from `OpportunityAlertsPanel.tsx` into a shared module if both panels should use it, to avoid drift.

## 2. No payout / withdrawal flow — pending balance is tracked but a worker can never cash out
- **Lens**: feature
- **Severity**: High
- **Effort**: L
- **Category**: feature
- **Files**: hive/src/components/dashboard/EarningsPanel.tsx; hive/src/stores/earnings-store.ts + earnings-domain-store.ts (`pendingPayoutCents`); hive/src/types/earnings.ts (`EarningsSummary.pending_credits` / `available_credits`)
- **Current state**: The store tracks `pendingPayoutCents` and the backend `EarningsSummary` returns `pending_credits` and `available_credits`, but `EarningsPanel` only displays Today / This Week / All Time totals. There is no UI anywhere in the earnings context to view available balance, request a payout, set a payout method/threshold, or see payout history. For a product whose entire value prop is "workers earn money," the cash-out path is the single most important workflow and it is absent from the frontend. (Backend `payment/*.py` + `billing.py` exist as reference — the contract may already be there.)
- **Opportunity**: Add an "Available to withdraw" row + a "Withdraw" action to `EarningsPanel` (or a dedicated payout section). Surface `available_credits` vs `pending_credits` (pending = not yet cleared). Wire a `requestPayout` action in the earnings store invoking the corresponding Tauri command, with confirmation, threshold/minimum handling, and a basic payout-history list.
- **User benefit**: Closes the core loop — earnings become real money the worker can access. Visibility into pending vs available also reduces "where's my money?" confusion and support load.
- **Implementation sketch**: Surface `available_credits`/`pending_credits` in the summary block; add a `Withdraw` button (disabled below minimum) opening a small modal (amount, destination). Add `requestPayout`/`fetchPayoutHistory` store actions. Even a read-only "Available: $X · Pending: $Y · Last payout: …" block is a valuable first slice if the write path isn't ready.

## 3. PricingPanel has no loading skeleton or empty state — renders a blank card on first paint
- **Lens**: ui
- **Severity**: Medium
- **Effort**: S
- **Category**: ui
- **Files**: hive/src/components/dashboard/PricingPanel.tsx (every block is gated on `workerPricing`/`networkStats`/`predictions` being truthy)
- **Current state**: Every section in `PricingPanel` is conditionally rendered (`{workerPricing && ...}`, `{predictions.length > 0 && ...}`, etc.). On initial mount — before the `useEffect` fetches resolve — none of the conditions are met, so the `CardContent` is effectively empty except a header spinner. There is no skeleton and no empty/error state. This is inconsistent with the sibling `EarningsPanel`, which has a full `SkeletonEarningsPanel`, status banners, and `EmptyState`. If a fetch *fails* (store sets `error` but the panel never reads `error`), the panel silently shows nothing forever.
- **Opportunity**: Add an initial-loading skeleton (mirror `SkeletonEarningsPanel`), an error/retry banner reading the pricing store's `error`, and an empty fallback when all fetches succeed but return nothing. Read and surface the store's existing `error` field.
- **User benefit**: Eliminates the jarring blank-card flash and, more importantly, the silent-failure state where pricing data never appears and the user has no idea why or how to retry. Brings the panel up to the design-system consistency the rest of the dashboard already meets.
- **Implementation sketch**: Track `lastUpdatedAt === null && isLoading` for initial skeleton; add an error banner component (reuse the pattern from `EarningsStatusBanner`); show a one-line empty state when loaded with no `workerPricing`.

## 4. Opportunity alerts ignore `expiresAt` — time-limited earning windows show no urgency/countdown
- **Lens**: feature
- **Severity**: Medium
- **Effort**: M
- **Category**: user_benefit
- **Files**: hive/src/types/opportunity.ts (`OpportunityAlert.expiresAt`); hive/src/components/dashboard/OpportunityAlertsPanel.tsx (`AlertItem`); hive/src/components/dashboard/OpportunityToast.tsx
- **Current state**: `OpportunityAlert` carries an `expiresAt: number | null` field, and several alert types are inherently time-boxed (`surge_ending`, `optimal_window`, `demand_spike`). The UI uses only `detectedAt` (rendered as a static "5m ago"). `expiresAt` is never read in any panel or toast — there's no countdown, no "expires in Nm" label, and no visual decay/sorting as a window closes. Acting late on a surge is the difference between catching the premium rate and missing it, so the most decision-relevant piece of data is invisible. The store also never prunes expired alerts, so stale opportunities linger in the list.
- **Opportunity**: When `expiresAt` is set, render an "expires in Nm" / "ending soon" indicator (color-shifting as it approaches), optionally sort soonest-to-expire first, and auto-remove or grey out alerts past `expiresAt`. The toast (which already extends auto-hide for urgent) could tie its progress bar to real expiry.
- **User benefit**: Turns passive alerts into time-pressured, act-now nudges that directly drive worker income — the stated product goal ("spot-bidding/opportunity-alerts drive their income"). Also keeps the panel clean of dead opportunities.
- **Implementation sketch**: Add a `getTimeRemaining(expiresAt)` helper alongside `getTimeAgo`; render a countdown chip in `AlertItem` when `expiresAt != null`; add an `expiresAt`-based filter to the `activeAlerts` memo (or a store-side prune in `fetchOpportunityAlerts`). A 1s/30s ticker via `setInterval` keeps the countdown live.

## 5. BudgetEstimator "Save Money" tip is informational only — no one-click "submit at optimal time"
- **Lens**: feature
- **Severity**: Low
- **Effort**: M
- **Category**: feature
- **Files**: hive/src/components/dashboard/BudgetEstimator.tsx (savings-tip block, lines ~205-232); hive/src/types/pricing/types.ts (`BudgetEstimation.optimalSubmitTime` / `potentialSavingsCents`)
- **Current state**: When `potentialSavingsCents > 0` and `optimalSubmitTime` is set, the estimator shows a green tip: *"Submit at 3:42 PM to save $X."* That's the end of it — there is no button to schedule the job for that time, set a reminder, or copy the recommendation. The `timeWindowHours` form field also has no input control (it's fixed at 24 in `FormState` with no UI), and `maxBudgetCents` from the request type is never collected, so the estimate can't respect a budget cap. The savings insight surfaces value but offers no path to capture it.
- **Opportunity**: Add an action on the savings tip ("Schedule for this time" / "Remind me") and expose the `timeWindowHours` and optional `maxBudgetCents` inputs that the request type already supports, so estimates reflect the user's actual constraints.
- **User benefit**: Lets a buyer act on the savings the tool already computed instead of mentally noting a time and coming back. Surfacing the time-window and budget-cap inputs makes the estimate accurate rather than hard-coded to a 24h / uncapped assumption.
- **Implementation sketch**: Add a time-window control (number/slider) and an optional max-budget input bound into `BudgetEstimationRequest`; on the savings tip, add a button that either schedules via a backend command or sets a local reminder. Lower priority than payout/expiry since this is the buyer-side flow, not the worker income loop.
