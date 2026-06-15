# Shared Data Layer — Feature Scout + UI Perfectionist scan
> Total: 4 findings (feature: 4, ui: 0)
> Severity: High 1 · Medium 2 · Low 1
> Files read: ~9

Scope note: the actual backend for these Tauri commands is the **Rust** `src-tauri` crate (the "Python coordinator" is a separate remote service reached over the network, not via `invoke`). All findings below are frontend-only changes plus build tooling owned by the frontend package; no Python or Rust source changes are proposed.

## 1. `generated.ts` claims to be auto-generated but no generator is wired — it is silently hand-maintained
- **Lens**: feature
- **Severity**: High
- **Effort**: M
- **Category**: Type-sync automation / build integrity
- **Files**: `hive/src/types/generated.ts` (header lines 1-2), `hive/package.json` (scripts)
- **Current state**: The file header says *"Generated from Rust types using specta Type derive."* The Rust crate does depend on `specta` and `tauri-specta` (with the `typescript` feature) and the relevant Rust types carry `#[derive(...Type)]`. **But there is no `tauri_specta`/`specta` TypeScript export call anywhere in `src-tauri/src`** — the only `specta_typescript` references are compiled `.rlib` artifacts under `target/`. There is no `bin`/xtask, no `export_to(...)`, and `package.json` has **no codegen script** (no `gen:types`, nothing in `dev`/`build`). So the "generated" file is in practice edited by hand, and the comment lies about its provenance. The `ErrorCode` union *currently* matches the Rust enum (all 51 variants verified 1:1, codes 1001-9999), which proves it was once generated — but nothing keeps it in sync. The next Rust enum change will diverge with zero signal.
- **Opportunity**: Either (a) actually wire the generator so the file is regenerated and CI-checked, or (b) if regeneration is intentionally deferred, stop the header from claiming auto-generation and add a guard. Minimal frontend-side win: add an `npm run check:types-sync` script that fails if `generated.ts` was edited without the generator, and correct the header comment to "Generated once from Rust; regenerate via <cmd> — do not hand-edit." A CI/`check` step diffing a fresh export against the committed file closes the drift hole.
- **User benefit**: Prevents the entire class of bug where a backend `ErrorCode`/response-shape change ships but the frontend silently keeps stale types — which surfaces to users as mishandled errors (wrong recovery suggestions, `UNKNOWN` fallthrough) rather than a compile failure the team catches first.
- **Implementation sketch**: Add a small Rust `bin`/test that calls the existing `tauri-specta` builder's `.export_to("../src/types/generated.ts")` (the deps are already present), expose it as `npm run gen:types`, and add `gen:types --check` (or a `git diff --exit-code` after running it) to the `check` script already in `package.json`. Fix the header comment to name the real command.

