# GPU Hardware & Benchmarking — Feature Scout + UI Perfectionist scan
> Total: 5 findings (feature: 3, ui: 2)
> Severity: High 2 · Medium 2 · Low 1
> Files read: ~11

## 1. Benchmark history is captured and persisted but never shown — no trend / regression view
- **Lens**: feature
- **Severity**: High
- **Effort**: M
- **Category**: feature
- **Files**: hive/src/stores/benchmark-store.ts (`loadHistory`, `history`, `MAX_HISTORY_ENTRIES=10`, lines 159-167, 215-267); hive/src/components/dashboard/BenchmarkPanel.tsx (mounts `loadHistory()` at lines 36-39 but never reads `history`)
- **Current state**: The store loads up to 10 prior `DetailedBenchmarkResult` entries from localStorage on mount and persists every new run, with full validation. Grep confirms NO component reads `history` — only `currentResult`, `tips`, and `networkComparison` are consumed. The data is collected, validated, capped, and then thrown away visually.
- **Opportunity**: Render a "Benchmark History" section in the results state of BenchmarkPanel: a compact list/sparkline of past scores with timestamps, plus a delta vs. the previous run ("+340 vs last run" in green, regressions in red). Surface `clearHistory()` (already implemented, also unused) as a "Clear history" affordance.
- **User benefit**: Workers can see whether a driver update, undervolt, or new cooling improved their score, and catch silent performance regressions (e.g., thermal degradation over months) that directly affect earnings. Today that signal is invisible despite being recorded.
- **Implementation sketch**: Add a `BenchmarkHistory` sub-component in BenchmarkPanel rendered when `history.length > 1`. Pull `history` and `clearHistory` from `useBenchmarkStore`. Reuse the existing `Sparkline` component (seen in repo) or a simple bar row keyed on `timestamp`; compute delta from `history[0]` vs `history[1]`. No new types or backend — `DetailedBenchmarkResult.score`/`.timestamp` already exist.

## 2. Constraint slider changes silently discarded — temperature / VRAM / GPU% / bandwidth never persist
- **Lens**: feature
- **Severity**: High
- **Effort**: S
- **Category**: functionality
- **Files**: hive/src/components/dashboard/ConstraintSettingsPanel.tsx (`handleSettingChange`, lines 224-247; `handleResetToRecommended`, lines 249-273); hive/src/stores/constraint-store.ts (`updateEnforcementConfig`, `ConstraintEnforcementConfig` has no temp/VRAM/GPU fields)
- **Current state**: Four of the five sliders (Temperature Limit, Max VRAM, Max GPU Utilization, Bandwidth) update only `localSettings`. The `updateEnforcementConfig` call only forwards `gracePeriodSeconds` and `abortCurrentJobOnViolation`; the other values are dropped on the floor. A worker drags "Temperature Limit" to 70°C, sees the green "Recommended" badge, but nothing is saved — the limit is purely cosmetic. The `ConstraintEnforcementConfig` type itself has no field for these limits.
- **Opportunity**: Make the panel honest. Short term (frontend-only): visually mark the not-yet-wired sliders, OR persist the limit values to localStorage via the existing `safe-storage` helper so they survive reloads and can feed the smart-defaults comparison. Add a single explicit "Save" confirmation state instead of fire-and-forget per-change writes that partially apply.
- **User benefit**: Prevents a dangerous false sense of safety — a worker believes they capped temperature at 70°C to protect their hardware, but jobs still run unconstrained. This is a trust- and hardware-safety issue, not just polish.
- **Implementation sketch**: In ConstraintSettingsPanel, persist `localSettings` to localStorage on change (key e.g. `hive_constraint_overrides`) using `safeWriteJsonArray`/equivalent, and hydrate it in the init effect (lines 195-206) so the comparison in `compareWithDefaults` reflects real state. Clearly label which limits are advisory vs. enforced until the backend `ConstraintEnforcementConfig` gains the fields. No Python change required for the localStorage persistence path.

