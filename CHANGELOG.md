# Changelog

## 16.12.2026 · [Видимость героя у трактира](docs/releases/ALDER_FOCUS.md)

Добавлены крупный план, пластика лица и корпуса, просветы в листве и крыше по высоте героя. Ускорена подготовка материалов. При длительной перегрузке Ultra временно снижает стоимость теней, отражений и сглаживания.

## 15.12.2026 · [От трактира до моста](docs/releases/ALDER_PASSAGE.md)

Добавлены свет на мостовой, фонари и трава у переправы, сопровождение героя и предварительная цена шага. Изменены походка и остановка. Сервер по-прежнему проверяет движение.

## Alder Ford · Move from the hotbar · 2026-12-15

[Player controls](docs/releases/ALDER_MOVEMENT.md) · Pick a destination directly from the movement budget or the exploration bar. Show server refusals in fullscreen and cancel targeting on turn handoff.

## Alder Ford · Materials and poses · 2026-12-15

[In-game comparison](docs/releases/ALDER_VISUAL_REVIEW.md) · Preserve Blender textures and tints on the inn, refine idle poses, clothing and local lighting. Visual review remains open.

## Alder Ford · Village rendering and starter figures · 2026-12-15

- Resolve Ultra at up to twice the output width and height, improve shadows, lighting, foliage and the response of cobbles to weather. Lower the camera on outdoor approach.
- Use the existing character creator rigs for two legacy village PCs with matching ownership. Derive initial cosmetics from their visible markers and preserve saved looks.
- [Visual checks and limits](docs/releases/ALDER_BUILDINGS.md).

## Alder Ford · Modular buildings · 2026-12-15

- Integrate both owner house libraries, six editable recipes and eight multi-node market stalls.
- Add a floor plan, wall and gable tools, roof cutaway, door hinges, undo and multiplayer persistence. Validate parts and resolve ground-floor collisions on the server.
- [Evidence, limits and manual checks](docs/releases/ALDER_BUILDINGS.md) · MANUAL_ACCEPTANCE_PENDING.

## Unified R9.4 · 2026-12-15

- Integrate R9.4 and 56 original kitchen, decor, study and market models with the shared village. Include 97 catalogue entries and 107 model variants.
- Add upstairs rooms, eight seats, transactional loot, floor-aware targeting and observation. Avoid loading ground-floor geometry for upstairs-only moves.
- [Verification, limitations and rollback](docs/releases/INN_ROOMS.md) · MANUAL_ACCEPTANCE_PENDING.

## R9.4 · 2026-12-15

[Ancestry faces and hair](docs/releases/R94_LINEAGES.md) adds six face profiles per ancestry, sex-specific material atlases, body and ear shaping, sculpted locks, braids and curls. The editor and table share the updated looks. Added a guard preview, arm IK and pose corrections. Existing appearance indices remain valid with revised rendering.

Published the morning audit, model inventory, editable Blender scenes, rig inputs, hand views and walk previews. Added capture and gallery packaging commands.

## R9.3 · 2026-12-15

[Articulated player figures](docs/releases/R93_FIGURES.md) share a segmented spine, wrist and finger chains, shoulder and leg controls, and a live skeleton overlay. Added fitted clothing, linen and tied hair options, gait export, and a Blender import check. Older appearance indices keep their meanings.

## R9.2 · 2026-12-15

[Class-specific hero looks](docs/releases/R92_HEROES.md) in the creator and on the 3D table. Six outfit choices, six ancestry looks, face sculpting and height and build controls. Stored appearance offsets and class styling are optional for earlier records.

## R9.1 · 2026-12-15

[Alder Ford after the rain](docs/releases/R91_AFTER_RAIN.md) brings five original Blender meshes, shared visual and walkable deck geometry, updated hero finishes, revised light and water, and reproducible visual checks.

## R9 · 2026-12-15

[Integrated Alder Ford catalog](docs/releases/R9_INTEGRATION.md), 51 runtime model variants, shared movement footprints, Dusk cutaway for building, Raider with V8 hands, embroidered cloaks and creature motion.

## Alder Ford · 2026-12-14

[Interactive Dusk inn](docs/releases/ALDER_INN.md) with shared room state, furniture collision and four owner-created dining models.

## Spatial review · 2026-12-14

[Server-backed hero appearances and automatic placement](docs/releases/HERO_FIGURES.md), migration 0059, optional owner-created Raider V5.

## 2026-12-14 · Единая сборка

[Объединены](docs/releases/UNIFIED_BUILD.md) R8 и конструктор героя. Исправлены разрешение типов Three.js, перенос плана и инициативы в копию, конфликт правок мастера, частичное раскрытие врагов и задержка при первом лечении. Временный отказ 3D больше не перезаписывает выбранное качество.

## 2026-12-14 · Проектирование

[Оценка опубликованных сборок](docs/releases/REPOSITORY_ASSESSMENT_2026-12-14.md) и [проект продолжения партии при отказе 3D](docs/design/TABLETOP_SESSION_CONTINUITY.md). Статус проекта PLANNED.

## 2026-12-14 · R8

[Ольховый брод после дождя](docs/releases/R8_VISUALS.md). В 3D появились предпросмотр погоды мастером, публикация для игроков, режим съёмки, четыре профиля качества, отражения реки и новые материалы. Ступени моста учитываются при постановке ног, предмет в одной клетке с персонажем смещается к краю.

## 2026-12-14 · R7.4.2

[Игровой интерфейс EVERDOOR](docs/releases/R742_TABLE.md). Обновлены хотбар, инициатива, карточки действий, окружение, скрытность, подтверждение урона, лист героя и инвентарь. В полноэкранной 3D-сцене портрет открывает лист, а к20 вызывает серверный бросок.

## 2026-12-14 · R7.4.1

[Управление ходом](docs/releases/R741_TURNS.md). Игрок завершает ход своей фигуры. NPC ведёт мастер. Обновлены хотбар, стоимость действий D&D 2014 и 2024, ограничения заклинаний и учёт взаимодействий с предметами.

## 2026-12-14 · R7.4

[Бой в 3D](docs/releases/R74_COMBAT.md). В «Ольховом броде» добавлены прицеливание, визуальные эффекты серверных бросков, шаблоны областей, изменение ОЗ и очередь подтверждения урона. Параметры NPC скрыты по умолчанию. Новых миграций нет.

## 2026-12-14 · R7.3

[Интерактивное окружение](docs/releases/R73_ENVIRONMENT.md). В 3D-режим добавлены разрушаемые деревянные мосты и настилы, огонь по раундам, люстры и переносимые предметы. Перед запуском применить миграцию 0058_environment.

## 2026-12-14 · R7.2

[Скрытность в 3D](docs/releases/R72_STEALTH.md). Обнаружение отдельно для каждого дозорного, настройка укрытия в 3D-мастерской, засада за действие и реакцию. Перед запуском применить миграцию 0057_stealth.

## 2026-12-14 · R7.1

[Ресурсы хода](docs/releases/R71_ECONOMY.md) на хотбаре D&D. Серверный учёт действий и перемещения требует миграции 0056_combat_economy.

