# Job Queue & Execution — Feature Scout + UI Perfectionist scan
> Total: 5 findings (feature: 3, ui: 2)
> Severity: High 2 · Medium 2 · Low 1
> Files read: ~11

## 1. Real job-history hook is built but never wired up; queue shows fabricated data
- **Lens**: feature
- **Severity**: High
- **Effort**: M
- **Category**: functionality
- **Files**: `hive/src/hooks/useWorkerJobs.ts`, `hive/src/stores/job-details-store.ts` (`createMockJobDetails`), `hive/src/components/dashboard/JobQueuePanel.tsx`
- **Current state**: `useWorkerJobs` / `useWorkerJobHistory` are complete, production-ready hooks — they call real Tauri commands (`get_worker_job_history`, `get_worker_queue_status`), support `statusFilter`, `limit`/`offset` pagination, auto-refresh, and a mounted-ref guard. A repo-wide grep finds **zero consumers** — the hooks are dead code. Meanwhile `JobQueuePanel` expands cards using `createMockJobDetails`, which fabricates logs, GPU metrics, token counts, error traces, retry counts, and worker IDs with `Math.random()`. So every expanded job card shows fake telemetry, and there is no job-history view anywhere despite the backend exposing one.
- **Opportunity**: Surface the existing hook in a "Job History" view/section (recent completed/failed jobs with model, credits earned, duration, status filter) and have `ExpandableJobCard` pull real `JobDetails` via `fetchJobDetails` (already in `job-details-store`) instead of mock data, falling back to a skeleton until loaded.
- **User benefit**: Workers see what their GPU actually did and earned, can audit failures, and trust the telemetry instead of being shown random numbers. Unlocks already-paid-for backend work.
- **Implementation sketch**: Add a `JobHistoryPanel` consuming `useWorkerJobHistory({ statusFilter })` with a status dropdown (all/completed/failed/cancelled) and "Load more" using `offset`. In `JobQueuePanel`, replace the `createMockJobDetails` map with `expandedJobIds`-driven `fetchJobDetails` calls (the store already caches + has loading/error sets); show a small skeleton while `loadingJobIds.has(id)`.

## 2. Queue panel has no error or loading-vs-empty distinction
- **Lens**: ui
- **Severity**: High
- **Effort**: S
- **Category**: ui
- **Files**: `hive/src/components/dashboard/JobQueuePanel.tsx`, `hive/src/stores/job-queue-store.ts`
- **Current state**: The store tracks `error` on every fetch (`fetchQueueStats` sets `error` on failure) but `JobQueuePanel` never destructures or renders it — a failed coordinator call leaves the panel silently showing stale/blank stats. The "Upcoming Jobs" section collapses three very different states into one: a first-load (no data yet), a fetch error, and a genuinely empty queue all render the same `"No jobs in queue"`. `queueStats` and `queueDepthAnalysis` blocks simply vanish when null, with no skeleton.
- **Opportunity**: Add a proper state machine for the panel body: skeleton placeholders while `isLoading && !queueStats`; an inline error banner (with a Retry button calling `refreshAll`) when `error` is set; and a distinct empty state ("Queue is clear — you'll be notified when jobs arrive") only when the fetch succeeded with zero jobs.
- **User benefit**: Workers can tell the difference between "coordinator unreachable" and "no work right now" — critical for a marketplace where idle time is lost income — and get an actionable retry instead of a dead panel.
- **Implementation sketch**: Destructure `error` from the store; render a dismissible error row above the sections when set. Gate the empty message on `!isLoading && !error`. Add a lightweight skeleton (reuse the existing `Spinner` or shimmer divs) for the stats grid and job list during initial load. `aria-live="polite"` is already on the Card, so announcements are covered.

## 3. JobTimeoutTracker model-duration table is stale — never matches the catalog
- **Lens**: feature
- **Severity**: Medium
- **Effort**: S
- **Category**: functionality
- **Files**: `hive/src/components/dashboard/JobTimeoutTracker.tsx` (`getExpectedDurationSeconds`), `hive/src/lib/model-catalog.ts`
- **Current state**: `getExpectedDurationSeconds` keys its `expectedTimes` map on `ModelType` values `'sd-1.5'`, `'sdxl-turbo'`, `'sdxl-base'`, `'flux-schnell'`, `'flux-dev'`, `fibo`, `'flux-2-dev'`. But the live `ModelType` union in `model-catalog.ts` is `'sd35-medium' | 'sd35-large' | 'sd35-large-turbo' | 'flux-schnell' | 'flux-dev' | 'flux-2-dev'`. Only flux-schnell/flux-dev/flux-2-dev overlap; the SD 3.5 family and the (now-removed) `fibo`/`sdxl`/`sd-1.5` entries are dead keys. The catalog also already carries a real `avgQueueTime` per model that is ignored here. Result: for SD 3.5 jobs the function silently falls through to `timeoutSeconds * 0.3`, so the "Expected ~Xs" estimate and the warning threshold (`elapsed > expected * 1.5`) are wrong for the most common models.
- **Opportunity**: Drive the expected duration from the catalog instead of a hand-maintained parallel table — either reuse `avgQueueTime`/a new `avgGenerationSeconds` field, or at minimum re-key the map to the current `ModelType` union so it stays in sync. Note these are image-diffusion models, yet the metrics panel/log mocks talk about "tokens" and "tokenizer" — the duration model should reflect images, not tokens.
- **User benefit**: Accurate "taking longer than expected" warnings so workers cancel genuinely-stuck jobs promptly (freeing the GPU to earn) without false alarms on normal SD 3.5 runs.
- **Implementation sketch**: Replace the inline `expectedTimes` literal with a lookup into `MODEL_CATALOG` by `id`/`type`, using each model's `avgQueueTime` (or a dedicated generation-time field). Keep the `min(…, timeout*0.8)` cap. As a typed safety net, declare `expectedTimes: Record<ModelType, number>` so a future catalog change fails compilation instead of silently falling through.

