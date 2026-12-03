# Current execution state

Updated: 2026-12-03

## Objective

Continue the integrated EVERDOOR development cycle. Current technical slice: V0.2 PR 3 server-authoritative LOS projection, following the existing geometry/visibility architecture. Preserve V0.1.1 owner and operational gates; do not claim a release accepted.

## Git

- Branch: `codex/v0-1-foundation-vtt`.
- LOS kernel source commit: `c00192bb2c9cbbb39bc74cdecc57d5d789dbce92`.
- Dependency remediation source commit: `4d868696a3a63866dfee32f98cffcc754ee5aaa8`.
- Current pushed HEAD: `b86ad27` (`docs: record exact-head CI and recovery findings`). CI #235 passed all 73 recorded job steps on code HEAD `ba19e7f`. CI #236 initially failed one of 12 browser scenarios: session 2 did not request membership reconciliation within 10 seconds after removal. The failed-job rerun passed all recorded steps, including all 12 browser scenarios, geometry editor, movement collision and fresh-process recovery. A local E2E precondition now waits for both Player pages to report `Live`; this change is not yet on the pushed head.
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
- Added a server-side deterministic LOS geometry kernel, then connected it to Player token/object snapshots, initiative, realtime invalidation, pointers and direct image/thumbnail access. The GM can set vision radius and an explicit full-background-map policy.
- CI #229 exposed vulnerable transitive `cross-spawn@7.0.6` and `ws@8.21.3`. Workspace overrides now resolve `cross-spawn@7.1.0` and `ws@8.23.1`; a fresh local `pnpm audit` reports no known vulnerabilities.

## Current statuses

- V0.1.1: `IN_PROGRESS`; see `docs/releases/V0.1.1_FINAL_READINESS.md`.
- V0.2: `IN_PROGRESS`; LOS, exploration, lighting, Player door interaction and full acceptance remain.
- V0.3: `IN_PROGRESS`; persistence APIs exist, Character Studio UI/editing and tabletop links remain.
- EVERDOOR Product Experience: designs exist; application experience is partial.

## Open risks / gates

- P2.1 Windows Playwright child API process startup issue remains unresolved. Seven local attempts on Node 24.13.0 (six repeated in this cycle) terminated the original API, spawned `node dist/index.js` from the correct `apps/server` cwd, then timed out after 45 seconds without a listener. One ESM-traced attempt showed activity in Node's dependency-graph loader before the main entry marker, but the trace was truncated and alters timing. Another attempt used a minimal explicit server environment and failed identically, ruling out accidental Playwright runner variables as an obvious cause; root cause remains open.
- LOS is partially integrated. Persistent exploration/fog, partial map delivery, lights and Player door commands remain open.
- Background map bytes stay full-resolution: enabling LOS on a scene with a background image is rejected until the GM explicitly marks the whole map public. This does not support partially secret maps.
- Backup retention, hosting choices and two-player owner acceptance require target/user decisions.
- Heavy-scene frame-tail, memory and lower-powered-client evaluation remain open.
- No independent security clearance is claimed.
- CI #229 stopped at the dependency audit, so it did not run build, migrations, tests, PostgreSQL, or browser scenarios. CI #230 on the remediated head passed these checks. CI #233/#234 exposed and then verified the movement-policy response fix; CI #234 also exposed the stale Character Persistence migration expectation. CI #235 passed all 73 recorded steps on the corrected exact HEAD. Linux CI recovery does not resolve the local Windows child-process issue.

## Next concrete actions

1. Continue P2 Windows process recovery using the captured ESM loader trace and find the blocking import/system condition.
2. Add independent Player Chromium coverage for LOS settings, snapshots, reconnect and permission changes.
3. Implement persistent explored area and safe partial map delivery after the authorization contract is accepted.
4. Continue light rendering, Player door commands, Character Studio UI/tabletop links and product UX in the dependency order from the integrated cycle prompt.
5. Continue heavy-profile frame tails and target operations without weakening manual acceptance gates.

## Last known verification

- CI #225 passed on V0.2/Character Core integration base `552783d`.
- CI #226 passed on the Character Persistence candidate `ba6ec45`, including 90 unit tests per PR report, fresh/upgrade migration coverage, multiple PostgreSQL suites, HTTPS/database outage recovery, built Pixi, and Chromium integration/geometry/movement/restart flows.
- CI #188 passed on exact prior texture lifecycle commit `0186064`; local focused Chromium texture request lifecycle passed on `nri_test`.
- Current LOS working tree: workspace Vitest passed **103 tests** (30 contracts, 64 server, 9 web); workspace typecheck and production build passed. On isolated local PostgreSQL `nri_geometry_test`, all migrations applied and 10 `test:geometry` scenarios passed, including distinct Player projections, closed/open door behavior, direct full-map asset access and explicit map-sharing policy. The temporary database was dropped. These results do not include browser LOS scenarios, Windows recovery, independent security review or hardware performance.
- CI #232 passed on parent head `3162611`. CI #233/#234 uncovered two stale assumptions now corrected. CI #235 passed the corrected code head `ba19e7f` through all 73 recorded steps. CI #236 on docs-only head `b86ad27` initially failed a browser membership-revocation assertion; the failed-job rerun passed all recorded steps, including movement collision and fresh-process recovery. The local E2E readiness precondition is awaiting CI on the next pushed head.
- Local Windows `zz-server-restart.spec.ts` has failed in seven attempts: child PIDs 21736, 23744, 25092, 18344, 23584, 15040 and 24620 did not open port 3013 within 45 seconds. The latest worker used Node v24.13.0, the expected `node.exe` and server cwd, and an explicit allowlist of server runtime variables. An opt-in ESM-traced run showed dependency-graph activity before the main-entry marker; the trace does not prove the blocking cause.
- After the dependency override on `4d86869`, workspace `pnpm audit` reported no known vulnerabilities; the same 97 unit tests, workspace typecheck and production build passed again.
- CI #229 on earlier head `78807c6` failed at `pnpm audit` on the two findings above; all later steps were skipped. CI #231 on head `30aeb2d` passed all 73 recorded job steps, including audit, build, typecheck, migration, unit suite, PostgreSQL authorization/retry, operations and Chromium scenarios; the failure artifact step was skipped because checks passed.
