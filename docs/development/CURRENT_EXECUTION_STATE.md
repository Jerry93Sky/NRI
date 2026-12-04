# Current execution state

Updated: 2026-12-04

## Objective

On 4 December 2026 the owner accepted eight Hearth user-experience criteria on build `0481e4f`, including a complete two-player session. Fog P95 and Windows Recovery remain open engineering criteria. [Owner acceptance](../releases/OWNER_ACCEPTANCE_2026-12-04.md).

V0.4, V0.4.1 and V0.4.2 reached `MANUAL_ACCEPTANCE_PENDING`. The real no-code authoring and play journey passed, including multiplayer replay, reconnect and version pinning. [Release evidence, screens and owner walkthrough](../releases/V0.4_RULES_ENGINE_HOMEBREW_REPORT.md). The starting checkout and draft PR #1 matched `0481e4f55cef44a35c39ef867cc1540c65003113`. At P0 the main stand had 30 migrations, seven campaigns and four characters. The previous backup passed verification for all 36 files. [Implementation plan](../releases/V0.4_IMPLEMENTATION_PLAN.md)

The release records 155 unit checks, three Chromium Homebrew tests and the preserved P11.1 scenario. The two migrations are 0030 and 0031. The source commit is `dc402a4af58c7f29803a98066036b8446f09f034`. The current deployment receipt and its exact GitHub run are recorded in [draft PR #1](https://github.com/Jerry93Sky/NRI/pull/1).

## Git

- Branch: `codex/v0-1-foundation-vtt`.
- Private Alpha cycle base and prior main local HTTPS build: `b202d9ae5f50f17f39cc1eee79c229ae77ed3b62`. CI [#245](https://github.com/Jerry93Sky/NRI/actions/runs/47164543077) passed on this exact base. The local update preserved the 19 pre-upgrade tables and both volumes, with migration count 23 → 29.
- Previous private-alpha HTTPS build: `24178ae68347f5301b439a6cd3e649272e103162`. [CI #247](https://github.com/Jerry93Sky/NRI/actions/runs/47179673371) passed on this exact source with 43 successful steps. Verified backup and isolated restore, all 24 pre-update table fingerprints, both volumes, readiness and WSS. The original alpha adventure is loaded. [Product and deployment evidence](../releases/PRODUCT_EXPERIENCE_ALPHA_REPORT.md#p12-локальная-демо-кампания-и-эксплуатация)
- LOS kernel source commit: `c00192bb2c9cbbb39bc74cdecc57d5d789dbce92`.
- Dependency remediation source commit: `4d868696a3a63866dfee32f98cffcc754ee5aaa8`.
- Historical Windows recovery baseline: `fcac3d3` (`fix(e2e): wait for API process exit on restart`). CI #242 passed all 73 recorded steps on that head, including fresh-process recovery. Local Windows child startup remains intermittent. CI #236's first-run membership-revocation timeout passed on rerun. Full historical evidence remains in the integrated development report.
- `main`: `de31738af620359f59cd49baf2e3064c634bd9ee`.
- Continuation base: `693c65c8e5b074b924a8f83b9d32566c4ad33462` includes the upstream process-exit wait and CI #242 evidence after the requested `eaf9b00`. Integrated P0 and P1 ancestry was verified.
- PR #1: open, draft, unmerged.
- PR #2 and #3: merged to integration.
- PR #4: merged to integration as `ba6ec45`; PR proposal CI #226 passed.
- Latest CI evidence: #242 passed on PR head `fcac3d3`; #240 passed on PR head `34ff814`; #231 passed on PR head `30aeb2d`; #230 also passed on `7594076`. Earlier #229 on `78807c6` failed at dependency audit and was superseded after remediation.

## Historical integration work

- Audited actual remote refs and corrected the local checkout from stale `0186064` to the canonical branch at `552783d`.
- Verified Character Core and platform-hardening PRs #2/#3 were already integrated.
- Reviewed Character Persistence PR #4 migration, module, route boundary and report; CI #226 passed; integrated it on the development branch without touching `main`.
- V0.2 geometry/editor and transactional movement are implemented on the integration base. Their limitations and reports are linked in `docs/audits/2026-12-03/`.
- Texture release/reload code and focused browser test are part of the current ancestor history.
- Added a server-side deterministic LOS geometry kernel, then connected it to Player token/object snapshots, initiative, realtime invalidation, pointers and direct image/thumbnail access. The GM can set vision radius and an explicit full-background-map policy.
- CI #229 exposed vulnerable transitive `cross-spawn@7.0.6` and `ws@8.21.3`. Workspace overrides now resolve `cross-spawn@7.1.0` and `ws@8.23.1`; a fresh local `pnpm audit` reports no known vulnerabilities.

## Current statuses

- V0.1.1: `IN_PROGRESS`; see `docs/releases/V0.1.1_FINAL_READINESS.md`.
- V0.2: `IN_PROGRESS`. LOS, explored fog, private raster, lighting and reachable Player doors have focused automated coverage. Target hardware profiles remain.
- V0.3: `IN_PROGRESS`. Character Studio, rules-backed edits, template intake and approval, token links and shared resources are implemented. The linked write and audience were verified with PostgreSQL and Socket.IO.
- EVERDOOR Product Experience: `IN_PROGRESS`. Hearth, Campaign Doors, lobbies, role-aware tabletop and the integrated Character Studio route have implemented UI. Eight user criteria are accepted. Technical gates remain.

## Open risks / gates

- The bounded December 3 Windows follow-up reproduced the 45-second child-start failure on exact `eaf9b00` in 3/3 two-session Chromium runs. The initial API reached readiness in 2.38–3.49 seconds and both sessions went live. A minimized worker also reproduced the failure on a fresh port without a prior API, a live database target or game requests. Direct Node controls passed in 1.31–3.69 seconds. Pipe, file and ESM tracing variants included successful runs, and the inspector variant passed. The defect remains open. This comparison does not retest the later `fcac3d3` process-exit guard, and the harness timeout was unchanged.

- P2.1 Windows Playwright child API startup: eight focused attempts on Node 24.13.0 with static Sharp import timed out after 45 seconds; the trace showed ESM dependency-graph work but did not prove Sharp was the cause. Sharp now loads on demand in image inspection/thumbnail functions. Across five valid isolated-PostgreSQL recovery runs after that change, two passed and three timed out; one valid run included a temporary lazy-Argon2 diagnostic experiment that was reverted. The latest run waited for the original API process to exit and then passed, with child readiness at 39.4 seconds. A direct Node supervisor with the same environment/cwd/stdio reached readiness in 1.8 seconds; a Playwright-worker control with two campaign-list pages reached readiness in 1.5 seconds. Process sampling during a failed live-table run showed CPU/memory/file-read growth until the 45-second test timeout killed the child. The delay is localized to slow Node ESM graph startup under active GM/Player tabletop pages; the underlying resource contention is not yet proven. One unmigrated-DB run did not reach restart and is excluded. Keep OPS-RECOVERY open and isolate canvas/realtime load before changing the readiness budget.
- Private map delivery uses a low-resolution server composition from authorized cells, with no interpolation of unknown pixels. The P5 review reproduced a hidden-wall brightness difference between disconnected rooms. The final implementation uses only rays through currently visible cells for the visual effect and tests that the hidden wall cannot affect light across the gap.
- Backup retention and hosting choices require target decisions.
- Heavy-scene frame-tail, memory and lower-powered-client evaluation remain open.
- No independent security clearance is claimed.
- CI #229 stopped at the dependency audit, so it did not run build, migrations, tests, PostgreSQL, or browser scenarios. CI #230 on the remediated head passed these checks. CI #233/#234 exposed and then verified the movement-policy response fix; CI #234 also exposed the stale Character Persistence migration expectation. CI #235 passed all 73 recorded steps on the corrected exact HEAD. Linux CI recovery does not replace the new local Windows evidence or target-host checks.

## Next concrete actions

1. Compare Windows child API startup with active tabletop pages against renderer-paused and realtime-paused controls; retain the process-exit wait and separate ESM trace flag. Keep target-host network/outage checks open.
2. Verify the integrated branch and release fixtures, then continue representative heavy-scene frame tails and target-host operations.
3. Use the existing owner session criteria for the V0.1.1 and tactical gates. Current implementation evidence is tracked in the tactical and Character Studio reports.

[LOS](../releases/V0.2_PR_03_RESULT.md) · [Fog, lighting and doors](../releases/V0.2_PR_04_06_RESULT.md) · [Character Studio and token links](../releases/V0.3_PR_03_RESULT.md)

## Last known verification

- CI #225 passed on V0.2/Character Core integration base `552783d`.
- CI #226 passed on the Character Persistence candidate `ba6ec45`, including 90 unit tests per PR report, fresh/upgrade migration coverage, multiple PostgreSQL suites, HTTPS/database outage recovery, built Pixi, and Chromium integration/geometry/movement/restart flows.
- CI #188 passed on exact prior texture lifecycle commit `0186064`; local focused Chromium texture request lifecycle passed on `nri_test`.
- Current LOS working tree: workspace Vitest passed **103 tests** (30 contracts, 64 server, 9 web); workspace typecheck and production build passed. On isolated local PostgreSQL `nri_geometry_test`, all migrations applied and 10 `test:geometry` scenarios passed, including distinct Player projections, closed/open door behavior, direct full-map asset access and explicit map-sharing policy. The temporary database was dropped. These results do not include browser LOS scenarios, Windows recovery, independent security review or hardware performance.
- CI #232 passed on parent head `3162611`. CI #233/#234 uncovered two stale assumptions now corrected. CI #235 passed code head `ba19e7f`; CI #236's failed-job rerun passed on docs-only head `b86ad27`; CI #237 passed all recorded steps on exact code HEAD `a8829ae`; CI #238 passed all recorded steps on docs-only head `d89f431`.
- CI #240 passed all 73 recorded steps on exact code HEAD `34ff814b0a82335a698eee1456f139766c72d085`, including audit, build, typecheck, unit/PostgreSQL suites, operational checks, browser integration/privacy, geometry editor, movement collision and browser restart recovery. CI #242 passed all 73 steps on exact code HEAD `fcac3d3434ba96af718a65a69ee9ad06aaa58d76`, including the fresh-process browser recovery scenario. These Linux runs do not close the intermittent Windows child-start issue or target-host checks.
- CI #241 passed all 73 recorded steps on docs-only HEAD `eaf9b00b7666daab6ec04dee0bd65cbfc9cc1583` after recording CI #240 and the Windows recovery evidence.
- Historical local Windows `zz-server-restart.spec.ts` runs before lazy Sharp loading failed readiness; see the P2.1 evidence above for the corrected count and subsequent repeats. The worker used Node v24.13.0, the expected `node.exe` and server cwd, and an explicit allowlist of server runtime variables. ESM traces show dependency-graph activity before the main-entry marker but do not prove a specific blocking cause.
- After the dependency override on `4d86869`, workspace `pnpm audit` reported no known vulnerabilities; the same 97 unit tests, workspace typecheck and production build passed again.
- CI #229 on earlier head `78807c6` failed at `pnpm audit` on the two findings above; all later steps were skipped. CI #231 on head `30aeb2d` passed all 73 recorded job steps, including audit, build, typecheck, migration, unit suite, PostgreSQL authorization/retry, operations and Chromium scenarios; the failure artifact step was skipped because checks passed.
