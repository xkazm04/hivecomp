# Reputation & Achievements — Feature Scout + UI Perfectionist scan
> Total: 5 findings (feature: 3, ui: 2)
> Severity: High 2 · Medium 2 · Low 1
> Files read: ~17

Note on the two ReputationPage files: NOT a duplicate. `routes/ReputationPage.tsx` is an 8-line route wrapper that simply renders `components/reputation/ReputationPage` (wired into `App.tsx` line 135). Intentional route-vs-component split, no action needed.

## 1. Real achievement system is built but never rendered on the page (showcase shows hardcoded mock percentiles)
- **Lens**: feature
- **Severity**: High
- **Effort**: M
- **Category**: functionality
- **Files**: hive/src/components/reputation/AchievementShowcase.tsx, hive/src/components/reputation/ReputationPage.tsx (line 241), hive/src/components/dashboard/modules/ReputationModule.tsx (line 87), hive/src/components/reputation/AchievementBadge.tsx, hive/src/types/reputation/constants.ts
- **Current state**: `AchievementShowcase` was rewritten into network-percentile circles fed entirely by hardcoded literals — `speedPercentile = 78`, `dailyImages = 65`, model stats `85/68/92`, footer "Compared against 12,847 active workers" (lines 124-157, 228). Its own comment admits "Mock percentile data - in production, these would come from the store." Yet this mock component is what the page's **Achievements tab** (`ReputationPage` line 241) and the dashboard module (line 87) render. The full achievement engine — 24 `ACHIEVEMENT_DEFINITIONS`, tier colors, progress rings, rarity chips, tooltips in `AchievementBadge` — only appears inside `ReputationPanel`'s achievements tab, which the main page never opens. So the headline "Achievements" surface shows fabricated numbers while the real badges are buried.
- **Opportunity**: Render the real `AchievementBadge` grid (from `useAchievements()`) in the Achievements tab, with category filter + unlocked/locked sort; either delete the mock showcase or wire its percentiles to real store data and rename it "Network Ranking" so it stops impersonating achievements.
- **User benefit**: Workers actually see which badges they've earned, what's next, and how close they are — the core motivation loop of a reputation system, instead of static fake stats.
- **Implementation sketch**: Replace `<AchievementShowcase />` at `ReputationPage` line 241 with the badge grid already proven in `ReputationPanel` (lines 225-263): category pills + `grid-cols-4` of `AchievementBadge` with `showProgress showRarity`, plus the `unlockedCount/totalPoints` summary. Add the missing empty state (Finding 4). Leave percentile circles as a separate, real-data "Network Ranking" card if wanted.

## 2. Achievement-unlock & tier-up moments are silent (no celebration, no "new" indicator)
- **Lens**: feature
- **Severity**: High
- **Effort**: M
- **Category**: user_benefit
- **Files**: hive/src/components/reputation/AchievementBadge.tsx, hive/src/components/reputation/ReputationTierBadge.tsx (line 170), hive/src/components/reputation/TierProgressCard.tsx, hive/src/types/reputation/types.ts (line 29), hive/src/stores/reputation-store.ts
- **Current state**: The data to celebrate exists and is mapped through the store but is never used: `Achievement.unlockedAt` (types line 29, mapped in store line 130) and tier transitions. The only animation is a passive `animate-pulse-glow` on the elite badge (`ReputationTierBadge` line 170). There is no toast, modal, confetti, or even a "NEW" ribbon when a badge flips to unlocked or a worker crosses into a new tier. `TierProgressCard` shows "X points to unlock" but the unlock itself is anticlimactic.
- **Opportunity**: Detect newly-unlocked achievements (compare `unlockedAt` against last-seen timestamp, or diff against persisted `achievements`) and the tier delta on `fetchReputation`, then fire a celebration modal/toast and badge a "NEW" indicator until acknowledged.
- **User benefit**: Turns invisible progress into a dopamine moment that drives retention and uptime — the entire point of gamified reputation. Also alerts workers their earning multiplier just went up.
- **Implementation sketch**: In the store, keep `lastSeenAchievements`/`lastSeenTier` in the persisted slice; on fetch, compute `newlyUnlocked = achievements.filter(a => a.unlocked && a.unlockedAt > lastSeen)`. Surface via a small `<TierUpToast>` / `<AchievementUnlockModal>` reusing `AchievementBadge size="lg"` + the existing `pulse-glow`. Add an unacknowledged dot to badges in the grid.