## 2026-12-14 · R7.0

[Боевой экран](docs/releases/R7_HOTBAR.md) добавляет на стол настраиваемую панель действий и очередь с портретами.

## 2026-12-14 · Аудит игровой сессии

Добавлены [результаты локальной репетиции](docs/releases/FRIENDS_SESSION_AUDIT.md) и автономный макет очереди ходов и панели действий.
## 2026-12-14 · Макет персонажа игрока

Добавлен [отдельный 3D-прототип](prototypes/player-creator/README.md) с вращением модели, выбором внешности, одежды, класса и предыстории. Основной редактор сохранён. Для крупного плана добавлены объёмные пряди, анимированные веки, новые текстуры лиц и отделка костюмов. [Сравнение версий](prototypes/player-creator/comparison.png).

## 2026-12-14 · Производительность Alder Ford и World Studio

Повторное использование моделей и палитры, локальное обновление высот, ограничитель с накоплением времени, подготовка общего материала пола и отмена устаревших запросов дверей. Добавлены детерминированная проверка в CI, сценарии сравнения и [результаты](docs/releases/PERFORMANCE_ENGINEERING_PHASE_1.md).

## 2026-12-14 · Диагностика Alder Ford

Добавлены [сценарии локального аудита](docs/testing/FORD_LOCAL_AUDIT.md) и замеры подтверждений команд. Профили продукта и правила игры сохранены.

## 2026-12-14 · World Studio · MANUAL_ACCEPTANCE_PENDING

- Added revisioned 3D layouts, GM-only encounter preparation, reusable kits and in-play controls to the opt-in lab. Migration 0055_world_studio adds scene_studios. [Scope and checks](docs/releases/WORLD_STUDIO.md).

## 2026-12-14 · Alder Ford campaign village · MANUAL_ACCEPTANCE_PENDING

- Added the detailed village preset to a designated public laboratory scene. The GM and players share positions, a working inn door and animated NPCs. Existing server permissions protect notes, appearance changes and resource updates.
- Reused immutable character geometry across independent rigs. Reused static editor objects and skipped terrain rebuilds when the relevant map layers did not change.
- Added reproducible [village setup and verification](docs/architecture/SPATIAL_INTEGRATION.md).

## 2026-12-14 · Spatial integration · IN_PROGRESS

- Added an opt-in open-scene Three.js view, shared coordinates, isolated server verification and Classic fallback. No schema migration.
- Added six bestiary appearances, terrain-aware movement and falls, local detail levels, context recovery and the [offline GPU test](docs/releases/SPATIAL_INTEGRATION_AND_PERFORMANCE.md).

## 2026-12-14 · Постановка боя в Ольховом броде

- Волк получил отдельный скелет. У героев появились боевые стойки, замах, уклонение, падение и подъём.
- Состояния тактической встречи отображаются на фигурах. Добавлен переключатель «Кино» / «Обзор».
- Расширен замер времени кадров серией из пяти заклинаний.

## 2026-12-13 · Бестиарий Ольхового брода

- Добавлены шесть авторских шаблонов, редактируемые способности и независимые копии во встречах. Мира получила четыре авторских умения.
- Появились четыре временных состояния, полосы ОЗ, разбивка бросков и разные позы в бою.
- Исправлена блокировка выхода из звонницы спутником. Ускорено движение, сокращены лишние диагонали при равной цене пути.

## 2026-12-13 · Тактические встречи

В [Ольховом броде](prototypes/alder-ford/README.md) мастер может сохранить расстановку противников, бросить инициативу и управлять ходами. Добавлены реакции, выбор целей и областей, концентрация, спасброски от смерти и восстановление незавершённых решений. Локальный режим реализует часть SRD 5.1. Обычная скорость перемещения теперь 3,25 м/с, бег 5,4 м/с.

## 2026-12-13 · Встреча у переправы

В [Ольховом броде](prototypes/alder-ford/README.md) доступны шаг и бег в метрах, свободный d20, проверка ловкости у запертого сундука и локальная встреча с Сумрачным волком. Доступны пошаговые действия, вспышка фонаря, эффекты магии и мирный исход. Текущий ход сохраняется в браузере.

## 2026-12-13 · Портреты и животные

В [Ольховом броде](prototypes/alder-ford/README.md) переработаны глаза, кожа, волосы, воротники, окантовки и швы костюмов. Лошадь, овца и волк получили отдельные цельные сетки и материалы шерсти. Добавлена проверка общей сцены с героями и животными в profile.mjs.

## 2026-12-13 · Объёмная деревня

В [Ольховом броде](prototypes/alder-ford/README.md) две цельные сетки MakeHuman привязаны к походке трёх персонажей. Добавлены пряди, складки, подсветка контуров, тени 2048² и ветви в кронах. Все 21 оставшаяся декорация из плоского каталога получила объём. Сохранены срезы передних стен и открытые двери. Формат локальной карты прежний.

## 2026-12-13 · Детализация Ольхового брода

- Добавлены карты цвета и нормалей грунта, травы и льна, фактура коры и досок, мелкие травинки и прожилки листьев. В моделях Миры, Яна и Руты используются анатомические сетки и текстуры кожи. [Источники CC0](prototypes/alder-ford/materials/README.md).
- Измерены [57 позиций](prototypes/alder-ford/SCALE.md). Исправлены длина кровати, размеры животных, фонтана, крон и других элементов деревни. Пользовательский множитель размера по-прежнему применяется поверх размера модели.

## 2026-12-13 · Масштаб деревни

- Мира и Ян получили новые пропорции, пряди волос и тканые плащи. Обновлены кроны, фактура балок и черепицы, парапет, бочки и камыши.
- В локальной мастерской лодка и весло выполнены в 3D. У берега корпус ориентируется вдоль русла. Формат карты и сохранённая точка установки не менялись.

## 2026-12-13 · У переправы

- Стартовый вид учебной деревни объединяет трактир, мощёную дорогу, реку, арочный мост и двух героев. Мира и Ян получили объёмные лица с текстурами из собственных портретов. Кнопка ♜ возвращает камеру к переправе. В помещении сохранён прежний наклон для точной планировки.

## 2026-12-13 · Alder Ford outlines and terrain

- В мастерской появился инструмент «Контур» с предварительным просмотром, автоматической дверью, окнами и скатами. Контур переносится на сетку перемещения. Обновлены пропорции персонажей, растительность, переходы склонов, грунт, речная поверхность и камни на берегу.

## 2026-12-13 · Alder Ford streets

- В локальной мастерской появились независимые настройки крыши, навеса и цветника. Проверка места учитывает форму фундамента и показывает результат до установки. Обновлены костюмы, листва, освещение и видимость героев за препятствиями.

## 2026-12-13 · Alder Ford cutaways

- Готовые дома и часовня раскрываются на фундаменте в деревне. Изменены масштаб, движение камеры, видимость крон, переходы через порог и выбор состава группы. Добавлен замер интервалов между кадрами в Chromium.
- Houses and chapel now open on their original foundations in the village. Updated scale, camera, canopy occlusion, threshold movement and solo entry. Added a Chromium frame pacing probe.

