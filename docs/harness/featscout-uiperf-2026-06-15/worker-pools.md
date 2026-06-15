# Worker Pools — Feature Scout + UI Perfectionist scan
> Total: 5 findings (feature: 3, ui: 2)
> Severity: High 2 · Medium 2 · Low 1
> Files read: ~16

Scope: `hive/src/components/pools/*`, `dashboard/modules/PoolsModule.tsx`, `routes/PoolsPage.tsx`, `stores/pool-store.ts`, `hooks/usePools.ts`, `types/pool/*`. Backend `pools.py` / `pool.py` read for reference only. Cross-referenced `hive/src/hooks/useToast.ts` (exists) and call-site greps.

---

## 1. Join flow has no "request submitted / pending" feedback or state
- **Lens**: feature
- **Severity**: High
- **Effort**: M
- **Category**: functionality
- **Files**: `hive/src/components/pools/PoolDetail.tsx` (handleJoin L89-100, action buttons L199-218), `hive/src/stores/pool-store.ts` (joinPool L312-318, fetchMyPools), `hive/src/components/pools/PoolCard.tsx`
- **Current state**: For an approval-gated pool, `joinPool` returns a `PoolJoinRequest` with `status: 'pending'` (matching backend `POST /{pool_id}/join`, which creates a pending request when `auto_accept_members` is off). But `handleJoin` ignores the return value — it just re-runs `selectPool(poolId)` and re-checks `isMemberOf`. Since no membership was created, the page silently reverts to the same "Request to Join" button. The user gets zero confirmation that anything happened. Errors (already-pending, below min reputation, at capacity — all real backend 400s) are swallowed to `console.error`. The backend even returns `pending_requests` in `MyPoolsResponse`, but the store never stores or surfaces the user's own outgoing requests.
- **Opportunity**: After `joinPool`, branch on the returned request status: if `approved` (auto-accept) refresh membership + success toast; if `pending`, show a persistent "Request pending review" badge/disabled button and a toast. Add `myPendingRequests` to the store (backend already returns it) and render a "Pending" chip on `PoolCard` so browse view reflects outstanding requests. Surface caught errors via the existing `useToast` hook instead of `console.error`.
- **User benefit**: Users know their join request was received and is awaiting approval, instead of clicking a button that appears to do nothing — the single most confusing moment in the pool lifecycle.
- **Implementation sketch**: `const req = await joinPool(poolId); if (req.status === 'pending') setLocalPending(true) + toast.info('Request sent')`. Add `pendingJoinRequestsForMe` slice populated from `get_my_pools`. In `PoolCard`, accept `isPending` prop computed alongside `joinedPoolIds`. Catch block → `toast.error(err.message)`.

## 2. All pool mutations swallow errors and lack per-action loading/feedback
- **Lens**: feature
- **Severity**: High
- **Effort**: M
- **Category**: user_benefit
- **Files**: `hive/src/components/pools/PoolDetail.tsx` (MembersTab handleApprove/handleReject/handleRemoveMember/handleChangeRole L447-462, SettingsTab handleDelete), `hive/src/stores/pool-store.ts`, `hive/src/hooks/useToast.ts` (existing, unused here)
- **Current state**: Admin actions in `MembersTab` — approve, reject, remove member, change role — are bare `await store.fn()` calls with no try/catch, no loading state, and no success/error feedback. A failed `removeMember` (e.g. 403) throws an unhandled promise rejection and the row just stays put with no explanation. `updateMemberRole` fires on `<select>` change with no confirmation and no rollback if it fails. `PoolDetail.handleJoin/handleLeave` only `console.error`. The app already ships a `useToast` hook that the entire pools surface ignores.
- **Opportunity**: Wrap every mutation in try/catch and route success/failure through `useToast`. Add per-row pending state (disable the approve/reject/remove controls while in flight) so admins can't double-fire. Optimistically reflect role changes and revert on error.
- **User benefit**: Admins get clear confirmation and actionable errors when managing members, and can't accidentally double-approve or be left wondering whether a removal worked.
- **Implementation sketch**: `try { await approveJoinRequest(id); toast.success('Approved') } catch(e){ toast.error(e.message) }`; track `const [busyId,setBusyId]=useState<string|null>()` to disable that row's buttons; for role select, keep prior value and reset on catch.

