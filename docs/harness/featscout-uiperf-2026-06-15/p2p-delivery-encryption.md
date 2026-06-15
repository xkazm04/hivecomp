# P2P Delivery & Encryption — Feature Scout + UI Perfectionist scan
> Total: 5 findings (feature: 3, ui: 2)
> Severity: High 2 · Medium 2 · Low 1
> Files read: ~16

## 1. Encryption / handshake status is never surfaced to the user
- **Lens**: feature
- **Severity**: High
- **Effort**: M
- **Category**: user_benefit
- **Files**: `hive/src/components/p2p/P2PConnectionStatus.tsx`, `hive/src/lib/p2p/connection-manager.ts` (`getHandshakeState`), `hive/src/types/p2p/connection.ts` (`P2PHandshakeState`)
- **Current state**: The whole value proposition of this context is "encrypted P2P delivery," yet the only thing the UI shows is connection state, type badge, RTT, and bytes. The rich `P2PHandshakeState` (`complete`, `sharedSecretDerived`, `selectedCipher`, `remotePubkey`, `protocolVersion`) is computed/exposed by `connection-manager.getHandshakeState()` but is never threaded into `P2PConnectionStatus` and never rendered. A user has no way to confirm their prompt/image is actually end-to-end encrypted versus relayed in the clear.
- **Opportunity**: Add an "Encrypted" / "Securing…" indicator (lock icon + cipher suite tooltip, e.g. "End-to-end encrypted · xchacha20-poly1305") driven by `handshakeState.complete && sharedSecretDerived`. Thread `handshakeState` through the hook into the component alongside `stats`.
- **User benefit**: Trust and transparency — the single most important reassurance for a marketplace shipping prompts/images to an untrusted peer is a visible, verifiable encryption status. Today it is invisible.
- **Implementation sketch**: Extend `P2PConnectionStatusProps` with `handshakeState: P2PHandshakeState | null`; add a `<EncryptionBadge>` subcomponent (green lock when derived, pulsing gray during handshake, red-amber warning if connected-but-unencrypted). Subscribe to a `p2p:handshake:${jid}` event in `useP2PConnection` (mirroring the existing `p2p:stats` listener) and store it in hook state.

## 2. The entire P2P surface is built but never mounted anywhere
- **Lens**: feature
- **Severity**: High
- **Effort**: M
- **Category**: functionality
- **Files**: `hive/src/components/p2p/P2PConnectionStatus.tsx`, `hive/src/components/p2p/index.ts`, `hive/src/hooks/useP2PConnection.ts`, `hive/src/lib/p2p/sdk/client.ts`
- **Current state**: A repo-wide search shows `P2PConnectionStatus`, `useP2PConnection`, and `GPUHiveClient` have **zero consumers** outside their own definition files, the barrel `index.ts` re-exports, and one unit test. The component, hook, SDK client, metrics collector, retry manager and config manager are all fully implemented but dead — no page renders the status, no view calls `connect()`, nothing drives the generate flow.
- **Opportunity**: Wire the connection status into the actual job/generation view so the implemented machinery is reachable. Even a minimal integration (render `<P2PConnectionStatus compact />` in the job header, call `useP2PConnection(jobId)` from the active-job screen) turns ~2,000 lines of orphaned infrastructure into a working feature.
- **User benefit**: Delivers the headline capability (live P2P delivery feedback during generation) that the codebase has already paid for but users can't see or use.
- **Implementation sketch**: Identify the job/generation screen, instantiate `useP2PConnection(activeJobId)`, pass its `connectionState/connectionType/stats/progress/transferState/error` into `P2PConnectionStatus`. Gate on `getGlobalConfigManager().getConfig().features.p2pEnabled`. This is integration-only; no new backend.

