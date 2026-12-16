"""Blender 5.3 background export for Alder-Inn Dusk at 4366958, from repo root."""
import bpy, gzip, struct, random, mathutils, pathlib
out=pathlib.Path("prototypes/alder-ford/inn")
out.mkdir(exist_ok=True)
random.seed(89)
parts={}
textures=['aged-oak','lime-plaster','wooden-floor','flagstone','slate','mossy-masonry']
for name in textures:
    image=bpy.data.images[name+'.png']
    assert image.packed_file
    (out/(name+'.png')).write_bytes(image.packed_file.data)
palette={'aged-oak':'ffffff','wooden-floor':'ffffff','flagstone':'eeeeee','lime-plaster':'f5deb9',
 'Blackened iron':'39302a','Aged brass':'be8838','Kiln fired clay':'9b5434','Oxidised copper':'49645d',
 'Amber glass':'ffc165','Folded edge':'565050','mossy-masonry':'ffffff','slate':'ffffff'}
for o in bpy.context.scene.objects:
    if o.type!='MESH' or o.hide_render: continue
    col=o.users_collection[0].name
    if col.startswith(('Courtyard','Moss')) or o.name.startswith('Heather'):continue
    part='shell'
    if col.startswith(('Pitch','Dormer','Stack','Gable','Ridge')):part='roof'
    elif col=='Floor' or o.name.startswith(('Step','Landing')):part='base'
    elif col.startswith('South') or col in ['Porch','Entrance details','Entry lantern','Hanging inn sign','Ivy']:part='front'
    if col=='South 3 Door' and (o.name.startswith(('Door plank','Latch','Knocker','Strap')) or o.name in ['Peg.'+str(i) for i in range(140,146)]):part='leaf'
    mesh=o.data
    uv=mesh.uv_layers.active
    def vertex(v):
        x,y,z=o.matrix_world@v.co
        a=-4.5-(x+1)*.78125
        if x>-.36:a=-5-(x+.36)*4/6.36
        if x< -1.64:a=-4+(-1.64-x)*2/4.36
        return (a,z*.44-.02,-(y+3)*(1 if y>=-3 else .46))
    verts=[vertex(v) for v in mesh.vertices]
    for tri in mesh.loop_triangles:
        mat=mesh.materials[tri.material_index].name if mesh.materials else 'slate'
        tex=mat if mat in textures else 'glass' if mat=='Amber glass' else 'plain'
        color=palette.get(mat,'847769')
        # The numbered stone variants use a different image from the
        # material named "slate". Keep their UVs and linear tint from Blender.
        material=bpy.data.materials.get(mat)
        if material and material.node_tree:
            nodes=material.node_tree.nodes
            mul=next((n for n in nodes if n.type=='MIX_RGB' and n.blend_type=='MULTIPLY'),None)
            if mul:
                src=next(n.image for n in nodes if n.type=='TEX_IMAGE')
                tex=src.name.removesuffix('.png')
                assert tex in textures and uv
                color=''.join('%02x'%round(255*c**(1/2.2)) for c in mul.inputs[2].default_value[:3])
                if mat.startswith('Slate '):tex='weathered'
        if mat.startswith('Sage'):color='52622a'
        k=random.uniform(.87,1.05) if tex=='plain' else 1
        rgb=[min(255,round(int(color[i:i+2],16)*k)) for i in (0,2,4)]
        b=parts.setdefault((part,tex),bytearray())
        for i in reversed(tri.loops):
            p=verts[mesh.loops[i].vertex_index]
            u,v=uv.data[i].uv if uv else (0,0)
            b.extend(struct.pack('<5h3B',*[max(-32767,min(32767,round(n*scale))) for n,scale in zip((*p,u,v),(3000,3000,3000,512,512))],*rgb))
# Provide the directory of the owner's 489c762 GLBs after Blender's -- separator.
import json,sys
dining=pathlib.Path(sys.argv[sys.argv.index('--')+1])
for kind in ['Chair','Stool','Settle','Trestle']:
    src=(dining/(kind+'.glb')).read_bytes()
    end=20+struct.unpack_from('<I',src,12)[0]
    doc=json.loads(src[20:end])
    assert len(doc['nodes'])==1 and doc['nodes'][0]=={'name':kind,'mesh':0}
    def values(n,fmt):
        a=doc['accessors'][n]
        view=doc['bufferViews'][a['bufferView']]
        assert 'byteStride' not in view
        start=end+8+view.get('byteOffset',0)+a.get('byteOffset',0)
        return list(struct.iter_unpack(fmt,src[start:start+a['count']*struct.calcsize(fmt)]))
    for prim in doc['meshes'][0]['primitives']:
        attrs=prim['attributes']
        pos=values(attrs['POSITION'],'<fff')
        uv=values(attrs['TEXCOORD_0'],'<ff') if 'TEXCOORD_0' in attrs else None
        mat=doc['materials'][prim['material']]['pbrMetallicRoughness']
        tex='aged-oak' if 'baseColorTexture' in mat else 'plain'
        b=parts.setdefault((kind,tex),bytearray())
        rgb=[round(255*n**(1/2.2)) for n in mat.get('baseColorFactor',[1,1,1])[:3]]
        assert doc['accessors'][prim['indices']]['componentType']==5123
        for i, in values(prim['indices'],'<H'):
            u,v=uv[i] if uv else (0,0)
            b.extend(struct.pack('<5h3B',*[round(n*3000) for n in pos[i]],round(u*512),round((1-v)*512),*rgb))
data=bytearray()
for (part,tex),buf in sorted(parts.items()):
    data.extend(struct.pack('<24sI',(part+':'+tex).encode(),len(buf)//13))
    data.extend(buf)
(out/'dusk.bin').write_bytes(gzip.compress(data,compresslevel=6,mtime=0))
print('Alder Inn',len(parts),len(data),len((out/'dusk.bin').read_bytes()))
