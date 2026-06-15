# Leaderboards & Rankings — Feature Scout + UI Perfectionist scan
> Total: 5 findings (feature: 3, ui: 2)
> Severity: High 2 · Medium 2 · Low 1
> Files read: ~12

## 1. Category filter is selectable but never changes what the row shows
- **Lens**: feature
- **Severity**: High
- **Effort**: M
- **Category**: functionality
- **Files**: `hive/src/components/leaderboard/LeaderboardTable.tsx`, `hive/src/components/leaderboard/LeaderboardEntry.tsx`, `hive/src/types/leaderboard/constants.ts`
- **Current state**: The table renders four category pills — Contributions / Earnings / Jobs / Uptime — and `setCategory` re-fetches with the chosen category. But `LeaderboardEntry` *always* renders `entry.contributionDisplay` (e.g. "12,450 images") as the right-hand value plus an "X% uptime" sub-line, regardless of the active category. Selecting "Earnings" or "Jobs" re-orders rows but the displayed metric still reads as images. The entry type already carries `totalEarnings`, `jobsCompleted`, `uptimePercent`, and `constants.ts` even ships an unused `formatContributionValue(value, category)` helper that formats `$`/`%`/count per category.
- **Opportunity**: Pass `currentCategory` into `LeaderboardEntry` and render the value via `formatContributionValue` against the matching field (`totalEarnings` / `jobsCompleted` / `uptimePercent` / `contributionValue`). Update the sub-line and column header label to match the active category.
- **User benefit**: The category filter becomes meaningful — a user comparing top earners actually sees earnings, making the four-way filter a real ranking tool instead of a silent re-sort that looks broken.
- **Implementation sketch**: Add `category?: LeaderboardCategory` prop to `LeaderboardEntry`; compute `displayValue = formatContributionValue(getCategoryValue(entry, category), category)`; thread `currentCategory` from the table's store read into each `<LeaderboardEntry category={currentCategory} />`. Keep `contributionDisplay` as the fallback when category is `contributions`.

## 2. No way to find a specific contributor in a 1,000-row board
- **Lens**: feature
- **Severity**: High
- **Effort**: M
- **Category**: feature
- **Files**: `hive/src/components/leaderboard/LeaderboardTable.tsx`, `hive/src/stores/leaderboard-store.ts`
- **Current state**: The board reports `totalEntries: 1000` but the only navigation is prev/next pagination (50/page → 20 pages). There is no search box, no rank-jump input, and no filter by team/country/GPU. The single "Jump to your position" affordance appears only inside the not-visible-user highlight card. To find rival "GPULord" at rank 314, a user clicks Next seven times.
- **Opportunity**: Add a search/filter row to the table header — a debounced name search and/or a "Go to rank #" input that computes the page (`Math.ceil(rank / pageSize)`) and calls `setPage`. A team/country quick-filter would build naturally on the existing `teamName`/`countryCode` fields.
- **User benefit**: Competitive leaderboards are about tracking specific rivals and your own neighbors. Direct lookup turns a static wall of names into something a power-user can actually navigate, sharply increasing repeat engagement.
- **Implementation sketch**: Add a `searchQuery` state + `Go to rank` input in `LeaderboardTable` header (reuse the existing pill styling). For server search, add a `query` arg to `fetchLeaderboard`/`get_leaderboard`; for a frontend-only first cut, filter `entries` client-side within the current page and surface a "search across all pages" hint. Reuse the existing `setPage` math already present in the user-highlight card.

## 3. Badge progress & "next milestone" are buried behind hover tooltips
- **Lens**: feature
- **Severity**: Medium
- **Effort**: M
- **Category**: user_benefit
- **Files**: `hive/src/components/leaderboard/MilestoneBadgesDisplay.tsx`, `hive/src/components/leaderboard/LeaderboardPanel.tsx`, `hive/src/types/leaderboard/constants.ts`
- **Current state**: Locked-badge progress is only legible by hovering each card (the tooltip shows `12.45%` and `12,450 / 100,000`); on the card itself there's just a thin unlabeled gray `ProgressBar`. There is no "you're closest to unlocking X" call-out and no aggregate completion stat beyond the small `(2 / N)` count in the title. The rich 30-badge `MILESTONE_BADGE_DEFINITIONS` catalog in `constants.ts` is never surfaced to show the full achievement ladder.
- **Opportunity**: Add a "Next milestone" highlight banner (the locked badge with highest `progress`) showing name, current/required, and a labeled progress bar, plus an overall completion meter. Optionally render the full definition catalog as a discoverable "locked ladder."
- **User benefit**: Surfacing the nearest reachable goal is the core gamification loop — a visible "892 images to Centurion" nudge drives contribution far harder than a passive grid of mostly-locked icons.
- **Implementation sketch**: Derive `nextBadge = allBadges.filter(b => !b.unlocked && b.progress > 0).sort((a,b) => b.progress - a.progress)[0]`; render a banner above the grid using the existing `ProgressBar` with `showLabel` and tier color. Add an aggregate `Math.round(unlocked/total*100)%` meter in the header next to `(unlocked/total)`.

