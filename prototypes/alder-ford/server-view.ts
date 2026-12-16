import { contact } from './furniture';
import { riverbank } from './riverbank';
import {finishPass} from './finish-pass';
import {understory} from './understory';
import {crossing} from './crossing';
import {daylight} from './daylight';
import {riverReflection} from './rainlight';
import { environmentLayer } from './environment';
import { heroRig } from './player-appearance';
import { buildingScale,housePoint } from '../../packages/contracts/src/spatial';
import type { Environment,HeroLook } from '../../packages/contracts/src/spatial';
import { visionMesh, type SightZones } from './vision-mesh';
import { frameClock, framePressure } from './frame-clock';
import * as T from 'three';
import { fordPlan } from './ford-plan';
import { studioLayer, type Layout } from './studio-layer';
import { flat, demo, heightSampler } from './atlas';
import { same, cell, terrain, edge, role, foundation, groundMap } from './world';
import { field, model, paint, tint } from './scenery';
import { outdoorScale } from './dimensions';
import { metre, sill } from './units';
import {makeInn,innHeight} from './inn';
import {upperDeck} from './inn-rooms';
import {inInn,innSeats,innDoor,innFixtures} from '../../packages/contracts/src/inn';
import { deckHeight } from './spans';
import { batchStatic } from './batches';
import { graphics } from './graphics';
import { drawSpatial } from './graphics-lod';
import { climate } from './weather';
import { traveller } from './actors';
import { wolfRig } from './wolf-rig';
import { looks, lookKeys } from './powers';
import { groundDelta, setFootSurface } from './footing';
import { prepareView } from './prepare-view';
import { clearView } from './sight';
import {magic} from './magic';
import type { CombatCue, CombatUnit } from '../../packages/contracts/src/spatial';
import { pose, posture } from './combat-view';

type Point = { x: number; y: number };
type Token = Point & {
  id: string;
  sceneId: string;
  ownerUserId?:string|null;
  marker?: string;
  rotation: number;
  opacity: number;
  resources: ({ label: string; current: number; maximum: number } | null)[];
};
type Board = {
  innUpper?:boolean;
  viewAsUserId?:string;
  spellArea?:{x:number;y:number;width:number;rotation:number;kind:string}|undefined;
  combatCue?:CombatCue;
  combatFocus?:boolean;
  environmentPreview?: (Point & {radius:number;from?:Point}) | undefined;
  stealthZones?: SightZones | undefined;
  studioPlay?: boolean;
  studioMode?: boolean;
  sceneId: string;
  tokens: Token[];
  selectedTokenIds: string[];
};
type Snapshot = { looks?:Record<string,HeroLook>; combat?:CombatUnit[]; environment?: Environment | undefined; studio?: Layout; segments: { kind: string; start: Point; end: Point; open: boolean }[] };
// One authored tile spans two campaign cells. Only the server accepts movement.
const px = 64;
const toWorld = (n: number) => n / px - 15;
const toPixel = (n: number) => (n + 15) * px;

function village(scene: T.Scene, blank: boolean,canvas:HTMLCanvasElement,schedule:()=>void,failed:()=>void) {
  const atlas = blank ? flat() : demo(),
    map = atlas.layers[1],
    ground = groundMap(map);
  const surface = heightSampler(atlas, 1, true),
    height = heightSampler(atlas, 1);
  const groundHeight = (x: number, z: number) =>
    ground.get(cell({ x: Math.floor(x), z: Math.floor(z) })) === 'bridge' ? deckHeight : height(x, z);
  const bridge=new T.Group();
  const props=environmentLayer(scene,blank?groundHeight:(x,z)=>innHeight(x,z)??groundHeight(x,z),bridge,blank);
  let upstairs=false;
  let floors:{x:number;z:number;top:number;c:number;s:number;extent:number}[]=[];
  function support(doc:Layout|undefined){
    floors=[];
    for(const p of doc?.props??[]){
      if(!p.house)continue;
      const base=props.floor(p.x/64-15,p.y/64-15)+.008;
      for(const tile of p.house.parts){
        if(tile.module!=='Floor'||tile.layer!=='Ground')continue;
        const center=housePoint(p,tile.xyz[0],tile.xyz[1]),a=(p.angle-tile.yaw)*Math.PI/180;
        const extent=buildingScale*p.scale/2;
        floors.push({x:center.x/2-15,z:center.y/2-15,top:base+extent*(tile.xyz[2]+.45),c:Math.cos(a),s:Math.sin(a),extent});
      }
    }
  }
  function floor(x:number,z:number){
    if(upstairs&&x>=-9&&x<=-2&&z>=-6&&z<=0)return upperDeck;
    for(const t of floors){
      const dx=x-t.x,dz=z-t.z;
      if(Math.abs(dx*t.c+dz*t.s)<=t.extent+.001&&Math.abs(dz*t.c-dx*t.s)<=t.extent+.001)return t.top;
    }
    return props.floor(x,z);
  }
  setFootSurface(floor);
  const geo = field.geometry,
    v = geo.attributes.position;
  for (let i = 0; i < v.count; i++) v.setZ(i, surface(v.getX(i), -v.getY(i)));
  v.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  const staticParts=new T.Group(),objects=new T.Group();
  const inn=blank?undefined:makeInn(scene,canvas,()=>canvas.dataset.innModel==='fallback'?failed():schedule());
  const landscape=paint(map,false,height);
  const rail=landscape.getObjectByName('ford-parapet');
  if(rail){
    rail.removeFromParent();
    rail.traverse(n=>{if(n instanceof T.InstancedMesh)n.dispose()});
  }
  scene.add(field,landscape,bridge,objects,staticParts);
  const removeBank=blank?undefined:riverbank(scene,height,()=>{canvas.dataset.riverbank="ready";schedule()});
  if(!blank) scene.add(understory(ground,height,blank));
  for (const p of map) {
    if (terrain(p.kind) || role(p.kind) || edge(p.kind) || ground.get(cell(p))==='wood') continue;
    const g = model(p, false, false, ground);
    g.scale.multiplyScalar(outdoorScale(p.kind));
    g.position.y = height(g.position.x, g.position.z) + (foundation(p) ? sill - 0.32 * g.scale.y : 0);
    g.userData.p = p;
    g.userData.units = outdoorScale(p.kind);
    objects.add(g);
  }
  batchStatic(objects, staticParts);
  const air = climate(scene);
  air.bind(objects, map, [], scene);
  tint(false, 0, false);
  return {
    air,objects,inn,removeBank,
    props,support,
    floor,
    change(board: Board, snapshot: Snapshot) {
      if (blank) return;
      const open=snapshot.segments.some(s=>innDoor(s)&&s.open);
      upstairs=!!board.innUpper;
      inn?.change(open,upstairs||!!board.studioMode||open||board.tokens.some(t=>t.sceneId===board.sceneId&&t.opacity&&inInn(t)),snapshot.environment?.inn,upstairs);
    },
  };
}

