# EVERDOOR · Human figure references / Фигуры людей

MANUAL_ACCEPTANCE_PENDING

Три листа для моделирования базовых игровых персонажей. Одежда оставляет видимыми линию плеч, положение локтя, талию, колено и щиколотку. Классовая экипировка добавляется отдельно. У этих эскизов нет заданного роста в сантиметрах. При совмещении видов в Blender сначала выровнять подошвы и макушку каждой фигуры, затем сверить высоту плеч, пояса и колен. Для объёма использовать дополнительные ракурсы в три четверти. Детали между ракурсами могут расходиться.

Three concept sheets for the human player bases. Fit the front and profiles to the same sole and crown planes before checking shoulders, belt and knees. Use the oblique angles for volume. These are generated references with small variations across angles. Absolute heights and class outfits remain open.

| PNG | Views from left to right |
| --- | --- |
| [Male](human-male.png) | Front, facing left, back, facing right |
| [Female](human-female.png) | Front, facing left, back, facing right |
| [Oblique](human-oblique.png) | Male front and back three-quarter, female front and back three-quarter |

Original ImageGen outputs created for EVERDOOR on 2026-12-15. The first sheet was generated from text. The female sheet used the male sheet as a layout guide. The oblique sheet used both. The separate [material study](material-study.png) is an original text-generated study. The runtime samples the two orthographic sheets and the material study for the fitted costumes. The oblique sheet remains a visual reference. See the [rig and GLB notes](../../../releases/R93_FIGURES.md).

To compare the actual editor after building the web app, run `node scripts/portrait-views.mjs comparison --figures`. This captures both current human figures with the linen outfit in a disposable browser draft under `.data/portraits/comparison/`. The images there show the current engine output. The PNGs here are the proposed visual direction.

## Editable figures

[Female Blender scene](models/woman.blend) · [Male Blender scene](models/man.blend) · [Walking preview](../../../releases/r93/walking.mp4)

The scenes are the R9.3 imports of the adjacent GLBs. Both have a 252-bone armature, a walk action and packed images. The release copies use a relative file browser directory. Both reopened in Blender 5.3.1 with scripts disabled. Mesh coordinates were finite at frames 1, 8, 15, 28 and 37. The R9.4 editor adds runtime face and hair controls outside these historical exports.

[Five pinned MakeHuman data files](rig-inputs/) are included for the rig converter. See [source revision, authors and CC0 license](../../../../prototypes/alder-ford/materials/README.md). From this directory run the following command to regenerate the two runtime rig files.

```sh
(cd rig-inputs && python ../../../../../prototypes/alder-ford/bake_rig.py)
```