## 3. VRAM→model compatibility library is fully built but absent from the benchmark/hardware view
- **Lens**: feature
- **Severity**: Medium
- **Effort**: M
- **Category**: user_benefit
- **Files**: hive/src/lib/gpu-compatibility.ts (`getCompatibleModels`, `getRunnableModels`, `getRecommendedModel`, `estimateEarnings`, badge helpers — all exported); hive/src/components/dashboard/BenchmarkPanel.tsx; hive/src/stores/gpu-store.ts (`getSelectedDeviceVram`, `canRunModel` selectors exist)
- **Current state**: A complete compatibility engine maps VRAM to compatible/possible/incompatible models with notes ("Requires 8GB+ VRAM"), color/icon helpers, and earnings estimates. It's used in onboarding and settings, but the dashboard BenchmarkPanel — the place a worker evaluates "what can my GPU actually do?" — shows only a raw score and images/hour, never which models are runnable.
- **Opportunity**: Add a "Models you can run" strip to BenchmarkPanel's idle or results state: a row of model chips colored by `getCompatibilityColor` with `getCompatibilityIcon`, driven by `getSelectedDeviceVram(state)`. Highlight the `getRecommendedModel` pick. This connects the abstract benchmark score to concrete earning capability.
- **User benefit**: Translates a number into actionable meaning — "your 12GB card runs SDXL but not Flux" — which is exactly what a prospective worker needs to decide whether to participate. All logic already exists; only presentation is missing here.
- **Implementation sketch**: New `ModelCompatibilityChips` sub-component reading `selectedDevice.vramTotalMb` (or the `getSelectedDeviceVram` selector). Map `getRunnableModels(vram)` to chips using existing color/icon helpers. Insert into BenchmarkPanel idle state (lines 91-122) below the device name. Pure frontend; reuses `gpu-compatibility.ts` verbatim.

## 4. No GPU selected / detection-failure state in BenchmarkPanel is a dead end (unused recovery API)
- **Lens**: ui
- **Severity**: Medium
- **Effort**: S
- **Category**: ui
- **Files**: hive/src/components/dashboard/BenchmarkPanel.tsx (idle state, lines 97-101); hive/src/stores/gpu-store.ts (`needsDetectionRecovery`, `detectionFailed`, `setDetectionSource`, `clearDetectionFailure` — defined but unused by this panel)
- **Current state**: When no device is detected, BenchmarkPanel renders a static red "No GPU detected" line and a disabled button. The gpu-store exposes a whole detection-recovery surface (`needsDetectionRecovery`, `detectionFailed`, `detectionErrorMessage`, `setDetectionSource`) that this panel ignores, so the user hits a wall with no next step. The benchmark is also missing a loading/empty state for the secondary data (`isLoadingTips`, `isLoadingComparison`) — they resolve silently.
- **Opportunity**: Turn the empty state into a proper recovery affordance: an icon, the `detectionErrorMessage` when present, and a "Detect GPU" / "Configure manually" action wired to detection. Consistent with the polished empty/error states already used in UptimeSLAPanel (Spinner + label) and ConstraintSettingsPanel (loading Card).
- **User benefit**: A worker with a detection hiccup currently cannot proceed at all from this panel; a recovery CTA keeps onboarding-to-earning unblocked. Improves perceived robustness and matches the design system's existing empty-state pattern.
- **Implementation sketch**: In BenchmarkPanel idle branch, read `needsDetectionRecovery`/`detectionErrorMessage` from `useGpuStore`. Replace the bare `<p>No GPU detected</p>` with an empty-state block (icon + message + secondary Button) calling the existing detection action used elsewhere. Pure UI; selectors already exist.

## 5. Benchmark progress is fabricated on a fixed 800ms timer — misleads on slow/fast GPUs
- **Lens**: ui
- **Severity**: Low
- **Effort**: S
- **Category**: ui
- **Files**: hive/src/stores/benchmark-store.ts (`runBenchmark`, `progressSteps` + `setInterval(..., 800)`, lines 119-156); hive/src/components/dashboard/BenchmarkPanel.tsx (phase indicators, lines 147-178; `ProgressBar` lines 137-145)
- **Current state**: The progress bar and the 512/768/1024 phase dots advance on a hardcoded 5-step, 800ms timer that is unrelated to the actual `run_performance_benchmark` invoke. On a slow GPU the bar sits at 90% ("Analyzing") long before the real result returns; on a fast GPU it lags reality. It can also reach `analyzing` while the backend is still on 512x512.
- **Opportunity**: Either (a) switch the bar to an indeterminate/animated state once it reaches the last simulated step instead of parking at 90%, with elapsed-time text ("Running… 0:42"), or (b) consume real per-phase progress if the backend can emit Tauri events. Frontend-only option (a) removes the "stuck at 90%" feel and the false phase-completion signal.
- **User benefit**: Honest progress feedback during a multi-minute, GPU-pegging operation reduces "is it frozen?" anxiety and support questions; the current fake timeline actively misrepresents state.
- **Implementation sketch**: In `runBenchmark`, after the last `progressSteps` entry, stop incrementing and set a sticky `analyzing` phase; in BenchmarkPanel show an elapsed timer (track a `startedAt` in state) and switch `ProgressBar` to indeterminate styling for that phase. No type changes; backend untouched for option (a).