## 2026-12-13 · Alder Ford floor plans

- Ширина и глубина готовых зданий определяют план. Добавлены перегородки с дверями, два верхних этажа, переходы группы и проверка доступности. Обновлены пропорции, окна, текстиль и лестницы.
- Building dimensions drive floor plans. Added interior partitions, doors, two upper storeys, party transitions and accessibility checks. Updated proportions, windows, fabric and stairs.

## 2026-12-13 · Alder Ford interiors

- В локальной мастерской можно обставить дома и часовню, войти героем, управлять светом, читать книги и открывать сундуки. Обновлены лица, пропорции, фактура одежды и тени.
- The standalone workshop supports furnishing and entering houses and the chapel, switching lights, reading books and opening chests. Updated faces, proportions, fabric and shadows.

## 2026-12-13 · Alder Ford vaults

- Мастерская получила скелетные модели героев, объёмные дома и часовню, арки под настилом моста, подгонку основания к склону и группировку неподвижной геометрии. Добавлены два браузерных сценария.
- The workshop adds skinned characters, volumetric houses and a chapel, vaulted bridge decks, blended foundations, static batching and two browser scenarios.

## 2026-12-13 · Alder Ford light and silhouettes

- В мастерской обновлены персонажи, деревья, дороги, берега, мост и фасады. Выбор крыши хранится в карте. Добавлены закат, подсветка окон и приближение к курсору.
- The map workshop updates characters, trees, roads, banks, bridges and facades. Roof choices persist with each map. Added sunset, warm windows and pointer-relative zoom.

## 2026-12-13 · Alder Ford in motion

- В локальной мастерской появились походка и дыхание героев, течение, ветер, осадки, дым и искры. Камера сглаживает движение. Стены можно протягивать, объединять пристройки и менять отделку.
- The standalone workshop adds animated figures, flowing water, wind, precipitation, smoke, sparks and camera easing. Drag walls, join wings and choose wood or masonry.

## 2026-12-13 · Alder Ford levels

Added sculpting, linked stair landings, a cutaway view, a searchable object library and local three-level JSON maps. The v3 prototype can import v2 layouts.

## 2026-12-13 · Alder Ford workshop

Full-board terrain brushes, rooms, movable starting positions, JSON map import/export and new original fantasy art in the standalone prototype. The v1 save is left untouched.

## 2026-12-13 · Alder Ford

Added an isolated [isometric editor and play prototype](prototypes/alder-ford/README.md) with local saves. No changes to the deployed tabletop or campaign schema.

## 2026-12-13 · Gameplay First 2.1

- Keep a newly saved personal prefab selected when an older library response arrives late.
- Respect Retry-After on HTTP 503 fog reads, expose recovery on the advanced player table and record queue counts and wait time on refusal.
- Verify protected pixels after automatic and manual recovery. [Evidence and limitations](docs/playtest/GF19.md) · [Playtest form](docs/playtest/MANUAL_PLAYTEST_FEEDBACK.md).

## 2026-12-13 · GF18

- Settle a pending roll on the matching server result even if the acknowledgement times out. Only the submitting socket receives its request ID. Keep explicit idempotent retry for unresolved outcomes.
- [Reproduction, load evidence and playtest steps](docs/playtest/GF18.md).

## 2026-12-13 · Gameplay First Phase 2

- Split shared-IP traffic into bounded gameplay budgets with independent session checks. Consume authorized initiative events directly. Stop loading hidden adventure panels and refreshing personal catalogs on party edits.
- Bring player status, token selection, quick NPCs, trash and turn tracking to the simple table. Give the player more room for the map. Warn about background aspect changes and explain the next step after publication.
- Space new tokens near the edge of multi-floor maps. Disable dice retries until the table reconnects after a role change.
- [Rehearsal, limitations and owner checks](docs/playtest/GAMEPLAY_FIRST_PHASE_2.md).

## 2026-12-13 · Gameplay First

[Gameplay First](docs/playtest/GAMEPLAY_FIRST.md) · локальная игра по HTTP, простой стол, материалы и время суток. [Третий удар](docs/playtest/THIRD_BELL.md) для 2–3 игроков. Живая проверка открыта.


## EVERDOOR Alpha Consolidation

- Merged the gameplay and Map Studio R6.2 histories, including playable floors, campaign media, Character Studio and both D&D editions.
- Moved Simple Mode tools beside the board, kept map sharing in the header, and added per-player delivery and floor status for the GM.
- Reconciled the PostgreSQL migration journals by timestamp and checksum. Both historical `0048` and `0054` migrations retain their original contents and receipts. [Release verification](docs/releases/ALPHA_CONSOLIDATION.md)

## EVERDOOR Rebuild · First multiplayer session

- Added the simple tabletop, explicit map sharing, an image launcher, and separate player map delivery and visibility states.
- Campaign creation separates the initial vision policy from the rules package. Migration `0054` records the new campaign setting and leaves historical campaigns on their existing visibility policy. [First-session report](docs/releases/TABLETOP_FIRST_SESSION_RECOVERY.md)

## EVERDOOR Rebuild · Fighter progression execution

- D&D 2014 and 2024 `0.6.0` packages support Fighter advancement through level 5, with a saved player plan, server-side preview, GM confirmation, ability increases and correction history.
- Campaign lobby settings offer a same-edition migration preview and can apply the full 0.4.0 → 0.5.0 → 0.6.0 path atomically. [Coverage and verification](docs/releases/REBUILD_R52_PROGRESSION_EXECUTION.md)

## EVERDOOR Rebuild · class progression and package migration

- Added a Hearth class reference, declarative level schedules, and 480 structural checks for D&D 2014 and 2024. Fighter advancement retrieves XP and Hit Dice from the shared model.
- Added a campaign-owner preview and transactional 0.4.0 → 0.5.0 migration for each D&D edition. Historical pins, equipment, and token links are retained. [Verification](docs/releases/REBUILD_DATA_DRIVEN_TRACKS.md)

## EVERDOOR Rebuild · R5.2 cards and Fighter level three

- Open weapon and prepared spell cards from the playable character sheet and token actions. Supported attacks resolve against a map target through the server and use the existing GM damage review. [Workflows and coverage](docs/releases/REBUILD_R52_ACTION_CARDS.md)
- Added D&D 2014 and 2024 `0.5.0` packages with Fighter level three, an explicit Champion selection, edition-specific features, and a GM correction back to level two. [Advancement and coverage](docs/releases/REBUILD_R52_FIGHTER_CHAMPION.md)

## EVERDOOR Rebuild · R5.2 gameplay slice

