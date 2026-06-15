# Network Connectivity & Recovery — Feature Scout + UI Perfectionist scan
> Total: 4 findings (feature: 3, ui: 1)
> Severity: High 0 · Medium 3 · Low 1
> Files read: ~4

## 1. Reconnect state is captured but never surfaced to the user
- **Lens**: feature
- **Severity**: Medium
- **Effort**: M
- **Category**: user_benefit
- **Files**: `hive/src/stores/connection-store.ts`, `hive/src/types/network.ts`, `hive/src/components/dashboard/BottomBar.tsx`
- **Current state**: The store models a `'reconnecting'` status and the richer `ConnectionStatus` union in `network.ts` even carries `reconnecting; attempt: number`. But the only consumer, `BottomBar.tsx`, renders `isConnected ? 'Connected' : connectionStatus` — a binary dot plus the raw status string. During an outage the user sees a flat "reconnecting" with no attempt count, no indication that recovery is actively in progress vs. stalled, and no ETA.
- **Opportunity**: Surface reconnect progress: show the attempt number (e.g. "Reconnecting… (attempt 3)"), an animated/pulsing indicator distinct from the static connected dot, and the captured `errorMessage` on `error`. The `attempt` field already exists in the type union, so the backend likely already emits it — wire it through `connection_status` events into store state and render it.
- **User benefit**: A worker operator can tell the difference between "the app is fighting to recover" and "the app gave up", which directly affects whether they intervene or wait — reducing missed-earnings panic and support churn.
- **Implementation sketch**: Add `reconnectAttempt: number | null` to `ConnectionState`; populate it from the `connection_status` event payload (extend the handler's payload type to include `attempt`). In `BottomBar` (or a small `ConnectionStatusBadge`), branch on status to render attempt count and a pulsing animation for `connecting`/`reconnecting`.

## 2. No user-facing recovery action (manual reconnect) when connection drops
- **Lens**: feature
- **Severity**: Medium
- **Effort**: S
- **Category**: functionality
- **Files**: `hive/src/stores/connection-store.ts`, `hive/src/components/dashboard/BottomBar.tsx`
- **Current state**: The store exposes `connect()` and `disconnect()` Tauri wrappers, but the BottomBar status area is display-only — there is no button to trigger `connect()` after an `error`/`disconnected` state. The user's only recovery path when auto-reconnect exhausts is to restart the app.
- **Opportunity**: Add a "Reconnect" action adjacent to the status indicator that is enabled when `connectionStatus` is `'error'` or `'disconnected'`, calling the existing `connect()` action. Disable/replace it with a spinner while `connecting`/`reconnecting`.
- **User benefit**: One-click recovery instead of an app restart; keeps the worker earning instead of idling after a transient coordinator outage.
- **Implementation sketch**: Wire a small button to `useConnectionStore(s => s.connect)`; guard against double-invoke by disabling it while status is in-flight. The store already sets `connecting` + clears `errorMessage` on entry, so the UI state transitions are handled.

## 3. Heartbeat staleness is tracked but not used to detect/show a silent stall
- **Lens**: feature
- **Severity**: Medium
- **Effort**: M
- **Category**: user_benefit
- **Files**: `hive/src/stores/connection-store.ts`, `hive/src/components/dashboard/BottomBar.tsx`
- **Current state**: `lastHeartbeat` is updated on every `heartbeat_ack` event and stored, but nothing in the frontend reads it. A connection can read `'connected'` while heartbeats have silently stopped (half-open socket), and the user has no signal that the link is actually stale.
- **Opportunity**: Derive a "stale" condition (e.g. `Date.now() - lastHeartbeat > thresholdMs`) and reflect it in the status indicator — e.g. an amber "Connected (no heartbeat for 45s)" state — even before the backend formally flips to `reconnecting`.
- **User benefit**: Early warning of a degraded link so the operator notices before jobs start failing, rather than discovering the stall via lost earnings.
- **Implementation sketch**: Add a derived selector/`useEffect` ticking every ~10s comparing `lastHeartbeat` to now; expose a `isHeartbeatStale` boolean to the badge. Threshold should be a small named constant aligned with the backend heartbeat interval.

## 4. Two divergent `ConnectionStatus` shapes — the richer one is unused, the UI is locked to the flat string
- **Lens**: ui
- **Severity**: Low
- **Effort**: M
- **Category**: maintenance
- **Files**: `hive/src/types/network.ts`, `hive/src/stores/connection-store.ts`
- **Current state**: `network.ts` defines a discriminated-union `ConnectionStatus` carrying real payloads (`connected; peerCount`, `reconnecting; attempt`, `error; message`). The store, `NetworkStatus.connectionStatus`, and `BottomBar` all use a separate flat string-literal union (`'disconnected' | 'connecting' | ...`) with no payload. The informative union is effectively dead, and `peerCount` / `attempt` / `message` never reach the UI.
- **Opportunity**: Consolidate on the discriminated union as the single source of truth so payload data (peer count, attempt, error message) flows to the status surface, eliminating the duplicate string union and the risk of the two drifting.
- **User benefit**: Unlocks richer status display (peer count, attempt, error) and removes a maintenance trap where the two unions can silently diverge.
- **Implementation sketch**: Decide on one representation; if the flat string is kept for the store, at least drop or annotate the unused discriminated union to avoid confusion. Preferred: migrate store state to the discriminated union and update the BottomBar branch to read payloads. Coordinate with the backend event payload shape before changing.
