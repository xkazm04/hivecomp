# Worker Onboarding — Feature Scout + UI Perfectionist scan
> Total: 5 findings (feature: 3, ui: 2)
> Severity: High 2 · Medium 2 · Low 1
> Files read: ~19

## 1. No escape hatch — workers are locked into the full wizard with no skip/exit
- **Lens**: feature
- **Severity**: High
- **Effort**: M
- **Category**: functionality
- **Files**: hive/src/App.tsx (RequireWorkerOnboarding, ~24-39), hive/src/components/onboarding/OnboardingWizard.tsx (whole), hive/src/stores/onboarding-store.ts (completeOnboarding/resetOnboarding, ~187-201)
- **Current state**: The moment a user picks "worker" in `UserTypeSelection`, the route guard hard-redirects to `/onboarding` whenever `isComplete === false` and offers no way out. There is no "Skip for now", "I'll set this up later", or "Back to user selection" affordance anywhere in the wizard. A user who hits a GPU detection wall, a slow 300MB+ engine download, or simply wants to explore the dashboard first is trapped — they can only go forward (and forward is gated behind a mandatory model download). The only exits are quitting the app or clearing persisted state.
- **Opportunity**: Add a persistent low-emphasis "Explore later" / "Skip setup" link in `OnboardingProgress` (or wizard footer) that sets `isComplete=true` but flags `setupSkipped` in the store, letting `RequireWorkerOnboarding` pass through. Show a dashboard banner/CTA prompting them to finish setup. This is standard "lazy onboarding" — let people reach value first.
- **User benefit**: Removes the #1 abandonment trap; users who can't finish setup right now (driver update needed, slow connection, at work) don't churn. Reduces "I'm stuck" support load.
- **Implementation sketch**: Add `setupSkipped: boolean` + `skipOnboarding()` action to `onboarding-store.ts`; relax `RequireWorkerOnboarding` to also pass when `setupSkipped`; render a "Skip for now" text button in `OnboardingProgress` header; add a "Finish setup" banner on the dashboard reading that flag.

## 2. Earnings value-prop is computed once then thrown away before the finish line
- **Lens**: feature
- **Severity**: High
- **Effort**: S
- **Category**: user_benefit
- **Files**: hive/src/components/onboarding/StepGpuDetection.tsx (~289-297 earnings card), hive/src/components/onboarding/StepComplete.tsx (whole), hive/src/stores/onboarding-store.ts (estimatedDailyEarnings + getMin/MaxEstimatedEarnings, ~78-87)
- **Current state**: `StepGpuDetection` computes and displays an "Est. daily earnings" figure and persists it via `setEstimatedEarnings`. But `formatEarnings`/`estimatedDailyEarnings` appears in *only* that one step (confirmed by grep) — by the time the user reaches `StepComplete` ("You're ready to earn!") the concrete number is gone, replaced with generic "Check back tomorrow to see your earnings". The single most motivating piece of data (a dollar figure tied to *their* GPU) is shown on screen 2 of 5 and never again at the moment of commitment.
- **Opportunity**: Re-surface `estimatedDailyEarnings` on `StepComplete` ("Your RTX 4070 could earn ~$X-$Y/day"). Optionally also show projected weekly/monthly. The store already holds the value; this is a read-and-render.
- **User benefit**: Reinforces the core promise at the exact moment of activation, increasing the odds the worker actually leaves the app running. Turns an anticlimactic completion screen into a motivating one.
- **Implementation sketch**: In `StepComplete`, select `estimatedDailyEarnings` (or `getMin/MaxEstimatedEarnings`) from `useOnboardingStore` and render via `formatEarnings` from `@/lib/gpu-compatibility` inside the celebration block; gracefully omit if null.

