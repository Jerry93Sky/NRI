"""Blender 5.3.1, from repo root with hands-v8/Raider.blend open in background.
Use the skinned game body, replacing both hand groups with simplified V8 sculpts.
Never writes a .blend file.
"""
import bpy
import bmesh
import os

hands = [obj for obj in bpy.context.scene.objects if obj.name in {'Hand.L | Hand','Hand.R | Hand'}]
assert len(hands) == 2
source = next(obj for obj in bpy.context.scene.objects if obj.type == 'ARMATURE')
bpy.ops.object.select_all(action='DESELECT')
bpy.ops.import_scene.gltf(filepath=os.path.abspath('prototypes/alder-ford/raider.glb'))
parts = list(bpy.context.selected_objects)
rig = next(o for o in parts if o.type == 'ARMATURE')
body = next(o for o in parts if o.type == 'MESH' and o.name.startswith('Raider'))
names = ['Hand.L','Hand.R']
for name in names:
    assert (source.data.bones[name].head_local-rig.data.bones[name].head_local).length < .0001
indices = {body.vertex_groups[name].index for name in names}
cut = {v.index for v in body.data.vertices if any(g.group in indices and g.weight > .5 for g in v.groups)}
assert 3500 < len(cut) < 5000
bm = bmesh.new()
bm.from_mesh(body.data)
bmesh.ops.delete(bm,geom=[v for v in bm.verts if v.index in cut],context='VERTS')
bm.to_mesh(body.data)
bm.free()
for obj in hands:
    name = obj.name.split(' ')[0]
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    world = obj.matrix_world.copy()
    obj.modifiers.clear()
    obj.parent = rig
    obj.matrix_world = world
    obj.vertex_groups.clear()
    mesh = obj.data
    mask = mesh.attributes['Nail mask']
    keratin = mesh.attributes['Keratin']
    tones = [(tuple(keratin.data[i].color),v.value) for i,v in enumerate(mask.data)]
    # Bake nail beds and fingertips to linear vertex colour before reducing the topology.
    mesh.materials.clear()
    mat = bpy.data.materials.new(name+' skin')
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Roughness'].default_value = .64
    mesh.materials.append(mat)
    for attr in list(mesh.color_attributes):
        mesh.color_attributes.remove(attr)
    colors = mesh.color_attributes.new(name='Color',type='BYTE_COLOR',domain='POINT')
    for i,(tone,mask) in enumerate(tones):
        t = min(1,max(0,mask))
        colors.data[i].color = tuple((1-t)*skin + t*channel for skin,channel in zip((.215,.26,.092),tone))+(1,)
    mesh.color_attributes.active_color = colors
    mesh.color_attributes.render_color_index = 0
    pigment = mat.node_tree.nodes.new('ShaderNodeVertexColor')
    pigment.layer_name = colors.name
    mat.node_tree.links.new(pigment.outputs['Color'],shader.inputs['Base Color'])
    mod = obj.modifiers.new('Game mesh','DECIMATE')
    mod.ratio = .037
    mod.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=mod.name)
    obj.vertex_groups.new(name=name).add(list(range(len(obj.data.vertices))),1,'REPLACE')
    obj.modifiers.new('Skin','ARMATURE').object = rig
    print(name,len(obj.data.vertices),'vertices')
    parts.append(obj)
bpy.ops.object.select_all(action='DESELECT')
for obj in parts:
    obj.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.export_scene.gltf(filepath=os.path.abspath('prototypes/alder-ford/raider-v8.glb'),
    export_format='GLB',use_selection=True,export_animations=False,export_all_vertex_colors=False,
    export_active_vertex_color_when_no_material=True,export_vertex_color='MATERIAL',export_skins=True)
