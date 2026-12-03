# Architecture audit — 2026-12-03

## Existing structure

- **Backend:** strict TypeScript modular monolith. `apps/server/src/app.ts` composes Fastify and Socket.IO with PostgreSQL-backed modules for campaigns, memberships, scenes, tokens, assets, scene content, geometry, chat, initiative, characters and operations. Shared domain/service paths are used for sensitive actions such as movement and character persistence.
- **Contracts:** Zod schemas and public types live in `packages/contracts`; geometry and Character Studio have additive entry points. REST and realtime trust boundaries validate input in server modules.
- **Persistence:** At audit time, Drizzle/PostgreSQL had 24 additive migrations through `0023_character_persistence`. The current uncommitted LOS slice adds `0024_scene_visibility` and `0025_scene_vision_bounds`. The exact rules package pin and immutable admission snapshots are persisted. SQL-managed operation receipts remain a separate table policy.
- **Frontend:** React and PixiJS. Tabletop canvas creation is lazy-loaded; scene geometry has a separate editor and reusable client hook. Server-authorized projections are the source for multiplayer state.
- **Operations:** local development/acceptance, production Compose, migration and backup tools have dedicated scripts and documents. V0.1.1 readiness still lists Windows process recovery and target/manual gates.

## Required invariants retained

- Campaign membership and role must be checked server-side for each protected operation.
- Secret information stays behind API/event/media projection boundaries; visual masking alone is insufficient.
- Campaign mutations use transactions, optimistic revisions and idempotency receipts where defined by the module contract.
- Character rules remain system-neutral and evaluate only a pinned definition plus validated state.
- Geometry movement is checked on the server against current persisted geometry. Movement and visibility are independent flags.
- Development and production configuration remain explicitly separated; secrets are not committed.

## Audit findings and refactor candidates

This is a targeted static review, not proof that no defects exist.

1. `apps/web/src/ui/App.tsx` is 939 lines and `TableCanvas.tsx` is 612 lines. Both host multiple behaviors and deserve scoped extraction after the current feature contract is stable.
2. The largest server TypeScript modules include `assets/routes.ts` (398 lines), `tokens/routes.ts` (381), `scene-content/routes.ts` (358), `campaigns/routes.ts` (310), and `characters/persistence.ts` (415). The character persistence module contains transaction ordering, receipts, authorization context and domain operations together. Future extraction should follow measured cohesion and avoid duplicating authorization.
3. Character rules/catalog (`modules/characters/rules.ts`) and persistence/routes are separated, but saved campaign characters do not yet have a user-facing sheet editor or a token projection/realtime contract.
4. V0.2 geometry now has a partial server LOS audience projection for token/object snapshots, initiative, pointers, realtime invalidation and media. Geometry detail remains GM-only. Exact-head CI, a full browser matrix, explored-area fog, partial map delivery, lighting and Player door commands are still required.
5. Point-anchor movement is the documented V0.2 PR 2 contract. Token footprint collision, Player door commands and a per-token bypass are open; do not infer them from center-line collision tests.
6. Pixi textures are tracked and released on scene changes; a focused Chromium scenario covers reload after returning to an asset scene. This is a resource lifecycle check, not a memory/VRAM or large-scene benchmark.

## Verification basis

- Repository source at `ba6ec457e87ebaa3482eec9425703daf886838d2`.
- CI #225 on base `552783d` and CI #226 on Character Persistence head `ba6ec45` both passed their recorded jobs. PR #4 included fresh/upgrade migration, PostgreSQL transaction/race scenarios, security/recovery checks, and browser workflows.
- No fresh static analyzer, independent penetration test, Windows recovery run, or source-wide duplication detector was executed as part of this audit.
