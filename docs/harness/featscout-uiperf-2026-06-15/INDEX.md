# Feature Scout + UI Perfectionist Scan — hivecomp, 2026-06-15

> Dual-lens product+design audit (🔍 Feature Scout + 🎨 UI Perfectionist), 5 combined findings per context.
> 17 parallel subagent runs, batched in 3 waves of ≤6. Client-side scope only (`hive/src/`); Rust `src-tauri/` and Python `hive-coordinator/` excluded from findings (read as reference only).

---

## Totals

| | High | Medium | Low | **Total** |
|---|---:|---:|---:|---:|
| Across 17 contexts | 28 | 34 | 15 | **77** |
| Share | 36% | 44% | 19% | 100% |

Lens split: **49 feature / 28 UI**. Effort: **32 S · 43 M · 2 L** (overwhelmingly small/medium — mostly wiring & polish, not greenfield).

Verified two ways: 77 declared `> Total:` headers == 77 `**Severity**:` bullets. ✅

---

## Per-context breakdown

(Sorted by High desc, then total.)

| # | Context | High | Med | Low | Feat | UI | Total | Report |
|---|---|---:|---:|---:|---:|---:|---:|---|
| 1 | GPU Hardware & Benchmarking | 2 | 2 | 1 | 3 | 2 | 5 | `gpu-hardware-benchmarking.md` |
| 2 | Worker Onboarding | 2 | 2 | 1 | 3 | 2 | 5 | `worker-onboarding.md` |
| 3 | Worker Dashboard & Monitoring | 2 | 2 | 1 | 3 | 2 | 5 | `worker-dashboard-monitoring.md` |
| 4 | P2P Delivery & Encryption | 2 | 2 | 1 | 3 | 2 | 5 | `p2p-delivery-encryption.md` |
| 5 | Job Queue & Execution | 2 | 2 | 1 | 3 | 2 | 5 | `job-queue-execution.md` |
| 6 | Earnings & Billing | 2 | 2 | 1 | 3 | 2 | 5 | `earnings-billing.md` |
| 7 | Leaderboards & Rankings | 2 | 2 | 1 | 3 | 2 | 5 | `leaderboards-rankings.md` |
| 8 | Reputation & Achievements | 2 | 2 | 1 | 3 | 2 | 5 | `reputation-achievements.md` |
| 9 | Worker Pools | 2 | 2 | 1 | 3 | 2 | 5 | `worker-pools.md` |
| 10 | Developer Job Submission | 2 | 2 | 1 | 3 | 2 | 5 | `developer-job-submission.md` |
| 11 | Model Management & Testing | 2 | 2 | 1 | 3 | 2 | 5 | `model-management-testing.md` |
| 12 | Settings & Display Preferences | 2 | 2 | 1 | 3 | 2 | 5 | `settings-display-preferences.md` |
| 13 | Character DNA System | 2 | 2 | 0 | 3 | 1 | 4 | `character-dna-system.md` |
| 14 | Model Marketplace | 1 | 3 | 1 | 3 | 2 | 5 | `model-marketplace.md` |
| 15 | Shared Data Layer | 1 | 2 | 1 | 4 | 0 | 4 | `shared-data-layer.md` |
| 16 | Network Connectivity & Recovery | 0 | 3 | 1 | 3 | 1 | 4 | `network-connectivity-recovery.md` |
| 17 | Coordinator Services | 0 | 0 | 0 | 0 | 0 | 0 | `coordinator-services.md` (backend-only, no frontend gap) |
| | **TOTAL** | **28** | **34** | **15** | **49** | **28** | **77** | |

---

## All 28 High-severity findings

### Theme A — Built but never mounted/rendered (dead code with latent value)
1. **Model Marketplace #1** — Compare UI is wired to a store but `ComparisonBar`/`ComparisonTable` are never rendered. `MarketplacePage.tsx` [S]
2. **Reputation #1** — Real 24-achievement system + badge grid exists but the page renders hardcoded mock percentiles instead. `AchievementShowcase.tsx` [M]
3. **GPU Benchmarking #1** — Benchmark history persisted to localStorage (10 entries) but no component renders the trend. `BenchmarkPanel.tsx` [M]
4. **Job Queue #1** — `useWorkerJobs`/`useWorkerJobHistory` is a complete real-data hook with zero consumers; panel shows `createMockJobDetails` fabrication. `JobQueuePanel.tsx` [M]
5. **Settings #1** — Cache layer ships full metrics + management API (hit rate, clear/invalidate) with zero UI. `cache-service.ts` [M]
6. **Model Mgmt #2** — `getRecommendedModel`/`estimateEarnings` computed but never surfaced in the Models UI. `gpu-compatibility.ts` [M]
7. **P2P #2** — Entire P2P surface (`P2PConnectionStatus`, `useP2PConnection`, `GPUHiveClient`) built but never mounted. [M] *(needs a host — see escalations)*
8. **Character DNA #1** — Whole Character DNA UI built but no page/route/nav imports it. [M] *(needs a host — see escalations)*