## 4. No retry/dismiss action on failed jobs despite recoverable + retryCount data
- **Lens**: feature
- **Severity**: Medium
- **Effort**: M
- **Category**: user_benefit
- **Files**: `hive/src/components/dashboard/ExpandableJobCard.tsx` (`ErrorTracePanel`), `hive/src/types/job-details.ts` (`JobErrorTrace.recoverable`, `retryCount`)
- **Current state**: A failed card surfaces a rich `ErrorTracePanel` with `errorType`, message, stack trace, a `recoverable` flag, and a `suggestedResolution` — but it is purely informational. There is no Retry button even when `errorTrace.recoverable === true`, and no way to dismiss/clear a failed job from the list. `retryCount` is displayed read-only. The only action anywhere on a card is "Accept" (gated to `status === 'waiting'`), so a failed recoverable job is a dead end in the UI.
- **Opportunity**: When `status === 'failed' && errorTrace.recoverable`, render a "Retry job" action in the error panel (wired to a store action / Tauri command); always offer "Dismiss" to remove a terminal-state job from `visibleJobs` (mirroring the existing `acceptJob` removal pattern). Surface `retryCount` next to the retry button as "Attempt N".
- **User benefit**: Transient failures (e.g. the mocked `CudaOutOfMemory` with "reduce batch size" resolution) become one-click recoverable instead of lost revenue, and the queue stays tidy.
- **Implementation sketch**: Add `retryJob(jobId)` / `dismissJob(jobId)` to `job-queue-store` following `acceptJob` (optimistic `visibleJobs.filter`, `isRetryingJob` flag). In `ErrorTracePanel`, accept an `onRetry` prop and show the button only when `recoverable`. Reuse the disabled+spinner button styling already used for Accept for visual consistency.

## 5. Duplicated job-row markup + drifting priority color maps across components
- **Lens**: ui
- **Severity**: Low
- **Effort**: M
- **Category**: maintenance
- **Files**: `hive/src/components/dashboard/JobQueuePanel.tsx` (`JobQueueItem`, `getPriorityDotColor`), `hive/src/components/dashboard/ExpandableJobCard.tsx` (header block), `hive/src/stores/job-queue-store.ts` (`getPriorityColor`, `getPriorityBadgeStyle`)
- **Current state**: The job-row header (status/priority dot, truncated model name, `formatRate` reward, queue-position/wait line, uppercase priority tag, Accept button with identical spinner markup) is hand-duplicated between `JobQueueItem` (simple view) and the `ExpandableJobCard` header (detailed view) — same Tailwind down to the `text-[11px]`/`text-[8px]` magic sizes and the Accept button's two color branches. Separately, there are **three** priority→color mappings that disagree: `getPriorityDotColor` (panel) maps `high→cyan, normal→amber`; `getPriorityColor` (store) maps `high→yellow, normal→gray`; `getPriorityBadgeStyle` (store) uses yet another palette. Priority "high" is cyan as a dot but yellow as text.
- **Opportunity**: Extract a shared `JobRowHeader` (or at least a shared `AcceptButton`) used by both views, and consolidate the priority palette into one source of truth (a single `PRIORITY_STYLE` map exposing dot variant + text + badge) so a priority always looks the same across the panel. Replace the repeated `text-[8px]`/`text-[10px]` literals with the design-system fluid tokens already used elsewhere (`text-fluid-xs`).
- **User benefit**: Consistent priority semantics (a "high" job reads the same everywhere), and future row changes (the retry/dismiss action from #4) only need editing once.
- **Implementation sketch**: Create `components/dashboard/JobRowHeader.tsx` taking the common job fields + `onAccept`/`isAccepting`; render it from both `JobQueueItem` and the card header. Move `getPriorityDotColor` next to the store's priority helpers and have all three derive from one `PRIORITY_STYLE: Record<JobPriority, {dot; text; badge}>`. Pure refactor — keep `data-testid`s intact so existing tests pass.
