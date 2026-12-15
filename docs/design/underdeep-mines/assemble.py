"""Blender 5.3 CLI. Reassemble the Underdeep Mines kit in a new background scene."""
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

base = Path(__file__).resolve().parent
plans = json.loads((base / "recipes.json").read_text(encoding="utf-8"))
args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
if not bpy.app.background or len(args) != 1 or Path(args[0]).exists() or not args[0].endswith(".blend"):
    raise ValueError("Use background Blender with a new output .blend path after --")

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(base / "Modules.glb"))
templates = {o.name.removeprefix("KIT "): o for o in bpy.context.selected_objects if o.type == "MESH"}
scene = bpy.context.scene
for index, (name, modules) in enumerate(plans.items()):
    house = bpy.data.collections.new(name)
    scene.collection.children.link(house)
    layers = {}
    for item in modules:
        layer = item["layer"]
        if layer not in layers:
            layers[layer] = bpy.data.collections.new(f"{name} | {layer}")
            house.children.link(layers[layer])
        part = templates[item["module"]].copy()
        layers[layer].objects.link(part)
        part.name = f"{name} {item['module']}"
        part.location = item["xyz"]
        part.location += Vector([(-17,0,0),(0,0,0),(17,0,0)][index])
        part.rotation_mode = "XYZ"
        part.rotation_euler.z = math.radians(item["yaw"])
        part.scale = item.get("scale", (1, 1, 1))
    if name == "DeepShaft":
        cage = bpy.data.objects["DeepShaft Cage"]
        line = bpy.data.objects["DeepShaft HoistLine"]
        cage["Level"] = 0.0
        cage.id_properties_ui("Level").update(min=0.0, max=2.0)
        for obj, path, expression in [
            (cage, "location", "0.325 + 3.2 * level"),
            (line, "location", "3.095 + 3.2 * level"),
            (line, "scale", "(6.83 - 3.2 * level) / 6.83"),
        ]:
            driver = obj.driver_add(path, 2).driver
            driver.type = "SCRIPTED"
            var = driver.variables.new()
            var.name = "level"
            var.type = "SINGLE_PROP"
            var.targets[0].id = cage
            var.targets[0].data_path = '["Level"]'
            driver.expression = expression
    print(name, len(house.all_objects))
for part in templates.values():
    bpy.data.objects.remove(part, do_unlink=True)
bpy.ops.wm.save_as_mainfile(filepath=str(Path(args[0]).resolve()), compress=True)
