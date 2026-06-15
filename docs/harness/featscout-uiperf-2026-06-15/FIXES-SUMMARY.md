# Feature Scout + UI Perfectionist — Fix Summary (all 7 waves)

> 32 findings closed across 31 atomic commits, on branch `vibeman/featscout-uiperf-fixes` (off `master`).
> Baseline preserved: tsc 112 → **105** (net −7, no regression). `vite build` ✓. vitest 368 pass / 5 fail (all 5 pre-existing in untracked `lib/p2p/` WIP — not touched).
>
> ⚠️ Context: the hivecomp tree had a large pre-existing uncommitted WIP (50 modified + 12 untracked `hive/src` files) overlapping these areas. Per the user's explicit choice ("commit per-file as-is"), commits to shared files bundle that WIP with the fix. Files only-WIP (onboarding, p2p, ui/form, ModelTable, GpuInfoCard) were left untouched.

## Commits

| Wave | Theme | Finding | Commit | Files |
|---|---|---|---|---|
| 1 | Activate hidden features | Marketplace #1 — mount comparison | `673aff7` | MarketplacePage |
| 1 | | Reputation #1 — real achievements (was mock) | `20bc27a` | AchievementShowcase |
| 1 | | GPU #1 — benchmark history view | `dc5b166` | BenchmarkPanel |
| 1 | | Settings #1 — Cache & Storage section | `6545b34` | CacheSection, SettingsPage, SettingsSidebar |
| 1 | | Model-Mgmt #2 — GPU recommendation + earnings | `3fec5a2` | ModelsSection, ModelRow |
| 1 | | Job-Queue #1 — real telemetry (was Math.random) | `dfd8c1a` | JobQueuePanel, ExpandableJobCard, job-details-store |
| 2 | Stop fake/stale data | Developer #1 — re-key model defaults | `b4bfb24` | DeveloperPage, job-submission-store |
| 2 | | Job-Queue #3 — re-key timeout map | `0ed4d92` | JobTimeoutTracker |
| 2 | | Reputation #3 — real rating distribution | `bde9e25` | ReputationPage |
| 2 | | Pools #4 — drop fake success-rate + members states | `6fad11b` | PoolCard, PoolDetail |
| 2 | | GPU #5 — honest indeterminate progress | `c244786` | BenchmarkPanel, benchmark-store |
| 3 | Loading/empty/error states | Job-Queue #2 — loading/error/empty | `6505c99` | JobQueuePanel |
| 3 | | Earnings #3 — PricingPanel states | `00c0012` | PricingPanel |
| 3 | | Reputation #4 — achievement-surface states | `53198c8` | ReputationModule, ReputationPanel |
| 3 | | Marketplace #4 — playground no-workers state | `eac80e6` | ModelPlayground |
| 4 | Fix silent failures | GPU #2 — persist constraint limits | `035e122` | ConstraintSettingsPanel, constraint-store |
| 4 | | Earnings #1 — render alerts in List mode | `d134a0e` | SmartOpportunityAlertsPanel |
| 4 | | Leaderboards #1 — row follows category | `6ad1e10` | LeaderboardEntry, LeaderboardTable |
| 4 | | Pools #1+#2 — join + mutation feedback | `a099873` | PoolDetail |
| 5 | Missing user controls | Network #2 — manual Reconnect | `9a9fe35` | BottomBar |
| 5 | | Job-Queue #4 — Retry + Dismiss | `0eacc1a` | job-queue-store, ExpandableJobCard, JobQueuePanel |
| 5 | | Settings #2 — preferences export/import/reset | `72421b3` | PreferencesBackupSection, DisplaySection |
| 5 | | Leaderboards #2 — contributor search | `c6359e1` | LeaderboardTable |
| 5 | | Developer #2 — pre-submission cost estimate | `cc1dbc3` | DeveloperPage, job-submission-store |
| 6 | Tech-debt + Tailwind-purge bugs | Dashboard #1 — WidgetGrid grid-cols purge | `139e9c3` | WidgetGrid |
| 6 | | Dashboard #4 — unified severity-color helper | `2267c41` | alert-severity-styles + 5 alert components |
| 6 | | Job-Queue #5 — single priority-color map | `ec7c57d` | job-queue types/store, JobQueuePanel |
| 6 | | Leaderboards #4 — contribution chart fixes | `6891ebd` | ContributionHistoryChart |
| 7 | a11y & responsive | Model-Mgmt #5 — ManualDownloadModal a11y | `156dc71` | ManualDownloadModal |
| 7 | | Leaderboards #5 — responsive gaps | `9c8fecf` | LeaderboardPanel, LeaderboardSettings, TeamLeaderboard |
| 7 | | Character #4 — image validation + a11y + confirm | `84c1e14` | CreateCharacterModal, CharacterCard |

## Headline pattern

The dominant value wasn't building new features — it was **wiring up features already coded but never reachable**: model comparison, the real 24-achievement system, benchmark history, the cache-metrics layer, the GPU-recommendation engine, real job telemetry, and List-mode opportunity alerts were all fully implemented and sitting dead. Wave 1 + the data-trust + silent-failure waves turned that latent code into reachable UX. Several "fixes" also *removed* fabrication (Math.random job telemetry, 99% pool success, hardcoded reputation percentiles, fake rating bars, fabricated benchmark progress) in favor of real data or honest empty states.

Two latent **Tailwind v4 JIT purge** bugs were also fixed (WidgetGrid advanced grid collapsing to one column; contribution-chart colors purged) — both from runtime-interpolated class names with no safelist.

## Verification

- `npx tsc --noEmit`: **105 errors** (pre-existing baseline 112; net −7 from typed `Record<ModelType,…>` maps and dead-import cleanup). No new errors in any touched file.
- `npx vite build`: **✓ built** (production bundle, all changes integrated).
- `npx vitest run`: **368 passed, 5 failed** — all 5 in `src/lib/p2p/__tests__/` (untracked WIP, not modified here). Zero regressions attributable to these fixes.
