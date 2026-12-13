# Offline derivation of the visible anatomy only. Run in a folder with verified MakeHuman inputs.
import json, hashlib, pathlib
import numpy as np,zipfile,io
from PIL import Image,ImageDraw,ImageFilter
out=pathlib.Path(__file__).parent/'materials'
out.mkdir(exist_ok=True)
for path,digest in {
"pack.zip":"b542127a8e25547c7c29c19f2d1d2adb9a664c80396ecd694095dbc8028a0107",
"base.obj":"8e761e6624b8f54536409135d1636da63b32486a90d4897f84e121d144f6fb4c",
"male.target":"70e228ba7164737dae664454394536fc5935fa48d333c1a97d77e2dc6eacc5f5",
"female.target":"118379f6e8ba9266247fdb8788a20e1df40a239f97ced0b9905bcbcc74f6e820",
}.items():
 if hashlib.sha256(pathlib.Path(path).read_bytes()).hexdigest()!=digest:raise ValueError(path)

pack=zipfile.ZipFile("pack.zip")
V=[];UV=[];G={}
for line in open("base.obj"):
 a=line.split()
 if not a:continue
 if a[0]=='v':V.append(list(map(float,a[1:])))
 if a[0]=='vt':UV.append(list(map(float,a[1:])))
 if a[0]=='g':group=a[1];G[group]=[]
 if a[0]=='f':G[group].append([[int(n)-1 for n in pair.split('/')[:2]] for pair in a[1:]])
uv=np.array(UV)
F=np.array(G['body'])
for sex in ['female','male']:
 v=np.array(V)
 m=np.loadtxt(sex+'.target');v[m[:,0].astype(int)]+=m[:,1:]
 def j(k):return v[np.unique(np.array(G['joint-'+k])[:,:,0])].mean(0)
 skin=Image.open(io.BytesIO(pack.read('skins/young_caucasian_'+sex+'/young_lightskinned_'+sex+'_diffuse.png')))
 mask=Image.new("L",skin.size)
 draw=ImageDraw.Draw(mask)
 result={}
 def emit(name,coords,valid,skin_part=False):
  f=F[valid]
  pairs,idx=np.unique(f.reshape(-1,2),axis=0,return_inverse=True)
  idx=idx.reshape(-1,4)[:,[0,1,2,0,2,3]]
  tc=uv[pairs[:,1]]
  if skin_part:
   for q in uv[f[:,:,1]]:
    draw.polygon([tuple(pt) for pt in ((q*[1,-1]+[0,1])*2048).astype(int)],fill=255)
  result[name]=[np.rint(np.c_[coords[pairs[:,0]],tc]*100000).astype(int).flatten().tolist(),idx.flatten().tolist()]
 eye=j('l-eye')
 coords=(v-[0,eye[1],eye[2]])*[.15,.159,.138]+[0,.045,.099]
 head=(coords[:,1]>-.18)&(abs(coords[:,0])<.151)
 emit("head",coords,head[F[:,:,0]].all(1),True)
 result['orbit']=round(eye[0]*.15,5)
 def unit(a):return a/np.linalg.norm(a)
 for side in ['l','r']:
  sign=1 if side=='l' else -1
  def joint(name):return j(side+'-'+name)
  wrist=joint('hand')
  down=unit(joint('finger-3-4')-wrist)
  across=unit(np.cross(joint('finger-1-1')-wrist,down))
  forward=np.cross(down,across)
  palm=(v-wrist)@np.array([across,-down,forward]).T
  valid=(palm[:,1]<.28)&(v[:,0]*sign>3.1)
  emit('hand'+side,palm*[.105,.084,.103]+[0,-.224,0],valid[F[:,:,0]].all(1),True)
  for part,start,end,length,width,high,low in [('leg','upper-leg','knee',.365,.116,.068,.418),('arm','shoulder','elbow',.312,.137,.101,.34)]:
   origin=joint(start)
   axis=joint(end)-origin
   right=unit(np.cross([0,0,1],axis))
   basis=np.array([right,-unit(axis),np.cross(right,-unit(axis))])
   local=(v-origin)@basis.T
   local*=np.array([width,length/np.linalg.norm(axis),width])
   r=np.linalg.norm(local[:,[0,2]],axis=1)
   ok=(r<(.137 if part=='leg' else .099))&(local[:,1]<-high)&(local[:,1]>-low)
   # Ease for seams. Retain the contour of the deltoid, triceps and thigh.
   local[:,[0,2]]*=1.08
   emit(part+side,local,ok[F[:,:,0]].all(1))
 skin=Image.composite(skin,Image.new("RGB",skin.size,(163,106,82)),mask.filter(ImageFilter.MaxFilter(9)))
 skin.save(out/(sex+'.jpg'),quality=94,subsampling=0,optimize=True)
 (out/(sex+'.json')).write_text(json.dumps(result,separators=(',',':')))
 print(sex,{k:len(v[1])//3 for k,v in result.items() if isinstance(v,list)})
