# EVERDOOR integrated development cycle report

Status: **IN_PROGRESS**. This report is the current evidence snapshot for the integrated V0.1.1/V0.2/V0.3 cycle; it is not a release acceptance or security clearance.

## Snapshot

- Repository: `https://github.com/Jerry93Sky/NRI`
- Audit date: 2026-12-03
- Integration branch: `codex/v0-1-foundation-vtt`
- Verified source SHAs: `c00192bb2c9cbbb39bc74cdecc57d5d789dbce92` (LOS geometry kernel), `4d868696a3a63866dfee32f98cffcc754ee5aaa8` (dependency remediation), `316261167ecf18c8883846eb5503434e407454fe` (CI #232 verified parent), `ba19e7f` (CI #235 code pass), `b86ad27` (CI #236 docs-only rerun pass), `a8829ae` (CI #237 code pass), `d89f431` (CI #238 docs-only pass), `89e3704` (CI #239 docs-only pass), `34ff814` (CI #240 code pass), `eaf9b00` (CI #241 docs-only pass), `fcac3d3` (CI #242 code pass), and `dfe332e` (CI #257 exact integrated code pass, including browser restart recovery). The Pixi offline ticker fix is commit `d8d6f34`; three focused Windows restart E2E runs also passed locally.
- `main` remains `de31738af620359f59cd49baf2e3064c634bd9ee`.
- PR #1 remains open, draft and unmerged; the development cycle does not merge it into `main`.

## Release status

| Release | Status | Implemented | Remains open |
| --- | --- | --- | --- |
| V0.1.1 | `IN_PROGRESS` | Multiplayer foundation, scenes, layers/objects, generic tokens, assets, chat/dice/initiative, tools, backup workflows, local closed HTTPS/restore evidence and Pixi lazy-loading/resource cleanup. | Owner GM/two-player acceptance, target hosting/retention, Windows child-process recovery, heavy-profile frame tails and additional target operational checks. |
| V0.2 | `IN_PROGRESS` | Geometry editor, authoritative collision, LOS, persisted exploration, private raster map delivery, lighting and reachable Player doors. | Full multi-user acceptance, target-host outage and load profiles. |
| V0.3 | `IN_PROGRESS` | Pinned packages, templates, admissions, NPCs, Character Studio sheet editing, token links and server-authoritative shared resources. | Complete lifecycle, privacy and multi-user acceptance of the integrated journey. |
| Product Experience | `IN_PROGRESS` | Hearth, Campaign Doors, role-aware lobby, GM and Player workspace updates, Character Studio integration. | See [Product Experience & Private Alpha](PRODUCT_EXPERIENCE_ALPHA_REPORT.md) for current evidence and gates. |

## Integrated changes

- December 3 continuation adds a verified two-Player LOS flow, persistent explored areas and a server-composed private map, day/night lights and versioned Player door commands. V0.3 adds the usable Character Studio workflow and shared character resources linked from tokens. Migrations 0026–0028 are additive. [Tactical](V0.2_PR_04_06_RESULT.md) · [Character Studio](V0.3_PR_03_RESULT.md)

- PR #2 Character Core was merged to the integration branch: Zod contracts, validated pinned packages and bounded deterministic evaluation for Ember Guild and Tide Survey.
- PR #3 platform hardening was merged: migration baseline, bounded socket test diagnostics and failure artifact preservation.
- PR #4 Character Persistence passed CI #226 and was fast-forwarded onto the integration branch as `ba6ec45`. Migration `0023_character_persistence` adds four tables for campaign package locks, immutable admissions, personal templates and campaign characters. Approval is atomic, mutation receipts are idempotent, and membership revocation cancels pending applications and removes character ownership in the same transaction.
- V0.2 PR 1 and PR 2 remain in the integration ancestry with their own result reports and migration/test evidence.
- Pixi asset tracking releases images unused in the active scene; focused browser coverage observed a second image request after switching away and back.
- Commit `c00192b` adds deterministic LOS geometry. Commit `3671b53` connects it to Player projections and authorization; it does not yet include persistent exploration, partial map delivery, lights, Player door commands or full acceptance.
- Commit `3671b53` adds migrations `0024_scene_visibility` and `0025_scene_vision_bounds`, GM-configured token radius, and an optimistic visibility policy. A background asset must be explicitly published in full before LOS can be enabled. One recipient-specific projector filters token/object REST snapshots and initiative, pointers are audience-filtered, realtime token/object events become safe invalidations, and asset originals/thumbnails follow the same visibility boundary. CI #233 passed build, audit, typecheck, migration, unit suite, server smoke, movement and scene lifecycle/geometry steps, then failed at movement-collision scenario 2 on an exact-object assertion that omitted the two new visibility settings.
- The movement-policy update path returned only revision/movement fields after a new command but returned all scene settings after an idempotent retry. Commit `2e31bb4` preserves the full settings object; its smoke assertion checks the two fields owned by the movement command. Local production build and all 15 isolated PostgreSQL movement-collision scenarios passed, and CI #234 confirmed that test.
- CI #234 also passed private-channel, command-authorization, RT-RETRY and retry-upgrade checks before step 25 failed: `character-persistence.mjs` assumed `0023_character_persistence` was the last migration and expected 24 records. The test now intentionally builds the legacy database through `0022_scene_geometry`, upgrades through all current migrations, and expects 26 records. On a fresh local `nri_character_test` database, the full Character Persistence migration and API integration script passed; the database was dropped afterward.
- CI #235 passed all 73 recorded job steps on exact head `ba19e7f`: dependency audit, build, configuration validation, typecheck, unit and PostgreSQL suites, migration upgrades, Character Persistence, operational checks, Pixi, Chromium privacy/integration, geometry editor, movement collision and API restart. The failure-artifact step was skipped because tests passed.
- CI #236 on docs-only head `b86ad27` passed all recorded steps on the failed-job rerun, including audit, build, configuration, typecheck, unit, PostgreSQL, operations, renderer, all 12 browser scenarios, geometry editor, movement collision and fresh-process recovery. The initial browser run passed 11 scenarios; `z-membership-revocation` failed because the second Player page did not request reconciliation within 10 seconds. It passed on rerun, consistent with a timing flake. A local E2E precondition now waits for both Player pages to report `Live`; the change awaits CI on a subsequent head.
- CI #237 passed all recorded steps on exact head `a8829ae`, including all 12 browser scenarios, GM geometry editor, GM/Player movement collision and browser recovery after API restart. The explicit `Live` precondition for both Player sessions passed.
- CI #240 passed all 73 recorded steps on exact code head `34ff814b0a82335a698eee1456f139766c72d085`, including dependency audit, build, typecheck, migrations, unit and PostgreSQL suites, operational checks, browser integration/privacy, GM geometry editor, GM/Player movement collision, and browser API restart recovery. CI #242 passed all 73 recorded steps on exact code HEAD `fcac3d3434ba96af718a65a69ee9ad06aaa58d76`, including the updated fresh-process browser recovery scenario. A later Windows A/B reproduced the 45-second timeout with active canvas frames and reached ready in 1.65 seconds when frames were paused while Socket.IO stayed active. Commit `d8d6f34` stops the Pixi ticker while disconnected and resumes it on reconnect; three normal Windows recovery E2E runs then passed with child readiness at 1.66, 2.13 and 1.88 seconds, including visible canvas checks before/after. CI #257 passed on integrated code HEAD `dfe332e`, including the fresh-process browser recovery scenario. Target-host outage/network checks remain open.
- CI #238 passed all recorded steps on documentation-only head `d89f431`.
- CI #229 on documentation head `78807c6` found critical Windows command-injection advisory GHSA-ghv9-86vm-4v8m in `cross-spawn@7.0.6` through `argon2 > cross-env`, and high memory-exhaustion advisory GHSA-37g9-w4hg-h9qr in `ws@8.21.3` through Socket.IO. Commit `4d86869` overrides these to `cross-spawn@7.1.0` and `ws@8.23.1`; local workspace audit reports no known vulnerabilities.
- CI #230 passed on PR head `7594076` after those dependency overrides: all 73 recorded job steps succeeded except the failure-artifact step, which was skipped on success. It ran the audit, production build, typecheck, migrations and 97 unit tests; PostgreSQL suites included movement (23), object lifecycle (28), secure realtime (20), private channels (21) and command authorization (20). Browser runs recorded 12 integration/privacy scenarios plus one each for GM geometry, movement collision and API restart; Pixi smoke and upload/operations checks also passed. The separate CI #229 failure is retained as finding and remediation history.
- CI #231 passed on PR head `30aeb2d` with the same full 73-step job; audit, build, migrations, tests, PostgreSQL scenarios, Pixi, operational profiles and Chromium scenarios all passed. This run also checked the preceding documentation-only commit containing the CI #230 result.

## Architecture and migrations

The system remains a TypeScript modular monolith: Fastify/Socket.IO, PostgreSQL/Drizzle, shared validated contracts, React and PixiJS. The current commit adds migrations `0024_scene_visibility` and `0025_scene_vision_bounds` after `0023_character_persistence`. No historical SQL migration was changed. Character core/persistence remains separate from tabletop visibility and is not yet linked to tokens.

Static review found large UI modules (`App.tsx` 939 lines, `TableCanvas.tsx` 612 lines) and several server route/domain files between 300–415 lines. These are refactor candidates; this audit did not establish them as defects. Geometry movement uses a center/anchor point; footprint collisions are not claimed.

## Branch and integration history

| Ref | Snapshot result |
| --- | --- |
| `main` | `de31738`; unchanged |
| `codex/v0-1-foundation-vtt` | `ba6ec45`; integration work branch |
| `feature/v0-3-character-core` | PR #2 merged; retained remote ref `8252d2a` |
| `fix/platform-integration-hardening` | PR #3 merged; retained remote ref `7a3f761` |
| `feature/v0-3-character-persistence` | PR #4 merged into integration at `ba6ec45`; retained feature ref |

PR #1 is not merged. The separate feature integration in this cycle did not change `main` or repository visibility.

## Verification results

- **CI #225** passed on integration base `552783d` before Character Persistence.
- **CI #226** passed on Character Persistence head `ba6ec45`: 73 recorded job steps; build, secret scan, audit, typecheck, migration, unit suite, server smoke, token/object/geometry/private-channel/command-authorization/retry suites, migration upgrade preservation, character persistence, sensitive-log canary, upload profile, HTTPS/database-outage recovery, built Pixi, browser integration, geometry editor, movement collision and API restart all passed. The failure-diagnostic artifact step was skipped because tests passed.
- PR #4's report records **90 unit tests** (contracts/server/web), clean install and update through 24 migrations, transaction/idempotency/revocation integration coverage, plus the existing CI browser and operational checks. These are distinct from CI step counts and PostgreSQL scenario counts; no grand total is calculated here.
- **CI #188** passed for texture lifecycle commit `0186064`. Local typecheck/build/Vitest and focused Chromium were also recorded for that change; all 34 Vitest tests passed (19 contracts, 10 server, 5 web).
- Character Persistence report records local HTTP/DB checks and 90 unit tests; its proposal CI #226 is the exact integrated head verification in this snapshot.
- The LOS projection worktree passed workspace Vitest: **103 unit tests** (30 contracts, 64 server, 9 web), workspace typecheck and production build. On isolated local PostgreSQL, migrations and 10 `test:geometry` scenarios passed, including two Player-specific snapshots, door occlusion transitions, background-map gating/direct media checks, invalidations and disable behavior. Local movement-collision then exposed the response-shape mismatch; after the fix, the complete 15-scenario movement-collision script passed. No Chromium LOS, independent security review or hardware performance run was performed.
- CI #229 failed at `pnpm audit`; CI #230 passed on `7594076`, CI #231 passed on `30aeb2d`, and CI #232 passed on parent head `3162611`. CI #233 tested the LOS projection through the PR merge ref and failed at movement-collision scenario 2. CI #234 included the policy-response fix and passed through retry-upgrade step 24, then failed at Character Persistence step 25. CI #235 passed all 73 recorded steps on the corrected exact head `ba19e7f`.

## Security review

Targeted existing checks include role/campaign isolation, hidden GM filtering, session and membership revocation, retries, malformed images, object/token collisions, secret-log canary, direct asset protection and several socket authorization matrices. The full audit did not rerun them. Broader XSS/CSRF/reverse-proxy topology, Windows recovery, all event audience permutations and independent penetration testing remain open. No security clearance is claimed. See `docs/security/V0.1.1_REVIEW.md`, `THREAT_MODEL.md`, `REALTIME_EVENT_MATRIX.md` and `COMMAND_AUTHORIZATION_MATRIX.md`.

## Operations, performance and recovery

- The latest V0.1.1 readiness report records trusted local HTTPS/WSS, readiness, database outage/recovery, API shutdown, stopped-writer backup and separate-volume restore evidence, with original hashes checked. Target hosting and retention policy still require owner decisions.
- Earlier browser/GPU evidence on RTX 4070 Ti reported profile C average 60.75–72.50 FPS and P95 frame time 83.3–90.2 ms. Those values are cited, not remeasured in this cycle snapshot; long-frame and lower-power-client gates remain open.
- Geometry editor and movement collision have their own synthetic profiles in the V0.2 result reports; they do not measure production capacity.
- Windows Playwright recovery had eight focused readiness timeouts on Node 24.13.0 while Sharp was statically imported; traces showed ESM dependency-graph activity but did not establish Sharp as the cause. Sharp now loads on demand. Across five valid restarts on a dedicated migrated PostgreSQL database after that change, two passed and three timed out at 45 seconds; one timeout included a temporary lazy-Argon2 experiment that was reverted. The latest pre-fix process-exit-wait test passed at 39.4 seconds. A controlled A/B then showed an active-rendering restart timeout at 45 seconds and readiness in 1.65 seconds with browser animation frames paused while Socket.IO remained active. Commit `d8d6f34` stops the Pixi ticker while disconnected and resumes it when connected. Three normal post-fix Windows E2E restarts passed at 1.66, 2.13 and 1.88 seconds, with canvas visibility verified before and after recovery. The unmigrated-database run is excluded. Exact-head CI and target-host recovery remain open.
- The membership-revocation browser scenario failed once in CI when one of two Player pages did not request reconciliation after the removal event within 10 seconds. The failed-job rerun and CI #237 passed all 12 browser scenarios. The precondition waits for both Player pages to report `Live` before removal.

## Browser evidence and owner acceptance

Real screenshots and 1366×768, 1920×1080 and 2560×1440 captures are under `docs/releases/screenshots/`. They are prior local browser evidence. Character persistence does not yet have the designed UI, so no complete character creation/approval session is claimed. A GM plus two-player 30–60 minute owner session and target deployment remains pending.

## Current blockers and next stage

1. Verify outage, network-change and restore recovery on the selected target host; keep owner and deployment acceptance gates open.
2. Keep P4 exploration and P5 lighting dependent on the LOS authorization contract and define partial map delivery before supporting secret background maps.
3. Add V0.3 PR 03 campaign character edit policy and revision-safe state changes before UI and token links.
4. Preserve the Windows Pixi ticker recovery fix and verify it on the selected target host.
5. Preserve V0.1.1 target/manual acceptance and record owner choices separately from engineering test outcomes.

Detailed evidence: [`docs/audits/2026-12-03/`](../audits/2026-12-03/), [V0.1.1 readiness](V0.1.1_FINAL_READINESS.md), [V0.2 plan](V0.2_IMPLEMENTATION_PLAN.md), [Character Core report](V0.3_PR_01_RESULT.md), and [Character Persistence report](V0.3_PR_02_RESULT.md).
