# EVERDOOR · прогрессия, миграция и независимые направления

[Следующий цикл: исполнение повышения воина и интеграция приватных слоёв](REBUILD_R52_PROGRESSION_EXECUTION.md)

| Направление | Отчёт и проверка |
| --- | --- |
| A · Декларативная модель | [Каталог и маршрут в Hearth](REBUILD_DND_PROGRESSION_CATALOG.md) |
| A · 480 сочетаний | [Эталонные тесты](../testing/DND_STRUCTURAL_PROGRESSION_MATRIX.md) |
| A · Реализованные механики | [Игровое покрытие и статусы](REBUILD_DND_MECHANICAL_COVERAGE.md) |
| B · Версии правил | [Предпросмотр, применение и восстановление](REBUILD_RULESET_VERSION_MIGRATION.md) |
| C · Игровой лист | [Игровой лист и боевые действия](REBUILD_CHARACTER_STUDIO_COMBAT_CURRENT.md) |
| D · Приватная видимость | [Исходный сетевой профиль](https://github.com/Jerry93Sky/NRI/blob/39cf690e685cfc4215ccb75de1445c218502ea94/docs/releases/REBUILD_R3_PLAYER_SNAPSHOT_REPORT.md) · [Сравнение отдельного эксперимента](https://github.com/Jerry93Sky/NRI/blob/2fbe634c1d0c7b174c6c1b94bb0d197c3d854d95/docs/releases/REBUILD_R3_SEPARATED_VISION_EXPERIMENT.md) |
| E · Map Studio | [Палитра из девяти покрытий](https://github.com/Jerry93Sky/NRI/blob/df2f4d8e4d43457d2e88dace6c6be65443cf0e7d/docs/releases/R6_MAP_STUDIO_EXPANDED_PALETTE_REPORT.md) · [Медиатека](https://github.com/Jerry93Sky/NRI/blob/df2f4d8e4d43457d2e88dace6c6be65443cf0e7d/docs/architecture/R6_MAP_MEDIA_LIBRARY.md) |

На проверочном стенде развернута игровая сборка на восстановленной копии изолированной тестовой PostgreSQL. Хеш архива сверили до восстановления. После однократного транзакционного восстановления совпали количество и значения строк во всех 57 таблицах. В браузере проверены Secure/HttpOnly cookie, игровое соединение WSS и предпросмотр двух редакций. Стенд использует локальный сертификат. Основной HTTPS-адрес на 35443 в текущем окружении был недоступен. [Проверочный стенд](https://127.0.0.1:35447/) · [Штатный прототип Map Studio](http://127.0.0.1:4186/#materials)

Текущий цикл добавляет этап каталога и переноса пакета. Многоцелевые заклинания, наложение области, универсальная экономика действий и самостоятельная проверка владельцем остаются открытыми. Рабочий PR остаётся черновиком. Точный итоговый SHA, результаты CI и состояние стендов указаны в описании. [PR №10](https://github.com/Jerry93Sky/NRI/pull/10) · [Состав публикации](GITHUB_PUBLICATION_MANIFEST.md)
