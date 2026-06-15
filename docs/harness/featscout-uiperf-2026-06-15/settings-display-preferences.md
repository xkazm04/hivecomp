# Settings & Display Preferences — Feature Scout + UI Perfectionist scan
> Total: 5 findings (feature: 3, ui: 2)
> Severity: High 2 · Medium 2 · Low 1
> Files read: ~12

## 1. Cache layer has full metrics infrastructure but zero UI surface
- **Lens**: feature
- **Severity**: High
- **Effort**: M
- **Category**: feature
- **Files**: `hive/src/stores/cache-store.ts`, `hive/src/types/cache.ts`, `hive/src/lib/cache/cache-service.ts`, `hive/src/components/settings/SettingsPage.tsx`, `hive/src/components/settings/SettingsSidebar.tsx`
- **Current state**: The cache store exposes rich, reactive data — `overallHitRate`, `totalEntries`, `totalHits/Misses`, per-namespace `CacheMetrics` (incl. `memoryEstimateBytes`, `avgEntryAgeMs`, `evictions`), `recentEvents` (last 100), plus `clear()`, `cleanup()`, `invalidateAll()`, `resetMetrics()`, `setEnabled()`, `setDebugLogging()` actions and ready-made hooks (`useCacheMetrics`, `useCacheOperations`) and selectors (`selectHitRate`, `selectApiCallReduction`). A grep confirms **no component consumes any of this** — only `github-cache.ts` / `task-output-cache.ts` use the store programmatically. There is no "Cache" / "Storage" section in the Settings sidebar (`NAV_ITEMS` has models/testing/general/display/network/about only).
- **Opportunity**: Add a "Cache & Storage" settings section: show overall hit rate (a real KPI for a P2P app that hits GitHub/task APIs), per-namespace entry counts + memory estimate, an enable/disable toggle (`setEnabled`), a "Clear cache" button (`clear()`), and "Run cleanup" (`cleanup()`). Optionally a debug-logging toggle behind an advanced disclosure. All the data and actions already exist — this is wiring a panel, not building a system.
- **User benefit**: Users (and support) get visibility into why the app feels fast/slow, can reclaim storage, and can force-refresh stale GitHub/task data without restarting. Turns invisible plumbing into a trust-building, controllable feature.
- **Implementation sketch**: New `CacheSection.tsx` using `useCacheMetrics()` + `useCacheOperations()`; add `{ key: 'cache', label: 'Cache', icon: <…> }` to `NAV_ITEMS` and a `currentSection === 'cache'` branch in `SettingsPage`; format bytes via a helper; gate the namespace breakdown behind an empty state when `totalEntries === 0`.

## 2. No import/export/reset for preferences
- **Lens**: feature
- **Severity**: High
- **Effort**: M
- **Category**: user_benefit
- **Files**: `hive/src/stores/ui-settings-store.ts`, `hive/src/components/settings/SettingsPage.tsx`, `hive/src/components/settings/DisplaySection.tsx`
- **Current state**: All preferences (density, panel connections, beginner mode, active module, notify prefs, electricity rate) persist to `gpu-hive-ui-settings` in localStorage via `partialize`, but there is no way to reset to defaults, export, or import them. A user who tweaks density/electricity rate and wants to start over must manually clear localStorage. Defaults (`comfortable`, `DEFAULT_ELECTRICITY_RATE_CENTS`, etc.) are defined inline in the store but never exposed as a reset path.
- **Opportunity**: Add a "Reset to defaults" action (per-section and/or global) plus optional Export/Import JSON. Since the app is a Tauri desktop app, export-to-file and import-from-file are natural. Minimum viable: a "Reset display settings" button in `DisplaySection` and a global reset in General/About.
- **User benefit**: Quick recovery from misconfiguration; portability of a tuned setup across machines (relevant for power users running multiple GPU nodes); easier support ("reset and try again").
- **Implementation sketch**: Add `resetToDefaults()` (and `exportSettings()/importSettings(json)`) actions to `useUISettingsStore` that `set(...)` the documented initial state and re-apply density class; surface buttons with a confirm step. Reuse Tauri fs/dialog for file I/O if going beyond reset.

