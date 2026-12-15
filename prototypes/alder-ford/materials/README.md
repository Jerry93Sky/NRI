# Alder Ford asset provenance

The third-party assets below use [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). This record applies only to the listed assets. See [SHA256SUMS](SHA256SUMS) for the runtime files.

## Original R8 textures

The two new textures were generated for EVERDOOR with OpenAI ImageGen. No external photographs, models or game screenshots were supplied as source images for these sheets. The CC0 notices below apply only to the listed third-party resources.

- ford-stone-oak.png supplies the wet street and sawn oak grain.
- riparian.png supplies eight isolated plant sprays. The renderer extracts foliage from the neutral background and places it on crossed, curved meshes.

The R8 target illustration in docs/releases is an original generated concept for visual comparison. It is not a game texture.

## Original animal studies

`herd.json` contains original horse, sheep and wolf geometry. Run [sculpt.py](../sculpt.py) with the Python package versions in its header to rebuild these indexed surfaces from the authored volumes. The offline tools are not bundled. Coat maps, colours and details are generated locally in [herd.ts](../herd.ts). The CC0 notices below concern the external assets only.

## Anatomy

[MakeHuman](https://github.com/makehumancommunity/makehuman/tree/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/makehuman/data) releases the base mesh, targets and bundled textures under [CC0](https://github.com/makehumancommunity/makehuman/blob/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/LICENSE.md). Credits include Manuel Bastioni, Data Collection AB, Joel Palmius and Jonas Hauquier. No MakeHuman software code is included.

The [rig converter](../bake_rig.py) additionally uses [default.mhskel](https://raw.githubusercontent.com/makehumancommunity/makehuman/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/makehuman/data/rigs/default.mhskel) at the same revision, CC0, Data Collection AB, Joel Palmius and Jonas Hauquier. Run the Python script from a directory containing that file, base.obj, weights.json, male.target and female.target. It checks all five SHA-256 values before producing male-rig.json and female-rig.json here. No texture archive is needed for this step. The R9.3 GLBs combine the derived landmarks, mesh and weights with EVERDOOR costume geometry and original material studies.

The offline converter [bake.py](../bake.py) uses these verified inputs in its working directory.

- `base.obj` from `makehuman/data/3dobjs/base.obj` at the pinned revision.
- `male.target` and `female.target` from `makehuman/data/targets/macrodetails/caucasian-{male,female}-young.target` at that revision.
- `weights.json` from [default_weights.mhw](https://raw.githubusercontent.com/makehumancommunity/makehuman/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/makehuman/data/rigs/default_weights.mhw), CC0, Data Collection AB, Joel Palmius and Jonas Hauquier.
- `pack.zip` from [MakeHuman system assets](https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html), [CC0 archive](https://files.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip). Only the two young adult diffuse maps in `skins/young_caucasian_{female,male}` are read.

Run the converter by absolute path with Python 3.14, NumPy 2.4.4 and Pillow 12.1.1. Input SHA-256 values are checked before parsing. It applies the targets, transforms the entire body group to the prototype bind pose, collapses the source weights onto 11 joint slots with up to four influences per vertex, and stores quantized XYZ, UV, triangle indices, joint slots, weights and surface masks in male.json and female.json. The two JPEGs retain the face, neck and hand texture regions with padding. The bulk archive and raw body mesh are excluded. The game uses its own clothing, hair, joints and animation. Normal builds use the baked files without Python or external services.

## Environment and fabric

[Poly Haven license](https://polyhaven.com/license). Downloaded the 1K JPEGs, verified against the file checksums in the per-asset metadata and kept them unmodified. Diffuse files are labelled Diffuse. Normal maps use the OpenGL convention.

| Local stem | Asset | Creator | Maps |
|---|---|---|---|
| grass_ground | [Grass Ground](https://polyhaven.com/a/grass_ground) | Charlotte Baglioni | Diffuse, nor_gl |
| grass | [Grass Path 2](https://polyhaven.com/a/grass_path_2) | Rob Tuytel | Diffuse, nor_gl |
| rough_linen | [Rough Linen](https://polyhaven.com/a/rough_linen) | colormass and Rico Cilliers | Diffuse, nor_gl |
| bark_brown_02 | [Bark Brown 02](https://polyhaven.com/a/bark_brown_02) | Rob Tuytel | Diffuse |
| medieval_wood | [Medieval Wood](https://polyhaven.com/a/medieval_wood) | Rob Tuytel | Diffuse |
| fine_grained_wood | [Fine Grained Wood](https://polyhaven.com/a/fine_grained_wood) | Rob Tuytel | Diffuse |
