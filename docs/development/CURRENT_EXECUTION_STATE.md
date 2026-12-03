# Current execution state

Updated: 2026-12-03

## Objective

Continue the integrated EVERDOOR development cycle. Current technical slice: V0.2 PR 3 server-authoritative LOS projection, following the existing geometry/visibility architecture. Preserve V0.1.1 owner and operational gates; do not claim a release accepted.

## Git

- Branch: `codex/v0-1-foundation-vtt`.
- LOS kernel source commit: `c00192bb2c9cbbb39bc74cdecc57d5d789dbce92`.
- Dependency remediation source commit: `4d868696a3a63866dfee32f98cffcc754ee5aaa8`.
- Last full verification PR head: `30aeb2d271a42e856426c0133a67e7bfe0d82b8e` (CI #231 passed). This status update is documentation-only and follows that verified code state.
- `main`: `de31738af620359f59cd49baf2e3064c634bd9ee`.
- PR #1: open, draft, unmerged.
- PR #2 and #3: merged to integration.
- PR #4: merged to integration as `ba6ec45`; PR proposal CI #226 passed.
- Latest CI evidence: #231 passed on PR head `30aeb2d`; #230 also passed on `7594076`. Earlier #229 on `78807c6` failed at dependency audit and was superseded after remediation.

## Completed in the current cycle

- Audited actual remote refs and corrected the local checkout from stale `0186064` to the canonical branch at `552783d`.
- Verified Character Core and platform-hardening PRs #2/#3 were already integrated.
- Reviewed Character Persistence PR #4 migration, module, route boundary and report; CI #226 passed; integrated it on the development branch without touching `main`.
- V0.2 geometry/editor and transactional movement are implemented on the integration base. Their limitations and reports are linked in `docs/audits/2026-12-03/`.
- Texture release/reload code and focused browser test are part of the current ancestor history.
- Added a server-side deterministic LOS geometry kernel with radius and scene-bound clipping, angular endpoint tie-breakers, opaque door handling, independent `blocksVision`, stable obstacle ordering, and polygon-union helpers. This is a geometry primitive only; no Player endpoint or event uses it yet.
- CI #229 exposed vulnerable transitive `cross-spawn@7.0.6` and `ws@8.21.3`. Workspace overrides now resolve `cross-spawn@7.1.0` and `ws@8.23.1`; a fresh local `pnpm audit` reports no known vulnerabilities.

## Current statuses

- V0.1.1: `IN_PROGRESS`; see `docs/releases/V0.1.1_FINAL_READINESS.md`.
- V0.2: `IN_PROGRESS`; LOS, exploration, lighting, Player door interaction and full acceptance remain.
- V0.3: `IN_PROGRESS`; persistence APIs exist, Character Studio UI/editing and tabletop links remain.
- EVERDOOR Product Experience: designs exist; application experience is partial.

## Open risks / gates

- P2.1 Windows Playwright child API process startup issue remains unresolved.
- LOS audience projections are not implemented. The primitive has no vision-source persistence or shared scene projector. Do not expose Player geometry or secret scene state.
- Player background-map bytes and thumbnails remain available under the existing asset ACL; a client-side LOS mask would not protect hidden map content. Server-fragment delivery or a safe-map policy is required before LOS can be enabled for such scenes.
- Backup retention, hosting choices and two-player owner acceptance require target/user decisions.
- Heavy-scene frame-tail, memory and lower-powered-client evaluation remain open.
- No independent security clearance is claimed.
- CI #229 stopped at the dependency audit, so it did not run build, migrations, tests, PostgreSQL, or browser scenarios. CI #230 on the remediated head passed these checks; Windows recovery evidence remains historical Linux CI and does not resolve the local Windows child-process issue.

## Next concrete actions

1. Implement a shared server projector using current membership, active scene, owned vision sources and geometry; keep the GM full projection separate.
2. Add vision-source persistence and authorized configuration, while preserving the existing opt-in scene visibility flag.
3. Integrate the same projection into token/object snapshots, movement acknowledgements, realtime events, initiative, reconnect and direct asset reads. Resolve full-map byte access before enabling it.
4. Add PostgreSQL and two-Player Chromium coverage for initial snapshot, REST, realtime changes, reconnect, door/geometry mutations, ownership change and direct asset URL.
5. Continue P2/P4–P12 only after their dependency gates; run exact-head CI after each integrated commit and update this state with evidence.

## Last known verification

- CI #225 passed on V0.2/Character Core integration base `552783d`.
- CI #226 passed on the Character Persistence candidate `ba6ec45`, including 90 unit tests per PR report, fresh/upgrade migration coverage, multiple PostgreSQL suites, HTTPS/database outage recovery, built Pixi, and Chromium integration/geometry/movement/restart flows.
- CI #188 passed on exact prior texture lifecycle commit `0186064`; local focused Chromium texture request lifecycle passed on `nri_test`.
- Local checks on the LOS kernel source commit `c00192b`: workspace Vitest passed (97 tests: 29 contracts, 59 server, 9 web), workspace typecheck passed, and workspace production build passed. These checks do not include PostgreSQL integration, Playwright, Windows recovery, or LOS authorization.
- After the dependency override on `4d86869`, workspace `pnpm audit` reported no known vulnerabilities; the same 97 unit tests, workspace typecheck and production build passed again.
- CI #229 on earlier head `78807c6` failed at `pnpm audit` on the two findings above; all later steps were skipped. CI #231 on head `30aeb2d` passed all 73 recorded job steps, including audit, build, typecheck, migration, unit suite, PostgreSQL authorization/retry, operations and Chromium scenarios; the failure artifact step was skipped because checks passed.
