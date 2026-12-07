# Воспроизведение эксперимента передачи приватного тумана

Используйте ветку `codex/r3-protected-fog-lab`, локальный PostgreSQL и пустую выделенную базу `nri_protected_fog_lab`. Примените обычные миграции из `apps/server`. Настройте переменные вне Git и перенаправьте stdout API в отдельный локальный журнал. Сервер принимает экспериментальные запросы при `NODE_ENV=test`, `HOST=127.0.0.1`, `PORT=35526`, `WEB_ORIGIN=http://127.0.0.1:4256`, `NRI_FOG_PROFILE=1`, `NRI_FOG_LAB=1` и PostgreSQL по адресу 127.0.0.1. Рабочие стенды 35443 и 35447 используют штатный путь.

```powershell
node node_modules/vite/bin/vite.js build --outDir ../../.data/fog-profile/web --emptyOutDir
$env:NRI_FOG_PIXI='1'
$env:PLAYWRIGHT_BASE_URL='http://127.0.0.1:4256'
$env:API_PROXY_TARGET='http://127.0.0.1:35526'
$env:NRI_FOG_PLAYERS='2'
$env:NRI_FOG_ROUNDS='100'
$env:NRI_FOG_INTERVAL_MS='1600'
$env:NRI_FOG_TRANSPORT='hybrid'
$env:NRI_FOG_BACKGROUND='укажите фоновые процессы'
node node_modules/@playwright/test/cli.js test --config playwright.fog.config.ts --output ../../.data/performance-lab/run-1
```

Для полного WebP удалите `NRI_FOG_TRANSPORT`. Для сравнения задайте `tiles-128`, `tiles-256`, `tiles-512`, `rectangle` или `hybrid`. Профиль поддерживает 1, 2, 4 и 6 игроков. Установите `NRI_FOG_LOAD=mixed` для последовательных и одновременных перемещений, двери, переключения дня и ночи и одновременной перезагрузки. Установите `NRI_FOG_MINUTES=20` для длительной серии. `NRI_FOG_RENDERER=hardware` запрашивает Chrome с D3D11. Фактический рендерер определяется в каждом запуске через CDP. При `NRI_FOG_VERIFY_LAB=1` сценарий с двумя игроками отдельно сверяет принадлежность базы, смену ревизии и отказ после отзыва членства.

Для контрольного повтора эксперимента с отдельной IP-квотой установите `NRI_FOG_LAB_RATE_POOL=1` на тестовом сервере до запуска. Сравнивайте его с тем же сценарием в общем IP-бакете. Действия будут выполняться с прежними ограничениями на одновременные и ожидающие задачи создания растра.

После запуска выполните `node scripts/summarize-fog-pixi.mjs <локальный JSON Playwright> <локальный журнал API> <сводный JSON>` из корня ветки. Публикуйте сводный JSON без сырых корреляционных маркеров и журналов. В нём сохраняются частоты ответов, ошибки переподключения с цифровыми кодами и названиями стадий, времена по фазам, память, объём и условия.
