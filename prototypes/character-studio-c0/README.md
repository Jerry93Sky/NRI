# EVERDOOR Character Studio · C0

Прототип отдельного согласования листа. Для запуска из корня репозитория используйте `node prototypes/character-studio-c0/serve.cjs`. Сервис слушает loopback на порту 4190. Переменная `EVERDOOR_C0_PORT` меняет порт. Сервис отдаёт экран C0 и две разрешённые оригинальные иллюстрации из R1. Прототип не обращается к игровому серверу.

[A · Классический](http://127.0.0.1:4190/character-studio-c0/#a) · [B · RPG-панель](http://127.0.0.1:4190/character-studio-c0/#b) · [C · Гибридный](http://127.0.0.1:4190/character-studio-c0/#c) · [Сценарии и референсы](../../docs/design/CHARACTER_STUDIO_REDESIGN_OPTIONS.md)

Браузерная проверка запускается из корня командой `node scripts/character-studio-c0-browser-review.cjs` при работающем прототипе, установленном Chrome и зависимостях репозитория. Исходные PNG и `measurements.json` сохраняются в `.data/character-studio-c0`. Переменные `EVERDOOR_C0_REVIEW_URL` и `EVERDOOR_C0_EVIDENCE` переопределяют адрес и каталог вывода.
