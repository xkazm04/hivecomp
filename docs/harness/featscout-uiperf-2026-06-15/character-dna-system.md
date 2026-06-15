# Character DNA System — Feature Scout + UI Perfectionist scan
> Total: 4 findings (feature: 3, ui: 1)
> Severity: High 2 · Medium 2 · Low 0
> Files read: ~5

## 1. Character DNA UI is built but never mounted anywhere (dead code)
- **Lens**: feature
- **Severity**: High
- **Effort**: M
- **Category**: feature
- **Files**: hive/src/components/characters/index.ts, CharacterList.tsx, CharacterCard.tsx, CreateCharacterModal.tsx
- **Current state**: Grep across all of `hive/src` shows the three components (`CharacterList`, `CharacterCard`, `CreateCharacterModal`) and the barrel `index.ts` are referenced ONLY from inside `components/characters/` itself. No page, route, tab, sidebar entry, or store imports them. The barrel exists but nothing imports the barrel either. Meanwhile the backend (`characters.py`) ships a full feature: create/list/get/update/delete, add/remove references, DNA fetch, feedback + iterative refinement. So a substantial backend capability has zero reachable entry point in the desktop app.
- **Opportunity**: Mount `CharacterList` + `CreateCharacterModal` behind a real route/nav entry (e.g. a "Characters" tab alongside the existing marketplace/pools/playground areas) so the Character DNA feature is actually usable, and wire `onSelectCharacter` to a detail view.
- **User benefit**: Developers can actually access consistent-identity generation (IP-Adapter-FaceID) instead of a feature that is shipped, compiled, and invisible.
- **Implementation sketch**: Add a `CharactersPage` that renders `<CharacterList>` with `onCreateCharacter` opening `<CreateCharacterModal>`; register it in the app router/nav next to the marketplace/pools entries; refresh the list in the modal's `onCreated` callback.

## 2. No character detail / references / DNA-quality view despite full backend support
- **Lens**: feature
- **Severity**: High
- **Effort**: L
- **Category**: functionality
- **Files**: hive/src/components/characters/CharacterList.tsx (onSelectCharacter), CreateCharacterModal.tsx (CharacterDetails type)
- **Current state**: `CharacterList` exposes `onSelectCharacter?(id)` and `CharacterCard` calls it on click, but no component consumes it — there is no detail screen. The backend exposes `GET /{id}` (full details + references + quality), `GET /{id}/dna`, `PATCH /{id}` (rename/edit description), `POST/DELETE /{id}/references` (manage reference images), and a complete feedback + refinement loop (`/feedback`, `/refinement` stats and trigger). None of this is reachable from the UI. The `CharacterDetails` interface already declared in `CreateCharacterModal.tsx` (with `references[]`, `quality_score`) is the only hint that a detail view was intended.
- **Opportunity**: Build a Character detail panel: thumbnail grid of references (mark primary, add/remove), editable name/description (wire `update_character`), DNA quality score, and a refinement panel surfacing approval rate / refinement count and a "Refine now" action.
- **User benefit**: Lets developers curate references, edit metadata, and improve a character over time — the actual value proposition of "Character DNA" — instead of a create-and-delete-only flow.
- **Implementation sketch**: Add `CharacterDetail.tsx` invoked from `onSelectCharacter`; call `get_character` for data, `update_character` for edits, `add_references`/`delete_reference` for the reference grid, and `get_refinement_stats`/`trigger_refinement` for the refinement section.

## 3. No extraction-progress feedback; "Processing" status never auto-refreshes
- **Lens**: feature
- **Severity**: Medium
- **Effort**: M
- **Category**: user_benefit
- **Files**: hive/src/components/characters/CharacterList.tsx, CharacterCard.tsx
- **Current state**: Creating a character kicks off async DNA extraction (backend returns `status: processing` with `estimated_completion_seconds`, publishing to NATS). `CharacterCard` renders `extracting`/`pending` as a static "Processing..." / "Pending" label. But `CharacterList` only loads once on mount (`useEffect([])`) — there is no polling, websocket, or manual refresh. A character stuck on "Processing..." never visibly transitions to "Ready"/"Failed" until the user navigates away and back. The `estimated_completion_seconds` value the backend returns is also discarded.
- **Opportunity**: Poll (or subscribe) while any visible character is in a non-terminal status, show a progress/ETA indicator on the card, and stop polling once all are `ready`/`failed`. Surface the failure reason on `failed` status.
- **User benefit**: Users see extraction actually complete and know when a character is ready to use, instead of a frozen "Processing..." with no resolution.
- **Implementation sketch**: In `CharacterList`, set an interval that re-fetches while `characters.some(c => ['pending','extracting'].includes(c.status))`; clear it when none remain. Optionally add a manual "Refresh" button. Pass `estimated_completion_seconds` through and render an ETA on the card.

## 4. Modal lacks reference-count validation, native confirm/alert, and a11y semantics
- **Lens**: ui
- **Severity**: Medium
- **Effort**: S
- **Category**: ui
- **Files**: hive/src/components/characters/CreateCharacterModal.tsx, CharacterCard.tsx
- **Current state**: The backend requires 3–12 reference images (`MIN_REFERENCE_IMAGES=3`, `MAX_REFERENCE_IMAGES=12`), and the helper text says "Select 1-5 images", but the modal only validates `>= 1` — so a user can submit 1–2 images (guaranteed backend 422) or be silently under the stated guidance, with the mismatch (1-5 text vs 3-12 backend) confusing either way. Deletion uses the native blocking `confirm()` (`CharacterCard.tsx:27`) and the file picker swallows errors to `console.error` only. The modal is also a hand-rolled overlay with no `role="dialog"`/`aria-modal`, no focus trap, and no Escape-to-close — inconsistent with having a shared `ui/` design system (Card/Button/Spinner/EmptyState) but no shared Modal primitive.
- **Opportunity**: Validate the reference count against the real 3–12 range with inline messaging, fix the helper text to match, replace native `confirm()` with an in-app confirm dialog, and give the modal proper dialog semantics (focus trap, Escape, aria attributes) — ideally extracted into a reusable `ui/Modal`.
- **User benefit**: Fewer failed submissions, consistent and accessible dialogs, and correct guidance up front.
- **Implementation sketch**: Add `selectedFiles.length < 3 || > 12` validation with a clear message; update the helper string to "3–12 images"; introduce/reuse a `ui/Modal` with focus management and keyboard handling; swap `confirm()` for a confirm dialog component.
