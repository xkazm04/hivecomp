# Store Migration Plan - Sprint 3

## Executive Summary

The Hive frontend has **27 store files** with significant duplication and 3 "mega-stores" (worker-domain, earnings-domain, network-domain) that contain 5-7 slices each. This plan consolidates stores from 27 to ~15 focused stores while maintaining backward compatibility.

---

## Current State

### Store Categories

| Category | Stores | Lines | Issues |
|----------|--------|-------|--------|
| **Mega Stores** | 3 | ~4,500 | Monolithic, hard to test |
| **UI/Settings** | 4 | ~400 | Should be consolidated |
| **Alert Stores** | 2 | ~300 | Nearly identical patterns |
| **Domain Stores** | 18 | ~3,000 | Some overlap |

### Identified Problems

1. **3 Mega-stores** with 7-6-5 slices each (worker-domain, earnings-domain, network-domain)
2. **Duplicate functionality** across stores (earnings, marketplace, alerts)
3. **Unclear canonical sources** (e.g., earnings-store vs earnings-domain-store)
4. **Type duplication** (13 different *Stats types)
5. **Inconsistent persistence** patterns

---

## Migration Strategy

### Phase 1: Quick Wins (Low Risk)

#### 1.1 Consolidate UI Settings Stores
**Merge:** `density-store.ts` + `display-store.ts` + `settings-store.ts`
**Into:** `ui-settings-store.ts`
**Risk:** Low - independent stores, no complex interactions

#### 1.2 Create Generic Alert Framework
**Merge:** `availability-mismatch-store.ts` + `buffer-overflow-store.ts`
**Into:** `alert-store.ts` with generic alert handling
**Risk:** Low - nearly identical patterns

#### 1.3 Extract Types from Stores
**Move:** Settings types from `settings-store.ts` to `config.ts`
**Risk:** Very Low - just reorganization

### Phase 2: Type Consolidation (Medium Risk)

#### 2.1 Fix ReputationTier Conflict
- `pricing/types.ts`: `'standard' | 'trusted' | 'premium' | 'elite'`
- `reputation/types.ts`: `'newcomer' | 'trusted' | 'verified' | 'expert' | 'elite'`
**Action:** Align to single definition, add migration comments

#### 2.2 Consolidate Model Types
- Keep `models.ts` as canonical source
- Make `marketplace-models.ts` extend, not duplicate
- Clear hierarchy: `ModelListing` → `InstalledModel` → `MarketplaceModel`

### Phase 3: Store Deprecation (Medium Risk)

#### 3.1 Deprecate Duplicate Stores
Add deprecation warnings to stores that are duplicated in domain stores:
- `earnings-store.ts` → use `earnings-domain-store.ts`
- `pricing-store.ts` → use `earnings-domain-store.ts`
- `reputation-store.ts` → use `earnings-domain-store.ts`
- `pool-store.ts` → use `earnings-domain-store.ts`
- `marketplace-store.ts` → use `earnings-domain-store.ts`
- `opportunity-store.ts` → use `network-domain-store.ts`
- `connection-store.ts` → use `network-domain-store.ts`
- `network-health-store.ts` → use `network-domain-store.ts`

### Phase 4: Future Work (Not in Sprint 3)

#### 4.1 Decompose Mega-Stores
This is a larger effort requiring careful planning:
- Split `worker-domain-store.ts` into focused stores
- Split `earnings-domain-store.ts` into focused stores
- Split `network-domain-store.ts` into focused stores

---

## Implementation Order

### Sprint 3 Deliverables

1. **UI Settings Consolidation** - Create `ui-settings-store.ts`
2. **Generic Alert Store** - Create `alert-store.ts`
3. **Type Fixes** - Fix ReputationTier conflict
4. **Type Extraction** - Move settings types to `config.ts`
5. **Deprecation Warnings** - Add to duplicate stores

---

## Backward Compatibility

### Re-export Pattern
```typescript
// Old store file (deprecated)
/**
 * @deprecated Use useUISettingsStore from '@/stores/ui-settings-store' instead.
 * This store will be removed in v2.0.
 */
export { useUISettingsStore as useDensityStore } from './ui-settings-store';
```

### Migration Period
- Keep deprecated stores for 1 release cycle
- Add console warnings in development mode
- Update all imports before removal

---

## Success Metrics

| Metric | Before | After |
|--------|--------|-------|
| Store files | 27 | ~20 |
| Duplicate stores | 8+ | 0 |
| Type conflicts | 2 | 0 |
| Types in stores | 3 | 0 |

---

## Files to Create/Modify

### New Files
- `src/stores/ui-settings-store.ts` - Consolidated UI settings
- `src/stores/alert-store.ts` - Generic alert framework

### Modified Files
- `src/types/config.ts` - Add settings types
- `src/types/reputation/types.ts` - Align tier definition
- `src/types/pricing/types.ts` - Reference reputation tier
- `src/stores/density-store.ts` - Add deprecation
- `src/stores/display-store.ts` - Add deprecation
- `src/stores/settings-store.ts` - Add deprecation
- `src/stores/availability-mismatch-store.ts` - Add deprecation
- `src/stores/buffer-overflow-store.ts` - Add deprecation
- `src/stores/earnings-store.ts` - Add deprecation
- `src/stores/pricing-store.ts` - Add deprecation
- `src/stores/reputation-store.ts` - Add deprecation
