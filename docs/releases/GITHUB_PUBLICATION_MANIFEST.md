# Публикация EVERDOOR Map Studio

## Цикл V0.7.1

Исходный HEAD ветки Map Studio — `167e15dde72389a0892937878a611367f6c21e86`. Локальные ветки Map Studio, интеграции и main совпали с origin. Проверены все шесть удалённых веток, одна рабочая копия, пустой stash и отсутствие локальных коммитов вне origin. Базовые снимки четырёх карт сохранены на исходном SHA. Правки продолжаются в PR №5. Проверка итогового SHA и ссылка на прогон фиксируются в описании этого PR. [Результаты](https://github.com/Jerry93Sky/NRI/pull/5/checks) · [Отчёт](MAP_STUDIO_ADVANCED_AUTHORING_REPORT.md)

В этот цикл для публикации отобраны исходники, тесты, оригинальная графика, документация и визуальные доказательства на синтетических картах. Из локального контура исключены `.env`, `.data/`, `.backups/`, `node_modules/`, `dist/`, профили Chromium, сырые трассировки Playwright, журналы, cookies и базы PostgreSQL. [Все удалённые ветки](https://github.com/Jerry93Sky/NRI/branches/all)

Инвентаризация от 4 декабря 2026 года. В исходной рабочей копии не было untracked файлов для репозитория, незакоммиченных изменений, stash или локальных коммитов вне опубликованных refs. Git сообщил об одной рабочей копии. Пять исходных веток проверены через удалённые refs GitHub.

| Ветка | Исходный SHA | Локальное состояние |
| --- | --- | --- |
| codex/v0-1-foundation-vtt | 8abc507d8f7c25ff06369b5995d1b134b8263ea3 | 0 ahead / 0 behind, исходная интеграция |
| main | de31738af620359f59cd49baf2e3064c634bd9ee | 0 ahead / 0 behind |
| feature/v0-3-character-core | 8252d2a8905a5d3be651b97c67db629bfb2f901f | Удалённая ветка |
| feature/v0-3-character-persistence | ba6ec457e87ebaa3482eec9425703daf886838d2 | Удалённая ветка |
| fix/platform-integration-hardening | 7a3f76150fda568f5ac09c18fca198127100bfa9 | Удалённая ветка |
| codex/map-studio-foundation | 5b3edbb5942da9383131e0ed749d4411a43ac327 | Коммит реализации, поверх него отчёт и артефакты |

Изменения Map Studio опубликованы отдельной веткой поверх существующей интеграции. Ветка и локальная копия совпали после fetch. Состояние итогового SHA видно на странице проверок черновика. [Ветка Map Studio](https://github.com/Jerry93Sky/NRI/tree/codex/map-studio-foundation) · [Draft PR №5](https://github.com/Jerry93Sky/NRI/pull/5) · [Проверки PR №5](https://github.com/Jerry93Sky/NRI/pull/5/checks)

[PR №1](https://github.com/Jerry93Sky/NRI/pull/1) остаётся открытым черновиком на интеграционной ветке.

CI №259 на исходном 8abc507 завершился ошибкой в прежней проверке Chromium для движения. Ранее CI №258 прошёл на c6b5b7e. Состояние итоговой проверки ветки Map Studio доступно в GitHub Actions. [CI №259](https://github.com/Jerry93Sky/NRI/actions/runs/47284427202) · [CI №258](https://github.com/Jerry93Sky/NRI/actions/runs/47282395634)

Из публикации исключены .env, журналы и кэши, node_modules, каталоги локальных загрузок, дампы, резервные копии, среды восстановления и служебные Playwright-трассы. Снимки и видеозаписи для отчёта созданы с отдельными тестовыми пользователями и синтетическими картами. Существующие кампании и их файлы не входят в опубликованные изменения.
