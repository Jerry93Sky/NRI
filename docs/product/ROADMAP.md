# Product roadmap

## 13.12.2026 · ближайшая цель

[Провести партию](../playtest/GAMEPLAY_FIRST.md), собрать наблюдения, устранить блокеры. Расширение систем отложено до обратной связи.


Декларативный каталог и перенос пакетов продолжают R5.2. Игровая запись мультиклассовой прогрессии, боевой цикл и норматив видимости остаются открытыми. [Фактические срезы и границы](../releases/REBUILD_DATA_DRIVEN_TRACKS.md)

**EVERDOOR Rebuild · основной план.** По решению владельца `23d9132` отклонена. R0–R1 готовят аудит, варианты интерфейса и матрицу D&D 2014/2024. R2–R8 ждут отдельного согласования. Мировая экономика, политика, автономные NPC, Marketplace и новые мастерские заморожены. [Исходный план владельца](EVERDOOR_REBUILD_MASTER_PLAN.md) · [Допуски по этапам](EVERDOOR_REBUILD_ROADMAP.md)

**Core Experience Recovery · IN_PROGRESS.** Приоритет — проведение обычной сессии из чистой кампании. Восстановление охватывает игровые инструменты, библиотеку в сессии, импровизацию, навигацию и двери кампаний. Расширение глобальной экономики, торговли, автоматизации боя и разработка новых мастерских отложены на время восстановления. [Реестр требований и замечаний владельца](../audits/CORE_EXPERIENCE_RECOVERY.md)

P2 уточняет границы живой правки препятствий, связь с исходником Map Studio и проверку раскладки на экранах разного размера. [Отчёт P2](../releases/CORE_EXPERIENCE_RECOVERY_P2.md) · [Матрица глубины функций](COMPETITIVE_FEATURE_MATRIX.md)

**Character & Item Studio Professional · ожидает ручной приёмки.** Игровая проверка охватывает подготовку предмета, добычу в сцене, экипировку, действие, обмен и торговца. Дальнейшая зрелость зависит от работы владельца на наполненном приключении. [Инструкция по проверке](../releases/CHARACTER_ITEM_STUDIO_PROFESSIONAL_REPORT.md)

**Tabletop Professional · MANUAL_ACCEPTANCE_PENDING.** Следующая проверка владельца охватывает граф из четырёх глав, ход персонажа из контекстной панели токена, пять областей и переход между сценами. Гексагональная сетка, дополнительные метрики диагоналей и независимые сцены групп остаются исследовательскими задачами. [Границы реализации и сценарий](../releases/TABLETOP_PROFESSIONAL_REPORT.md)

## Definition of Done · Competitive Depth Gate

Для каждого выпуска действует [матрица функций и зрелости](COMPETITIVE_FEATURE_MATRIX.md). До выбора следующего модуля команда берёт незаконченный сценарий из текущего инструмента и определяет, что пользователь сможет сделать самостоятельно. Перед выпуском проверяются весь жизненный цикл, девять составляющих вертикального среза, измерения на предыдущей версии и доступном конкурентном продукте, визуальные материалы и инструкция владельцу. Полный порядок закреплён в [правилах проекта](../../AGENTS.md). Уровень L0–L5, результаты тестов и решение владельца фиксируются раздельно.

В текущем цикле ведущий создаёт обратный сюжетный переход и редактирует оба направления независимо. Следующая проверка — найти эту операцию без подсказки в заполненном графе и затем провести приключение с двумя игроками. Дальнейшие приоритеты включают визуальный конструктор систем и регулируемую автоматизацию, карты 2D и 2.5D с игровым поведением объектов, независимые выпуски приключений и кампаний, инструменты ведущего и в перспективе симуляцию мира. Для каждого направления матрица задаёт практический критерий.

**V0.5.1 · MANUAL_ACCEPTANCE_PENDING.** Этот этап углубляет подготовку и проведение игры поверх V0.5. Владелец запросил практическое устранение ощущения макета. Ближайшая продуктовая веха — самостоятельная работа ведущего с наполненной мастерской и партия с двумя игроками. [Результаты](../releases/V0.5.1_PRODUCT_MATURITY_REPORT.md)

