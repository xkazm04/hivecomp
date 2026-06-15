# Model Management & Testing — Feature Scout + UI Perfectionist scan
> Total: 5 findings (feature: 3, ui: 2)
> Severity: High 2 · Medium 2 · Low 1
> Files read: ~16

## 1. Download progress shows only a bare percentage — no speed, ETA, or bytes
- **Lens**: ui
- **Severity**: High
- **Effort**: S
- **Category**: ui
- **Files**: `hive/src/components/settings/models/ModelRow.tsx` (ActionButtons `downloading` branch, lines 208–224), `hive/src/hooks/useModelDownload.ts` (`DownloadProgress` has `downloaded_bytes`, `total_bytes`, `speed_bps`, lines 41–48)
- **Current state**: Models in the catalog are 5–20 GB (`sizeBytes` up to 20.7 GB for FLUX.2). While downloading, the row renders only `{Math.round(progress.progress_percent)}%` plus a `ProgressBar`. The backend already streams `speed_bps`, `downloaded_bytes`, and `total_bytes`, but none are shown. A user staring at "47%" for a 20 GB file has no idea if it's stalled, how fast it's going, or how long is left.
- **Opportunity**: Render a secondary line under the progress bar: `{downloaded}/{total} GB · {speed} MB/s · ETA {mm:ss}`. ETA = `(total_bytes - downloaded_bytes) / speed_bps`. Reuse `formatSize`/byte formatting already present. Detect a stalled download (`speed_bps === 0` for N seconds) and surface a subtle "stalled" hint.
- **User benefit**: Workers trust the download is progressing, can estimate wait, and notice stalls instead of force-quitting — directly reduces abandoned multi-GB downloads.
- **Implementation sketch**: In the `downloading && state.progress` branch, add a flex row showing formatted `downloaded_bytes`/`total_bytes`, `speed_bps` (→ MB/s), and a derived ETA string. Add a tiny `formatEta(seconds)` helper. Guard division by zero. Pure frontend; data already in `state.progress`.

## 2. "Recommended for your GPU" and earnings estimate are computed but never surfaced
- **Lens**: feature
- **Severity**: High
- **Effort**: M
- **Category**: user_benefit
- **Files**: `hive/src/lib/gpu-compatibility.ts` (`getRecommendedModel`, `estimateEarnings`, `formatEarnings` — all exported, none imported by the models UI), `hive/src/components/settings/models/InfoBanners.tsx` (`GpuInfoCard`), `hive/src/components/settings/ModelsSection.tsx`, `hive/src/components/settings/models/ModelRow.tsx`
- **Current state**: `gpu-compatibility.ts` ships a full recommendation engine — `getRecommendedModel(vram)` (best price×demand among compatible models) and `estimateEarnings(vram)` — yet the Models UI imports only `getRunnableModels`. `GpuInfoCard` shows GPU name + "N compatible models" but no guidance on *which* model to pick or *what it could earn*. `EmptyModelsBanner` always pushes `compatibleModels[0]` (catalog order), not the recommended one.
- **Opportunity**: Add a "Recommended" badge on the recommended model's `ModelRow`, point `EmptyModelsBanner.onDownloadFirst` at `getRecommendedModel(vramMb)` instead of `compatibleModels[0]`, and show the earnings range (`formatEarnings(estimateEarnings(vramMb))`) in `GpuInfoCard` (e.g. "Est. $X–Y/day").
- **User benefit**: New workers face 6 models and don't know which maximizes earnings on their hardware. A clear recommendation + dollar estimate converts indecision into the first download — core to the marketplace's onboarding/earning loop.
- **Implementation sketch**: Compute `const recommended = getRecommendedModel(vramMb)` in `ModelsSection`; pass `isRecommended={model.id === recommended?.id}` to `ModelRow` and render a badge near the name (mirror the existing percentile badge styling). Swap `EmptyModelsBanner`'s first model. Add an earnings line to `GpuInfoCard` using the existing formatter.

