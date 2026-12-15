"""Convert the local GLB previews to Blender scenes in a fresh background process."""
from pathlib import Path
import math
import bpy

if not bpy.app.background:
    raise RuntimeError("Run Blender with --background --factory-startup")

directory = Path(".data/figures-r93").resolve()
for name in ("woman", "man"):
    path = directory / (name + ".glb")
    if not path.is_file():
        raise FileNotFoundError(path)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if bpy.ops.import_scene.gltf(filepath=str(path)) != {"FINISHED"}:
        raise RuntimeError("Failed to load " + name)
    scene = bpy.context.scene
    rig, = (obj for obj in scene.objects if obj.type == "ARMATURE")
    mesh = max((obj for obj in scene.objects if obj.type == "MESH"),
               key=lambda obj: len(obj.vertex_groups))
    if not (bpy.data.actions and mesh.vertex_groups and mesh.data.uv_layers):
        raise RuntimeError("Incomplete animated figure " + name)
    rig.show_in_front = True
    rig.data.display_type = "STICK"
    rig.data.show_names = False
    scene.frame_start, scene.frame_end, scene.render.fps = 1, 37, 30
    for frame in (1, 8, 15, 28):
        scene.frame_set(frame)
        active = mesh.evaluated_get(bpy.context.evaluated_depsgraph_get())
        if not all(math.isfinite(x) for v in active.data.vertices for x in active.matrix_world @ v.co):
            raise ValueError(f"{name} has invalid geometry at frame {frame}")
    scene.frame_set(1)
    weighted = {g.group for v in mesh.data.vertices for g in v.groups if g.weight > .0001}
    print(name, len(rig.data.bones), "bones,", len(weighted), "weighted groups")
    bpy.ops.wm.save_as_mainfile(filepath=str(path.with_suffix(".blend")))
