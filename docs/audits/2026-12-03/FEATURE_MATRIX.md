# Feature matrix — 2026-12-03

Statuses describe evidence available through code SHA `dfe332e` and the referenced CI runs; they do not imply owner acceptance. CI #240 passed all 73 recorded steps on code SHA `34ff814`, CI #241 passed all 73 steps on docs-only HEAD `eaf9b00`, CI #242 passed all 73 steps on `fcac3d3`, CI #243 passed all 73 steps on `693c65c`, and CI #257 passed the current integrated code head, including browser restart recovery.

| Version / area | Server and client state | Verification evidence | Status / limits |
| --- | --- | --- | --- |
| V0.1.1 auth, campaigns, chat, dice, initiative, membership | Implemented server and web flows | Existing PostgreSQL smoke and Chromium scenarios; CI #225/#226 | `AUTOMATED_TESTS_PASSED`; full group acceptance remains pending |
| V0.1.1 scene lifecycle and GM drafts | Implemented with active Player scene filtering | PostgreSQL, Chromium privacy and scene workflows | `AUTOMATED_TESTS_PASSED` |
| V0.1.1 grid, camera, map calibration | Implemented per scene with preview/save | Unit and Chromium calibration scenarios | `AUTOMATED_TESTS_PASSED`; mapped owner review pending |
| V0.1.1 layers and scene objects | CRUD, visibility and editing workflows implemented | API/browser coverage for privacy, versioning and clipboard; see acceptance report | `PARTIALLY_IMPLEMENTED`; typography and broader editing/history remain |
| V0.1.1 tokens | Generic state, ownership, resources, notes, group operations and movement | Server contracts, PostgreSQL and multi-context browser regressions | `PARTIALLY_IMPLEMENTED`; Undo/Redo is bounded, and character linking belongs to V0.3 |
| V0.1.1 assets | Campaign-scoped uploads, folders, reuse and protected reads | Upload/security API and browser scenarios; texture release/reload scenario | `AUTOMATED_TESTS_PASSED` for covered flows; large-scene/memory limits remain |
| V0.1.1 temporary play tools | Ruler, shared pointer, selection and drawing | Unit, socket smoke and browser flows | `PARTIALLY_IMPLEMENTED`; visual review and broader object editing remain |
| V0.1.1 backup/restore | No-overwrite archive, media manifest, verification and isolated restore | Documented stopped-writer drill and row/checksum comparisons | `IMPLEMENTED`; target environment, retention policy and owner sign-off pending |
| V0.1.1 deployment and recovery | Local closed HTTPS/WSS, readiness and database outage/recovery profile documented | CI #240–243, isolated restore and three post-fix Windows restart E2E passes at 1.66, 2.13 and 1.88 s child readiness; [readiness report](../../releases/V0.1.1_FINAL_READINESS.md) | `MANUAL_ACCEPTANCE_PENDING` for target deployment/restore; target-host outage and owner acceptance remain open |
| V0.2 geometry editor | WALL/WINDOW/DOOR/SECRET model, versioned editor and GM-only geometry reads | PR 01 PostgreSQL, Chromium and measured editor profile; CI #225 | `AUTOMATED_TESTS_PASSED` |
| V0.2 movement collision | Server shared transaction for socket and REST movement, direct segment vs obstacles | PR 02 PostgreSQL races, privacy/reconnect and Chromium; CI #225/#226 | `AUTOMATED_TESTS_PASSED`; only token anchor point is tested, not footprint |
| V0.2 line of sight | Commit `3671b53` filters Player token/object snapshots, initiative, pointer, realtime invalidation and direct media; GM-configured radius and full-map consent; local PostgreSQL coverage for two Player sources and door changes | CI #240 exact code head; no explored-area fog, partial map delivery, lights, Player door commands, full browser LOS/reconnect matrix or manual acceptance | `PARTIALLY_IMPLEMENTED` |
| V0.2 exploration/fog | Planned scene × recipient exploration model | No persistence or renderer implementation evidenced | `PLANNED` |
| V0.2 dynamic lighting | Rendering/visibility separation designed | No runtime implementation evidenced | `DESIGN_COMPLETE` |
| V0.2 Player door interactions | Door geometry/state and GM editor exist | No authorized Player interaction command | `PARTIALLY_IMPLEMENTED` |
| V0.3 Character Core | Generic schemas, pin validation and deterministic bounded calculations; two original sample packages | PR 01 report and integrated CI #226 | `AUTOMATED_TESTS_PASSED`; extensible package registry and product UI are not implied |
| V0.3 Character Persistence | Personal templates, campaign pin, admissions, NPC/PC records, ownership and archive APIs | 0023 migration and PR 02 PostgreSQL/concurrency/replay/revocation/restart checks; CI #226 | `AUTOMATED_TESTS_PASSED` |
| V0.3 Character Studio UI | Design for libraries and campaign sheet workflow | No completed authoring/approval UI on snapshot | `DESIGN_COMPLETE` |
| V0.3 tabletop-character link | Future token reads from character state and resource projection | No relation/API/event behavior evidenced | `PLANNED` |
| EVERDOOR experience | Brand, Campaign Doors, Lobby, GM screen and Player tabletop designs exist | Some application shell and configurable rail implemented; complete designs not all realized | `PARTIALLY_IMPLEMENTED` |
| Inventory, equipment, trading, loot, Master Studio, Adventure Builder | Canonical design docs | No product runtime implementation claimed | `PLANNED` |

## Scope boundary

Marketplace, billing/subscriptions, AI services, native mobile, video, 3D tabletop, world simulation and V0.4/V0.6 editors are not part of this cycle's implementation target.