## 3. No disk-space precheck before downloading the engine and multi-GB models
- **Lens**: feature
- **Severity**: Medium
- **Effort**: M
- **Category**: functionality
- **Files**: hive/src/components/onboarding/StepEngineSetup.tsx (handleInstall, ~152-163), hive/src/components/onboarding/StepModelSelection.tsx (handleDownload, ~60-64), hive/src/stores/onboarding-store.ts
- **Current state**: The engine (~300MB) and models (multiple GB each per `formatSize`/`sizeBytes`) are downloaded with no free-disk-space validation. The only failure feedback is an after-the-fact error card ("Installation Failed") once a download dies. A user with a nearly-full SSD can download for several minutes only to fail with a low-level write error.
- **Opportunity**: Query available disk space (Tauri command) on entering `StepEngineSetup`/`StepModelSelection`, compare against `estimated_size` / model `sizeBytes`, and proactively warn ("Needs 4.2 GB free, you have 1.1 GB") before the user starts. Disable Download with an inline reason rather than failing mid-stream. Could also show a running "X GB will be used" total in the model table footer.
- **User benefit**: Prevents wasted bandwidth/time and the most frustrating failure mode (silent mid-download death). Sets expectations on storage cost up front.
- **Implementation sketch**: Add a `get_available_disk_space` invoke wrapper; compute required bytes from `engineInfo.estimated_size` + selected models; render a warning Card and disable the install/download Buttons when insufficient. No backend Rust change needed if a disk-space command already exists.

## 4. Progress indicator misrepresents step count when engine-setup auto-skips
- **Lens**: ui
- **Severity**: Medium
- **Effort**: S
- **Category**: ui
- **Files**: hive/src/components/onboarding/OnboardingProgress.tsx (STEPS array + remainingTime, ~22-58, 234-277), hive/src/components/onboarding/OnboardingWizard.tsx (auto-skip effect, ~56-78)
- **Current state**: When the engine is already installed, `OnboardingWizard` auto-skips the `engine-setup` step. But `OnboardingProgress` statically renders all 5 STEPS including "Engine Setup (~2 min)", and the header computes `remainingTime` by summing every remaining step's `estimatedMinutes`. So a returning user sees "Step 2 of 5", a visible Engine Setup dot they'll never land on, and an inflated "~5 min remaining" that's wrong by the 2-minute engine estimate. Additionally, `OnboardingWizard` renders `<OnboardingProgress>` without passing `onStepClick`, so all the click-to-review wiring relies on the internal `setStep` default — fine, but the auto-skip and the progress model are never reconciled.
- **Opportunity**: Make the STEPS list (and time math) aware of skipped steps — filter out `engine-setup` from the rendered indicators and from `remainingTime` when `engineInstalled` is true, or mark it pre-completed. Drive it off the store rather than a hard-coded constant.
- **User benefit**: Accurate "Step N of M" and time-remaining build trust; a phantom step the user never reaches feels broken. Polished, honest progress is core to onboarding perception.
- **Implementation sketch**: Pass `engineInstalled` (from `useOnboardingStore`) into `OnboardingProgress`; derive a `visibleSteps` array that drops/pre-completes `engine-setup`; base `currentIndex`, `remainingTime`, and the dot map on `visibleSteps`.

## 5. `BackgroundDownloadBanner` runs side effects in `useMemo` and reads a non-reactive store snapshot
- **Lens**: ui
- **Severity**: Low
- **Effort**: S
- **Category**: maintenance
- **Files**: hive/src/components/onboarding/BackgroundDownloadBanner.tsx (~76-87), hive/src/components/onboarding/StepComplete.tsx (~28-29)
- **Current state**: The banner calls `useBackgroundDownloadStore.getState()` once and derives `totalProgress`/`activeCount`/`totalSpeed`/`etaSeconds` from that frozen snapshot inside `useMemo` keyed on `activeDownloads`; because the snapshot is captured at first render and only the dependency array changes, the selector functions re-run against a stale `state` object reference rather than the live store. Worse, the completion callback is fired *inside a `useMemo`* (`useMemo(() => { if (allDownloadsComplete && onAllComplete) onAllComplete(); }, ...)`) — `useMemo` is for pure derivation; invoking a callback there is an anti-pattern that React may run unexpectedly under StrictMode/concurrent rendering. `StepComplete` similarly reads `useBackgroundDownloadStore.getState()` for `isDownloading` (non-reactive), so the ⏳/🎉 swap can lag.
- **Opportunity**: Subscribe reactively (select the primitive fields, or pass live state into the selectors each render) and move the `onAllComplete` call into a `useEffect` keyed on `[allDownloadsComplete]`. Replace `getState()` reads with proper selector subscriptions.
- **User benefit**: Eliminates a class of "progress bar froze / celebration didn't update" glitches on the final screen, and removes a latent StrictMode double-fire of the completion notification.
- **Implementation sketch**: In `BackgroundDownloadBanner`, replace `getState()`+`useMemo` with `useBackgroundDownloadStore(useShallow(...))` selecting the fields the selectors need, and convert the completion branch to `useEffect`. In `StepComplete`, select `isDownloading` via a store selector instead of `getState()`.
