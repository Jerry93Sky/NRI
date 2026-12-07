# EVERDOOR Map Studio · строительный прототип R6

В образце «Таверна Северный фонарь» открыты два этажа, комнаты, лестница и крыша. Чтобы пройти маршрут с начала, выберите «Новый чертёж» и начертите углы по сетке. Интерфейс работает на синтетических чертежах. Они сохраняются в браузере по адресу локального запуска.

```powershell
node prototypes/map-studio-rebuild/serve.mjs 4176
```

[Открыть редактор](http://127.0.0.1:4176/) · [Открыть эталоны](http://127.0.0.1:4176/#gallery) · [Ручная проверка](../../docs/design/MAP_STUDIO_REBUILD_DESIGN.md#сценарий-для-владельца)

Локальный сервер обслуживает фиксированный набор исходников и иллюстраций только на loopback. Порт можно указать при запуске. Для теста браузера нужны зависимости рабочего репозитория и установленный Chromium Playwright.

```powershell
node --test prototypes/map-studio-rebuild/building.test.mjs
node prototypes/map-studio-rebuild/verify-art.mjs
$env:R6_CHECK_ART='1'
node prototypes/map-studio-rebuild/browser-check.mjs
```

По умолчанию браузерные снимки и замеры записываются в `.data/r6-evidence`. Путь можно задать через `R6_EVIDENCE_DIRECTORY`. [Отчёт подготовки](../../docs/releases/R6_MAP_STUDIO_PREPARATION_REPORT.md)
