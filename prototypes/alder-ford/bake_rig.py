"""Regenerate articulation landmarks and weights from the pinned CC0 inputs for bake.py.
Run in the same input directory as bake.py. No diffuse archive is required."""
import hashlib
import json
from pathlib import Path
from math import hypot

files = {
    "default.mhskel":"99f179bce0aa850b45d4191a1d0d234c5851f881c057439470ded3bddf729a24",
    "weights.json":"0f3641d651ae3d00ad6b4ccee43142edb109d3bd909d27d9e4139ef1beed8625",
    "base.obj":"8e761e6624b8f54536409135d1636da63b32486a90d4897f84e121d144f6fb4c",
    "male.target":"70e228ba7164737dae664454394536fc5935fa48d333c1a97d77e2dc6eacc5f5",
    "female.target":"118379f6e8ba9266247fdb8788a20e1df40a239f97ced0b9905bcbcc74f6e820",
}
for path, digest in files.items():
    if hashlib.sha256(Path(path).read_bytes()).hexdigest()!=digest:
        raise ValueError(path)

def sub(a,b):
    return [x-y for x,y in zip(a,b)]
def dot(a,b):
    return sum(x*y for x,y in zip(a,b))
def cross(a,b):
    return [a[i-2]*b[i-1]-a[i-1]*b[i-2] for i in range(3)]
def unit(v):
    return [a/hypot(*v) for a in v]

rig=json.loads(Path('default.mhskel').read_text())
assert rig['license']=='CC0'
base,groups=[],{}
for line in Path('base.obj').read_text().splitlines():
    p=line.split()
    if not p: continue
    if p[0]=='v': base.append(list(map(float,p[1:])))
    if p[0]=='g': group=groups.setdefault(p[1],set())
    if p[0]=='f':
        for pair in p[1:]:
            group.add(tuple(int(i)-1 for i in pair.split('/')[:2]))

# Preserve the order of UV-split vertices in the existing anatomy files.
pairs=sorted(groups['body'])
weights=json.loads(Path('weights.json').read_text())['weights']
out=Path(__file__).parent/'materials'
for gender in ['male','female']:
    positions=[v[:] for v in base]
    for row in Path(gender+'.target').read_text().splitlines():
        p=row.split()
        if not p or p[0].startswith('#'):continue
        pos=positions[int(p[0])]
        for j in range(3):pos[j]+=float(p[j+1])
    result=[]
    names=list(rig['bones'])
    def origin(key):
        ids=rig['joints'][key]
        return [sum(positions[i][k] for i in ids)/len(ids) for k in range(3)]
    def pivot(name):
        return origin(rig['bones'][name]['head'])
    def face(p):
        return [round(a*b+c,6) for a,b,c in zip(sub(p,pivot('eye.L')),[.15,.159,.138],[pivot('eye.L')[0]*.15,.045,.099])]
    def cranial(n):
        while n:
            if n=='head':return True
            n=rig['bones'][n]['parent']
        return False
    face_bones=[[n,b['parent'],*face(pivot(n)),*face(origin(b['tail']))] for n,b in rig['bones'].items() if n!='head' and cranial(n)]
    face_weights={}
    for n,entries in weights.items():
        if not cranial(n) and not n.startswith('neck'):continue
        for index,w in entries:face_weights.setdefault(index,[]).append((names.index(n),w))
    data=json.loads((out/(gender+'.json')).read_text())['body']
    assert len(pairs)==len(data[4])
    skin=[]
    for i,(v,_) in enumerate(pairs):
        if not data[4][i] or data[0][5*i+1]<135500 or v not in face_weights:continue
        influences=sorted(face_weights[v],key=lambda a:-a[1])[:4]
        if all(names[n]=='head' for n,_ in influences):continue
        skin.append([i,*[j for n,w in influences for j in [n,round(10000*w)]]])
    for side in ['r','l']:
        sign=1 if side=='l' else -1
        def joint(name):
            ids={v for v,_ in groups['joint-'+side+'-'+name]}
            return [sum(positions[i][k] for i in ids)/len(ids) for k in range(3)]
        wrist=joint('hand')
        down=unit(sub(joint('finger-3-4'),wrist))
        across=unit(cross(sub(joint('finger-1-1'),wrist),down))
        forward=cross(down,across)
        def local(point):
            delta=sub(point,wrist)
            return [round(1e5*c) for c in [dot(across,delta),-dot(down,delta),dot(forward,delta)]]
        joints=[local(joint('finger-%s-%s'%(f,n))) for f in range(1,6) for n in range(1,5)]
        tag='.'+side.upper()
        meta=[local(pivot('metacarpal'+str(i)+tag)) for i in range(1,5)]
        ankle=pivot('foot'+tag)
        def toe(p):
            x,y,z=sub(p,ankle)
            return [round(k,6) for k in [.109*x+sign*(.024 if gender=='male' else .016),.108*y,.119*z]]
        toes=[[n,b['parent'],*toe(pivot(n)),*toe(origin(b['tail']))] for n,b in rig['bones'].items() if n.startswith('toe') and n.endswith(tag)]
        influences={}
        for name,entries in weights.items():
            if not name.endswith('.'+side.upper()):continue
            if name.startswith('finger'):
                slot=1+3*(int(name[6])-1)+int(name[8])-1
            elif name.startswith('metacarpal'):slot=16+int(name[10])
            elif name.startswith('wrist'):slot=0
            elif name.startswith('lowerarm'):slot=16
            else:continue
            for index,weight in entries:
                slots=influences.setdefault(index,{})
                slots[slot]=slots.get(slot,0)+weight
        vertices=[]
        for i,(v,_) in enumerate(pairs):
            x,y=data[0][5*i:5*i+2]
            if not (x*sign>0 and 49000<y<76000 and v in influences):continue
            source=sorted(influences[v].items(),key=lambda e:-e[1])[:4]
            total=sum(w for _,w in source)
            if not total: continue
            vertices.append([i,*local(positions[v]),*[n for slot,w in source for n in [slot,round(w*10000/total)]]])
        assert all(any(v[0]==i for v in vertices) for i,m in enumerate(data[4])
                   if m and data[0][i*5+1]<80000 and data[0][i*5]*sign>0)
        result.append(dict(joints=joints,vertices=vertices,meta=meta,toes=toes))
    (out/(gender+'-rig.json')).write_text(json.dumps(dict(names=names,hands=result,face=face_bones,skin=skin),separators=(',',':'))+'\n')