## 3. No empty / disconnected / idle states — and a dead "loading model" UI path
- **Lens**: ui
- **Severity**: Medium
- **Effort**: S
- **Category**: ui
- **Files**: `hive/src/components/p2p/P2PConnectionStatus.tsx`
- **Current state**: The component renders progress only when `connectionState === CONNECTED`, and stats only when `CONNECTED`. In `DISCONNECTED`/`CLOSED` (the most common resting state) the full card collapses to just a gray dot + "Disconnected" with no guidance, no retry affordance, and no explanation. There is also no skeleton/placeholder while `CONNECTING`/`ICE_NEGOTIATING` — the user sees a pulsing dot and an otherwise blank card. The `GenerationProgress` "loading" stage maps to a label but there is no spinner/indeterminate treatment distinct from the determinate step bar.
- **Opportunity**: Add explicit empty state (e.g. "Not connected — start a job to begin", muted icon) and a connecting skeleton (indeterminate shimmer bar) so the card always communicates something. Use an indeterminate progress treatment for the `loading` stage where no step count exists.
- **User benefit**: A status panel that is informative in every state, not just the happy path — reduces "is it broken?" confusion during the long ICE-negotiation window.
- **Implementation sketch**: Add a branch for non-connected, non-error states returning a centered muted empty/idle block; add an `indeterminate` prop to `ProgressBar` (animated translateX bar) used when `percentage` is derived from a stage with no steps; show a small connecting skeleton when `isConnecting`.

## 4. Retry, fallback, and health metrics are collected but invisible — no "relay fallback" feedback
- **Lens**: feature
- **Severity**: Medium
- **Effort**: M
- **Category**: feature
- **Files**: `hive/src/lib/p2p/retry.ts`, `hive/src/lib/p2p/metrics.ts`, `hive/src/lib/p2p/config.ts` (`decideConnectionMode`), `hive/src/components/p2p/P2PConnectionStatus.tsx`
- **Current state**: `retryWithBackoff` fires `onRetry`/`onAttemptFailed`/`onExhausted` callbacks, `CircuitBreaker` tracks open/half-open, `decideConnectionMode` returns a human-readable `reason` ("Connection unstable, falling back to relay"), and `P2PMetricsCollector` produces a full health/connection/transfer snapshot — none of which reaches the UI. When a connection silently falls back from direct P2P to TURN relay, or is being retried (attempt 3/5), the user sees only the static state label. The `RELAY` badge appears but with no "we fell back because…" context.
- **Opportunity**: Surface in-flight retry attempts ("Reconnecting… attempt 2 of 5") and the fallback reason from `decideConnectionMode`/health (`suggestedAction === 'fallback_relay'`) as an inline notice. Optionally add an expandable "Connection details" disclosure showing the metrics snapshot (p2p success rate, avg connection time, packet loss) for power users diagnosing slow jobs.
- **User benefit**: Users understand *why* delivery is slow or relayed instead of guessing, and see that the system is actively recovering rather than hung.
- **Implementation sketch**: Pipe `onRetry`/`onExhausted` callbacks into hook state (`retryAttempt: {attempt, maxAttempts}`); render a small amber notice in the status card when retrying. Add a collapsible details section consuming `P2PMetricsCollector.getSnapshot()` behind a "Details" toggle, reusing existing histogram/health structures.

## 5. ETA / transfer-rate fields exist in state but the producer never populates them
- **Lens**: ui
- **Severity**: Low
- **Effort**: S
- **Category**: maintenance
- **Files**: `hive/src/hooks/useP2PConnection.ts`, `hive/src/types/p2p/connection.ts` (`calculateTransferRate`)
- **Current state**: `TransferProgress` renders rate and `ETA: {etaFormatted}`, but in the hook the `transferState` objects are constructed with `transferRate: 0` and no `etaSeconds`, and they are never recomputed as chunks arrive. The existing helper `calculateTransferRate(state)` is defined and exported but never called. Result: the UI always shows "0 B/s" and "ETA: --" for every transfer, which reads as broken instrumentation.
- **Opportunity**: On each `image_chunk` / send update, recompute `transferRate` via the existing `calculateTransferRate` helper and derive `etaSeconds` from remaining bytes ÷ rate, so the rate/ETA row reflects reality.
- **User benefit**: Accurate, moving transfer rate and ETA during image download instead of permanently-zero placeholders — the difference between a trustworthy progress UI and a dead one.
- **Implementation sketch**: In the `p2p:image_chunk` listener in `useP2PConnection`, after updating `bytesTransferred`, set `transferRate = calculateTransferRate(nextState)` and `etaSeconds = totalBytes > 0 ? (totalBytes - bytesTransferred) / max(rate,1) : undefined`. No new types needed; helper already exists.