## 3. Deprecated settings/density/display stores still wired into live UI
- **Lens**: ui
- **Severity**: Medium
- **Effort**: M
- **Category**: maintenance
- **Files**: `hive/src/stores/settings-store.ts`, `hive/src/stores/density-store.ts`, `hive/src/components/settings/SettingsPage.tsx`, `hive/src/components/settings/SettingsSidebar.tsx`
- **Current state**: `settings-store.ts` and `density-store.ts` are both marked `@deprecated` ("use `useUISettingsStore`"), yet `SettingsPage.tsx` and `SettingsSidebar.tsx` still import `useSettingsStore` directly, and `DisplaySection.tsx` reads `useDensityStore` + `useDisplayStore` (also deprecated). Two stores now own the same data (`settings-store` writes to `settings-storage`, `ui-settings-store` to `gpu-hive-ui-settings`), and `density-store` persists `comqute-density-preference` while its own comments say density is "managed by ui-settings-store". This is a live dual-source-of-truth: electricity rate / notify prefs set in the panel land in the deprecated store, not the consolidated one — a correctness risk, not just cleanliness.
- **Opportunity**: Migrate the Settings components to the consolidated `useSettingsPanelState` / `useDensitySettings` / `useDisplaySettings` hooks that already exist in `ui-settings-store.ts`, then delete the three deprecated stores and their orphaned localStorage keys (with a one-time migration read).
- **User benefit**: Eliminates split-brain persistence (settings appearing to "not stick" or differing between panels), reduces bundle/localStorage footprint, and unblocks findings #1/#2 which assume one store.
- **Implementation sketch**: Swap imports in the 3 settings components to the `ui-settings-store` selector hooks (the migration recipe is literally in each deprecated file's header doc); add a tiny rehydrate-from-old-key shim; remove deprecated files after grep confirms no other consumers.

## 4. No settings search / discoverability, and three of six sections are empty "Coming soon"
- **Lens**: feature
- **Severity**: Medium
- **Effort**: M
- **Category**: functionality
- **Files**: `hive/src/components/settings/SettingsPage.tsx`, `hive/src/components/settings/SettingsSidebar.tsx`
- **Current state**: Half the sidebar (Network entirely, plus most of General) is "Coming in v1.2/v1.3" placeholder marketing with a notify toggle — only ~3 real controls exist across the whole panel (electricity rate, density, panel connections). There is no search box, so a user looking for "density" or "electricity" has to guess which of six sections holds it. As the real settings grow (cache from #1, reset from #2), discoverability gets worse.
- **Opportunity**: Add a settings search/filter input at the top of the sidebar that filters nav items (and ideally jumps to matching controls) by a small static index of setting labels/keywords. Pairs well with collapsing or de-emphasizing the empty "Coming soon" sections so real settings aren't buried among placeholders.
- **User benefit**: Users find a setting in one keystroke instead of clicking through marketing placeholders; scales gracefully as settings are added.
- **Implementation sketch**: Add a controlled `<input>` above `NAV_ITEMS`; filter the list by label/keyword match; show a "no matches" empty state. Keep arrow-key roving on the filtered subset. A keyword map per section enables matching control names not shown in the nav label.

## 5. Density/panel-connection live preview is static — doesn't reflect the actual toggle
- **Lens**: ui
- **Severity**: Low
- **Effort**: S
- **Category**: ui
- **Files**: `hive/src/components/settings/DisplaySection.tsx`
- **Current state**: The "Preview" and "Typography Scale" blocks use `text-fluid-*` / `density-*` classes that respond to the document-root density class, so they do update with density — good. But the Panel Connections toggle has **no preview at all**: the user flips a switch described as "dashed lines showing how panels relate" with zero visual confirmation of what that looks like, and the change only manifests elsewhere on the dashboard (in `PanelConnectionLines.tsx`). The density preview also sits between the density radios and the panel-connections toggle rather than being a shared, clearly-labeled "Live Preview" that covers both controls.
- **Opportunity**: Add a small inline illustration/preview for the panel-connections toggle (two mini panels with the dashed connector that appears only when enabled), mirroring the density preview pattern so every display control has immediate visual feedback. Optionally consolidate the two previews under one "Preview" heading.
- **User benefit**: Users understand what an abstract toggle does before committing, reducing the "flip it, go hunt the dashboard, flip it back" loop; consistent feedback across all display controls.
- **Implementation sketch**: Reuse the existing inline SVG connector already drawn in the toggle's icon; render two `comqute-surface` mini-cards with the dashed `path` shown conditionally on `showPanelConnections`. Pure JSX/CSS, no store changes.
