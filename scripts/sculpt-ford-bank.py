"""Original riverbank studies. Run Blender 5.3 with --background --factory-startup --python scripts/sculpt-ford-bank.py."""
import bpy
import bmesh
import math
import os
import random
from math import sin, cos, pi
from mathutils import Vector, noise

bpy.ops.wm.read_factory_settings(use_empty=True)
rng = random.Random(9137)
rand = rng.random
vec = Vector
tau = 2*pi
mat = bpy.data.materials.new('Ford pigments')
mat.diffuse_color = (1,1,1,1)
mat.roughness = .83
mat.use_backface_culling = False

def mix(a,b,t):
    return vec(a).lerp(vec(b),max(0,min(1,t)))

def emit(label,vertices,faces,colors,smooth=False):
    mesh = bpy.data.meshes.new(label)
    mesh.from_pydata(vertices,[],faces)
    mesh.update()
    mesh.materials.append(mat)
    if smooth:
        for p in mesh.polygons:
            p.use_smooth = True
    pigment = mesh.color_attributes.new(name='Colour',domain='POINT',type='BYTE_COLOR')
    for cell,color in zip(pigment.data,colors):
        cell.color = (*color,1)
    mesh.color_attributes.active_color = pigment
    obj = bpy.data.objects.new(label,mesh)
    bpy.context.scene.collection.objects.link(obj)
    print(label,len(faces))

def strata(index):
    vertices, faces, colors = [],[],[]
    phase=vec((index*3.4,1.3,1.8))
    # Clipped planes and erosion give each mass a distinct bedding angle.
    for block in range(3):
        bm=bmesh.new()
        bmesh.ops.create_icosphere(bm,subdivisions=4 if block==0 else 3,radius=1)
        bm.verts.index_update()
        offset=len(vertices)
        centre=vec(((0,-.34,.29)[block],(0,.15,-.16)[block],(-.11,-.15,-.13)[block]))
        size=(1,.51,.46)[block]
        for v in bm.verts:
            p=v.co.copy()
            p.z=min(p.z,.74+.09*p.x-.12*p.y)
            p.x=min(p.x,.82-.16*p.y+.08*p.z)
            p.y=max(p.y,-.89+.081*p.x)
            n=noise.noise(p*2.7+phase)
            r=noise.noise(p*9+phase)
            vein=sin(p.z*21+p.x*4+n*2)
            vtx=p*(1+.175*n+.06*r+.027*vein)
            vtx=vec((vtx.x*.47,vtx.y*.4,vtx.z*.37+(.12-.08*index)*vtx.x))
            vertices.append(centre+vtx*size)
            mineral=mix((.043,.051,.056),(.232,.211,.169),.53+n*.73+r*.38)
            grain=1+.22*vein+.17*rand()
            stain=noise.noise(p*5+phase*2)
            moss=mix((.048,.078,.018),(.25,.283,.052),.43+stain+r*.44)
            tone=mix(mineral*grain,moss,4*(p.z*.65+stain*.84+r*.37-.32))
            if p.z>.15 and r>.52:
                tone=mix(tone,(.43,.44,.28),.41)
            colors.append(tone*max(.24,min(1,.75+vtx.z*2)))
        for face in bm.faces:
            faces.append(tuple(offset+v.index for v in face.verts))
        bm.free()
    emit('Schist'+str(index),vertices,faces,colors,True)

def plant(label,bloom):
    vertices,faces,colors=[],[],[]
    def blade(start,mid,end,side,tone):
        i=len(vertices)
        vertices.extend((start,mid-side,mid+vec((0,0,.002)),mid+side,end))
        colors.extend((tone*.48,tone*.83,tone*1.22,tone*.93,tone*1.14))
        faces.extend((i+a,i+b,i+c) for a,b,c in [(0,1,2),(0,2,3),(1,4,2),(2,4,3)])
    for branch in range(8 if bloom else 10):
        a=branch*2.39996+.15*rand()
        along=vec((cos(a),sin(a),0))
        side=vec((-sin(a),cos(a),0))
        up=vec((0,0,1))
        length=.116+rand()*.16
        high=.228+rand()*.155
        def pos(t):
            return along*length*t+up*(high*t-.24*t*t*length/.26)
        tone=mix((.061,.144,.024),(.268,.314,.048),rand())
        for step in range(10):
            t=step*.1
            blade(pos(t),pos(t+.05),pos(t+.1),side*.0027,tone)
            if step<1: continue
            for sign in (-1,1):
                u=t+.02*sign
                width=(.033 if not bloom else .049)*(.29+sin(u*pi))
                base=pos(u)
                tip=base+sign*width*side+.025*along+.008*up
                blade(base,(base+tip)*.5+up*.005,tip,along*(.009 if not bloom else .015),tone*(.64+.4*t))
    if bloom:
        for stem in range(4):
            axis=vec((.13*rand()-.065,.12*rand()-.06,.24+.19*rand()))
            for j in range(3):
                blade(axis*j/3,axis*(j+.5)/3,axis*(j+1)/3,vec((.003,.002,0)),vec((.132,.18,.033)))
            for j in range(19):
                a=j*2.4
                t=j/19
                radius=.016*(1-t*.55)
                center=axis*(.54+.46*t)+vec((cos(a)*radius,sin(a)*radius,0))
                col=mix((.178,.048,.224),(.72,.49,.79),t)
                for k in range(4):
                    phi=k*pi/2
                    end=center+vec((cos(phi),sin(phi),-.47))*radius
                    blade(center,(center+end)*.5+up*.004,end,vec((-sin(phi),cos(phi),0))*radius*.67,col)
    emit(label,vertices,faces,colors)

for variant in range(3):
    strata(variant)
plant('Fern',False)
plant('Loosestrife',True)
bpy.ops.export_scene.gltf(filepath=os.path.abspath('prototypes/alder-ford/riverbank.glb'),
    export_format='GLB',export_animations=False,export_vertex_color='ACTIVE',export_all_vertex_colors=True)
