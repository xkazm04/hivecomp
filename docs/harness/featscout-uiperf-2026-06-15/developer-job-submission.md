# Developer Job Submission — Feature Scout + UI Perfectionist scan
> Total: 5 findings (feature: 3, ui: 2)
> Severity: High 2 · Medium 2 · Low 1
> Files read: ~6

Context routing verified: `DeveloperPage` is imported and rendered in `hive/src/App.tsx`
(line 8 import, line 63 `return <DeveloperPage />`).

## 1. Model defaults/validation table is stale — most models get wrong params, negative-prompt UI is dead, default model is invalid
- **Lens**: feature
- **Severity**: High
- **Effort**: S
- **Category**: functionality
- **Files**: hive/src/stores/job-submission-store.ts (MODEL_DEFAULTS L55-64, default `modelType` L121, `setModelType` L138-148, `supportsNegativePrompt` L299-301), hive/src/lib/model-catalog.ts (ModelType union L4-10), hive/src/routes/DeveloperPage.tsx (curl example L514)
- **Current state**: The real `ModelType` union is `sd35-medium | sd35-large | sd35-large-turbo | flux-schnell | flux-dev | flux-2-dev`, but `MODEL_DEFAULTS` is keyed on the obsolete `sd-1.5 / sdxl-turbo / sdxl-base / flux-schnell / flux-dev`. The store's default `modelType: 'sdxl-turbo'` (L121) is not a member of `ModelType`. Consequence chain: (a) `sd35-medium`, `sd35-large`, `sd35-large-turbo`, `flux-2-dev` find no entry in `MODEL_DEFAULTS`, so `setModelType` silently falls back to the `sdxl-turbo` defaults (512×512, 4 steps) — wrong resolution/steps for SD 3.5 (should be ~1024, 20-28 steps); (b) `supportsNegativePrompt` only returns true for `'sd-1.5'`, which no longer exists, so the negative-prompt field can never render; (c) the API Access example posts `"model": "sdxl-turbo"`, which the coordinator no longer recognizes.
- **Opportunity**: Re-key `MODEL_DEFAULTS` to the live `ModelType` values (sourcing per-model defaults from a single source of truth alongside `MODEL_CATALOG`), set a valid default `modelType` (e.g. `flux-schnell`), update `supportsNegativePrompt` to the models that actually support it, and update the curl snippet's model id.
- **User benefit**: Submitted jobs use correct, model-appropriate resolution/steps instead of silently degraded SDXL-turbo defaults; the documented API example actually works; negative-prompt capability is reachable again.
- **Implementation sketch**: Add an optional `defaults` field (width/height/steps/cfgScale/sampler) to `ModelInfo`, populate it in `MODEL_CATALOG`, and have `setModelType` read `getModelById`/catalog defaults rather than a parallel hardcoded map. Change initial `modelType` to a catalog member and derive the curl example's model id from the selected model.

## 2. No pre-submission cost estimate, no credit balance — developer commits blind to price
- **Lens**: feature
- **Severity**: High
- **Effort**: M
- **Category**: user_benefit
- **Files**: hive/src/routes/DeveloperPage.tsx (GenerateSection L19-261, cost only shown post-submit L242-247), hive/src/stores/job-submission-store.ts (`estimatedCost` set only after submit L201), hive/src/lib/model-catalog.ts (`pricePerImage` per model, `avgQueueTime`)
- **Current state**: `estimatedCost` is populated only from the submit response (`data.estimated_credits`). Before clicking Generate the developer sees no price, no credit balance, and no queue-time expectation, even though `MODEL_CATALOG` already carries `pricePerImage` and `avgQueueTime` per model. The marketplace store also fetches `avgPricePerImage` but it is never surfaced in the generate flow.
- **Opportunity**: Show a live pre-submit estimate next to the Generate button — e.g. "~$0.008 / ~5s queue" derived from the selected model (and adjusted for steps/resolution if the pricing model supports it) — plus the developer's remaining credit balance, with a clear warning when balance is insufficient.
- **User benefit**: Developers understand cost and wait time before committing and avoid surprise charges or failed submissions due to insufficient credits — core trust signal for a paid compute marketplace.
- **Implementation sketch**: Add a derived `estimatedCostPreview` computed from `getModelById(modelType).pricePerImage` (× any step/resolution multiplier) rendered inline above the submit button; fetch/display credit balance from the developer/account endpoint and disable submit with an inline message when `balance < estimate`.