## 3. Rating distribution bars are hardcoded fake data
- **Lens**: feature
- **Severity**: Medium
- **Effort**: S
- **Category**: functionality
- **Files**: hive/src/components/reputation/ReputationPage.tsx (lines 274-300), hive/src/stores/reputation-store.ts, hive/src/types/reputation/types.ts
- **Current state**: The Feedback tab's 5→1 star breakdown is literally `rating === 5 ? 75 : rating === 4 ? 20 : ...` with the comment "Mock distribution - in real app would come from backend" (lines 274-285). Every worker sees the identical 75/20/4/1/0 split regardless of their actual ratings, directly contradicting the `{stats.totalRatings} total ratings` shown right above it.
- **Opportunity**: Add a `ratingDistribution: Record<1|2|3|4|5, number>` (counts or %) to `ReputationStats`/the raw mapping, populate from the backend, and bind the bars to it. Until backend lands, derive an honest distribution from `recentFeedback` ratings rather than fabricating one.
- **User benefit**: Workers trust the page — a reputation surface that shows invented numbers undermines confidence in every other stat on it.
- **Implementation sketch**: Extend `RawReputationStats`/`ReputationStats` with `ratingDistribution`; map in `mapRawStats`. In the tab, replace the literal `percentage` ternary with `dist[rating]`. Fallback selector: bucket `recentFeedback` by `rating` and compute percentages client-side.

## 4. Missing/inconsistent empty & loading states across achievement and module surfaces
- **Lens**: ui
- **Severity**: Medium
- **Effort**: S
- **Category**: ui
- **Files**: hive/src/components/reputation/ReputationPanel.tsx (lines 247-256), hive/src/components/reputation/ReputationModule.tsx (lines 49-69), hive/src/components/reputation/AchievementShowcase.tsx, hive/src/types/reputation/formatters.ts (lines 151-166)
- **Current state**: Empty-state coverage is patchy. `FeedbackList` has a clean empty message, but the achievement grid in `ReputationPanel` (line 247) renders nothing and no message when `filteredAchievements` is empty (e.g. a category with zero unlocks, or a brand-new worker with `achievements: []` from the deprecated store's default). `AchievementShowcase` has no loading skeleton — it pops fully-formed mock data instantly. The `ReputationModule`'s "Public Profile" column is a static paragraph + "Preview" link with no live data, while `getTierBadge` (formatters line 151) returns empty strings for every tier (dead helper). Loading is also inconsistent: `ReputationPage` shows `Spinner` only `isLoading && !stats`, but the per-tab content (`activeTab === 'feedback' && stats`) silently renders blank during refetch.
- **Opportunity**: Add a shared empty-state block (icon + "No achievements in this category yet" / "Earn your first badge by completing jobs") to the achievement grids; add lightweight skeletons to `AchievementShowcase`; either populate or remove the dead `getTierBadge` helper and the static profile column copy.
- **User benefit**: New workers (the exact audience a reputation page should onboard) get guidance instead of a blank grid, and the page feels polished and trustworthy during loads.
- **Implementation sketch**: Extract an `<EmptyState>` mirroring `FeedbackList`'s `feedback-list-empty`; guard `filteredAchievements.length === 0` in `ReputationPanel` line 246 and `PublicProfileCard`'s grid. Add a `<SkeletonCircle>` row to `AchievementShowcase`. Delete `getTierBadge` or fill with the existing tier SVGs.

## 5. Badge visual hierarchy: pinned/rare/locked states compete and "+N more" affordances are dead text
- **Lens**: ui
- **Severity**: Low
- **Effort**: S
- **Category**: ui
- **Files**: hive/src/components/reputation/AchievementBadge.tsx (lines 244-338), hive/src/components/reputation/PublicProfileCard.tsx (lines 254-271), hive/src/components/reputation/FeedbackCard.tsx (lines 97-101)
- **Current state**: `AchievementBadge` stacks a lot of simultaneous signals — fuchsia pin dot + ring/halo (line 244, 267), tier glow, rarity chip, hover tooltip, hover blur glow — and at `size="lg"` also a name label. Pinned + rare + gold can all fire at once with no defined precedence, muddying which is "the special one." Separately, several "see more" affordances are non-interactive text: `FeedbackList`'s `+{n} more` (FeedbackCard line 97-101) and `PublicProfileCard`'s `+{n}` overflow chip (line 266) look clickable but do nothing — no tab switch, no expand. `ReputationPage`'s feedback list is capped at `maxItems={20}` with no pagination/scroll affordance.
- **Opportunity**: Define a clear hierarchy (pin = primary highlight, rarity = secondary chip, tier = base color) and damp competing effects when combined; make the `+N more` strings real buttons that switch to the Feedback/Achievements tab or expand the list.
- **User benefit**: Cleaner scan of what matters on a badge, and "more" affordances that actually reveal more — less dead-end frustration.
- **Implementation sketch**: When `isPinned`, suppress the hover blur-glow and reduce rarity-chip weight; cap visible glow layers to one. Convert `+N more`/`+N` spans to `<button>` calling `setActiveTab('feedback'|'achievements')` (the tab state already exists in `ReputationPage`/`ReputationPanel`), with min 44px hit area to match the page's existing touch-target convention.
