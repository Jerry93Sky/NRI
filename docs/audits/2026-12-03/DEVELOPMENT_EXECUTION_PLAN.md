# Development execution plan — 2026-12-03

## Active objective

Move EVERDOOR through the integrated V0.1.1 closure, V0.2 tactical tabletop and V0.3 character studio cycle while preserving server authority, system independence and user data. The goal is a real GM + player session with characters, obstacle-aware maps, secure visibility, reconnect and restart persistence. The current V0.1.1 acceptance gates remain in force.

## Verified progress

| Stage | Result |
| --- | --- |
| P0 repository and architecture audit | Remote branch/PR state reconciled with local checkout; detailed audit artifacts created in this directory. |
| P1 Character Core | PR #2 merged into integration; contracts and bounded deterministic calculations are present. |
| P1 Character Persistence | PR #4 passed CI #226 and was fast-forwarded onto integration at `ba6ec45`; additive migration `0023_character_persistence`. |
| V0.2 PR 1 geometry/editor | Present with PostgreSQL and Chromium coverage; owner acceptance still in progress. |
| V0.2 PR 2 server movement | Present with direct-segment collision, transactional group behavior and browser coverage. |
| V0.1.1 texture lifecycle | Present as ancestor commit `0186064`, focused browser check passed locally, CI #188 passed on exact commit. |

## Active stage

V0.2 PR 3 — implement server-side line-of-sight and audience-specific projections from the existing geometry and visibility design. The existing model and plan are authoritative; do not send the secret world to a Player and hide it in Pixi.

## Sequence and stop conditions

1. Establish pure, deterministic angular LOS for point/segment geometry with documented tie-breakers. Validate range, map edges, duplicate endpoints, doors/windows/secrets and degenerate input.
2. Add per-viewer source resolution from currently assigned/authorized tokens and GM full-vision context.
3. Project tokens and objects only when both baseline role/scene/layer visibility and LOS allow them. Decide and document policy by entity category and object size.
4. Route REST snapshots and Socket.IO events through the same projector. Recompute or invalidate on movement, door/geometry changes, ownership, role/membership, active scene and reconnect.
5. Close media/metadata/initiative side channels for hidden entities. Add two-Player fixtures with different authorized sources and direct URL negatives.
6. Run targeted PostgreSQL races, browser flows and full CI. Measure candidate counts, projection latency, payload bytes and cache invalidation at planned geometry sizes. Do not claim production readiness from a synthetic microbenchmark.
7. Integrate, document, and update this file with the exact resulting SHA. Then continue P4 exploration and P5 lighting in the dependency order.

## Do not claim complete

- V0.1.1 remains `IN_PROGRESS` until manual and target operational gates are satisfied.
- V0.2 remains `IN_PROGRESS` until LOS, exploration, lighting, Player interactions, performance and owner acceptance are complete.
- V0.3 remains `IN_PROGRESS` until sheet editing/UI and tabletop linkage/realtime behaviors are complete.
- PR #1 remains an open draft and is not merged to `main`.