## 3. Dead, divergent parallel data layer in `usePools.ts`
- **Lens**: ui (maintenance)
- **Severity**: Medium
- **Effort**: M
- **Category**: maintenance
- **Files**: `hive/src/hooks/usePools.ts`, `hive/src/hooks/index.ts` (L60-70 barrel export), vs `hive/src/stores/pool-store.ts` + `hive/src/types/pool/types.ts`
- **Current state**: `usePools.ts` defines a second, fully independent pool data layer: its own `PoolListing`, `MyPoolMembership`, `PoolMember`, `MemberContribution` interfaces in **camelCase** (`memberCount`, `totalJobs`, `pendingEarnings`) plus hooks `usePools`, `useMyPools`, `usePoolMembers`, `usePoolActions` with auto-refresh intervals. The canonical store/types use **snake_case** (`member_count`, `total_jobs`, `pending_earnings`). Every scanned component consumes the Zustand store; nothing imports these hooks (grep finds no call sites outside the definition + barrel re-export). This is duplicated, drifting code: two competing shapes for the same Tauri commands (`get_pool_listings`, `get_my_pools`, `get_pool_members`, `join_pool`, `leave_pool`), risking a casing mismatch the next dev wires up by accident.
- **Opportunity**: Either delete `usePools.ts` (and its barrel export) since the store supersedes it, or — if the auto-refresh polling is wanted — fold that interval logic into the store and unify on the snake_case types. Do not maintain two shapes.
- **User benefit**: Prevents a class of "field is undefined" bugs from casing drift and removes ~310 lines of confusing dead code, making the pools module learnable.
- **Implementation sketch**: Confirm zero runtime references (done — only `index.ts` re-exports). Remove file + the L60-70 export block. If polling is desired, add a `startListingsPolling()` to the store using the existing `fetchPoolListings`.

## 4. Members table & PoolCard: mock data + missing empty state
- **Lens**: ui
- **Severity**: Medium
- **Effort**: S
- **Category**: ui
- **Files**: `hive/src/components/pools/PoolCard.tsx` (L16 `successRate`), `hive/src/components/pools/PoolDetail.tsx` (MembersTab table L519-613)
- **Current state**: `PoolCard` hardcodes `const successRate = pool.total_jobs > 0 ? 99 : 0; // Mock for now` and renders it as "99% success" on every populated card — a fabricated metric shown to users as real. Separately, the `MembersTab` table renders `<tbody>` directly from `members.map(...)` with **no empty state**; if `selectedPoolMembers` is empty (or still loading after `selectPool`), the user sees a bare header row with no body and no spinner — unlike `ActivityTab`/`EarningsTab` which both have proper empty states. The members list also has no loading indicator while `fetchPoolMembers` resolves.
- **Opportunity**: Either compute success rate from real fields (`PoolListing` lacks successful/failed counts — derive on the backend listing, or drop the sub-stat until available) rather than showing a fake 99%. Add an empty/loading state to the members table consistent with the Activity/Earnings tabs.
- **User benefit**: Removes a misleading fabricated success metric (trust risk in a marketplace where these stats drive join decisions) and gives the members tab the same polished empty/loading treatment as its siblings.
- **Implementation sketch**: Remove the mock sub-value or gate it behind a real field; add `{members.length === 0 ? <tr><td colSpan={isAdmin?7:6} className="p-8 text-center text-gray-400">No members yet</td></tr> : members.map(...)}`.

## 5. Create-pool validation drifts from backend contract (silent rejections)
- **Lens**: feature
- **Severity**: Low
- **Effort**: S
- **Category**: feature
- **Files**: `hive/src/components/pools/CreatePoolModal.tsx` (handleSubmit L75-112, name input L378-391, description L399-410), `hive/src/types/pool/constants.ts`, ref `hive-coordinator/services/api/routes/pools.py` (`PoolCreate` L44-50)
- **Current state**: Front-end validation only checks name non-empty + ≤50 chars and description non-empty. Backend `PoolCreate` requires **name min_length=3** and **description max_length=1000**, and rejects **duplicate pool names** with a 400 ("Pool name already exists"). So a 1-2 char name passes client validation then fails server-side, surfaced only as a raw thrown-message string. There's no inline field-level error (single shared `error` banner), no name-availability check, and `searchQuery` in the store fires a fetch on **every keystroke** (`setSearchQuery` → `fetchPoolListings`) with the comment "Debounce would be nice but keeping simple" — a known gap.
- **Opportunity**: Mirror backend constraints client-side (name 3-50, description ≤1000 with a counter like the name field has), show field-level errors instead of one banner, and optionally debounce search (300ms) to cut redundant Tauri calls. The config max fee slider also caps at 20 while `MAX_POOL_FEE_PERCENT=25` / backend allows 50 — minor inconsistency.
- **User benefit**: Users see precise, immediate validation instead of submitting and getting an opaque server error; pool creation succeeds on the first try more often.
- **Implementation sketch**: Add `if (name.trim().length < 3) setError('Name must be at least 3 characters')`; add a description char counter + maxLength; wrap `fetchPoolListings` in a debounced effect keyed on `searchQuery` rather than calling it inside `setSearchQuery`.

---

### Note on duplicate PoolsPage (per task instruction)
There are two `PoolsPage` components but they are **not** a problematic duplication: `hive/src/routes/PoolsPage.tsx` is a thin route wrapper that renders `<PoolsPageComponent>` from `hive/src/components/pools/PoolsPage.tsx` inside a full-screen background div. The component file holds all logic. This is an acceptable route/feature split, not dead duplication. (The real duplication problem is `usePools.ts` — see finding #3.)