- Added separate D&D 2014 and 2024 `0.4.0` packages with Fighter advancement from level one to two, authoritative advancement history, GM correction, and Action Surge recovery. Historical package pins retain their digests. [Verification and limits](docs/releases/REBUILD_R52_FIGHTER_ADVANCEMENT.md)
- Run basic ability checks, skills, and saving throws from the playable D&D sheet. A collapsible action journal shows saved results.
- End Concentration and cancel unresolved saves when a sheet or linked token reaches zero hit points, or the sheet is archived. The supported self-cast Shield of Faith bonus ends with its source. Migration `0050` cleans up legacy records. [Gameplay checks](docs/releases/REBUILD_R52_CHARACTER_WORKFLOWS.md)
- Rotated credentials for three auxiliary environments and verified backups, restores, preserved data and fresh application connections. [Redacted operations report](docs/releases/REBUILD_R52_SECURITY_REMEDIATION.md)

## EVERDOOR Rebuild · parallel delivery

- Compressed the play-sheet header and localized edition-specific action, skill, spell, and equipment labels while preserving authored content.
- Linked supported damage rolls to a stored board hit. GMs can edit, apply, or dismiss the proposal. Repeat requests cannot reapply the same damage.
- Added persistent Concentration, separate Inspiration behavior for each edition, and a starting Spellbook for new Wizard kit approvals in both `0.3.0` packages. [Gameplay scope and checks](docs/releases/REBUILD_R4_R51_GAMEPLAY_CLOSURE.md)
- Published the protected fog experiment and the standalone 2D and 2.5D Map Studio prototype on independent branches. [Publication manifest](docs/releases/GITHUB_PUBLICATION_MANIFEST.md)

## R6.2 Map Studio · playable buildings and environment

- Add revisioned building outlines, floors, stairs and roofs to Map Studio. Publish separate fog, geometry and lighting scopes and move an existing token between levels using a server-validated stair command.
- Introduce the green Map Studio workspace, vertical tools, floor and layer controls, and fullscreen editing. Add tapered paths with editable shoulders and controlled vegetation scattering.
- Add 17 original media resources while preserving all 33 R6 entries and their immutable versions. Record the browser authoring and play scenarios under the R6.2 release.

## R6 Map Studio · production media library

- Store artwork variants once by SHA-256 and pin their immutable versions from map revisions. Added private uploads, a shared built-in catalog, version history, thumbnails, filters, favorites and recent use.
- Added 33 original objects and surfaces across five sets. The editor supports preview, drag-and-drop and replacing artwork on selected instances. [End-to-end verification and recordings](docs/releases/R6_PRODUCTION_MEDIA_LIBRARY.md)

## R6 Map Studio · editable examples

- Added a one-floor road inn assembled from individual rooms, doors, props, and light sources. Forest, tavern, and village examples can be saved and exported as editable maps in either projection. [Verification](docs/releases/R6_MAP_STUDIO_EDITABLE_EXAMPLES.md)

## R6 Map Studio · expanded prototype palette

- Added river shingle, terracotta floor tiles, and clay roof shingles. Chromium verified placement, both projections, and reopening the saved drawing. [Evidence](docs/releases/R6_MAP_STUDIO_EXPANDED_PALETTE_REPORT.md)

## EVERDOOR Rebuild · R6 Map Studio preparation

- Added a material library with six original repeatable surfaces. The prototype applies them to the map, floor, room, or roof in both projections, preserves versioned references in local drawings, and supports retrying failed loads.
- Specified compatible reading, authorization, deduplication, and recovery for a future server media library. [Media design](docs/architecture/R6_MAP_MEDIA_LIBRARY.md)
- Built a standalone browser prototype for multi-floor plans with wall openings, linked stairs, footprint-bound roofs, materials, both map projections, undo, local persistence, and independent copies.
- Documented the proposed building and media models and added art references for five environments. [Prototype and verification](docs/releases/R6_MAP_STUDIO_PREPARATION_REPORT.md)

## EVERDOOR Rebuild · R3 / R4 / R5.1 verification

- Added automatic token vision from pinned characters, explicit GM overrides, drawable light and fog areas, and replayable editing history. Profiled the approved map output through PixiJS.
- Refined the play layouts, added shared browser favorites and map target selection, and extended both D&D editions with pinned `0.3.0` creation packages and GM-confirmed typed damage.
- Recorded two complete 32-step Chromium journeys, verified the three sheet layouts across 96 viewport and locale combinations, and measured a 20-minute private fog session. The 350 ms latency target remains open.
- Separated the D&D play sheet from its editor, arranged the three play layouts around the same saved sheet, and wired checks and saves to the existing rules actions.
- Recorded browser timings for private fog from token movement through texture readiness, PixiJS rendering and the next animation frame. [Verification and open criteria](docs/releases/REBUILD_R3_R4_R51_CLOSURE_REPORT.md)

## EVERDOOR Rebuild · R2.1, R3, R4 and R5.1

- Moved scene visibility controls into the tabletop header and put improvisation actions on the map. Added fill, token focus and camera restoration. The first map sets the aspect of an empty new scene.
- Updated both scene revisions after activation so the GM can return players to the previous scene during a delayed scene list refresh.
- Added opt-in illumination-aware projections and manual fog regions. The tabletop stores personal character drafts and sheet preferences, and Hearth includes independently pinned level-one packages for the two D&D editions. [Owner decision](docs/releases/REBUILD_R2_C0_OWNER_DECISION_2026-12-06.md) · [Current checks and scope](docs/development/CURRENT_EXECUTION_STATE.md)

## EVERDOOR Rebuild · R2, D0 and C0

- The tabletop switches between three GM and two player layouts on the same connection. It exposes the existing lighting and fog controls directly and supports live editing of initiative, personal dice, and session materials.
- Hearth offers separately pinned 2014 and 2024 D&D foundations with shared server-side checks. Three new Character Studio designs are available in the separate C0 prototype. [Tabletop report](docs/releases/REBUILD_R2_TABLETOP_REPORT.md) · [D0 report](docs/releases/DND_DUAL_EDITION_FOUNDATION_REPORT.md) · [C0 options](docs/design/CHARACTER_STUDIO_REDESIGN_OPTIONS.md)

## EVERDOOR Rebuild · R0–R1

- Recorded the owner’s rejection of `23d9132` and reproduced first-use workflows in an isolated campaign with GM and Player roles.
- Added review-only tabletop and Character Studio prototypes, the D&D edition conformance matrix, and implementation gates through R8. [Evidence and prototypes](prototypes/rebuild-r1/README.md) · [Rebuild roadmap](docs/product/EVERDOOR_REBUILD_ROADMAP.md)

## Core Experience Recovery · IN_PROGRESS

- The stability pass adds direct light manipulation in both projections and persistent lighting history alongside obstacles. Filled chest recovery retains current loot and access. An open loot panel now reports removal instead of silently switching to another placement. The Third Bell playtest comes with a short player brief. [Stability report](docs/releases/CORE_EXPERIENCE_RECOVERY_FINAL.md)

- P3 adds persistent per-GM obstacle history with revision guards and atomic restoration, plus an on-canvas preview and confirmation for moving straight walls with their openings. The obstacle inspector can be collapsed, and light sources can be positioned by clicking the map and restored in the lighting editor. [P3 scope and evidence](docs/releases/CORE_EXPERIENCE_RECOVERY_P3.md)