let raiderSource:Promise<()=>T.Object3D>|undefined;
async function loadRaider(){
  const [{GLTFLoader},{clone}]=await Promise.all([import('three/examples/jsm/loaders/GLTFLoader.js'),import('three/examples/jsm/utils/SkeletonUtils.js')]);
  const {scene}=await new GLTFLoader().loadAsync(new URL('./raider-v8.glb',import.meta.url).href);
  // Match the hands to the darker ochre-green skin baked into the body atlas.
  scene.traverse(n=>{
    if(n instanceof T.Mesh && n.material instanceof T.MeshStandardMaterial && /^Hand\.[LR] skin$/.test(n.material.name)){
      n.material.color.setRGB(.73,.59,.63);
    }
  });
  return ()=>clone(scene);
}
type Motion=(time:number,dt:number,distance:number,heading:number)=>void;
function raider(root:T.Group,fallback:Motion,refresh:()=>void):Motion{
  let tick=fallback;
  (raiderSource??=loadRaider()).then(make=>{
    if(!root.parent)return;
    const figure=make();
    // The fallback traveller has anisotropic proportions. The authored Raider already
    // has its own build and is 1.17 units tall against a 1.7-unit traveller.
    root.scale.setScalar(metre*1.57);
    figure.traverse(n=>{if(n instanceof T.Mesh){n.castShadow=true;n.receiveShadow=true}});
    const joints=['ThighL','ThighR','UpperArmL','UpperArmR','CalfL','CalfR','Spine','Head'].map(name=>{
      const joint=figure.getObjectByName(name)!;
      const rest=joint.quaternion.clone();
      return (x:number)=>{joint.quaternion.copy(rest);joint.rotateX(x)};
    });
    for(const child of [...root.children])release(child);
    root.add(figure,contact(.93,.68));
    root.userData.raider=true;
    refresh();
    let cycle=0,weight=0;
    tick=(time,dt,distance,heading)=>{
      root.rotation.y=heading;
      cycle+=distance*8;
      weight+=((distance>0.0001?1:0)-weight)*Math.min(1,dt*14);
      const step=Math.sin(cycle)*weight,breath=Math.sin(time*2.7)*.025;
      joints[0]!(step*.51);joints[1]!(-step*.51);
      const {swing,windup,block,cast,ranged,recoil,evade,down}=root.userData;
      const lean=.34*swing-.17*windup+.2*block-.28*recoil;
      joints[2]!(-step*.28+breath-.72*block-.8*cast-.64*ranged+.32*down);
      joints[3]!(step*.28-breath-1.25*windup+.87*swing-.32*block-.76*cast-.46*ranged+.28*down);
      joints[4]!(Math.max(0,step)*.67);joints[5]!(Math.max(0,-step)*.67);
      joints[6]!(breath+lean);joints[7]!(-breath-lean*.46);
      const left=groundDelta(root,-.105,0),right=groundDelta(root,.105,0);
      figure.rotation.set(-1.48*down, .36*windup-.49*swing, .25*evade-.18*recoil+(right-left)*1.5*(1-down));
      figure.position.set(.13*evade, Math.max(left,right,0)+.16*down+.019*Math.abs(step), .095*swing-.08*recoil);
    };
  }).catch(()=>{raiderSource=undefined;console.warn('Raider unavailable, keeping fallback')});
  return (...args)=>tick(...args);
}