### Theme B — Fabricated / stale data shown as real (trust)
9. **Reputation #1** (also A) — mock percentile data in the showcase.
10. **Developer #1** — `MODEL_DEFAULTS`/`supportsNegativePrompt` keyed on obsolete model ids (`sd-1.5`, `sdxl-*`); SD 3.5 silently gets wrong 512px/4-step defaults, default model id is invalid, negative-prompt field is permanently dead. `DeveloperPage.tsx` [S]
11. **P2P #1** — Encryption/handshake status (`getHandshakeState`: cipher, sharedSecretDerived) computed but never shown; core "encrypted" promise invisible. [M]

### Theme D — Silent failures: discarded input / dead toggles / swallowed errors
12. **GPU Benchmarking #2** — Constraint sliders (temp/VRAM/GPU%/bandwidth) update local state only; never persisted to backend → false sense of hardware safety. `ConstraintSettingsPanel.tsx` [S]
13. **Earnings #1** — Smart-grouping "List" toggle renders a disabled nag instead of the flat alert list; all alerts + action buttons vanish. `SmartOpportunityAlertsPanel.tsx` [S]
14. **Leaderboards #1** — Category filter (Earnings/Jobs/Uptime) re-sorts but rows always show contribution count; ready-made `formatContributionValue(value, category)` sits unused. [M]
15. **Worker Pools #1** — Approval-gated join returns a pending request that `handleJoin` ignores; button silently reverts, errors swallowed. `PoolDetail.tsx` [M]
16. **Worker Pools #2** — All admin member mutations swallow errors and ignore the app's `useToast`. [M]

### Theme E — Missing user controls / actions (feature gaps)
17. **Earnings #2** — No payout/withdrawal flow; pending balance tracked but a worker can never cash out. [L] *(needs backend — see escalations)*
18. **Leaderboards #2** — No contributor search / rank-jump on a 1,000-row board. [M]
19. **Developer #2** — No pre-submission cost estimate or credit balance; developer commits blind to price. [M]
20. **Settings #2** — No import/export/reset for preferences. [M]
21. **Reputation #2** — Achievement-unlock & tier-up moments are silent (no celebration, no "new" indicator). [M]

### Theme C — Missing loading / empty / error states
22. **Job Queue #2** — Panel never renders the store's `error`; can't distinguish loading/error/empty. [S]
23. **Model Mgmt #1** — Multi-GB download shows a bare % even though backend streams `speed_bps`/`downloaded_bytes`; no ETA/stall detection. [S]

### Theme F/H — Build correctness, customization & discoverability
24. **Worker Dashboard #1** — `grid-cols-${columns}` is purged by Tailwind v4 (no safelist); advanced 7-col grid silently collapses to one column. `WidgetGrid.tsx` [S]
25. **Worker Dashboard #2** — No unified Alert Center; three parallel alert stores with no single inbox/history. [M] *(larger — see escalations)*
26. **Settings #2** (also E) — preferences import/export.
27. **Onboarding #1** — Workers locked into the full wizard, no skip/exit; anyone blocked on GPU detection/slow downloads is trapped. `App.tsx` RequireWorkerOnboarding [M]
28. **Onboarding #2** — Earnings value-prop computed in GPU detection then thrown away before the Complete screen. [S]
29. **Shared Data Layer #1** — `generated.ts` claims "generated from Rust via specta" but no generator is wired; silently hand-maintained, drift-prone. [M]

*(Numbering above groups by theme, so a couple of items appear under two themes; the canonical list is 28 distinct High findings — see per-report files.)*

---

## Triage themes (all 77)