- P2 puts preparation, scene settings and layers above the map in compact menus, with a vertical map toolbar and themed controls. The live library and side panel retain their widths and visibility on reload.
- Drag a selected wall or opening, adjust its endpoints, and choose whether removal leaves a gap or fills it. The server updates adjacent wall segments in the same transaction and checks the geometry revision. Map Studio publications link their authors back to the source project.
- Door Studio now shows selectable thumbnails for its original illustrations and visual components. [Scope and evidence](docs/releases/CORE_EXPERIENCE_RECOVERY_P2.md)

- Doors and windows can cut directly into a tabletop wall. Click the wall for a standard opening or drag along it to choose the width. The server saves the split wall and opening in one transaction.

- Added on-canvas deletion, recovery, selection, and properties for tokens and placed objects. Added a rapid NPC placement workflow.
- Added a live session library, selective clues, manual character sheets and campaign-scoped items. The GM can run the tabletop without a ruleset lock.
- Added configurable campaign doors, including private custom image uploads. Existing door art is preserved on upgrade. Migrations 0043–0045 cover recovery data and standalone manual characters.
- Moved the obstacle tools off the map surface and added click-to-click drawing for walls, doors and windows alongside the drag gesture.
- Improved desktop panel sizing, canvas focus, and navigation back to the current game. [Owner observations and verification](docs/releases/CORE_EXPERIENCE_RECOVERY_REPORT.md)

## Character & Item Studio Professional · MANUAL_ACCEPTANCE_PENDING

- Added visual item authoring, immutable published revisions, and three compatible expedition rules packages with configurable slots, currencies and item properties.
- Added inventories, containers, equipment modifiers and item actions with server-side receipts and an item journal. Character sheets support a portrait, biography, a column preference and dedicated inventory and equipment tabs.
- Added closed and audience-scoped loot, independent adventure chests, a bilateral trade and a merchant with stock and ledger-backed transactions. The tabletop connects to these tools through the token panel and map.
- Added PostgreSQL migrations 0039–0042. [Release evidence, constraints and owner walkthrough](docs/releases/CHARACTER_ITEM_STUDIO_PROFESSIONAL_REPORT.md)

## Tabletop Professional · MANUAL_ACCEPTANCE_PENDING

- Added searchable adventure transitions and distinct paths between the same nodes. The owner fixture includes a 36-node coastal adventure.
- Added a token context HUD, overlapping-token selection, named markers, auras, local appearance presets and on-table linked character actions.
- Added multi-point movement with transactional collision checks, five area shapes with versioned target preview, token transfer and party camera centering. Migration 0038 stores token appearance and permits the new area kinds.
- Corrected scene grid inputs that rejected valid existing opacity and distance values. Captured a previous-build comparison, two-player fog profiles and actual session recordings. [Evidence and owner review](docs/releases/TABLETOP_PROFESSIONAL_REPORT.md)

## V0.5.1 · Product Maturity

- Added independent return paths to the adventure graph and routed backward links around adjacent cards. Added a measured browser scenario and the permanent [Competitive Depth Gate](docs/product/COMPETITIVE_FEATURE_MATRIX.md).

- Added shared navigation, project history and favorites, direct links to personal character sheets and a populated two-adventure review workspace.
- Added library views, editable dossiers, a placement canvas, graph ports, material drops, chapter movement and recoverable authoring drafts.
- Moved live direction into a resizable panel. Added a player journal, document presentation, independent material import and read-only release comparison. PostgreSQL migration 0037 supports campaign preparation before installing an adventure.
- Optimized drag rendering on large maps with illustrated props and measured both movement and projection switching against the same baseline. [Report and remaining limits](docs/releases/V0.5.1_PRODUCT_MATURITY_REPORT.md)

## V0.5 Foundation · подготовка и проведение приключений

- В личной библиотеке появились редактируемые материалы, история версий, привязка карт и шаблонов персонажей.
- В Adventure Builder доступны граф, линейная структура, альтернативные переходы, проверка и публикация версии.
- В лобби и за игровым столом ведущий может раскрывать материалы группе или отдельным игрокам, запускать столкновения, изменять задания и вести хронику.
- Добавлен редактируемый демонстрационный караван. Для обновления базы применяются миграции 0034–0036. [Отчёт и перенос на стенд](docs/releases/MASTER_STUDIO_ADVENTURE_BUILDER_FOUNDATION_REPORT.md)

Владелец принял все 12 пользовательских критериев Map Studio V0.7.1 на сборке `c59660f`. Рабочая интеграционная ветка включает принятую мастерскую. [Решение и границы приёмки](docs/releases/MAP_STUDIO_OWNER_ACCEPTANCE_2026-12-04.md)

## Unreleased · Map Studio V0.7.1

- Edit saved elements in both projections with a shared selection, transform handles, contextual properties, grouping and undo.
- Edit room boundaries, attached openings, terrain strokes, roads, water and lights. Place editable buildings from five kits.
- Import project-owned raster artwork, apply materials to individual instances and export a checksummed project. Compare published revisions and apply compatible cosmetic changes to inactive draft scenes.
- Add paired illustrations, camera cutaway, browser evidence and rollback instructions. [Report](docs/releases/MAP_STUDIO_ADVANCED_AUTHORING_REPORT.md)

## Unreleased — Map Studio Foundation

- Add a personal map library, revisioned drafts, layered 2D and 2.5D editing, and four editable examples.
- Publish independent scenes using the existing collision, door, lighting and visibility systems.
- Add original procedural map materials and objects with depth sorting and token-aware roof cutaway.

## Universal Rules Engine & Homebrew Studio · 2026-12-04

- Added typed rules, server-authoritative actions with recorded draws, transactional costs and effects, and replay for the GM.
- Added private versioned libraries, a visual authoring studio, seeded simulations and pinned campaign creation. Historical V1 packages remain playable.
- Added PostgreSQL migration 0030, browser coverage and three-resolution evidence. [Release report](docs/releases/V0.4_RULES_ENGINE_HOMEBREW_REPORT.md)

On 4 December 2026 the owner accepted eight Hearth user-experience criteria on build `0481e4f`, including a complete two-player session. Fog P95 and Windows Recovery remain open engineering criteria. [Owner decision](docs/releases/OWNER_ACCEPTANCE_2026-12-04.md)

## Unreleased — Visual production

- Ship the illustrated door gallery and motion controls, a persistent campaign lobby, role-specific tabletop controls and two schema-driven character journal designs.
- Add a read-only GM preview using the selected player’s server projection and optimize personalized fog rendering. [Evidence and acceptance](docs/releases/VISUAL_PRODUCTION_REPORT.md)

## Unreleased — EVERDOOR Product Experience

- Add Hearth sign-in, illustrated Campaign Doors, archive/restore and a role-aware lobby with chat, invitations and Character Studio.
- Group GM preparation controls, keep the map central in the Player Tabletop and open campaign sheets directly from linked token resources. Add character ownership and archive controls using existing permission-checked commands.
- Add the original **На краю прилива** adventure for the closed HTTPS acceptance stand, the three-context Playwright journey and the owner playthrough. [Private Alpha report](docs/releases/PRODUCT_EXPERIENCE_ALPHA_REPORT.md)

