# Offline derivation of the clothed rig with masked face and hand textures. Run in a folder with verified MakeHuman inputs.
import json, hashlib, pathlib
import numpy as np,zipfile,io
from PIL import Image,ImageDraw,ImageFilter
out=pathlib.Path(__file__).parent/'materials'
out.mkdir(exist_ok=True)
for path,digest in {
"weights.json":"0f3641d651ae3d00ad6b4ccee43142edb109d3bd909d27d9e4139ef1beed8625",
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
 # Collapse twist and facial helper bones onto the live skeleton.
 weights=np.zeros((len(v),11))
 for name,entries in json.load(open('weights.json'))['weights'].items():
  offset=3 if name.endswith('.L') else 7
  if name.startswith(('root','pelvis')):slot=0
  elif name.startswith(('breast','shoulder','spine','clavicle','neck01')):slot=1
  elif name.startswith('upperleg'):slot=offset
  elif name.startswith(('lowerleg','foot','toe')):slot=offset+1
  elif name.startswith('upperarm'):slot=offset+2
  elif name.startswith(('lowerarm','wrist','metacarpal','finger')):slot=offset+3
  else:slot=2
  for index,weight in entries:weights[index,slot]+=weight
 hip=j('l-upper-leg')[1]
 torso=(v-[0,hip,.16])*[.102,.434/(j('l-shoulder')[1]-hip),.085]+[0,.79,0]
 def expose(valid):
  for q in uv[F[valid[F[:,:,0]].all(1),:,1]]:
   draw.polygon([tuple(pt) for pt in ((q*[1,-1]+[0,1])*2048).astype(int)],fill=255)
 eye=j('l-eye')
 coords=(v-[0,eye[1],eye[2]])*[.15,.159,.138]+[0,.045,.099]
 head=(coords[:,1]>-.18)&(abs(coords[:,0])<.151)
 expose(head)
 visible=head.copy()
 spaces=[torso,torso,coords*[.88,.70,.779]+[0,1.438,.009]]
 weights[head]=0
 weights[head,2]=1
 result={}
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
  expose(valid)
  visible|=valid
  shoulder=sign*(.238 if sex=='male' else .217)
  for start,end,length,width,x,y in [
   ('upper-leg','knee',.365,.093,.107*sign,.79),
   ('knee','ankle',.339,.089,.107*sign,.425),
   ('shoulder','elbow',.312,.113,shoulder,1.224),
   ('elbow','hand',.224,.092,shoulder,.912)]:
   origin=joint(start)
   axis=joint(end)-origin
   right=unit(np.cross([0,0,1],axis))
   basis=np.array([right,-unit(axis),np.cross(right,-unit(axis))])
   local=(v-origin)@basis.T
   local*=np.array([width,length/np.linalg.norm(axis),width])
   if start=='elbow':
    fingers=palm*[.105,.084,.103]
    t=np.clip((-fingers[:,1]-.065)/.104,0,1)
    bend=t*t*(3-2*t)
    fingers[:,0]-=sign*.025*bend*bend
    fingers[:,1]+=.011*bend-.224
    local[valid]=fingers[valid]
   spaces.append(local+[x,y,0])
 pairs,idx=np.unique(F.reshape(-1,2),axis=0,return_inverse=True)
 ids=pairs[:,0]
 w=weights[ids]
 bones=np.argsort(-w,axis=1)[:,:4]
 w=np.take_along_axis(w,bones,axis=1)
 assert np.all(w.sum(1)>0)
 w/=w.sum(1)[:,None]
 rest=np.zeros((len(ids),3))
 for i,space in enumerate(spaces):
  rest+=space[ids]*np.sum(w*(bones==i),axis=1)[:,None]
 rest[:,1]=np.maximum(rest[:,1],.012)
 assert np.max(abs(rest[:,0]))<.45 and rest[:,1].max()<1.7
 def flat(a):return a.astype(int).flatten().tolist()
 result['body']=[flat(np.rint(np.c_[rest,uv[pairs[:,1]]]*100000)),
  flat(idx.reshape(-1,4)[:,[0,1,2,0,2,3]]),flat(bones),flat(np.rint(w*10000)),flat(visible[ids])]
 skin=Image.composite(skin,Image.new("RGB",skin.size,(163,106,82)),mask.filter(ImageFilter.MaxFilter(9)))
 skin.save(out/(sex+'.jpg'),quality=94,subsampling=0,optimize=True)
 (out/(sex+'.json')).write_text(json.dumps(result,separators=(',',':')))
 print(sex,{k:len(v[1])//3 for k,v in result.items() if isinstance(v,list)})