## 4. Contribution chart: positioning bug, dead color classes, and weak chart polish
- **Lens**: ui
- **Severity**: Medium
- **Effort**: M
- **Category**: ui
- **Files**: `hive/src/components/leaderboard/ContributionHistoryChart.tsx`
- **Current state**: Several issues compound: (a) the per-bar hover tooltip uses `absolute -translate-y-full` but no ancestor is `relative`, so it positions against the wrong container and can clip/overflow. (b) The metric pills build Tailwind classes via runtime string interpolation — `bg-${metric.color}-500/20`, `text-${...}-400` — which Tailwind's JIT purges since the class names aren't statically present; only the inline `style` fallback actually works, leaving dead/fragile code. (c) X-axis labels use `justify-between` on a filtered subset, so labels drift out of alignment with their bars. (d) Bars have no `title`/aria and no y-axis reference, and there is no period selector (the `days` prop is fixed at 30 with no 7/90/365 control even though `ContributionHistory` is documented for "last 30/90/365 days").
- **Opportunity**: Add `relative` to the bar wrapper; delete the purged interpolated classes and rely on a static color map or the inline style only; align x-axis labels to their bar positions; add a 7/30/90-day timeframe toggle wired to `fetchContributionHistory(days)`; add per-bar `title`/aria for accessibility.
- **User benefit**: The personal-history tab is the worker's main self-tracking surface — correct tooltips, reliable colors, and a timeframe selector make it trustworthy and useful rather than visually flaky.
- **Implementation sketch**: Wrap each bar column in `className="relative ..."`; replace the `cn('bg-${...}')` block with a static `METRIC_CLASSES` record keyed by metric id; map x-axis labels with explicit flex sizing matching bar count; add a period pill row mirroring the table's period filter that calls `fetchContributionHistory(selectedDays)`.

## 5. Mobile/responsive gaps across panel, table, and settings modal
- **Lens**: ui
- **Severity**: Low
- **Effort**: M
- **Category**: ui
- **Files**: `hive/src/components/leaderboard/LeaderboardPanel.tsx`, `hive/src/components/leaderboard/LeaderboardTable.tsx`, `hive/src/components/leaderboard/TeamLeaderboard.tsx`, `hive/src/components/leaderboard/LeaderboardSettings.tsx`
- **Current state**: The panel header packs trophy + rank badge + privacy indicator + Settings button in one `flex` row (wraps but cramps on narrow widths), and the tab bar (`flex gap-2`) has no horizontal scroll so four labelled tabs can overflow. Leaderboard rows fix `min-w-[100px]` value columns and pack rank + change + name + badges + value with no stacking, risking truncation on small screens. Team rows hide the top-contributors preview entirely below `md` (`hidden md:flex`) with no replacement. The settings modal (`fixed inset-0 … items-center`) has `max-w-md` but no `max-h`/overflow, so on short viewports the action buttons can fall off-screen with no scroll.
- **Opportunity**: Make the tab bar horizontally scrollable, allow the row layout to degrade gracefully (hide secondary metadata before truncating the name), give the settings modal `max-h-[90vh] overflow-y-auto`, and provide a compact fallback for team top-contributors on mobile.
- **User benefit**: This is a Tauri desktop app but window resizing and small/half-screen layouts are common; graceful degradation keeps the competitive surfaces usable instead of clipped at narrow widths.
- **Implementation sketch**: Add `overflow-x-auto` + `whitespace-nowrap` to the tab container; add `max-h-[90vh] overflow-y-auto` to the settings `Card`; on `LeaderboardEntry`, gate the country flag / sub-metadata behind responsive visibility before the name truncates; replace `hidden md:flex` top-contributors with a small count badge on mobile.
