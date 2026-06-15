# Follow-ups — Feature Scout + UI Perfectionist scan (2026-06-15)

32 of 77 findings were implemented (see `FIXES-SUMMARY.md`). The rest are recorded here with the reason they weren't auto-fixed. Three buckets: **escalations** (need a product/routing/backend decision), **deferred-WIP** (overlap your active uncommitted work), and **backend gaps** surfaced while fixing.

## A. Escalations — need a decision before implementing

- **P2P surface (P2P #1, #2, #4, #5).** The whole P2P UI (`components/p2p/`, `lib/p2p/`, `hooks/useP2PConnection.ts`, `types/p2p/`) is built but **never mounted**, and it's currently **untracked WIP** you're actively building (its tests also have 5 pre-existing failures). Mounting it + surfacing encryption/handshake status, retry/health metrics, and transfer ETA needs a routing/nav decision. Not touched.
- **Character DNA UI (Character #1, #2, #3).** Entire Character UI built but no route/nav imports it. Needs: a host route + nav entry (#1), a detail/references/DNA view (#2), and extraction-progress polling so "Processing" auto-resolves (#3). (Modal a11y + validation already fixed in #4.)
- **Earnings payout/withdrawal (Earnings #2).** Pending balance is tracked but a worker can never cash out — needs backend payout endpoints. High product value.
- **Unified Alert Center (Dashboard #2).** Three parallel alert stores with no single inbox/history — a real redesign spanning `alert-store`/`smart-alert-store`/`activity-store`. Warrants its own scoped goal.
- **Widget grid customization (Dashboard #3).** The grid is hardcoded despite `visible`/`col`/`row` props ripe for user hide/reorder/show. Own goal.

## B. Deferred — overlaps your active uncommitted WIP

- **Onboarding (#1 skip/exit, #2 earnings carry-over, #3 disk precheck, #4 progress step count, #5 useMemo side-effect).** Onboarding is your most-active WIP area (5 modified step files + a new untracked `OnboardingStepLayout.tsx`). Editing it would collide with your in-flight refactor — and your refactor may already address some of these. Revisit after your onboarding work lands.
- **Settings #3 — deprecated store migration.** `settings-store`/`density-store`/`display-store` are split-brain duplicates of the consolidated `useUISettingsStore`, still wired into live UI. A global migration is cross-cutting (the dashboard also reads these) and overlaps your store WIP. The new PreferencesBackup (Settings #2) already standardizes on the consolidated store.
- **Shared Data Layer #1–#4 — type-sync / specta codegen.** `generated.ts` claims to be Rust-generated but no generator is wired; `tauri.ts` hand-duplicates domain types; `invoke<T>` is unconstrained; `UserConfig` is unversioned. The fix path touches the Rust side (specta export) + build config — out of this client-only scope.
- **P2P #3 — empty/connecting/idle states.** On the untracked P2P component (see A).

## C. Backend gaps surfaced while fixing (frontend is wired, backend pending)

- **Job telemetry (from Job-Queue #1).** `get_job_details` (Tauri) returns only basic queue fields — not logs/GPU metrics/tokens/error traces. Expanded cards now show an honest empty state instead of fabricated telemetry; they'll populate once the backend exposes a per-job telemetry endpoint (the realtime `job_log`/`job_output` events are already handled by the store).
- **Job retry (from Job-Queue #4).** The Retry button invokes a `retry_queue_job` Tauri command that **isn't implemented** yet; until then it rejects and surfaces via the error banner. Dismiss is fully local. Implement `retry_queue_job` in `src-tauri`.
- **Constraint enforcement (from GPU #2).** Temperature/VRAM/GPU%/bandwidth limits now **persist** (localStorage) but remain **advisory** — `ConstraintEnforcementConfig` + `update_constraint_enforcement_config` have no fields for them, so the monitor doesn't enforce. Add backend fields, then route `updateLimitOverrides` through the enforcement command instead of localStorage.
- **Developer credit balance (from Developer #2).** Cost estimate now shows from the catalog, but a developer spending balance + insufficient-funds warning need a backend account endpoint (no balance field exists in any store/type today).

## D. Lower-priority findings not implemented (Medium/Low, available for a future wave)

- GPU #3 (VRAM compat lib in benchmark view — partly covered by Model-Mgmt #2), GPU #4 (no-GPU empty state).
- Reputation #2 (silent unlock/tier-up — needs a celebration/"new" moment; `unlockedAt` data exists), #5 (badge visual hierarchy).
- Marketplace #2 (invisible/non-removable filters), #3 (prompt-tag discovery), #5 (comparison polish; `MarketplaceModelCard` "Try It" still hidden on zero workers).
- Earnings #4 (no `expiresAt` countdown on surge windows), #5 (budget-estimator act-on-it path).
- Model-Mgmt #3 ("possible but slower" models silently dropped), #4 (no test-result history; Testing Section disconnected).
- Network #1 (reconnect attempt/progress not surfaced), #3 (heartbeat staleness), #4 (two divergent `ConnectionStatus` types — richer one is dead).
- Leaderboards #3 (badge progress buried in tooltips).
- Worker-Pools #3 (`usePools.ts` ~310-line dead parallel data layer — safe to delete), #5 (create-modal validation drift).
- Settings #4 (no settings search; 3 of 6 sections are "Coming soon"), #5 (panel-connection live preview is static).
- Developer #3 (ephemeral jobs, no history), #4 (no result download/copy), #5 (sparse model/worker labels).
- Dashboard #5 (no export on CommandLog; ActivityFeed caps at 10 with no "view all").
- Worker-Onboarding low items folded into bucket B.

## E. Coordinator Services

0 findings — backend-only (Python), no frontend-implementable gap. Scanners correctly returned nothing rather than padding.
