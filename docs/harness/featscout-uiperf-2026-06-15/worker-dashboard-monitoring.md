# Worker Dashboard & Monitoring — Feature Scout + UI Perfectionist scan
> Total: 5 findings (feature: 3, ui: 2)
> Severity: High 2 · Medium 2 · Low 1
> Files read: ~13

## 1. Dynamic `grid-cols-${columns}` is purged by Tailwind v4 — advanced widget grid collapses to one column
- **Lens**: ui
- **Severity**: High
- **Effort**: S
- **Category**: maintenance
- **Files**: hive/src/components/dashboard/WidgetGrid.tsx (gridColsClass, line 117 + className line 121); confirmed via package.json (`tailwindcss@^4.1.17`, `@tailwindcss/vite`, no `tailwind.config.*`, no safelist/`@source` in src/index.css)
- **Current state**: `WidgetGrid` builds its column class at runtime: ``const gridColsClass = `grid-cols-${columns}`;``. `AdvancedWidgetGrid` passes `columns={7}` and `BeginnerWidgetGrid` passes `columns={3}`. Tailwind v4 (CSS-first, JIT) only emits utilities whose class strings appear *literally* in scanned source. A grep shows `grid-cols-7` / `grid-cols-6` / `grid-cols-5` exist nowhere as literals; `grid-cols-3` exists only by coincidence in unrelated leaderboard files. So `grid-cols-7` is never generated — the advanced dashboard's 7-column layout silently falls back to the grid's default single column, stacking all ~18 widgets vertically. Beginner mode (3 cols) only works by luck.
- **Opportunity**: Replace the interpolated class with an explicit, statically-analyzable map (e.g. `const COLS = {3:'grid-cols-3',4:'grid-cols-4',7:'grid-cols-7'} as const;`) or set the columns via inline style `style={{ gridTemplateColumns: \`repeat(${columns}, minmax(0,1fr))\` }}`. Inline style is the most robust since column count is data-driven.
- **User benefit**: The primary advanced dashboard renders as the intended multi-column grid instead of a broken vertical stack — this is the core monitoring surface for power users.
- **Implementation sketch**: WidgetGrid.tsx only. Swap `gridColsClass` for either a literal lookup map or `gridTemplateColumns` inline style; remove the `grid ${gridColsClass}` template. No store/type changes. Add a quick visual check at columns 3 and 7.

## 2. No unified Alert Center — three parallel alert systems with no single inbox/history
- **Lens**: feature
- **Severity**: High
- **Effort**: M
- **Category**: functionality
- **Files**: hive/src/stores/alert-store.ts (availability/buffer/thermal), hive/src/stores/smart-alert-store.ts (Datadog-style grouping), hive/src/stores/predictive-health-store.ts (via PredictiveHealthAlert.tsx); banners mounted ad-hoc in DashboardLayout.tsx (lines 110-117) + AlertGroup.tsx
- **Current state**: Alerts live in at least three disconnected stores: `alert-store` (thermal/buffer/availability fixed banners), `smart-alert-store` (correlated groups + correlation graph), and `predictive-health-store` (predictive network alerts). Each renders its own surface — a fixed top banner (`ThermalThrottleWarning`), inline cards (`PredictiveHealthAlert`), grouped lists (`AlertGroupsList`). There is no single place to see all active alerts, no persisted history (alerts are dismissed and gone), and no global unread badge. `alert-store` already exposes `getAllAlerts()` / `getCriticalAlerts()` but nothing consumes them together.
- **Opportunity**: Add an "Alert Center" drawer/panel reachable from a bell icon in the header (next to `BeginnerModeToggle` in DashboardLayout). Aggregate `useCombinedAlerts()` + smart-alert groups + predictive alerts into one chronological feed with severity filters and a "dismissed/history" tab. Surface a count badge so users notice alerts even when the relevant banner has auto-hidden or they're on another module.
- **User benefit**: Workers stop missing thermal/buffer/network warnings that fire while they're on the Market/Pools module; they get one auditable history of what went wrong overnight — critical for an unattended GPU-rental machine.
- **Implementation sketch**: New `AlertCenter.tsx` drawer + a header `AlertBell` button; a thin `useAllAlerts` selector that merges the three stores (reuse `getAllAlerts`, `useActiveGroups`, `selectActiveAlerts`). Persist a capped dismissed-history slice in `alert-store`. No backend change.

