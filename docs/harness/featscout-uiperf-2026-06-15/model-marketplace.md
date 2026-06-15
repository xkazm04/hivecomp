# Model Marketplace — Feature Scout + UI Perfectionist scan
> Total: 5 findings (feature: 3, ui: 2)
> Severity: High 2 · Medium 2 · Low 1
> Files read: ~17

## 1. Model comparison is a dead-end — Compare UI is wired but never rendered
- **Lens**: feature
- **Severity**: High
- **Effort**: S
- **Category**: functionality
- **Files**: hive/src/routes/MarketplacePage.tsx, hive/src/components/marketplace/ComparisonTable.tsx, hive/src/components/marketplace/index.ts, hive/src/stores/model-comparison-store.ts
- **Current state**: Every `MarketplaceModelCard` renders a "Compare" checkbox (`showCompare` defaults to `true`) that calls `toggleModel` and pushes into `useModelComparisonStore`. `ComparisonBar` (floating CTA) and `ComparisonTable` (full modal) are fully built and exported, but a repo-wide grep confirms **neither is imported or rendered anywhere** — `MarketplacePage.tsx` mounts neither. So a user can tick 2–4 models and absolutely nothing happens: no bar appears, no way to open the comparison, selection silently accumulates across pages. A whole functional surface (price/VRAM/latency/rating "best" highlighting, sample-output grid) ships invisible.
- **Opportunity**: Render `<ComparisonBar />` and `<ComparisonTable />` at the bottom of `MarketplacePage` (outside the tab conditionals so the selection survives tab switches). They self-hide when `selectedModels.length === 0`, so the change is additive and low-risk.
- **User benefit**: Buyers can actually compare candidate models side by side before downloading multi-GB files — the core "marketplace" decision moment — instead of a checkbox that does nothing.
- **Implementation sketch**: Import `ComparisonBar, ComparisonTable` from `@/components/marketplace`; render both just before the closing `</div>` of `MarketplacePage` (after the detail modal `AnimatePresence`). Optionally hide the Compare checkbox on the `my-models` tab via `showCompare={activeTab === 'browse'}`. No store/type changes needed.

## 2. Active filters are invisible and not individually removable
- **Lens**: ui
- **Severity**: Medium
- **Effort**: M
- **Category**: ui
- **Files**: hive/src/routes/MarketplacePage.tsx (FilterSidebar), hive/src/components/marketplace/CommunityPrompts.tsx
- **Current state**: The marketplace filter sidebar exposes category/base-model/rating/max-price/installed/verified plus search, but there is no summary of what is currently applied. The only feedback is "Showing N of M models"; to undo one constraint a user must hunt the right control or nuke everything with "Reset Filters". Search additionally requires a button click or Enter (no debounce), and a stale `localQuery` desyncs from `filters.query` after a reset. The same pattern repeats in `CommunityPrompts` (search + sort + 2 checkboxes, no active-state display).
- **Opportunity**: Add a row of removable filter chips above the grid ("Anime ×", "≤ 200 cr ×", "4.5+ ⭐ ×", "Verified ×") derived from the `filters` object, each clearing its own key, plus a chip count. Debounce the search input (300–500 ms) so results update as you type, matching the playground's existing debounce pattern.
- **User benefit**: Users see and adjust exactly what is narrowing results, recover from over-filtering without losing everything, and get live search — standard marketplace expectations.
- **Implementation sketch**: Build a `<ActiveFilterChips filters={filters} onRemove={(key) => setFilters({...filters, [key]: undefined})} />` mapping each populated key to a labeled chip (reuse `MODEL_CATEGORY_LABELS`, `formatCreditsToUsd`). Debounce search with a `useEffect`+`setTimeout` on `localQuery`. Keep `localQuery` in sync by seeding it from `filters.query` when filters reset.