// Restrict the authored street behaviour to the inn apron and crossing.
function onCrossing(x:number,z:number){
  return x>=-6.3&&x<=6.3&&z>=.25&&z<=4.55;
}
function actor(marker: string,player:boolean,refresh:()=>void,appearance?:HeroLook) {
  const look = lookKeys.find((k) => 'ford:' + k === marker);
  const form = look
    ? looks[look].form
    : marker === 'ford:yan'
      ? 'yan'
      : marker === 'ford:ruta'
        ? 'ruta'
        : 'mira';
  const rig = appearance ? heroRig(appearance) : form === 'wolf' ? undefined : traveller(form === 'yan' ? 1 : form === 'ruta' ? 2 : 0, look,player);
  const root = rig?.root ?? model({ kind: 'wolf', side: false, x: 0, z: 0 });
  const update = rig?.update ?? wolfRig(root, look);
  root.scale.multiplyScalar(metre*(rig?1.57:1.39));
  const dest = new T.Vector3();
  const stride={speed:0,walking:false,human:Boolean(rig)&&marker!=='ford:raider'};
  if(marker==='ford:raider') return {stride,root,update:raider(root,update,refresh),marker,player,dest,down:false,heading:0,hit:0,hp:undefined as number|undefined};
  return { stride, root, update, marker, player, dest, down: false, heading: 0, hit: 0, hp: undefined as number | undefined };
}
function release(root: T.Object3D) {
  root.removeFromParent();
  root.traverse((n) => {
    if (n instanceof T.SkinnedMesh) n.skeleton.dispose();
    if (n instanceof T.InstancedMesh) n.dispose();
    if (n instanceof T.Mesh && n.userData.ownMaterial) n.material.dispose();
    if (n instanceof T.Mesh && n.userData.unique) n.geometry.dispose();
  });
}
export function startVillage(
  canvas: HTMLCanvasElement,
  initial: Board,
  snapshot: Snapshot,
  q: 'low' | 'balanced' | 'high' | 'ultra',
  project: (points: Map<string, Point>) => void,
  failed: () => void,
) {
  // A modified layout must not leave the player walking through an invisible wall.
  const signature = (s: Snapshot['segments'][number] | ReturnType<typeof fordPlan>[number]) =>
    [s.kind, s.start.x, s.start.y, s.end.x, s.end.y].join('/');
  const blank = !snapshot.segments.length;
  const plan = new Set(blank ? [] : fordPlan().map(signature));
  let checked: Snapshot['segments'] | undefined;
  graphics.choose(q);
  const settings = graphics.settings;
  const renderer = new T.WebGLRenderer({ canvas, antialias: q==='balanced', powerPreference: q==='ultra'||q==='high'?'high-performance':'default' });
  const finish=finishPass(renderer,q);
  renderer.setPixelRatio(Math.min(devicePixelRatio, settings.pixelRatio) * settings.scale);
  renderer.shadowMap.enabled = !!settings.shadows;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 120);
  scene.background = new T.Color('#314b51');
  const sun = new T.DirectionalLight('#ffe0ae', 3.13),
    rim = new T.DirectionalLight('#b4ccff', 0.34);
  sun.position.set(-10, 11, 6);
  rim.position.set(8, 7, 11);
  sun.castShadow = !!settings.shadows;
  if (settings.shadows) {
    sun.shadow.mapSize.setScalar(q==='ultra'?Math.min(4096,renderer.capabilities.maxTextureSize):settings.shadows);
    Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, far: 48 });

    sun.shadow.normalBias = 0.008;
    sun.shadow.bias=-.00016;
    sun.shadow.radius=2;
    sun.shadow.camera.far=70;
    sun.shadow.camera.updateProjectionMatrix();
  }
  scene.add(new T.HemisphereLight('#d8e6ff', '#9992ac', 1.04), sun, rim);
  const land = village(scene, blank,canvas,schedule,failed);
  const fx=magic(scene,new T.Group(),p=>new T.Vector3(p.x,land.floor(p.x,p.z),p.z));
  const template=new T.Group();
  scene.add(template);
  const surface=new T.MeshBasicMaterial({color:0xff9f35,transparent:true,opacity:.23,side:T.DoubleSide,depthTest:false,depthWrite:false});
  const border=new T.LineBasicMaterial({color:0xffde81,transparent:true,depthTest:false,depthWrite:false});
  const shapes=['AREA_CIRCLE','AREA_CONE','AREA_SQUARE'].map(kind=>{
    const corners=kind==='AREA_CIRCLE'?Array.from({length:64},(_,i)=>new T.Vector2(Math.cos(i*Math.PI/32),Math.sin(i*Math.PI/32))):
      [new T.Vector2(-1,kind==='AREA_CONE'?0:-1),new T.Vector2(1,-1),new T.Vector2(1,1),...(kind==='AREA_CONE'?[]:[new T.Vector2(-1,1)])];
    const fill=new T.Mesh(new T.ShapeGeometry(new T.Shape(corners)),surface);
    const line=new T.LineLoop(new T.BufferGeometry().setFromPoints(corners),border);
    fill.renderOrder=9;line.renderOrder=10;
    fill.rotation.x=line.rotation.x=Math.PI/2;
    template.add(fill,line);
    return {fill,line,kind};
  });
  const recent=new Set<string>();
  let tracking:string|undefined;
  // Initial composition includes the road. Orbit close-ups around the actor
  // instead of the point in front of their boots. A manual pan releases it.
  let portrait:string|undefined;
  const opticalCentre=new T.Vector3();
  function portraitBlend(){
    return !playing||studioMode||atInn||blank?0:1-T.MathUtils.smoothstep(span,2.1,5.6);
  }
  const frameTarget=new T.Vector3();
  let follow:T.Vector3|undefined,innFocus:T.Vector3|undefined,atInn=false;
  const sight=visionMesh(scene,toWorld,land.floor);
  const layer = studioLayer(scene, land.props.floor, sun, schedule, !blank,canvas);
  const figures = new Map<string, ReturnType<typeof actor>>();
  const ring = new T.Mesh(
    new T.RingGeometry(0.22, 0.24, 48),
    new T.MeshBasicMaterial({ color: '#ffd284', side: T.DoubleSide }),
  );
  ring.rotation.x = -Math.PI / 2;
  scene.add(ring);
  const arc=new T.Line(new T.BufferGeometry(),new T.LineDashedMaterial({color:0xffe6a3,dashSize:.089,gapSize:.042}));
  scene.add(arc);
  const area=new T.Mesh(new T.RingGeometry(.87,1,48),new T.MeshBasicMaterial({color:0xffbd54,transparent:true,opacity:.88,side:T.DoubleSide,depthWrite:false}));
  area.rotation.x=-Math.PI/2;scene.add(area);
  const focus = new T.Vector3(0.5, 0, 0.4),
    ray = new T.Raycaster();
  let span = 18,
    angle = 0.46,
    raf = 0,
    previous = 0,
    stop = false,
    elapsed = 0,
    selected: string | undefined;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const lane=blank?undefined:crossing(scene,land.floor);
  const light=daylight(scene,sun,rim,land.objects,land.floor,reduced);
  const reflect=riverReflection(blank?0:q==='ultra'?1024:q==='high'?640:0);
  let desiredSpan=span,desiredAngle=angle;
  const screen = (p: Point) => {
    const x = toWorld(p.x),
      z = toWorld(p.y);
    const v = new T.Vector3(x, land.floor(x, z), z).project(camera);
    return { x: ((1 + v.x) * canvas.clientWidth) / 2, y: ((1 - v.y) * canvas.clientHeight) / 2 };
  };
  const projection = {
    screen,
    pickObject(p:Point){
      ray.setFromCamera(new T.Vector2(p.x*2/canvas.clientWidth-1,1-p.y*2/canvas.clientHeight),camera);
      return land.props.pick(ray);
    },
    world(p: Point) {
      ray.setFromCamera(
        new T.Vector2((p.x * 2) / canvas.clientWidth - 1, 1 - (p.y * 2) / canvas.clientHeight),
        camera,
      );
      const out = new T.Vector3();
      let y = 0;
      for (let i = 0; i < 5; i++) {
        ray.ray.at((y - ray.ray.origin.y) / ray.ray.direction.y, out);
        y = land.floor(out.x, out.z);
      }
      return { x: toPixel(out.x), y: toPixel(out.z) };
    },
  };
  // Lower the lens on approach while keeping the optical centre and focus
  // distance fixed. Projection, picking and drag use the same elevation.
  function elevation(){
    if(!playing||studioMode||atInn)return .688;
    return T.MathUtils.lerp(.425,.688,T.MathUtils.smoothstep(span,4.2,13.5))-.209*portraitBlend();
  }
  function positionLens(){
    const pitch=elevation(),distance=Math.hypot(28,23),radius=distance*Math.cos(pitch);
    const zoom=portraitBlend();
    opticalCentre.copy(focus);
    const pivot=portrait&&figures.get(portrait);
    if(pivot&&zoom>0){
      const p=pivot.root.position;
      opticalCentre.lerp(p,zoom);
    }
    opticalCentre.y+=zoom*(.365+.196*(1-T.MathUtils.smoothstep(span,1.08,1.82)));
    camera.position.set(radius*Math.sin(angle),distance*Math.sin(pitch),radius*Math.cos(angle)).add(opticalCentre);
    camera.lookAt(opticalCentre);
  }
  function view() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const ratio=renderer.getPixelRatio();
    if(canvas.width!==Math.floor(w*ratio)||canvas.height!==Math.floor(h*ratio))renderer.setSize(w,h,false);
    canvas.parentElement?.style.setProperty('--miniature-height',Math.max(46,w*.58/span)+'px');
    const dy = (span * h) / w / 2;
    Object.assign(camera, { left: -span / 2, right: span / 2, top: dy, bottom: -dy });
    positionLens();
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  let previousUpper=false;
  let framed:string|undefined;
  let overview:{focus:T.Vector3;span:number;angle:number}|undefined;
  let studioMode = false,
    playing = false;
  let dynamic:Environment|undefined;
  const falls=new Map<string,{origin:T.Vector3;elapsed:number}>();

  function update(board: Board, projection: Snapshot, instant: boolean) {
    if (Boolean(board.studioMode) !== studioMode || Boolean(board.studioPlay) !== playing) {
      playing = !!board.studioPlay;
      studioMode = !!board.studioMode;
      focus.set(studioMode && !blank ? -3.45 : 0.5, 0, studioMode && !blank ? 2 : 0.4);
      const hero=playing&&(board.tokens.find(t=>t.id===board.selectedTokenIds[0])??board.tokens.find(t=>t.ownerUserId&&t.ownerUserId===board.viewAsUserId)??board.tokens.find(t=>t.ownerUserId));
      portrait=hero&&onCrossing(hero.x/2-15,hero.y/2-15)?hero.id:undefined;
      if(hero)focus.set(hero.x/2-15,0,hero.y/2-15);
      span = studioMode ? 13.5 : playing ? (blank ? 8.2 : 13) : 18;
      angle = studioMode ? -0.45 : playing ? -0.38 : 0.46;
      if(playing&&!blank){span=12.8;angle=-.37;focus.x+=.43;focus.z-=.68}
      desiredSpan=span;desiredAngle=angle;
      view();
    }
    if (projection.segments !== checked) {
      const actual = new Set(projection.segments.map(signature));
      if (
        actual.size !== plan.size ||
        projection.segments.length !== plan.size ||
        [...actual].some((k) => !plan.has(k))
      ) {
        failed();
        return;
      }
      checked = projection.segments;
    }
    if(!instant&&!reduced&&dynamic&&projection.environment?.version!==dynamic.version){
      for(const o of projection.environment?.objects??[]){
        if(o.hp||!['bridge','deck'].includes(o.kind)||!dynamic.objects.find(p=>p.id===o.id)?.hp)continue;
        for(const [id,a] of figures){
          const p=a.root.position,dx=Math.abs(2*p.x+30-o.x),dz=Math.abs(2*p.z+30-o.y);
          if((o.across?dz:dx)<(o.kind==='bridge'?4:2)&&(o.across?dx:dz)<(o.kind==='bridge'?3:1))
            falls.set(id,{origin:p.clone(),elapsed:0});
        }
      }
    }
    dynamic=board.innUpper?undefined:projection.environment;
    land.props.sync(dynamic);
    land.support(projection.studio);
    const zone=board.spellArea;
    template.visible=!!zone;
    if(zone){
      const x=(zone.x+zone.width/2)/2-15,z=(zone.y+zone.width/2)/2-15;
      template.position.set(x,land.floor(x,z)+.04,z);
      template.scale.setScalar(zone.width/4);
      template.rotation.y=-zone.rotation*Math.PI/180;
      for(const {fill,line,kind} of shapes)fill.visible=line.visible=kind===zone.kind;
    }
    const preview=board.environmentPreview;
    arc.visible=Boolean(preview?.from);
    if(preview?.from){
      const x=preview.from.x/2-15,z=preview.from.y/2-15,a=preview.x/2-15,b=preview.y/2-15;
      const y=land.floor(x,z)+.42,end=land.floor(a,b)+.03;
      arc.geometry.setFromPoints(Array.from({length:25},(_,i)=>{
        const u=i/24;
        return new T.Vector3(x+(a-x)*u,y+(end-y)*u+4*u*(1-u),z+(b-z)*u);
      }));
      arc.geometry.computeBoundingSphere();arc.computeLineDistances();
    }
    area.visible=Boolean(preview);
    if(preview){
      const x=preview.x/2-15,z=preview.y/2-15;
      area.position.set(x,land.floor(x,z)+.045,z);
      area.scale.setScalar(preview.radius/2);
    }
    const layout=projection.studio;
    const editing=studioMode&&layout?.highlight?.length===1
      ?layout.props.find(o=>o.house&&o.id===layout.highlight![0]):undefined;
    if(editing&&framed!==editing.id){
      overview??={focus:focus.clone(),span:desiredSpan,angle:desiredAngle};
      framed=editing.id;
      const x=editing.x/64-15,z=editing.y/64-15;
      focus.set(x,land.floor(x,z)+.82,z);
      span=desiredSpan=Math.max(8,4.72*canvas.clientWidth/Math.max(1,canvas.clientHeight));
      angle=desiredAngle=-.51;
      innFocus=follow=undefined;
      view();
    }else if(!editing&&overview){
      if(studioMode){
        focus.copy(overview.focus);span=desiredSpan=overview.span;angle=desiredAngle=overview.angle;view();
      }
      overview=undefined;framed=undefined;
    }
    layer.sync(layout);
    light.change(projection.studio);
    canvas.dataset.fordTime=projection.studio?.atmosphere?.time??'day';
    canvas.dataset.fordWeather=projection.studio?.atmosphere?.weather??'clearing';
    sight(board.studioMode?undefined:board.stealthZones,board.tokens);
    selected = board.selectedTokenIds[0];
    const alive = new Set<string>();
    for (const t of board.tokens) {
      if (t.sceneId !== board.sceneId || !t.opacity) continue;
      alive.add(t.id);
      let a = figures.get(t.id);
      const appearance=projection.looks?.[t.id];
      const marker = appearance ? JSON.stringify(appearance) : t.marker ?? '';
      if (a?.marker !== marker || a.player!==Boolean(t.ownerUserId)) {
        if (a) release(a.root);
        a = actor(marker,Boolean(t.ownerUserId),schedule,appearance);
        figures.set(t.id, a);
        scene.add(a.root);
        a.root.position.set(t.x / 2 - 15, 0, t.y / 2 - 15);
        a.heading = (t.rotation * Math.PI) / 180;
        a.root.rotation.y = a.heading;
      }
      const fan=board.stealthZones?.find(g=>g.id===t.id)?.outer;
      if(fan&&fan.length>5){
        const index=Math.floor(fan.length/4)*2;
        const dx=fan[index]!-fan[0]!,dz=fan[index+1]!-fan[1]!;
        if(dx||dz)a.heading=Math.atan2(dx,dz);
      }
      const seat=innSeats[dynamic?.seated?.[t.id]??-1];
      a.root.userData.seat=seat;
      const x=(seat??t).x/2-15,z=(seat??t).y/2-15;
      const at=a.root.position;
      if(a.dest.x!==x||a.dest.z!==z){
        a.stride.walking=!blank&&!seat&&onCrossing(at.x,at.z)&&onCrossing(x,z);
        if(portrait===t.id&&!instant){
          focus.lerp(at,portraitBlend());
          portrait=undefined;
        }
        const mine=t.ownerUserId&&t.ownerUserId===board.viewAsUserId;
        if(a.stride.walking&&mine&&playing&&board.combatFocus&&!instant&&!reduced
          &&(span<9.5||Math.hypot(x-focus.x,z-focus.z)>span*.32))tracking=t.id;
      }
      a.dest.set(x,0,z);
      const stats=projection.combat?.find(unit=>unit.id===t.id);
      const hp = stats?.hp??t.resources.find((r) => r && r.maximum > 0 && /^(hp|оз|хиты)$/i.test(r.label))?.current;
      if(hp!==undefined&&a.hp!==undefined&&hp>a.hp&&!instant&&!reduced&&!fx.busy)
        fx.push({kind:'heal',from:a.dest.clone(),to:a.dest.clone()});
      if (hp !== undefined && a.hp !== undefined && hp < a.hp) a.hit = 0.33;
      a.hp = hp;
      a.down = hp === 0;
      if (instant || reduced || (!a.stride.walking && a.dest.distanceTo(at)>4)) {
        at.copy(a.dest);
        a.stride.speed=0;
        if(tracking===t.id)tracking=undefined;
      }
    }
    for (const [id, a] of figures)
      if (!alive.has(id)) {
        release(a.root);
        figures.delete(id);falls.delete(id);
      }
    const cue=board.combatCue;
    if(!board.combatFocus)follow=undefined;
    if(!board.combatFocus||!playing||board.innUpper||!tracking||!alive.has(tracking)||board.combatCue&&!recent.has(board.combatCue.id))tracking=undefined;
    if(cue&&cue.sceneId===board.sceneId&&!recent.has(cue.id)){
      recent.add(cue.id);
      if(recent.size>80)recent.delete(recent.values().next().value!);
      const attacker=figures.get(cue.source),victim=figures.get(cue.target);
      if(attacker&&victim&&!board.studioMode&&!reduced&&!instant){
        const from=attacker.dest.clone(),to=victim.dest.clone();
        const tint=cue.tint&&{radiant:0xffcb45,lightning:0x5affff,nature:0x7ffc47}[cue.tint];
        fx.push({kind:cue.kind,from,to,miss:cue.result==='miss',critical:cue.result==='critical',
          ...(tint&&{tint}),...(cue.result==='hit'||cue.result==='critical'?{hits:[to]}:{})});
        if(board.combatFocus)follow=from.clone().lerp(to,.55);
      }
    }
    canvas.dataset.heroFigures=String([...figures.values()].filter(f=>f.marker.startsWith('{')).length);
    land.change(board, projection);
    const inside=!!land.inn&&playing&&board.tokens.some(t=>t.sceneId===board.sceneId&&inInn(t)&&
      (t.id===board.selectedTokenIds[0]||t.ownerUserId===board.viewAsUserId&&!!t.ownerUserId));
    if(inside!==atInn||Boolean(board.innUpper)!==previousUpper){
      previousUpper=!!board.innUpper;
      atInn=inside;
      innFocus=board.innUpper?new T.Vector3(-5.5,upperDeck,-2.45):playing?new T.Vector3(inside?-5.5:-4.5,0,inside?-2:.65):undefined;
      if(playing){desiredSpan=inside?Math.max(11.9,6.85*canvas.clientWidth/Math.max(1,canvas.clientHeight)):12.8;desiredAngle=inside?-.09:-.37}
    }
    schedule();
  }
  const clock = frameClock(),pressure=framePressure();
  let shadowAge=0;
  function visibility() {
    cancelAnimationFrame(raf);
    raf = 0;
    previous = 0;
    clock.reset();
    pressure.reset();
    if (!document.hidden) schedule();
  }
  document.addEventListener('visibilitychange', visibility);
  function schedule() {
    if (!raf && !stop && !document.hidden) raf = requestAnimationFrame(draw);
  }
  const preparing=prepareView(renderer,scene,camera,finish.target);
  function draw(now: number) {
    raf = 0;
    if (stop) return;
    if(!preparing.ready(now)){
      schedule();
      return;
    }
    if (!clock.tick(now, Math.min(30, settings.fps))) {
      schedule();
      return;
    }
    const gap=previous?now-previous:0;
    const load=q==='ultra'&&!reduced?pressure.sample(gap):0;
    if(canvas.dataset.fordPressure!==String(load))canvas.dataset.fordPressure=String(load);
    const dt=Math.min(.09,gap/1000);
    // Keep progress along an accepted segment when the GPU misses several
    // refreshes. Bound animation integration independently of the wall clock.
    const travelTime=reduced?dt:Math.min(.24,gap/1000);
    previous = now;
    elapsed += dt;
    fx.frame(dt);
    if(Math.abs(span-desiredSpan)+Math.abs(angle-desiredAngle)>1e-5){
      const blend=reduced?1:1-Math.exp(-dt*15);
      span+=(desiredSpan-span)*blend;
      angle+=(desiredAngle-angle)*blend;
      view();
    }
    light.frame(elapsed,focus);
    lane?.frame(reduced?0:elapsed);
    if(tracking&&!follow&&!innFocus){
      const moving=figures.get(tracking)!;
      const at=moving.root.position;
      frameTarget.copy(at).lerp(moving.dest,.14);
      const zoom=portraitBlend();
      frameTarget.y=at.y*(.52+.48*zoom);
      frameTarget.z+=.28*(1-zoom);
      focus.lerp(frameTarget,1-Math.exp(-dt*4.8));
      positionLens();camera.updateMatrixWorld();
      if(focus.distanceTo(frameTarget)<.012&&Math.hypot(at.x-moving.dest.x,at.z-moving.dest.z)<.001)tracking=undefined;
    }
    if(innFocus){
      focus.lerp(innFocus,reduced?1:1-Math.exp(-dt*7));view();
      if(focus.distanceTo(innFocus)<.01)innFocus=undefined;
    }
    if(follow){
      focus.lerp(follow,1-Math.exp(-dt*9));
      positionLens();camera.updateMatrixWorld();
      if(focus.distanceTo(follow)<.01)follow=undefined;
    }
    const points = new Map<string, Point>(),
      visible: T.Group[] = [];
    let coverCount=0;
    ring.visible = false;
    const activeRoot=selected?figures.get(selected)?.root:undefined;
    for (const [id, a] of figures) {
      const root = a.root,
        p = root.position,
        dx = a.dest.x - p.x,
        dz = a.dest.z - p.z,
        d = Math.hypot(dx, dz);
      // Accelerate out of the turn, then brake over the last half stride.
      const stride=a.stride;
      const speed=stride.walking?Math.min(stride.human?1.87:2.15,stride.speed+dt*10.4,Math.sqrt(19*d)):2.15;
      stride.speed=d>.00001?speed:0;
      const distance=Math.min(d,(stride.walking?travelTime:dt)*speed);
      if (d > 0.00001) {
        p.x += (dx * distance) / d;
        p.z += (dz * distance) / d;
        a.heading = Math.atan2(dx, dz);
      }
      const fall=falls.get(id);
      if(fall){
        fall.elapsed+=dt;
        const u=Math.min(1,fall.elapsed/.52),v=T.MathUtils.smoothstep(fall.elapsed,.52,1.42);
        p.lerpVectors(fall.origin,a.dest,v);
        const low=land.floor(fall.origin.x,fall.origin.z);
        p.y=T.MathUtils.lerp(fall.origin.y,low,u*u)*(1-v)+v*land.floor(a.dest.x,a.dest.z)+.012;
        if(v===1)falls.delete(id);
      }else {
        // Follow the centre of the moving stance over a riser. Feet still solve
        // independently against the actual tread under each sole.
        const level=land.floor(p.x,p.z);
        if(!reduced&&d>.00001&&d>distance&&Math.abs(level-p.y)<.2){
          const stride=Math.min(.083,d-distance),ux=dx*stride/d,uz=dz*stride/d;
          const front=land.floor(p.x+ux,p.z+uz),back=land.floor(p.x-ux,p.z-uz);
          p.y=level+.012+(Math.abs(front-back)<.16?(front+back-2*level)*.32:0);
        }else p.y=level+.012;
      }
      if (id === selected) {
        ring.visible = true;
        ring.position.copy(p);
        ring.position.y += 0.028;
      }
      if(root.userData.raider && !canvas.dataset.raider)canvas.dataset.raider='ready';
      posture(root, a.down, dt, reduced);
      pose(root,a.dest,fx.active,fx.progress,false);
      root.userData.combat=Boolean(fx.active&&(same(a.dest,fx.active.from)||same(a.dest,fx.active.to)));
      root.userData.recoil=reduced?0:Math.max(root.userData.recoil,a.hit/.33);
      a.hit = Math.max(0, a.hit - dt);
      root.userData.sitting=T.MathUtils.damp(root.userData.sitting??0,root.userData.seat&&!a.down&&d<.15?1:0,11,reduced?1:dt);
      const street=!blank&&!reduced&&stride.human&&onCrossing(p.x,p.z);
      root.userData.strideScale=street?root.scale.z/metre:undefined;
      // Only already projected figures can attract a glance. No change to
      // authoritative facing, attack arcs or stealth visibility.
      let glance=0,nearest=2.15;
      if(street&&!a.down&&!root.userData.combat&&!root.userData.seat&&d<.01){
        for(const other of figures.values()){
          if(other===a||other.down||!other.player)continue;
          const vx=other.root.position.x-p.x,vz=other.root.position.z-p.z;
          const range=Math.hypot(vx,vz);
          if(range<.24||range>=nearest)continue;
          const delta=Math.atan2(vx,vz)-a.heading;
          if(Math.cos(delta)<-.46)continue;
          nearest=range;
          glance=T.MathUtils.clamp(Math.atan2(Math.sin(delta),Math.cos(delta)),-1.05,1.05);
        }
      }
      root.userData.glance=T.MathUtils.damp(root.userData.glance??0,glance,5.6,dt);
      a.update(elapsed, dt, distance / metre, root.userData.seat?.angle??root.userData.face??a.heading);
      points.set(id, screen({ x: toPixel(p.x), y: toPixel(p.z) }));
      if(a.player||id===selected)coverCount++;
      if(id===selected)visible.unshift(root);
      else if(a.player)visible.splice(visible[0]===activeRoot&&activeRoot?1:0,0,root);
      else visible.push(root);
    }
    land.inn?.tick(reduced?1:dt,reduced?0:elapsed);
    if(land.inn&&canvas.dataset.innView==='inside'&&!previousUpper){
      for(const [id,p] of Object.entries(innFixtures))points.set('inn-'+id,screen({x:p.x*32,y:p.y*32}));
    }
    land.props.animate(reduced?1:dt,elapsed);
    for(const o of dynamic?.objects??[]){
      const x=o.x/2-15,z=o.y/2-15;
      const offset=land.props.display(o,visible.some(r=>Math.hypot(r.position.x-x,r.position.z-z)<.215));
      const v=offset ? offset.clone() : new T.Vector3(x,land.floor(x,z),z);
      v.y+=o.kind==='chandelier'&&o.hp?1.5:.15;
      v.project(camera);
      points.set(o.id,{x:(1+v.x)*canvas.clientWidth/2,y:(1-v.y)*canvas.clientHeight/2});
    }
    project(points);
    // NPCs in the background must not punch extra holes in the roof.
    if(!blank&&playing&&coverCount)visible.length=coverCount;
    clearView(camera,visible,visible.length>0,!blank&&playing);
    land.air.update(
      reduced?0:elapsed,
      reduced ? 0 : dt,
      light.mode,
      true,
      light.night,
      camera,
      light.density,
      Boolean(settings.atmosphere),
      focus,
      settings.range,
    );
    reflect.paint(renderer,scene,camera,field,elapsed,reduced,load);
    // Keep cached shadows while sharing a saturated GPU. Do not change the
    // light count, the texture quality or the user's saved display profile.
    if(q==='ultra'){
      const resolution=Math.min(load===2?1024:load?2048:4096,renderer.capabilities.maxTextureSize);
      if(sun.shadow.mapSize.x!==resolution){
        sun.shadow.mapSize.setScalar(resolution);
        sun.shadow.map?.dispose();
        sun.shadow.map=null;
        shadowAge=1;
      }
    }
    shadowAge+=dt;
    renderer.shadowMap.autoUpdate=!load||shadowAge>=(load===2?.24:.08);
    if(renderer.shadowMap.autoUpdate)shadowAge=0;
    finish.paint(camera,()=>drawSpatial(renderer,scene,camera),load);
    if(canvas.dataset.preparing)delete canvas.dataset.preparing;
    canvas.dataset.spatialReady = 'true';
    canvas.dataset.fordFigures = String(figures.size);
    canvas.dataset.fordDown = String(
      [...figures.values()].filter((a) => a.down && a.root.userData.down === 1).length,
    );
    if (!reduced) schedule();
  }
  const lost = (e: Event) => {
    e.preventDefault();
    failed();
  };
  canvas.addEventListener('webglcontextlost', lost);
  const observer = new ResizeObserver(() => {
    view();
    schedule();
  });
  observer.observe(canvas);
  view();
  update(initial, snapshot, true);
  return {
    projection,
    update,
    pan(dx: number, dy: number) {
      if(portrait){
        const p=figures.get(portrait)?.root.position;
        if(p)focus.lerp(p,portraitBlend());
        portrait=undefined;
      }
      tracking=undefined;innFocus=follow=undefined;
      const f = span / canvas.clientWidth;
      focus.x = T.MathUtils.clamp(
        focus.x - f * (dx * Math.cos(angle) + dy * Math.sin(angle) / Math.sin(elevation())),
        -15,
        15,
      );
      focus.z = T.MathUtils.clamp(
        focus.z - f * (dy * Math.cos(angle) / Math.sin(elevation()) - dx * Math.sin(angle)),
        -15,
        15,
      );
      view();
      schedule();
    },
    orbit(delta:number) {
      tracking=undefined;follow=undefined;
      desiredAngle+=delta;
      angle=desiredAngle;
      view();schedule();
    },
    camera(action: string) {
      tracking=undefined;innFocus=undefined;
      if (action === 'fit') {
        portrait=undefined;
        desiredSpan = 18;
        desiredAngle = 0.46;
        focus.set(0.5, 0, 0.4);
      } else if (action === 'rotate') desiredAngle += Math.PI / 2;
      else desiredSpan = T.MathUtils.clamp(desiredSpan * (action === 'in' ? 0.75 : 4 / 3), playing&&!blank&&!atInn?1.08:3, 52);
      view();
      schedule();
    },
    dispose() {
      stop = true;
      delete canvas.dataset.preparing;
      delete canvas.dataset.spatialReady;
      delete canvas.dataset.fordPressure;
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', visibility);
      observer.disconnect();
      canvas.removeEventListener('webglcontextlost', lost);
      for(const {fill,line} of shapes){fill.geometry.dispose();line.geometry.dispose()}
      template.removeFromParent();surface.dispose();border.dispose();
      lane?.dispose();finish.dispose();fx.dispose();light.dispose();reflect.dispose();
      land.removeBank?.();delete canvas.dataset.riverbank;land.inn?.dispose();land.props.clear();land.air.dispose();
      arc.geometry.dispose();arc.material.dispose();
      area.geometry.dispose();area.material.dispose();
      layer.dispose();
      release(scene);
      sun.shadow.dispose();
      ring.geometry.dispose();
      ring.material.dispose();
      renderer.dispose();
    },
  };
}