**V0.5 Foundation · MANUAL_ACCEPTANCE_PENDING.** В PR №6 реализован пользовательский путь от подготовки личных материалов до ведения независимой кампании. Следующий шаг — сессия владельца с двумя игроками. Расширенная автоматизация боя, единый мировой канон, экономика и симуляция относятся к отдельным этапам. [Результаты и границы поставки](../releases/MASTER_STUDIO_ADVENTURE_BUILDER_FOUNDATION_REPORT.md)

Владелец принял все 12 пользовательских критериев Map Studio V0.7.1 на сборке `c59660f`. Рабочая интеграционная ветка включает принятую мастерскую. [Решение и границы приёмки](../releases/MAP_STUDIO_OWNER_ACCEPTANCE_2026-12-04.md)

**V0.7.1 · ACCEPTED (12 user criteria).** Object and terrain editing, linked buildings, project artwork and guarded draft-scene updates are available in the Map Studio branch. The accepted scope and further catalog and editing work are tracked in the [advanced authoring report](../releases/MAP_STUDIO_ADVANCED_AUTHORING_REPORT.md).

**V0.1.1, V0.2 and V0.3 — IN_PROGRESS.** The integration branch also contains the current [Product Experience and Private Alpha](../releases/PRODUCT_EXPERIENCE_ALPHA_REPORT.md) slice. The [V0.1.1 scope](../releases/V0.1.1_SCOPE.md) and [acceptance gates](../releases/V0.1.1_ACCEPTANCE_REPORT.md) govern that release. V0.4 through V0.4.2 have a published authoring slice awaiting owner acceptance. Subsequent roadmap rows describe the corresponding full releases. [Long-term implementation plan](LONG_TERM_IMPLEMENTATION_PLAN.md)

The planned product designs cover [Inventory & Equipment](../design/INVENTORY_EQUIPMENT.md), [Trading](../design/TRADING.md), [Loot](../design/LOOT.md), [Master Studio](../design/MASTER_STUDIO.md) and [Adventure Builder](../design/ADVENTURE_BUILDER.md). Campaign preparation starts with the tools the GM chooses to use. The release table governs technical delivery.

| Release | Goal | Required predecessors | Exit evidence |
| --- | --- | --- | --- |
| V0.1 | Foundation and multiplayer VTT | — | [Original scope and validation](V0_1_SCOPE.md) |
| V0.1.1 | Stabilize playable tabletop | Existing V0.1 branch | Current acceptance report and owner session under existing gates |
| V0.2 | Tactical Tabletop | V0.1.1 gates | Versioned geometry, movement validation, per-player LOS/fog and visual lighting. [Scope](../releases/V0.2_SCOPE.md) · [PR 1 result](../releases/V0.2_PR_01_RESULT.md) · [PR 2 result](../releases/V0.2_PR_02_RESULT.md) |
| V0.3 | [Character Studio](../design/CHARACTER_STUDIO.md) and minimal rules contract | V0.2 release, campaign identity and package subset | Two original built-in fixtures with dissimilar sheets and mechanics, stable pins and field-level privacy |
| V0.4 | Universal Rules Engine | V0.3 format subset and entity snapshots | Broader safe interpreter and dice families, deterministic replay and verified resource limits |
| V0.4.1 | Ruleset Library | V0.4 and licensing gates | Validated import/export, version registry, permissions and approved migration/restore |
| V0.4.2 | Homebrew Studio | V0.4.1 | Visual authoring, dependency-aware overrides, draft tests and explicit publish/upgrade |
| V0.4.3 | Combat Automation | V0.2 tactical queries, V0.4 Rules, V0.3 Character | Atomic actions, reaction/turn variants, adjustable automation and guarded undo |
| V0.5 | Campaign Studio | Campaign Core and V0.3 character links | Planning, snapshots, encounters, notes and secret-aware timelines |
| V0.5.1 | Tactical AI | V0.2 perception, V0.4.3 action API and V0.5 encounter workflows | Reproducible proposed actions, perception limits, visual profiles and immediate GM takeover |
| V0.6 | World Simulation Core | V0.5 campaign/time workflow and bounded evaluator subset | Optional World Instance, game-time stepping, preview/apply, repeatability and checkpoints |
| V0.6.1 | NPC Simulation | V0.6 | Individual and aggregate updates with scoped knowledge, memories, goals and relationships |
| V0.6.2 | Political Simulation | V0.6 and V0.6.1 social inputs | Configurable institutions, succession and diplomacy with deterministic conflict resolution |
| V0.6.3 | Economic Simulation | V0.6 and optional political inputs | Reconciled stock/flow ledger with abstract and detailed modes |
| V0.6.4 | World Rules Studio | V0.6 and representative V0.6.1–V0.6.3 laws | Visual authoring and testing of bounded, versioned event rules |
| V0.6.5 | Narrative Engine | V0.6 causal records and V0.6.4 policies | Reviewable hooks with lineage, audience scoping and controlled publication |
| V0.7 | Map Studio | V0.2 geometry and stable asset references | Map round-trips, permission-aware variants, versioned scene import |
| V0.8 | Community Hub | Account, sharing, moderation and rights review | Opt-in discovery, reporting, removal and privacy acceptance |
| V0.9 | Commercial Beta | Implemented beta scope, operations and commercial rights | Measured capacity, restore drills, support workflows, privacy and security reviews |
| V1.0 | Commercial Release | V0.9 exit and owner sign-off | Reliability, accessibility, legal and support gates meet agreed targets |
| V1.1+ | Marketplace and ecosystem | V1.0 and separate commerce/provenance approval | Catalog, publication, entitlements and takedown tested end to end |