## 3. Prompt tags are decorative — no way to discover prompts by tag
- **Lens**: feature
- **Severity**: Medium
- **Effort**: M
- **Category**: user_benefit
- **Files**: hive/src/components/marketplace/PromptCard.tsx, hive/src/components/marketplace/CommunityPrompts.tsx, hive/src/types/prompt-templates.ts
- **Current state**: `PromptCard`, the prompt detail modal, and `SubmitPromptModal` all render `#tag` pills, and `PromptFilters` already supports `tags?: string[]` (passed through `fetchPrompts` to the backend). But the `CommunityPrompts` filter bar only offers free-text search, sort, NSFW, and pinned — there is no tag UI, and the tag pills are non-interactive. Discovery is limited to typing a guess into the search box.
- **Opportunity**: Make tag pills clickable to filter (`setFilters({ ...filters, tags: [tag] })`) and surface a small set of popular/active tags as toggles in the filter bar. Since the wiring to the backend already exists, this is mostly UI plus one filter-state path.
- **User benefit**: Browsing "portrait" or "cinematic-lighting" prompts becomes one click instead of guesswork — the primary way people find reusable prompts on CivitAI-style galleries.
- **Implementation sketch**: Add `onTagClick?: (tag: string) => void` to `PromptCard`; wrap pills in `<button>`. In `CommunityPrompts`, render selected tags as removable chips in the filter bar and route clicks/removes through `setFilters`. Show active tag(s) so users can clear them.

## 4. Playground "Try It" silently disappears when no workers — no actionable empty state
- **Lens**: feature
- **Severity**: Medium
- **Effort**: S
- **Category**: feature
- **Files**: hive/src/components/marketplace/MarketplaceModelCard.tsx (lines 147, 406), hive/src/components/marketplace/ModelPlayground.tsx
- **Current state**: The "Try It" button only renders when `model.stats.activeWorkers > 0`. When a model has zero active workers, the button simply vanishes with no explanation — the user can't tell whether the model lacks a trial, is temporarily offline, or the feature doesn't exist. The detail modal (`ModelDetailModal`) has no "Try" entry point at all, so the playground is reachable only from cards. The playground itself is solid (timeout/error budget, sample prompts), but its entry is fragile.
- **Opportunity**: When `activeWorkers === 0`, render a disabled "Try It" with a tooltip ("No workers online right now — download to run locally") instead of hiding it, and add a "Try in Playground" button to the detail modal's overview actions so the most-considered models expose the trial.
- **User benefit**: Users understand availability instead of facing an inconsistent UI, and the highest-intent surface (the detail modal) gains the try-before-download path the product is built around.
- **Implementation sketch**: Replace the `activeWorkers > 0 &&` guard with always-render + `disabled={activeWorkers === 0}` and a `title`. In `ModelDetailModal`, add state to open `<ModelPlayground>` from an overview button (mirror the card's `isPlaygroundOpen` pattern).

## 5. Comparison table "worst" highlight + missing per-column action; dead `revenue` sort
- **Lens**: ui
- **Severity**: Low
- **Effort**: S
- **Category**: maintenance
- **Files**: hive/src/components/marketplace/ComparisonTable.tsx, hive/src/routes/MarketplacePage.tsx (SORT_OPTIONS), hive/src/types/marketplace-models.ts
- **Current state**: `ComparisonRow` accepts `highlight="worst"` (red text) but no caller ever passes it — only "best" green highlights are used, so the visual language is half-implemented. The comparison header per model has only a "Remove" action; there is no per-column "Download"/"Try" CTA, so after deciding, the user must close the modal and re-find the card. Separately, `MarketplaceSortBy` defines `'revenue'` and the store/types support it, but `SORT_OPTIONS` in `MarketplacePage` omits it — a sort mode that exists in code but is unreachable in the UI (creators can't sort their models by revenue).
- **Opportunity**: Either use the `worst` highlight for the clearly-worst cell (e.g. highest price / slowest latency) or drop the unused branch; add a per-model "Download"/"Try It" button in the comparison column header so the table is a decision endpoint, not just a readout; and add the `revenue` sort option (gated to the creator/my-models context where it's meaningful).
- **User benefit**: Comparison becomes a place to act, not just look; creators regain a sort that already exists in the backend; the highlight system reads as intentional.
- **Implementation sketch**: In the column `<th>`, add a small primary button calling the existing `downloadModel`/playground handlers (pass them into `ComparisonTable` via props or pull from the marketplace store). Add `{ value: 'revenue', label: 'Highest Revenue' }` to a creator-scoped sort list. Use or remove `highlight="worst"` consistently.