## Unreleased — private tabletop scenes and Character Studio

- Align server LOS with the rendered token anchor and check the whole entity footprint. Reconcile current token and object snapshots after reconnect.
- Persist explored cells per player, authorize private map pixels server-side, add day/night lighting and let players operate reachable standard doors.
- Edit campaign sheets with revision and field permissions, submit personal templates and approve them through Character Studio. Link tabletop tokens to an authoritative shared character resource.

## Unreleased — Windows recovery startup

- Load Sharp only when image inspection or thumbnail generation is requested.
- Stop the Pixi render ticker while Socket.IO is disconnected and resume it after reconnect; offline updates still render one frame.

## Unreleased — dependency security

- Override transitive `cross-spawn` and `ws` to patched releases after CI audit advisories; workspace audit is clean.

## Unreleased — V0.2 server-authoritative LOS projection

- Add per-token vision radius and a GM visibility policy with optimistic revisions. A scene background image must be explicitly shared in full before LOS can be enabled.
- Filter Player token/object snapshots, initiative, pointer events and direct image/thumbnail access through one server projection. During LOS, realtime sends safe invalidations and clients reload the current authorized snapshot.
- Add two-Player PostgreSQL coverage for distinct sources, door transitions, full-map policy and disabling LOS. The feature remains in progress: persistent fog, partial map delivery, lighting, Player door actions and full browser acceptance are not included.
- Preserve the complete scene-policy response when enabling obstacle movement so an idempotent retry returns the same settings as the original command.

## Unreleased — V0.3 Character Persistence

- Persist personal templates, exact campaign package locks, admission snapshots and independent campaign characters. Make approvals, receipts and membership revocation transactional. [PR 02 result](docs/releases/V0.3_PR_02_RESULT.md)

## Unreleased — V0.3 Character Core

- Add isolated character contracts, validation of built-in package pins, and bounded deterministic calculations for two original demonstration packages. [PR 01 result](docs/releases/V0.3_PR_01_RESULT.md)

## Unreleased — V0.2 server-authoritative movement

- Add a versioned GM scene setting that enables anchor-path collision checks for single and group moves. Preserve existing movement by default.
- Apply current door state in the movement transaction, reject blocked groups atomically, and keep obstacle details out of Player denials.
- Add practice tokens to the local vault, plus collision boundary tests, PostgreSQL race coverage, a two-session Chromium scenario and a reproducible profile. [PR 2 result](docs/releases/V0.2_PR_02_RESULT.md)

## Unreleased — platform integration