## 3. Submitted jobs are ephemeral — no job history, single in-flight slot, reset destroys the only record
- **Lens**: feature
- **Severity**: Medium
- **Effort**: M
- **Category**: feature
- **Files**: hive/src/stores/job-submission-store.ts (single `jobId`/`status`/`resultImageUrl` L91-95, `reset` clears everything L270-279, `partialize` persists only url/key/model L284-288), hive/src/routes/DeveloperPage.tsx (single-result render L252-256)
- **Current state**: The store tracks exactly one job. Submitting a new job overwrites the previous one, `reset` wipes the result, and nothing about completed jobs is persisted, so a reload or a second submission loses prior results and job ids. There is no list of past generations and no way to re-open or re-run a prior prompt.
- **Opportunity**: Maintain a persisted `jobHistory` array (prompt, model, params, jobId, status, resultUrl, cost, timestamp) and render a "Recent generations" gallery/list with re-run and re-open actions; keep the active job separate so it does not clobber history.
- **User benefit**: Developers can review, re-download, and re-run previous generations — the basic expectation of any generation tool — instead of losing every result on the next click.
- **Implementation sketch**: Push a record into a `jobHistory` slice on completion/failure, add it to `partialize`, and add a compact history section under the result. Re-run repopulates the form from a record; reset clears only the active job, not history.

## 4. No download / copy / open action on the generated result, and prompt has no length feedback or validation hints
- **Lens**: ui
- **Severity**: Medium
- **Effort**: S
- **Category**: ui
- **Files**: hive/src/routes/DeveloperPage.tsx (result `<img>` only, no actions L252-256; prompt textarea L99-107; Job ID has no copy affordance L222-227)
- **Current state**: A completed image renders as a bare `<img>` with no Download, Open-in-new-tab, or Copy-URL control. The Job ID is shown as monospace text with no copy button. The prompt textarea has no character counter or guidance, and validation only surfaces as a thrown error after submit ("Prompt is required") rather than inline. Numeric fields (width/height/steps/cfg) enforce min/max only via native attributes — out-of-range typed values are accepted into state without inline feedback.
- **Opportunity**: Add result actions (Download button using the result blob/URL, Open, Copy URL), a copy-to-clipboard icon on the Job ID, an inline prompt character counter, and inline validation messages for empty prompt and out-of-range numeric params (snap or warn).
- **User benefit**: Developers can actually save/share results and copy job ids for API follow-up, and get immediate, in-context feedback instead of post-submit errors — standard polish for a generation surface.
- **Implementation sketch**: Add an action row beneath the result image (anchor `download` + `target=_blank` + clipboard write); add a small copy button next to Job ID; add a `{prompt.length}` counter under the textarea; clamp/validate numeric setters in the store and show field-level helper text.

## 5. Model selector and worker list hide rich catalog/marketplace data behind sparse labels
- **Lens**: ui
- **Severity**: Low
- **Effort**: S
- **Category**: ui
- **Files**: hive/src/routes/DeveloperPage.tsx (model `<option>` shows only name + VRAM L136-140; FilterPanel exposes only sort + onlyOnline L335-363), hive/src/lib/model-catalog.ts (per-model `description`, `pricePerImage`, `avgQueueTime`, `weeklyGenerations`), hive/src/types/marketplace.ts (rich `MarketplaceFilters` L30-41)
- **Current state**: The model dropdown shows only `name (NGB+)`, omitting the catalog's `description`, `pricePerImage`, and `avgQueueTime`. The worker FilterPanel exposes only Sort-By and an "Only Online" checkbox, although `MarketplaceFilters` already supports `minReputation`, `maxLatencyMs`, `maxPrice`, `minVramMb`, `gpuVendor`, `region`, and `onlyAvailable`, all wired in `fetchWorkers`. The capability gap is purely in the UI.
- **Opportunity**: Enrich model selection (price + typical queue time + one-line description, e.g. via a richer custom select or helper text under the dropdown) and expose the already-supported marketplace filters (price ceiling, min reputation, max latency, availability, GPU vendor/region) in the FilterPanel.
- **User benefit**: Developers choose models and workers on the dimensions that matter (cost, speed, reputation) without leaving the page, using data and store plumbing that already exist.
- **Implementation sketch**: Replace the plain `<option>` text with name + price + queue (or add helper text below for the active model from `getModelById`); add `FormCheckbox`/range/select controls in `FilterPanel` bound into `localFilters` for the existing `MarketplaceFilters` fields, applied via the existing `setFilters`.