## 2. Domain command types are hand-duplicated in `tauri.ts`, decoupled from their Rust `Type`-deriving structs
- **Lens**: feature
- **Severity**: Medium
- **Effort**: M
- **Category**: Type drift / single source of truth
- **Files**: `hive/src/lib/tauri.ts` (lines ~551-620: `ModelFileInfo`, `ChecksumVerificationResult`, `PartialDownloadInfo`, `RawGpuStats`, `EngineStatus`, `BackendInfo`, `EngineDownloadInfo`)
- **Current state**: These interfaces are typed by hand in `tauri.ts` (the invoke-bridge module) and are the canonical FE shapes for real command responses, yet the matching Rust structs (e.g. `GpuStats` in `src-tauri/src/models/gpu.rs`, which derives `Type` and uses snake_case fields `temperature/utilization_gpu/power_draw_watts/clock_core_mhz/...`) are an exact field-for-field duplicate today. The duplication is invisible — they live in two repos/languages with no link. The header of `generated.ts` even acknowledges "domain-specific types remain in their respective files" but those files (`tauri.ts`, `worker/types.ts`, `gpu.ts`) are 100% hand-written despite the Rust side being `Type`-derive-ready.
- **Opportunity**: These structs already derive `specta::Type`, so they are *free* to include in the same export as finding #1. Generating them removes the duplicate hand-typed block from `tauri.ts` (which also mixes mock factories with type defs) and guarantees snake_case field parity.
- **User benefit**: A renamed/added field on a Rust response (e.g. a new `pcie_throughput` GPU stat, or `EngineStatus.backend` becoming an enum) propagates to the UI as a type error instead of `undefined` rendering as blank/NaN in stats widgets and engine-status panels.
- **Implementation sketch**: When wiring the specta export (finding #1), include the command return structs; then replace the hand-typed interface block in `tauri.ts` with imports from `generated.ts`, leaving only the mock factories. No runtime change — mocks already conform to these shapes.

## 3. The `invoke<T>` bridge is fully unconstrained — command names and arg shapes are unchecked strings
- **Lens**: feature
- **Severity**: Medium
- **Effort**: M
- **Category**: Type-safe API surface
- **Files**: `hive/src/lib/tauri.ts` (`export async function invoke<T>(cmd: string, args?: Record<string, unknown>)`, line ~765; ~30 call sites across `hive/src/components/**`)
- **Current state**: `invoke<T>(cmd, args)` takes an arbitrary `string` command and `Record<string, unknown>` args, and the caller hand-asserts the return `T`. There is nothing tying `cmd` to its real argument shape or return type. A typo in a command name, a wrong arg key (`modelId` vs `model_id` — note the mock handler reads `args?.modelId` camelCase while Rust commands usually expect snake_case), or a wrong `<T>` all compile cleanly and fail only at runtime. `tauri-specta` can emit a fully-typed `commands` object that eliminates the stringly-typed surface entirely.
- **Opportunity**: Generate the typed command bindings (`commands.fetchGpuStats(): Promise<GpuStats>`, etc.) alongside the types, and route call sites through them so `cmd`, args, and return type are checked as one unit. Keep the tracing/mock wrapper by layering it under the generated bindings rather than over a raw string.
- **User benefit**: Eliminates a real, hard-to-debug failure mode (silent arg-name/casing mismatches between the camelCase mock path and snake_case real backend) that produces "works in mock, breaks in desktop" bugs — exactly the kind that escapes to users.
- **Implementation sketch**: Have the specta builder also emit `commands` bindings; add a thin `tracedInvoke` that wraps each generated binding with the existing request-ID/IndexedDB logging. Migrate call sites incrementally (the explicit `invoke<T>` sites enumerated by grep are a finite, bounded list).

## 4. `config.ts` `UserConfig` defines no version field and no validation against persisted/backend shape
- **Lens**: feature
- **Severity**: Low
- **Effort**: S
- **Category**: Config schema robustness
- **Files**: `hive/src/types/config.ts` (`UserConfig`, `defaultUserConfig`)
- **Current state**: `UserConfig` is a flat hand-maintained interface persisted via the backend `get_config`/save path, but it carries no `schemaVersion`/`configVersion` field and there is no runtime validator/migrator. When a field is added or a nested shape (`schedule`, `constraints`, `notificationPreferences`) changes, an older persisted blob deserializes with missing keys silently `undefined`, and there is no signal or migration. Unlike the response types, config is read/written at the app boundary where a stale on-disk blob is the *expected* case, so it most deserves a version + a parse step.
- **Opportunity**: Add a `configVersion: number` to `UserConfig`/`defaultUserConfig` and a tiny `parseUserConfig(raw): UserConfig` that merges over `defaultUserConfig` and bumps/migrates by version. Purely frontend.
- **User benefit**: Users upgrading the app keep working settings instead of hitting `undefined`-driven crashes or silently reset preferences (e.g. an empty `schedule.enabledDays` reading as "never run").
- **Implementation sketch**: Add `configVersion` to the interface + default; write `parseUserConfig` that spreads `{ ...defaultUserConfig, ...raw, schedule: {...default.schedule, ...raw.schedule}, ... }` and runs ordered migration fns keyed by version; call it wherever `get_config` results are consumed.
