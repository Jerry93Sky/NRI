# R9.3 · Скелет игровых персонажей / Player figures

MANUAL_ACCEPTANCE_PENDING

[Походка двух героев, MP4](r93/walking.mp4) · [Женская модель Blender](../art/character-reference/r93/models/woman.blend) · [Мужская модель Blender](../art/character-reference/r93/models/man.blend) · [Исходники рига](../art/character-reference/r93/README.md#editable-figures)

В папке [r93](r93/) сохранены 24 ракурса кистей после импорта. В имени файла L и R обозначают стороны, номер от 0 до 5 обозначает кадр серии.

В редакторе откройте «Герой», выберите пол и нажмите «Примерить льняной комплект». «Скелет» показывает точки и связи текущей позы поверх модели. Нажмите «Шаг» и поворачивайте героя, чтобы увидеть перенос веса. Режимы просмотра в профиль героя не записываются.

| Модель | Редактор | Положение тела | Кисть | Экспорт |
| --- | --- | --- | --- | --- |
| Женская | [Скелет](r93/body-0-rig.png) | [Спереди](r93/body-0-front.png) · [Сбоку](r93/body-0-side.png) · [Сзади](r93/body-0-back.png) · [Шаг](r93/body-0-walk.png) | [Покой](r93/woman-L-1.png) · [Сгибание](r93/woman-L-3.png) | [GLB](../art/character-reference/r93/models/woman.glb) |
| Мужская | [Скелет](r93/body-1-rig.png) | [Спереди](r93/body-1-front.png) · [Сбоку](r93/body-1-side.png) · [Сзади](r93/body-1-back.png) · [Шаг](r93/body-1-walk.png) | [Покой](r93/man-R-1.png) · [Сгибание](r93/man-R-4.png) | [GLB](../art/character-reference/r93/models/man.glb) |

[Общий кадр игровой сцены](r93/party.png) снят на отдельном локальном стенде с тестовыми героями. Для кадров кистей камера приближена, руки отведены от корпуса. [Художественные ориентиры](../art/character-reference/r93/README.md) хранятся отдельно.

## Устройство

Обе модели используют одну иерархию с индивидуальными привязками. 252 узла включают точки лица и вспомогательные элементы. Из них на вершины основной сетки с весом выше 0,0001 напрямую воздействуют 193 узла женской модели и 195 мужской. На вершину приходится до четырёх нормализованных весов.

- Вращение корпуса распределено по поясничным и грудным звеньям. Вместе с шейными их 24. Подъём руки задействует ключицу и лопатку. Поворот предплечья распределён между лучевой костью и запястьем.
- У большого пальца первое звено цепочки обозначает пястную кость, два следующих соответствуют фалангам. У остальных пальцев пястные кости вынесены отдельно. Для сгибания и разведения заданы разные оси.
- Центры бедра и локтя подогнаны по силуэту, колено и голеностоп участвуют в расчёте опоры. Движение коленной чашечки зависит от сгиба колена. Пальцы стопы участвуют в перекате обуви.
- Пределы вращения крупных суставов и фаланг действуют при вычислении игровых поз. Дыхание и перенос веса используют процедурные движения и пружинное сглаживание.

Это игровой риг с приближёнными центрами вращения. Парные поверхности суставов, связки, хрящи, швы черепа, все мелкие соединения и деформация мышц по отдельности не моделируются. У костей запястья и предплюсны выбран один родитель для передачи движения. Дуги рёбер в редакторе схематичны. Мимические точки не образуют полноценную систему лицевой анимации. Независимой проверки анатомической точности не было.

Исходные данные и лицензии указаны в [описании материалов](../../prototypes/alder-ford/materials/README.md). Ориентиры по строению конечностей приведены в OpenStax для [кисти](https://openstax.org/books/anatomy-and-physiology/pages/8-2-bones-of-the-upper-limb) и [стопы](https://openstax.org/books/anatomy-and-physiology-2e/pages/8-4-bones-of-the-lower-limb).

## Export and verification

Run from the repository root with the web dependencies and Playwright Chromium installed. The exporter writes two GLBs and round-trip previews to `.data/figures-r93`. The optional Blender command replaces the two generated local scenes in that directory.

```sh
node scripts/export-hero-models.mjs
blender --background --factory-startup --python-exit-code 1 --python scripts/import-hero-models.py
```

The embedded Walking clip is a sampled in-place cycle at 30 fps over 1.2 seconds. It carries bone transforms. Live game joint limits, terrain sampling, spring dynamics and interactive controls stay in the application. Exported materials use baked colour and simplified hair shading. The skin texture is retained from R9.2.

The existing appearance contract adds outfit 6 and haircut 4. Previous indices remain valid. Appearance choices use the existing protected character record. No new server state or database migration is needed. The player skeleton is shared by the creator and game table. Existing NPC rigs retain their own animations.

Local checks included TypeScript for server, web, Alder Ford and the creator, a production web build, editor captures of both figures, 12 class looks and draft restoration, a 3D table capture, and reimport of both GLBs with Three.js and Blender 5.3.1. Evaluated mesh coordinates were checked at frames 1, 8, 15 and 28. After building the web app, use `node scripts/portrait-views.mjs comparison --figures` or `node scripts/portrait-views.mjs classes --classes` for fresh editor captures.