The integration hardening update makes membership-revocation browser failures easier to locate, preserves failed Playwright artifacts, and restores the Drizzle snapshot baseline after `0022_scene_geometry`. [Migration policy](docs/development/LOCAL_SETUP.md#drizzle-migration-baseline)

## Unreleased — V0.2 scene geometry

- Add versioned scene obstacles, closed-segment geometry operations, transactional GM authorization and current-audience invalidation. Scene and campaign copies get independent obstacle IDs.
- Add the GM's wall, door and window tools and a separate local vault demo. Door state and secrecy are saved independently.
- Record the Map & Scene Editor design, visual lighting scope and the owner's branch-development exception for V0.2.

## Unreleased — owner review, campaign preparation and V0.2 plan

- Record the positive solo owner review and the source SHA of its available local stand. Track the evidence required for the GM and two-player session and target operations.
- Document planned Master Studio and Adventure Builder, including optional preparation, reusable libraries, independent campaign state, world revisions and explicit selection of events for canon.
- Detail V0.2 verification for shared geometry, visibility and fog, current permissions, retries, reconnect and PixiJS on large maps within the existing release scope.

## Unreleased — owner quick start and item design

- Document local owner access, safe demo setup and the separate GM and two-player acceptance session.
- Record planned Inventory & Equipment, Trading and Loot. Keep the existing release sequence and identify Master Studio as the next design topic.
- Record the initial Russian-speaking market and open legal questions as discussion material.

## Unreleased — hardware profiles, closed HTTPS and manual acceptance

- Verify real GPU profiles and browser WebGL context restoration. Keep the canvas reachable with long layer lists and defer token editor fields until the first expansion.
- Drain unresponsive WebSocket peers within the shutdown window. Exercise HTTPS, database outages, authorization and restart recovery in isolated Compose.
- Prepare an owner-run local HTTPS stand, Amber seed, verified backup/restore, read-only media inventory and receipt timer templates.
- Record Character Studio as `PLANNED` and provide a GM and two-player acceptance checklist.

## Unreleased — RT-RETRY final fixes, SEC-OPS and PLAY-GESTURES

- Recover a committed token copy after source deletion and a scene copy after source archive. Recover a committed campaign copy before opening source files. Verify pruning concurrent with replay.
- Redact filesystem and database failure details from application logs. Keep PostgreSQL operational diagnostics while suppressing ordinary SQL errors in the server log. Scan both streams with the canary and profile bounded uploads with real image dimensions.
- Cancel interrupted canvas gestures, scale line and freehand points when resizing, restore scene creation focus and refresh the authorized snapshot after history conflicts.
- Record planned Player Tabletop and NPC social relations, commercial hypotheses and the PERF-GPU/OPS follow-up.

## Unreleased — RT-RETRY Part II

- Add 90-day REST receipts and optional `Idempotency-Key` for token, object, scene and campaign create/copy, and asset upload. Store result IDs and check current access on replay.
- Show an unknown outcome on the campaign list and tabletop, and preserve the original request when scene activation or a realtime token update follows a committed write.
- Add PostgreSQL tests for concurrent replays, role changes, expiration and file rollback. Extend browser coverage for lost responses, resource snapshots, and token replay after API restart.
- Keep the batch key after a partial upload and refresh the asset list from the server. Use a receipt for the file upload stage of the scene background action.
- Record owner-approved Campaign Lobby and GM Screen requirements as `PLANNED`, separate proposed architecture, and align the brand, roadmap, product vision and audio/atlas notes. No UI or later feature implementation is included.

## Unreleased — V0.1.1 RT-RETRY (in progress)

- Add scoped, digest-bound retry IDs to public/private chat and dice; replay returns the original row/result after current authorization and does not republish an event.
- Add explicit in-memory chat/dice recovery actions and outcome-unknown copy for optimistic resource adjustment; no blind automatic retries.
- Add migration 0020 and an isolated PostgreSQL Socket.IO fault-injection scenario. Remaining create/copy/upload families are not yet covered; RT-RETRY remains `IN_PROGRESS`.
- Record approved future Campaign Doors, lobby, access-key metaphor and marketplace direction as `PLANNED`; no V0.1.1 UI or backend implementation.
- Prepare a finite SEC-OPS + PLAY-GESTURES validation package.

## Unreleased — V0.1.1 CMD-ACL (automated tests passed)

- Move token, scene, campaign, membership/invitation and asset command authorization and required audit writes into lock-compatible PostgreSQL transactions; retain existing movement and realtime publisher paths.
- Add [endpoint authorization matrix](docs/security/COMMAND_AUTHORIZATION_MATRIX.md), finite deferred RT-RETRY scope, and approved EVERDOOR brand direction (`PLANNED`).
- Add 20 dedicated PostgreSQL authorization, race, rollback, media privacy, filesystem-compensation and local profiling scenarios.
- Pass the complete Ubuntu 24.04 workflow, including all PostgreSQL regressions, Pixi preview and Playwright 9/9, on [CI run #196](https://github.com/Jerry93Sky/NRI/actions/runs/46014338206). V0.1.1 remains `IN_PROGRESS` pending manual and operational gates.

All notable project changes will be recorded here.

## Planned architecture and roadmap

- Document versioned rules packages, a minimal format for Character Studio, Homebrew, encounter automation and deterministic world simulation. Add dependency diagrams, licensing gates and release evidence from V0.1.1 through Marketplace. The active V0.1.1 implementation and acceptance scope still apply.

## Unreleased — V0.1.1

### Foundation stabilization

- Authorize transient pointers and scene settings/activation notifications against current sessions, campaign membership, roles and scene state. Draft pointers reach managers only; stale scene revisions are suppressed, and scene/control notifications now refresh authorized snapshots.
- Lock campaign join against concurrent access changes, minimize membership notification payloads, and rejoin after a delayed removal notice when the user has already been re-invited. Keep the personal removal signal deliverable after membership deletion.
- Add PostgreSQL and Socket.IO RT-ACL barriers for pointer demotion, scene-update removal, scene snapshots and role-scoped draft delivery. Measure pointer fanout at 1/4/8 senders and chat/dice ACK impact on loopback; production capacity remains unverified.

- Recheck active sessions, membership, role and scope for private chat, hidden dice, initiative and token-note packets. Authorize chat/dice writes and successful acknowledgements, and preserve participant-only history.
- Scope initiative to the active scene, commit audit and state together, and invalidate old projections on scene/visibility changes. Migration `0019_initiative_scene_scope` preserves legacy entries and stops unscoped trackers.
- Add 15 PostgreSQL private-channel regressions, Chromium role/snapshot and ownership/replay coverage, focused fanout measurements and the remaining V0.1.1 closure gates.

- Run Playwright on Ubuntu 24.04 after the Ubuntu 26.04 runner failed to fetch Chromium dependencies from the Microsoft APT repository.
- Route single Socket.IO moves and REST group moves through one PostgreSQL transaction for authorization, version checks, atomic writes and audit records. Reject positional updates to locked tokens, and authorize live movement delivery after commit.
- Add 23 PostgreSQL movement regression scenarios to CI, including lock-ordered authorization races, private conflict projections and rollback without realtime events.
- Make scene-object delete/restore and permanent own-drawing cleanup transactional. Synchronize scene, layer and object checks with competing writes and authorize lifecycle event recipients after commit.
- Add 28 PostgreSQL object lifecycle scenarios and extend Chromium coverage for versioned Undo/Redo and history isolation across workspaces.
- Authorize ordinary object and layer events after commit. Suppress stale upserts, send ID-only removals and reload current authorized snapshots on layer changes. Add a 24-event audit, 20 PostgreSQL regressions and Chromium replay checks.
- Record loopback P50/P95, payload sizes and SQL for 1–50 objects and up to eight sockets. Document the planned Dark Tavern RPG, Sound & Atmosphere and Adventure Atlas concepts.

- Split Fastify assembly, feature routes, realtime session and room management, and privacy projections into modules. Isolated frontend scene synchronization and a shared versioned history.
- Disconnect socket sessions on logout and rotation. Update room access on role changes, archive campaigns without leaving live subscriptions, and restrict owner-note delivery to the current member.
- Add versioned tabletop Undo/Redo for token movement and supported token/object edits, plus recoverable and atomic scene object lifecycle. Migration `0018_scene_object_recovery` extends existing databases.
- Fix production Pixi initialization. Reuse token display nodes and scope redraws to changed layers. Record measured profiles A, B and C.
- Add alpha HTTPS containers, controlled migration, graceful shutdown and local metrics. Verify quiesced backup/restore with Amber and add retention controls.
- Verify the playable demo on a clean local seed and add GM/Player acceptance steps. CI includes dependency, tracked-secret, operational and production renderer checks.

- Added an original three-scene “Amber Crossing: The Lantern Vault” demo seed with procedural map and portrait assets, hidden GM content, system-neutral resources, and a facilitator guide/provenance register. The seed is additive, idempotent, and refuses non-loopback or non-`nri_dev`/`nri_demo` databases.
- Added Owner/GM campaign copying with independent scene/layer/object/token/asset IDs, copied image bytes under new storage keys, preserved draft and GM content, no copied memberships/chat/live initiative, and cleared owner-specific token assignments/notes. Dedicated two-context Playwright coverage verifies copy relationships and Player denial.

- Fixed token dragging under fitted/zoomed canvases by converting pointer deltas back into scene coordinates. Isolated Chromium coverage now drags a token one grid cell and verifies the Player canvas receives the updated projection.
- Extended the isolated three-client Chromium scenario to take the Player offline and online, verify the connection recovers, and verify campaign realtime chat delivery after rejoining.
- Expanded multiplayer browser and API coverage for three-client public/private chat, public d20 results, GM-only hidden rolls, and GM-controlled initiative start/advance/stop, including hidden current-turn filtering for Players and Observers. Hidden dice results persist with an explicit visibility flag and emit only to the campaign GM room; Players cannot request them. Chat/dice socket listeners bind before campaign room joins, persisted history merges with realtime arrivals, and campaign-scoped payloads plus stale-request guards keep data isolated when switching campaigns. Playwright checks the cleared chat/dice state in a second campaign after late old history arrives. Raised the signup limiter only in test mode so all browser scenarios can share one isolated API process.
- Added per-scene grid, map size, distance, and camera settings with optimistic versions and a migration that preserves existing scenes.
- Added active player scenes and GM-only drafts, scene duplicate/archive/restore/reorder flows, and server filtering for player scene and token snapshots.
- Added regression coverage for scene privacy, stale edits, activation, fallback, and recovery to the multiplayer smoke runner.
- Added non-empty Vitest suites for server scene access policy and web camera zoom math; removed `--passWithNoTests` from all package test scripts.
- Lazy-loaded the Pixi tabletop; current measured web entry and canvas chunks are documented in the V0.1.1 acceptance report.
- Localized scene preparation actions, settings, camera controls, and canvas hints in Russian and English.
- Added map-based grid calibration with two-point measurement, cell-count sizing, and unsaved cell-size/offset preview; mapped Playwright coverage now passes; owner manual calibration review remains pending.
- Added a temporary multi-segment ruler using scene grid scale and units; measurements are not persisted as scene objects. Added R/F/Escape shortcuts for ruler, fit-to-scene, and clearing active canvas tools; shortcuts ignore text and form inputs.
- Added GM drag-box token selection using map-space token bounds; S activates selection, and Escape clears the temporary tool state.
- Added four scene layers, versioned layer/object APIs, scene duplication with independent layer/object IDs, and player-safe projections for GM-only content.
- Added a basic layer panel with active-layer selection/order, visibility/lock controls, rectangle/ellipse creation, active-layer canvas dragging/resizing, object visibility/lock, rotation, opacity, z-order, same-scene layer move, duplicate and delete actions; shapes render on the canvas.
- Added Pixi asset-texture tracking and release for assets no longer used in the current scene. A focused Chromium scenario confirms an image-backed token is fetched again after leaving and returning to its scene; load, FPS, memory, and hardware texture-limit measurements remain open.
- Added campaign-library image insertion as editable scene objects and lazy Pixi texture rendering through the existing campaign-scoped asset endpoint. Browser acceptance of this flow remains pending.
- Added localized creation and editing of text scene objects with Pixi text rendering; browser acceptance remains pending.
- Added selectable layer-list scene objects and single-object in-app copy/paste with Ctrl/Cmd+C and Ctrl/Cmd+V. Pasting creates a new versioned object on the active editable layer and reuses campaign asset references.
- Added Shift/Ctrl/Cmd multi-selection and atomic copy/paste for up to 50 scene objects. The server validates every source version, creates independent objects in one transaction, and preserves hidden-object visibility; stale sources return a conflict without partial copies.
- Fixed invitation acceptance by only setting JSON content type when a request has a body. Added a two-context Playwright privacy scenario and made it part of CI; broad browser workflow coverage remains open.
- Added GM single- and multi-token copy/paste. The server validates campaign membership, all source versions, and the same-campaign destination before atomically creating up to 50 new IDs; copies clear owner assignment/private owner notes. Stale group copies create no partial tokens.
- Extended the two-context Playwright privacy scenario to verify a copied hidden GM object stays hidden when placed on the player-visible Objects layer.
- Added bounded full decoding for uploaded PNG/JPEG/WebP assets and rejects truncated pixel streams; unit and isolated API smoke coverage exercise the decoder.
- Updated the CI checkout and Node setup actions to Node 24-compatible releases; disabled setup-node's implicit package-manager cache.
- Added an ephemeral shared pointer with server-checked campaign membership, active-scene/draft privacy, scene-bound validation, and per-socket rate limiting; the browser suite verifies delivery to the Player context.
- Remediated moderate i18next GHSA-6jcc-5g8w-32mx and esbuild GHSA-67mh-4wv8-2f99 advisories; full and production dependency audits are clean. Targeted review evidence and remaining review scope are recorded in `docs/security/V0.1.1_REVIEW.md`.
- Added a localized line-object action. Lines are stored as editable scene objects with point geometry and are covered by the multiplayer API smoke.
- Added a GM freehand mode with live stroke preview and persisted point geometry on the selected unlocked layer.
- Added a mapped-calibration Chromium flow that uploads a map, measures two canvas points, previews cell size, and saves grid settings. Owner manual review remains pending.
- Added GM-controlled Player freehand drawing on active scenes, with private authorship, versioned own-stroke edit/delete rules, and API/Playwright permission coverage.
- Added an own-drawing clear action for Players; it deletes only their freehand objects in a database transaction and remains available after drawing permission is revoked.
- Added persisted right-rail resize/collapse controls, a browser fullscreen toggle, and a locally persisted light/dark theme switch for the tabletop workspace.
- Tightened tabletop spacing on short desktop viewports and added Chromium layout checks plus screenshots at 1366×768, 1920×1080, and 2560×1440. Campaign asset texture URLs explicitly select Pixi's texture parser.
- Socket token-move conflicts now return the latest privacy-filtered token state. Multiplayer smoke and a two-browser Chromium flow race authorized moves from the same version, confirm only one commit, and compare the losing acknowledgement and Player realtime event with the winning state. A separate two-browser Chromium scenario restarts the isolated API and verifies GM/Player sessions reconnect and read persisted scene-token state.
- A three-context Chromium scenario removes a Player with two active sessions, checks that both sockets receive the user-scoped removal notice and stop receiving campaign chat, and confirms further Player socket writes are denied.
- Added localized drawing color and stroke-width controls plus per-object color editing.
- Added versioned GM token properties for name, fill/frame, cell dimensions, rotation, opacity, display order, lock and name visibility; hidden token transitions emit only a safe removal or player-visible creation.
- Added two generic versioned token resource tracks with label/current/maximum/player-visibility settings, owner-only player adjustments, bounded server updates, and private realtime projections for hidden tracks.
- Added separate GM and token-owner notes with REST projections and owner-scoped realtime updates.
- Added recoverable token deletion with a role-scoped trash view and restore, plus all-or-none GM group updates for up to 50 tokens with optimistic version checks.
- Added atomic group dragging for selected editable tokens; coordinate changes share the same version-checked transaction as group property changes. Added a 20-step movement-only undo/redo that rejects stale versions.
- Documented the no-overwrite database/media backup procedure and passed an isolated PostgreSQL/media restore drill for `nri_test`.
- Added no-overwrite `db:backup` and `db:backup:verify` commands for a PostgreSQL custom dump plus media, manifest checksums, complete-inventory verification, and a loopback Docker Compose fallback. Isolated create/verify passed on `nri_test` (212 files); maintenance-window restore and scheduling remain open.
- Added a GM-only categorized campaign image library with button and drag-and-drop multi-file uploads, bounded 320×240 WebP thumbnails, search, name/size sorting, metadata editing, campaign folders, storage totals and map/object/token reference counts. Folder filtering, asset assignment, folder CRUD, and campaign-copy folder ID remapping have isolated API and Chromium coverage. Thumbnail reads inherit original asset authorization; unused-only deletion checks references transactionally and removes derived previews. Token images render on the tabletop and are served to players only for visible tokens in the active scene; GM users can also drag a TOKEN-category card from the asset library onto the tabletop to create a linked token. Uploads use signature, dimension, and bounded full-decode checks. Unit, isolated smoke, and Playwright coverage verify thumbnail generation, ACL filtering, and dropped PNG preview.
- Restricted layer creation to custom layers and changed object-to-layer deletion behavior so a non-empty layer cannot cascade-delete its objects.
- V0.1.1 is still in progress. Typography controls, owner manual calibration/ruler review, broader undo, additional Playwright flows, broader security review, quiesced maintenance-window backup/restore and scheduled retention, performance testing, and demo acceptance remain open. The shared pointer has browser event-delivery coverage but still needs visual acceptance.

## Unreleased — V0.1 foundation

- Initialized the repository and V0.1 work branch.
- Added the pnpm workspace, React/PixiJS client, Fastify/Socket.IO server, shared contracts, PostgreSQL schema/migrations, Docker Compose, and CI workflow.
- Implemented account sessions, campaign membership/invitations, scenes/maps, tokens, chat, dice, initiative, reconnect, and RU/EN interface flows.
- Added a multi-client integration smoke runner and documented its passing local result; 8 shared-contract unit tests also pass.
- Fixed local Socket.IO origin validation for both `localhost` and `127.0.0.1`.
- Updated local setup and README status; published the branch and opened draft PR #1. GitHub Actions passed. V0.1 remains in progress pending owner acceptance, backup restore, browser automation, full security review, and performance measurements.
