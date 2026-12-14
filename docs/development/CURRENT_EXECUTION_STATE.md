# Current execution state

## Performance Engineering Phase 1 · MANUAL_ACCEPTANCE_PENDING

Ветка codex/low-end-performance, [PR №12](https://github.com/Jerry93Sky/NRI/pull/12). [Замеры и ограничения](../releases/PERFORMANCE_ENGINEERING_PHASE_1.md). Ветка Spatial Integration, основной стенд и серверные правила не изменялись. Результаты относятся к двум адаптерам одного компьютера.

## World Studio · MANUAL_ACCEPTANCE_PENDING

[Trial route](../releases/WORLD_STUDIO.md) · 3D props, encounter setup and initiative on one lab map. Earlier preset-only limitations below describe 2714d20.

## Detailed village · MANUAL_ACCEPTANCE_PENDING

The spatial development campaign has a second preset with a full village and six animated creatures. [Seed and run](../architecture/SPATIAL_INTEGRATION.md) · [verified boundaries](../releases/SPATIAL_INTEGRATION_AND_PERFORMANCE.md). The map is a fixed revision of the outdoor environment with an operable inn door. Arbitrary map migration, private 3D vision and automated monster actions remain open.

## Spatial integration · IN_PROGRESS

[Draft #11](https://github.com/Jerry93Sky/NRI/pull/11) targets codex/gameplay-first. [Evidence](../releases/SPATIAL_INTEGRATION_AND_PERFORMANCE.md) · [run locally](../architecture/SPATIAL_INTEGRATION.md). Current scope is an isolated open campaign and portable graphics study. Protected floors remain in Classic. Integrated GPU testing and human play are pending. No owner deployment.

## Gameplay First 2.1 · MANUAL_ACCEPTANCE_PENDING

[Восстановление карты](../playtest/GF19.md) · [Отзыв](../playtest/MANUAL_PLAYTEST_FEEDBACK.md). GF18 остаётся REGRESSION_PASSED. Причина задержки двух исходных чтений GF19 не доказана. Следующее решение по разработке после настоящей партии. Предыдущие записи ниже относятся к своим ревизиям.

## GF18 · MANUAL_ACCEPTANCE_PENDING

[Разбор пропавших бросков](../playtest/GF18.md). Код исправления 5775305. Для полноценной проверки требуется одновременное обновление сервера и клиента. Развёртывание на столе владельца в эту задачу не входило.

## Gameplay First Phase 2 · MANUAL_ACCEPTANCE_PENDING

[Локальный стол, ограничения и проверка](../playtest/GAMEPLAY_FIRST_PHASE_2.md). Рабочая ветка codex/gameplay-first. После проверки остановиться до обратной связи владельца. Старый основной стенд 35443 не обновляется. P95 тумана ≤ 350 мс остаётся открытой целью.

## 13.12.2026 · Gameplay First · IN_PROGRESS

[Локальный стол](../playtest/GAMEPLAY_FIRST.md). До игры заморожены расширения правил, транспорта и графики. Приёмка только после игры владельца.


**EVERDOOR Alpha Consolidation · IN_PROGRESS.** Игровая ветка `d88957a` и Map Studio `cc5222d` собраны в `codex/alpha-consolidation`. Две копии PostgreSQL прошли сверку миграций и откат из резервных копий. Общий приоритет — проверка закрытой альфы. Основной стенд остаётся под прежним допуском 350 мс P95 для приватного тумана до PixiJS. [Объём, проверка и обратная связь](../releases/ALPHA_CONSOLIDATION.md)

**Первый мультиплеерный сеанс · MANUAL_ACCEPTANCE_PENDING.** Воспроизведено отсутствие карты у двух игроков без источника зрения. Простой стол и защищённая видимость прошли браузерный сценарий. Расширение D&D, Map Studio и экспериментальной сетевой архитектуры ожидает повторной проверки реальными пользователями. [Аудит](../audits/FIRST_EXTERNAL_USER_FEEDBACK.md) · [Результаты](../releases/TABLETOP_FIRST_SESSION_RECOVERY.md)

**Rebuild · IN_PROGRESS.** Проверены каталог и матрица прогрессии для двух редакций и перенос кампаний с точных встроенных версий 0.4.0 → 0.5.0. Отдельная сетевая ветка хранит последний подтверждённый профиль. Графическая ветка и владелец продолжают отдельную проверку Map Studio. [Сводка направлений](../releases/REBUILD_DATA_DRIVEN_TRACKS.md)

**EVERDOOR Rebuild R5.2 · IN_PROGRESS.** D&D sheets have weapon and spell cards with server-side resolution for supported map attacks. Both editions have separately pinned `0.5.0` packages for Fighter advancement through level three with Champion. The network branch measures the private fog frame against the 350 ms P95 release gate. The R6 material palette is awaiting owner review. [Action cards](../releases/REBUILD_R52_ACTION_CARDS.md) · [Fighter advancement](../releases/REBUILD_R52_FIGHTER_CHAMPION.md) · [Publications](../releases/GITHUB_PUBLICATION_MANIFEST.md)

**EVERDOOR Rebuild R3, R4 and R5.1 · IN_PROGRESS.** The playable C0 layouts have shorter headers and localized D&D actions. The `0.3.0` packages add linked damage proposals, Concentration and edition-specific Inspiration. Phase A measures private fog in an independent lab. Phase C advances the Map Studio design to an editable building prototype. The main stand serves `e739fd6` while the 350 ms private fog target remains open. The review build, CI and migration rehearsal are tracked in PR #10. Owner review remains open. [Gameplay scope](../releases/REBUILD_R4_R51_GAMEPLAY_CLOSURE.md) · [Publication manifest](../releases/GITHUB_PUBLICATION_MANIFEST.md) · [PR #10](https://github.com/Jerry93Sky/NRI/pull/10)

**EVERDOOR Rebuild R0–R1 · MANUAL_ACCEPTANCE_PENDING.** The overall experience of `23d9132` was rejected by the owner on 2026-12-06. The branch `codex/everdoor-rebuild` carries supporting evidence, design alternatives and the D&D gap analysis. R2 requires the owner’s R1 decision. The historical entries below refer to their respective builds. [Owner decision](../releases/OWNER_REJECTION_2026-12-06.md) · [Audit](../audits/PRODUCT_RESET_AUDIT.md) · [Current plan](../product/EVERDOOR_REBUILD_ROADMAP.md)

**Core Experience Recovery Final Stability · MANUAL_ACCEPTANCE_PENDING.** PR #9 continues the deployed P3 baseline `98e3c9f`. Filled chest recovery, direct light editing and the Copper Kettle playtest are the closing slice. Further feature work awaits playtest feedback. PR #6, #7 and #8 remain pending owner acceptance. [Final report](../releases/CORE_EXPERIENCE_RECOVERY_FINAL.md) · [Owner feedback](../audits/CORE_EXPERIENCE_RECOVERY.md)

**Character & Item Studio Professional · MANUAL_ACCEPTANCE_PENDING.** Development continues on a separate branch based on `134ef49` (Tabletop Professional). It covers revisioned item authoring and the campaign lifecycle from loot through equipment, item use and exchange. Decisions on PR #6 and PR #7 remain with the owner. [Review build, measured workflows and limits](../releases/CHARACTER_ITEM_STUDIO_PROFESSIONAL_REPORT.md)

**Tabletop Professional · MANUAL_ACCEPTANCE_PENDING.** PR #7 is stacked on the published Product Maturity head `d7a7981`. Its review installation contains six authenticated views, three populated adventures and an independent campaign. The game loop covers multi-point movement, character actions from a token, private area previews and transfer between scenes. The local mixed-movement fog run on a 2048-square scene measured 394.7 ms at HTTP P95 against the historical 350 ms target. The owner decides PR #6 separately. [Walkthrough, regression evidence and outstanding limits](../releases/TABLETOP_PROFESSIONAL_REPORT.md) · [PR checks](https://github.com/Jerry93Sky/NRI/pull/7/checks)

The Product Maturity branch now includes an independently editable return path in Adventure Builder. The owner review remains pending. Future slices use the [competitive matrix](../product/COMPETITIVE_FEATURE_MATRIX.md) and its lifecycle requirements. [Measured workflow and manual review](../releases/V0.5.1_PRODUCT_MATURITY_REPORT.md)

**V0.5.1 Product Maturity · MANUAL_ACCEPTANCE_PENDING.** Continued on the existing PR #6 over `3a0bf5ed02616d08f273eba8979c4a837b3720df`. The owner requested more depth after reviewing Foundation. Rehearsed the 38th migration on a restored database. The review environment includes populated English/Russian-capable tools and two Russian demo adventures. [Audit](../audits/PRODUCT_MATURITY_AUDIT.md) · [Verification and walkthrough](../releases/V0.5.1_PRODUCT_MATURITY_REPORT.md)

**V0.5 Foundation · MANUAL_ACCEPTANCE_PENDING.** Draft PR #6 targets the integration branch at `0081f18`. Its working build covers individual preparation, revisioned publications, independent deployment, audience-scoped play and Chronicle. The linked report includes the upgrade rehearsal, manual walkthrough and published evidence. [Release report](../releases/MASTER_STUDIO_ADVENTURE_BUILDER_FOUNDATION_REPORT.md) · [CI at the PR head](https://github.com/Jerry93Sky/NRI/pull/6/checks)

The owner accepted all 12 Map Studio V0.7.1 user criteria on build `c59660f`. The integrated branch includes that build. [Decision and scope](../releases/MAP_STUDIO_OWNER_ACCEPTANCE_2026-12-04.md)

Map Studio V0.7.1 reached `ACCEPTED` for the twelve owner criteria on `codex/map-studio-foundation`. The branch extends the saved document with optional properties and project artwork. Old revisions open under the same schema version. [Implementation, evidence and remaining work](../releases/MAP_STUDIO_ADVANCED_AUTHORING_REPORT.md)

Updated: 2026-12-04

Map Studio Foundation was developed on codex/map-studio-foundation from integration revision 8abc507 and merged in PR #5. Dual projection authoring and independent scene publication are available for the test profile. The Map Studio report records the local upgrade rehearsal and the remaining acceptance gates. [Map Studio](../releases/MAP_STUDIO_FOUNDATION_REPORT.md) · [GitHub publication](../releases/GITHUB_PUBLICATION_MANIFEST.md)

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
- CI #257 passed on code head `dfe332e` after rebasing the Pixi ticker recovery fix onto integration head `7ec6f01`. The run passed audit, secret scan, build, typecheck, migrations, unit and PostgreSQL suites, operational recovery, Chromium scenarios and fresh-process GM/Player restart recovery. Workspace build/typecheck and three focused Windows restart E2E runs also passed locally. CI #237 passed on `a8829ae`; CI #236's first-run membership-revocation timeout did not recur on its failed-job rerun.
- `main`: `de31738af620359f59cd49baf2e3064c634bd9ee`.
- Continuation base: `7ec6f01` includes the latest V0.2/V0.3 integration work and Homebrew acceptance evidence, preserving the requested V0.1.1 scope on this branch.
- PR #1: open, draft, unmerged.
- PR #2 and #3: merged to integration.
- PR #4: merged to integration as `ba6ec45`; PR proposal CI #226 passed.
- Latest completed CI evidence: #257 passed on code head `dfe332e`, including fresh-process browser recovery. Earlier #243 passed on docs-only PR head `693c65c`, #242 on `fcac3d3`, #240 on `34ff814`, and #231 on `30aeb2d`; #229 failed dependency audit and was superseded after remediation.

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

- P2.1 Windows Playwright child API startup: a controlled A/B isolated the local delay to active canvas rendering. On the same migrated PostgreSQL setup, an unpaused GM/Player table restart timed out at the existing 45-second readiness limit; pausing browser animation frames while leaving Socket.IO active reached readiness in 1.65 seconds. The production fix in `d8d6f34` initializes Pixi with `autoStart: false`, starts its ticker only while connected, and stops it on disconnect while keeping one-shot offline redraws. Three normal post-fix Windows restart E2E runs reached child readiness in 1.66, 2.13 and 1.88 seconds and passed, including visible canvas checks before/after recovery. Earlier post-Sharp attempts (2 pass, 3 timeout) remain historical evidence. Exact-head CI and target-host outage/network recovery still need verification; do not increase the readiness budget.
- Private map delivery uses a low-resolution server composition from authorized cells, with no interpolation of unknown pixels. The P5 review reproduced a hidden-wall brightness difference between disconnected rooms. The final implementation uses only rays through currently visible cells for the visual effect and tests that the hidden wall cannot affect light across the gap.
- Backup retention and hosting choices require target decisions.
- Heavy-scene frame-tail, memory and lower-powered-client evaluation remain open.
- No independent security clearance is claimed.
- CI #229 stopped at the dependency audit, so it did not run build, migrations, tests, PostgreSQL, or browser scenarios. CI #230 on the remediated head passed these checks. CI #233/#234 exposed and then verified the movement-policy response fix; CI #234 also exposed the stale Character Persistence migration expectation. CI #235 passed all 73 recorded steps on the corrected exact HEAD. Linux CI recovery does not replace the new local Windows evidence or target-host checks.

## Next concrete actions

1. Verify outage, network-change and restore recovery on the selected target host; keep owner and deployment acceptance gates open.
2. Verify the integrated branch and release fixtures, then continue representative heavy-scene frame tails and target-host operations.
3. Use the existing owner session criteria for the V0.1.1 and tactical gates. Current implementation evidence is tracked in the tactical and Character Studio reports.

[LOS](../releases/V0.2_PR_03_RESULT.md) · [Fog, lighting and doors](../releases/V0.2_PR_04_06_RESULT.md) · [Character Studio and token links](../releases/V0.3_PR_03_RESULT.md)

## Last known verification

- CI #225 passed on V0.2/Character Core integration base `552783d`.
- CI #226 passed on the Character Persistence candidate `ba6ec45`, including 90 unit tests per PR report, fresh/upgrade migration coverage, multiple PostgreSQL suites, HTTPS/database outage recovery, built Pixi, and Chromium integration/geometry/movement/restart flows.
- CI #188 passed on exact prior texture lifecycle commit `0186064`; local focused Chromium texture request lifecycle passed on `nri_test`.
- Current LOS working tree: workspace Vitest passed **103 tests** (30 contracts, 64 server, 9 web); workspace typecheck and production build passed. On isolated local PostgreSQL `nri_geometry_test`, all migrations applied and 10 `test:geometry` scenarios passed, including distinct Player projections, closed/open door behavior, direct full-map asset access and explicit map-sharing policy. The temporary database was dropped. These results do not include browser LOS scenarios, Windows recovery, independent security review or hardware performance.
- CI #232 passed on parent head `3162611`. CI #233/#234 uncovered two stale assumptions now corrected. CI #235 passed code head `ba19e7f`; CI #236's failed-job rerun passed on docs-only head `b86ad27`; CI #237 passed all recorded steps on exact code HEAD `a8829ae`; CI #238 passed all recorded steps on docs-only head `d89f431`.
- CI #240 passed all 73 recorded steps on exact code HEAD `34ff814b0a82335a698eee1456f139766c72d085`. CI #242 passed all 73 steps on `fcac3d3434ba96af718a65a69ee9ad06aaa58d76`; CI #243 passed all 73 steps on docs-only `693c65c8e5b074b924a8f83b9d32566c4ad33462`. CI #257 passed on code HEAD `dfe332e`, including the fresh-process browser restart scenario. Local Windows post-fix E2E passed three times with readiness at 1.66, 2.13 and 1.88 seconds. Target-host recovery remains pending.
- CI #241 passed all 73 recorded steps on docs-only HEAD `eaf9b00b7666daab6ec04dee0bd65cbfc9cc1583` after recording CI #240 and the Windows recovery evidence.
- Historical Windows ESM traces and the A/B canvas control are summarized under P2.1. All three post-fix runs used Node v24.13.0, the expected `node.exe`, server cwd and explicit server-runtime environment allowlist. The isolated databases were dropped after each run.
- After the dependency override on `4d86869`, workspace `pnpm audit` reported no known vulnerabilities; the same 97 unit tests, workspace typecheck and production build passed again.
- CI #229 on earlier head `78807c6` failed at `pnpm audit` on the two findings above; all later steps were skipped. CI #231 on head `30aeb2d` passed all 73 recorded job steps, including audit, build, typecheck, migration, unit suite, PostgreSQL authorization/retry, operations and Chromium scenarios; the failure artifact step was skipped because checks passed.
