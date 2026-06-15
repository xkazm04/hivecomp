# Coordinator Services — Feature Scout + UI Perfectionist scan
> Total: 0 findings (feature: 0, ui: 0)
> Severity: High 0 · Medium 0 · Low 0
> Files read: ~6

## Note (zero findings — backend-only context)

The "Coordinator Services" context is 100% Python backend (FastAPI api/dispatcher/matcher). Per the harness rules this pipeline implements only frontend (React/TS) changes and proposes no Python/backend work, so the only admissible findings would be coordinator capabilities that expose a useful stat/control/status which **no** frontend UI surfaces. I skimmed `routes/health.py`, `routes/workers.py`, and `routes/jobs.py` to enumerate coordinator capabilities (worker register/profile, earnings, job history, worker queue, available jobs, accept-job, graceful drain `/me/drain`, marketplace enable/disable, queue/stats with per-model pending + estimated wait, public network stats, job create/cancel/complete/estimate), then grepped `hive/src` for each.

Every coordinator capability that is frontend-relevant already has a corresponding UI surface, so there is no clean feature gap:
- **Graceful drain** (`/me/drain`, `/me/drain/cancel`): fully surfaced — `StatusHeader.tsx` has a drain toggle button (`worker-drain-toggle-btn`), elapsed/ETA banner, and `worker-store.ts` implements `startDrain`/`cancelDrain`/`finalizeDrain` with Kubernetes-style semantics.
- **Queue stats / per-model pending / estimated wait** (`/queue/stats`): surfaced by `JobQueuePanel.tsx` + `job-queue-store.ts` (queue-depth indicator, `formatWaitTime`, per-model depth, rates).
- **Worker earnings / job history / worker queue**: surfaced via dashboard panels and `useWorkerJobs.ts` / worker-store selectors.
- **Marketplace visibility & pricing** (`/me/marketplace/*`, `price_per_image`): the worker-facing pricing/listing UI exists under `components/marketplace/` (`ModelPricingSettings.tsx`, `MarketplaceModelCard.tsx`, etc.).
- **Network stats, job create/cancel/complete, P2P signaling**: developer-side coordinator client `lib/p2p/coordinator-api.ts` plus dashboard/network stores cover these.

Architectural observation (NOT a finding, deliberately not actioned): the worker-side dashboard is driven by local Zustand stores / mock data rather than live calls to these coordinator endpoints (the only real coordinator HTTP/WS integration in the frontend is the developer-side P2P signaling client). Closing that gap is a backend/Tauri integration concern — wiring local toggles like drain and marketplace-enable to the live `/me/drain` and `/me/marketplace/*` endpoints — not a missing-UI problem, so it falls outside this frontend-feature-gap pipeline and is intentionally excluded rather than padded into a finding.