| Theme | Approx count | Why it's a wave, not isolated fixes |
|---|---:|---|
| **A. Built-but-never-mounted** (dead code w/ latent value) | ~10 | Shared mental model: "render existing logic into an existing surface." Highest ROI — features already coded, just unwired. |
| **B. Fabricated/stale data shown as real** | ~7 | Trust/correctness. Often a shared root (e.g. `ModelType` drift hits Developer + Job Queue together). |
| **C. Missing loading/empty/error states** | ~9 | Repeatable pattern; one reusable skeleton/empty/error treatment applies across panels. |
| **D. Silent failures** (discarded input, dead toggles, swallowed errors) | ~6 | Correctness; each is "wire the action/persistence/feedback that's already half-there." |
| **E. Missing user controls/actions** | ~9 | Feature gaps that reuse existing store actions/data. |
| **F. Tech-debt: dedup, deprecated stores, type-sync** | ~9 | Cross-cutting; one shared helper / one deprecation sweep covers many. |
| **G. Accessibility & responsive** | ~6 | a11y/mobile pass; modal-dialog semantics + responsive containers. |
| **H. Discoverability & customization** | ~6 | Search, filters, widget customization, badge progress. |

---

## Suggested fix-wave plan

Each wave ≈ 5-6 findings, one mental model. Ordered by ROI × low-risk. **Client-side `hive/src/` only**; all on a `vibeman/featscout-uiperf-fixes` branch off `master`; tsc must stay ≤ 112 (pre-existing baseline).

- **Wave 1 — Activate built-but-hidden features (in-place wiring).** Marketplace comparison · Reputation real achievements · GPU benchmark history · Settings cache panel · Model-mgmt GPU recommendation · Job-queue real history hook. *(All render existing logic into an existing page — no new routes.)*
- **Wave 2 — Stop showing fake/stale data.** Developer #1 + Job-Queue #3 (shared `ModelType` drift) · Reputation #3 fake rating bars · Worker-Pools #4 mock members · GPU #5 fabricated progress.
- **Wave 3 — Loading / empty / error states.** Job-Queue #2 · Earnings #3 · P2P #3 · Reputation #4 · Marketplace #4 · Character #3.
- **Wave 4 — Fix silent failures.** GPU #2 persist constraints · Earnings #1 list dead-end · Leaderboards #1 filter rows · Worker-Pools #1 join feedback · Worker-Pools #2 error surfacing.
- **Wave 5 — Missing user controls.** Network #2 reconnect · Job-Queue #4 retry/dismiss · Settings #2 import/export · Leaderboards #2 search · Developer #2 cost estimate.
- **Wave 6 — Tech-debt sweep.** Shared severity→color helper (Dashboard #4 + Job-Queue #5 + Leaderboards #4) · `usePools.ts` dead layer · deprecated stores (Settings #3) · Tailwind grid-cols purge (Dashboard #1) · shared-data-layer type-sync.
- **Wave 7 — a11y & responsive polish.** Modal dialog semantics (Character #4, Model-Mgmt #5) · Leaderboards #5 mobile · Onboarding #1/#2/#4/#5.

### Escalations — NOT auto-fixed (need a decision: routing/nav or backend)
- **P2P #2** & **Character DNA #1/#2** — whole UIs built but unmounted; mounting them needs a navigation/route decision (where do they live in the app shell?).
- **Earnings #2** (payout/withdrawal) — requires backend payout endpoints; out of client-only scope.
- **Worker Dashboard #2** (unified Alert Center) & **#3** (widget customization) — larger redesigns spanning 3 stores; warrant their own scoped goal.

---

## How this scan was run

- **Scanners:** `feature-scout` + `ui-perfectionist` (Vibeman registry agents `src/lib/prompts/registry/agents/`), run as a combined dual-lens per context.
- **Date:** 2026-06-15 · **Project:** hivecomp (`C:\Users\kazda\kiro\hivecomp`, Tauri + Vite/React/TS/Zustand/Tailwind).
- **Scope:** all 17 contexts, client-side `hive/src/` only (descoped `src-tauri/` Rust + `hive-coordinator/` Python).
- **Method:** 17 isolated `general-purpose` subagents, 3 waves of ≤6, each writing one structured report + replying with terse stats.
- **Target:** 5 combined findings per context (backend-only contexts returned fewer, honestly — Coordinator Services 0, Network/Shared-Data/Character 4).
- **Verification:** declared totals (77) == severity bullets (77).
- **Baseline (regression guard for fixes):** `tsc --noEmit` = 112 pre-existing errors; branch off `master` (which has uncommitted backend changes, untouched by client fixes).
