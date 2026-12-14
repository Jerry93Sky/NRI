# EVERDOOR R7.0 · Боевой экран

MANUAL_ACCEPTANCE_PENDING · 14 декабря 2026

[Игровой стол в Chrome](R7_HOTBAR.png)

Откройте обычный игровой стол. Для полного набора действий нужен доступный связанный лист с форматом правил 2. Игрок управляет своей фигурой, ведущий выбирает фигуру или получает текущего участника боя. Без доступного листа остаются ярлыки листа, инвентаря и к20. Новый интерфейс использует прежние операции выбора цели, броска, журнала, расхода ресурсов и инициативы. Серверные правила и БД не менялись.

- Наведите курсор на значок или выделите его клавишей Tab. Карточка показывает доступные сведения и расход. Часть заклинаний обрабатывается вручную, что отмечено в подсказке.
- Перетащите действие или используйте Alt и стрелки влево/вправо на кнопке. ПКМ или F меняет избранное. Раскладка и избранное хранятся для листа и аккаунта в localStorage этого браузера.
- Цифры 1–9 и 0 открывают действие с текущей страницы. Esc закрывает его. Для прицельного действия укажите фигуру на карте Classic, в списке или верхней ленте. Бросок требует подтверждения. Без выбранного действия нажатие портрета центрирует камеру обычного стола. При отсутствии изображения используются инициалы. Переход хода доступен ведущему.
- Условия недоступности и итоговую стоимость проверяет сервер при выполнении. Некоторые проверки используют общие значки. Экономика хода, автоматическая скрытность, кража и укрытия не входят в этот выпуск. Специальный полноэкранный режим лаборатории World Studio отдельно не менялся.

## Проверка

Локальная сборка apps/web, TypeScript и Vite. В Chrome на синтетической кампании D&D 2024 выполнен «Направляющий снаряд» через портрет стража. Сервер вернул 201. После перезагрузки видны попадание и одна оставшаяся ячейка из двух. Смена хода у ведущего видна игроку. Проверены выбор цели на карте, перемещение иконки, избранное после перезагрузки, клавиша 1, панели при ширине 1366 и 1024. Сценарий с удалёнными участниками, другие пакеты и полный набор автотестов не запускались. Vite предупредил о размере частей сборки. В серверном журнале есть предупреждение pg о параллельных запросах на одном клиенте.

## Художественные материалы

Оригинальные атласы EVERDOOR из встроенного ImageGen. По 36 ячеек в сетке 6 × 6, отображение через CSS. Игра читает PNG локально. Дополнительных отрицательных промптов не было.

### abilities.png

SHA-256 FC7D36C5E68201F941057C0F88E9D7BB106E156C63313AC011601F7EC5065463

```text
Create a single square 1:1 original production fantasy RPG inventory ability icon atlas for EVERDOOR. STRICT GRID 6 columns by 6 rows, 36 equal square full bleed cells touching without any spacing or margin or frame or border. Each cell has one large iconic centered bold painted subject, fits inside middle 80%, shown in dynamic diagonal close-up. No text, no numbers, no markings or UI. Painterly high-end classic fantasy oil miniature paintings with visible rich impasto, jeweled saturated pigments, contrasting luminous rim lights, magical swirling brush strokes on deep dark colorful vignetted backgrounds. Bold simple silhouettes readable at tiny 44px. Keep exact subject order left to right:
Row 1: silver longsword slashing gold spark, bow and arrow, iron mace, axe, curved dagger, glowing staff.
Row 2: blazing orange firebolt, blue ice shard, violet lightning bolt, brilliant gold radiant star shooting a ray, emerald poison skull, purple magic missiles.
Row 3: sacred golden shield with wings, green glowing healing hands, blue spectral hand, glowing yellow orb of light, dark violet swirling vortex, musical notes with purple magic.
Row 4: warrior roaring in crimson battle fury, armored knight with raised shield, sprinting leather boot, golden eye, shadowy hooded rogue, lithe hand reaching for gold coin.
Row 5: red healing potion, golden twenty sided die without numbers, leather spellbook, bronze backpack, silver crescent moon over camp, parchment scroll.
Row 6: clenched fist in golden aura, crossed swords, leafy green druid vine, orange sacred flame, blue wizard shield dome, purple wizard hat with stars.
No empty slots, no text, perfectly aligned 6x6.
```

### spells.png

SHA-256 036AF9155E5A61FA7F4929BFDF74F3F4070F4DF9C987BAF19A7BE7E3FD1CB55E

```text
Create a single square 1:1 original production fantasy RPG inventory ability icon atlas for EVERDOOR. STRICT GRID 6 columns by 6 rows, 36 equal square full bleed cells touching without any spacing or margin or frame or border. Each cell has one large iconic centered bold painted subject, fits inside middle 80%, shown in dynamic diagonal close-up. No text, no numbers, no markings or UI. Painterly high-end classic fantasy oil miniature paintings with visible rich impasto, jeweled saturated pigments, contrasting luminous rim lights, magical swirling brush strokes on deep dark colorful vignetted backgrounds. Bold simple silhouettes readable at tiny 44px. Keep exact subject order left to right:
Row 1: golden compass rose, rose pink enchanted heart, brilliant white feather, bright silver holy ankh, magic steaming berry bunch, fiery hand spreading red flames.
Row 2: purple crystal eye, golden roaring lion head, blue lightning shockwave, pale swirling fog cloud, shining holy crown, green stag head with antlers.
Row 3: silver spectral cat, enchanted needle mending thread, silver mask with violet smoke, rainbow magical sparks, emerald thorn whip, black raven on a red moon.
Row 4: white dove flying up, bright golden winged sword, ivory horn with sound waves, chain mail glowing green, holy chalice in light, glowing blue open book with floating glyphs.
Row 5: cyan ice breastplate, purple writhing tentacles, horned demon wreathed in flames, dark red cursed eye, silver wolf paw, brilliant gold footprints.
Row 6: arcane violet energy ray, glowing musical healing harp with green aura, blazing radiant hammer, bright white sanctuary cathedral, green fireflies, blue transparent magical armor.
No empty slots, no text, perfectly aligned 6x6.
```