V0.3 introduces the built-in package format and evaluation contract for schema-derived sheets. V0.4, V0.4.1 and V0.4.2 are implemented on the integration branch and await owner review. At the owner's direction, the Map Studio foundation starts ahead of the V0.5 and V0.6 cycles and uses the existing V0.2 geometry. Full V0.7 remains a separate release. [Map Studio implementation plan](../releases/MAP_STUDIO_IMPLEMENTATION_PLAN.md)

## Proposed placement of product concepts

### EVERDOOR brand and experience

**IN_PROGRESS for Private Alpha.** EVERDOOR uses the warm, genre-neutral Hearth theme in its Landing → Campaign Doors → Campaign Lobby → Adventure journey. The illustrated private catalogue uses existing server-authorized membership. Future keys, public adventure discovery and a GM marketplace are planned concepts. [Brand Vision](../design/EVERDOOR_BRAND_VISION.md) · [Campaign Doors](../design/CAMPAIGN_DOORS.md) · [Next releases V0.4–V0.6](PRIVATE_ALPHA_NEXT_RELEASES.md)

| Concept | Proposed placement |
| --- | --- |
| [Dark Tavern RPG](../design/DARK_TAVERN_DESIGN_VISION.md) | Owner-reviewed visual milestone after V0.1.1, coordinated with V0.2 without changing its tactical gates |
| [Campaign Lobby](../design/CAMPAIGN_LOBBY.md) | Owner-approved product direction; sequencing and release scope remain to be agreed. Lobby and scene audio share one planned multitrack concept |
| [GM Screen](../design/GM_SCREEN.md) | Owner-approved requirements recorded as `PLANNED`; module boundaries and sequencing remain design proposals |
| [Master Studio](../design/MASTER_STUDIO.md) and [Adventure Builder](../design/ADVENTURE_BUILDER.md) | Personal authoring, graph editing and independent deployment are implemented on PR #6. Collaborative authoring and linked campaigns remain future scope. |
| [Sound & Atmosphere](../architecture/SCENE_AUDIO.md) | Optional Campaign Studio follow-up after scene privacy. Spatial and reactive audio follow geometry and rule/simulation integration |
| [Adventure Atlas](../architecture/ADVENTURE_ATLAS.md) | Linked maps and discovery after V0.2 and V0.5. Map authoring stays with V0.7, and split-party exploration needs a later location model |

The table above records concepts without setting their relative release order. [Player Tabletop](../design/PLAYER_TABLETOP.md) and [Social Relations](../architecture/SOCIAL_RELATIONS.md) are planned directions outside V0.1.1. The Adventure Chronicle's structured drafting and review flow is a proposal. It can operate without generative AI and must preserve audience privacy. The [commercial draft](COMMERCIAL_STRATEGY_DRAFT.md) contains hypotheses for owner validation.