## 3. "Possible but slower" models and compatibility notes are silently dropped
- **Lens**: feature
- **Severity**: Medium
- **Effort**: M
- **Category**: functionality
- **Files**: `hive/src/lib/gpu-compatibility.ts` (`getRunnableModels` filters out `incompatible`; `compatibilityNote`, `getCompatibilityColor`, `getCompatibilityIcon` exported but unused by Models UI), `hive/src/components/settings/ModelsSection.tsx` (line 26 uses `getRunnableModels`), `hive/src/components/settings/models/ModelRow.tsx`, `hive/src/components/settings/models/ModelTableHeader.tsx`
- **Current state**: The table calls `getRunnableModels`, which returns both `compatible` and `possible` models but strips `incompatible` ones entirely — and then the row never displays the `compatibility` field or the `compatibilityNote` ("May be slower on your GPU" / "Requires NGB+ VRAM"). So a "possible" model looks identical to a fully compatible one, and models just above the user's VRAM ceiling vanish with no explanation. The ready-made color/icon helpers are dead code.
- **Opportunity**: Show a compatibility indicator (icon + note) per row using the existing helpers, and optionally list `incompatible` models in a dimmed/disabled state with their "Requires NGB+ VRAM" note so users understand the full catalog and what an upgrade would unlock.
- **User benefit**: Sets correct expectations (a "possible" model may run slowly), avoids confusion about missing models, and creates a soft upsell path toward better hardware — all reusing logic that already exists.
- **Implementation sketch**: Switch `ModelsSection` to `getCompatibleModels(vramMb)`; in `ModelRow`, when `compatibility !== 'compatible'`, render `getCompatibilityIcon` + note in `getCompatibilityColor`. For `incompatible`, disable action buttons and show the requirement note. No backend work.

## 4. Inline test results have no history and one HD test overwrites the previous — plus the rich Testing Section is disconnected
- **Lens**: feature
- **Severity**: Medium
- **Effort**: M
- **Category**: feature
- **Files**: `hive/src/components/settings/models/useModelTesting.ts` (`testResults`/`benchmarks` keyed by `modelId`, overwrite on each run; in-memory only), `hive/src/components/settings/models/TestResultPanel.tsx`, `hive/src/components/settings/testing/useTestQueue.ts` (separate, richer queue — also in-memory)
- **Current state**: Inline per-row testing stores exactly one `TestGenerationResult` and one `BenchmarkResult` per model (`Record<string, …>`). Running a Quick test then an HD test silently replaces the prior result — you can't compare Quick vs HD for the same model, and nothing persists across navigation/restart. Separately, `TestingSection` has a full queue/compare/history UI but is a parallel system that doesn't feed the inline panel, so a model's row never reflects tests run there.
- **Opportunity**: Keep a short history (e.g. last 3–5 results per model, including both modes) and let `TestResultPanel` show Quick vs HD side by side with timestamps. Persist results (localStorage or a small store) so a worker's benchmark survives a restart. Longer term, unify the inline results with the `useTestQueue` data so the row reflects all tests.
- **User benefit**: Workers benchmark to decide which models to host; losing the prior result on every re-test (or app restart) defeats the purpose. History + persistence makes the comparison actually usable.
- **Implementation sketch**: Change `testResults` to `Record<string, TestGenerationResult[]>` (cap length), render the latest plus a compact history strip in `TestResultPanel`. Hydrate/persist via `localStorage` or a tiny Zustand store mirroring `models-store.ts`. Optionally read `useTestQueue` completed results keyed by model.

## 5. ManualDownloadModal lacks dialog a11y (focus trap, Escape, role) and has a dead help link
- **Lens**: ui
- **Severity**: Low
- **Effort**: S
- **Category**: ui
- **Files**: `hive/src/components/settings/models/ManualDownloadModal.tsx` (lines 64–73 overlay/panel; footer link line 258), `hive/src/components/ui/ConfirmDialog` (reference for an accessible dialog pattern already in the codebase)
- **Current state**: The modal is a hand-rolled `fixed inset-0` overlay with no `role="dialog"`/`aria-modal`, no focus trap, no Escape-to-close (only backdrop click and the X), no return-focus to the trigger, and no autofocus on the primary action. The footer "manual download guide" link is `href="#"` (dead) and the verify step gates on a manual "I've moved the file" click with no validation. `ConfirmDialog` in the same `ui/` folder already implements an accessible dialog the app could mirror.
- **Opportunity**: Add `role="dialog" aria-modal="true"` + an `aria-labelledby` pointing at the title, wire an Escape `keydown` handler, trap focus within the panel, and restore focus on close. Replace or remove the dead `href="#"` link.
- **User benefit**: Keyboard and screen-reader users can operate the gated-model flow; the polish also fixes a visibly broken link. Low effort given an in-repo accessible-dialog precedent.
- **Implementation sketch**: Either refactor to reuse `ConfirmDialog`'s shell, or add the ARIA attributes + a `useEffect` Escape listener + a focus-trap (focus first interactive element on open, restore `document.activeElement` on close). Point the footer link at the real docs URL or drop it.
</content>
</invoke>