## 3. Widget grid is fully hardcoded — no per-user customization (hide / reorder / show)
- **Lens**: feature
- **Severity**: Medium
- **Effort**: M
- **Category**: user_benefit
- **Files**: hive/src/components/dashboard/WidgetGrid.tsx (`AdvancedWidgetGrid` hardcoded `advancedWidgets` array lines 194-280; `BeginnerWidgetGrid` lines 159-170)
- **Current state**: The widget layout is a static array literal inside the component. `WidgetInstance` already carries `visible`, `col`, `row`, `prominence`, and `WidgetGrid` already filters on `w.visible` — the infrastructure for customization exists but is unused (every widget is `visible: true`, positions fixed). A grep confirms there is no `setWidgetVisibility` / `reorderWidget` / `widgetLayout` store anywhere.
- **Opportunity**: Add a `widget-layout-store` (zustand + persist) holding the user's `WidgetInstance[]` (or visibility/order overrides keyed by widget id), seeded from the current defaults. Add an "Edit layout" affordance (toggle visibility checkboxes, optional drag-to-reorder) and feed the stored array into `WidgetGrid` instead of the literal. The 18-widget advanced grid is overwhelming; letting users hide widgets they don't use is high-value and cheap given existing props.
- **User benefit**: Power users tailor the dashboard to the metrics they care about (e.g. hide market widgets if they only sell spot capacity); reduces cognitive load and render cost via fewer lazy widgets.
- **Implementation sketch**: New `stores/widget-layout-store.ts` (persist). `AdvancedWidgetGrid` reads from store with a "reset to defaults" action. Visibility-only first (checkbox list in a popover); drag-reorder as a follow-up. Pairs naturally with fixing finding #1.

## 4. Repeated severity→Tailwind-class mapping duplicated across alert components (no shared token helper)
- **Lens**: ui
- **Severity**: Medium
- **Effort**: S
- **Category**: maintenance
- **Files**: hive/src/components/dashboard/AlertGroup.tsx (`getSeverityStyles` lines 132-163), hive/src/components/dashboard/ThermalThrottleWarning.tsx (inline `isCritical ? red : orange` ternaries throughout, e.g. lines 71-73, 178-183), hive/src/components/dashboard/PredictiveHealthAlert.tsx (`borderClass`/`SeverityBadge` lines 39, 140-143), plus `getAlertSeverityColor/BgColor` in lib/predictive-health
- **Current state**: Every alert surface re-derives its own severity color palette. `AlertGroup` has a `getSeverityStyles` switch; `ThermalThrottleWarning` hand-rolls red/orange ternaries in ~10 places; `PredictiveHealthAlert` has yet another red/yellow scheme; predictive-health lib has its own color getters. The same conceptual "critical = red, warning = amber/orange" mapping is implemented 4+ times with subtly different shades (red-500 vs red-600, amber vs orange vs yellow), so severity styling is visually inconsistent across the dashboard.
- **Opportunity**: Extract one `getAlertSeverityTokens(severity)` helper (or a small `<SeverityBadge>` + `severityStyles` map) into a shared module (e.g. `lib/alert-styles.ts` or `components/ui`), returning `{ bg, border, text, badge, icon }` using the comqute design tokens. Refactor the three components to consume it.
- **User benefit**: Consistent, predictable severity color language across all alerts; one place to tune accessibility/contrast; less drift when a new alert type is added.
- **Implementation sketch**: New shared `lib/alert-styles.ts` exporting a `Record<AlertSeverity, SeverityTokens>` + helper; replace `getSeverityStyles` in AlertGroup, the inline ternaries in ThermalThrottleWarning, and the badge/border logic in PredictiveHealthAlert. Pure refactor, no behavior change.

## 5. ActivityFeed / CommandLog have no export, and ActivityFeed caps at 10 with no "view all"
- **Lens**: feature
- **Severity**: Low
- **Effort**: S
- **Category**: feature
- **Files**: hive/src/components/dashboard/ActivityFeed.tsx (`activities.slice(0, 10)` line 62; store cap `maxItems: 50` in stores/activity-store.ts), hive/src/components/dashboard/CommandLogViewer.tsx (table + `selectedLog` detail, no export)
- **Current state**: `ActivityFeed` keeps 50 items in the store but only ever shows the first 10, with no "show more" / scroll-to-all / export. `CommandLogViewer` renders a rich filterable table (search, errors-only, limit, per-row detail with args/error) but offers only Clear/Refresh — no way to copy or export a log entry or the visible set, which is exactly what a user would want when filing a support ticket about a failing job.
- **Opportunity**: (a) Add an "Export" / "Copy" action to `CommandLogViewer` (copy selected log JSON to clipboard; export filtered logs as JSON/CSV via a Tauri save dialog or `navigator.clipboard`). (b) In `ActivityFeed`, either raise the 10-item slice to the store's 50 inside the existing scroll container, or add a "View all" link — the data is already in the store, only the slice truncates it.
- **User benefit**: Workers can capture diagnostics for support and review more than the last 10 events without losing them; turns the command log from view-only into an actionable troubleshooting tool.
- **Implementation sketch**: CommandLogViewer.tsx — add a "Copy JSON" button in the selected-log detail panel and an "Export" button in the header (serialize `logs`); ActivityFeed.tsx — bump slice or add an expand toggle (no store change needed since `maxItems` is already 50).
