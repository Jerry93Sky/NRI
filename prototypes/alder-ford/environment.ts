import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { oakFinish,rainLight } from './rainlight';
const oakBoard=new RoundedBoxGeometry(1,1,1,1,.038);
import * as T from 'three';
import type { Environment,WorldObject } from '../../packages/contracts/src/spatial';
import { Kit } from './art';
import { deckHeight,waterHeight } from './spans';

const sphere=new T.DodecahedronGeometry(.5),tube=new T.CylinderGeometry(.5,.5,1,10);
const pebble=new T.IcosahedronGeometry(.5,2);
const flame=new T.ConeGeometry(.5,1,6);
const tau=Math.PI*2;
const platform=(o:Pick<WorldObject,"kind">)=>o.kind==='bridge'||o.kind==='deck';
// Small iron lanterns share the existing post batches. The pane is the
// only emissive draw. Keep the entire fixture outside the walking lane.
function pierLantern(k:Kit,x:number,z:number){
  const iron='#362e26', brass='#bb8041';
  k.add(x,.47,z,.052,.15,.052,iron,tube);
  for(const [h,r] of [[.416,.09],[.436,.071],[.506,.058],[.53,.1],[.548,.147],[.713,.149],[.725,.168]] as const)
    k.add(x,h,z,r,.016,r,h===.436||h===.713?brass:iron,tube);
  k.add(x,.631,z,.104,.149,.104,'#ffb74b',undefined,0,0,0,true);
  for(const s of [-1,1]){
    k.add(x,.63,z+s*.053,.065,.088,.004,'#fff2a1',undefined,0,0,0,true);
    k.add(x+s*.053,.63,z,.004,.088,.065,'#fff2a1',undefined,0,0,0,true);
    for(const t of [-1,1]){
      k.add(x+s*.054,.628,z+t*.054,.01,.17,.01,iron);
      k.add(x,.635,z+s*.057,.005,.176,.005,iron,undefined,0,0,.60*t);
      k.add(x+s*.057,.635,z,.005,.176,.005,iron,undefined,.60*t);
    }
  }
  k.add(x,.768,z,.177,.09,.177,'#63523e',flame);
  k.add(x,.816,z,.029,.045,.029,brass,sphere);
}
// Surface heights and rendered treads use the same local coordinates.
const tread=.2, stairCount=5, stairHalfWidth=1.485;
const stepTop=(rise:number, index:number)=>-rise*index/stairCount;
function make(o:Pick<WorldObject,"kind"|"hp"|"burning">,rise=0,omitPost?:(x:number,z:number)=>boolean,lit=false){
  const k=new Kit(),lamp=o.kind==='chandelier',bridge=o.kind==='bridge';
  const rim='#463026',gold='#e3af54';
  if(platform(o)){
    const half=bridge?2:1,depth=bridge?3:1;
    const boards=half*20;
    const width=half*2/boards;
    for(let i=0;i<boards;i++){
      const x=-half+width*(i+.5), y=-.049+k.rand()*.006;
      const wood=k.pick(o.burning?['#8e5536','#522e1d','#a67657']:['#dbc9b0','#cbc1b4','#fbf1dd','#d6d5d3','#f8e2c6']);
      k.add(x,y,0,width-.005,.09,depth+.045*k.rand(),wood,oakBoard,.003*(k.rand()-.5),0,.017*(k.rand()-.5));
      for(const side of [-1,1]){
        for(const pin of [-1,1])k.add(x+pin*.026,y+.046,side*(depth/2-.14),.016,.009,.016,'#3f372c',tube);
        if(k.rand()<.52)k.add(x+.035,y+.045,side*(depth/2-.14),.003,.003,k.rand()*.32,'#332621');
      }
    }
    if(bridge)for(const side of [-1,1]){
      // Cross braces and iron straps face the current, below the walking surface.
      for(let i=0;i<5;i++){
        const x=-1.52+i*.76;
        k.add(x,-.48,side*1.386,.94,.068,.084,'#87674e',oakBoard,0,0,i%2?.732:-.732);
        k.add(x,-.182,side*1.47,.74,.035,.038,'#574033');
        for(const pin of [-1,1])k.add(x+pin*.31,-.183,side*1.495,.024,.024,.017,'#9b866d',sphere);
      }
      for(let j=0;j<stairCount;j++){
        const top=stepTop(rise,j), h=rise+top+.028, x=side*(2+(j+.5)*tread);
        k.add(x,top-h/2,0,tread,h,stairHalfWidth*2,'#ac9882',oakBoard);
        k.add(x,top-.026,0,tread+.008,.052,stairHalfWidth*2+.01,'#e1cbb1',oakBoard);
        for(const z of [-1.34,-.67,0,.67,1.34])k.add(x,top,z,.017,.007,.017,'#443933',tube);
      }
      for(const z of [-1.34,1.34])k.add(side*1.83,-.63,z,.155,1.21,.155,'#927b68',oakBoard);
    }
    for(const side of [-1,1]){
      const z=side*(depth/2-.09);
      k.add(0,-.153,z,half*2,.14,.15,'#baa188',oakBoard);
      const bays=bridge?5:3, span=(2*half-.2)/bays;
      for(let j=0;j<=bays;j++){
        if(!bridge&&j!==0&&j!==bays)continue;
        const x=-half+.1+j*span;
        if(!bridge&&omitPost?.(x,z))continue;
        k.add(x,-.37,z,.113,1.55,.113,'#eddabe',oakBoard);
        k.add(x,.375,z,.126,.041,.126,'#6d5940',oakBoard);
        for(let l=0;l<4;l++)k.add(x,.286+l*.018,z,.168,.021,.168,l%2?'#9e7d51':'#d7ad76',tube);
        if(bridge){
          if(lit&&(j===0||j===bays))pierLantern(k,x,z);
          // A separate end-grain cap with two dark iron pegs.
          k.add(x,.401,z,.107,.011,.107,'#9b7955');
          for(const d of [-1,1])k.add(x+.036*d,.409,z+.029*d,.011,.005,.011,'#3b3730',tube);
          for(let m=0;m<6;m++){
            const dz=side*(.08+k.rand()*.029);
            k.add(x+k.rand()*.104-.052,.012,z+dz,.023,.023,.021,k.pick(['#899143','#697236','#775732']),sphere);
          }
        }
        for(const h of [-.118,.039]){
          k.add(x,h,z,.129,.054,.13,'#433c35');
          k.add(x,h,z+side*.067,.022,.022,.014,'#ae966d',sphere);
        }
        if(!bridge||j===bays)continue;
        for(let i=0;i<24;i++){
          const u=(i+.5)/24;
          k.add(x+span*u,.31-.091*Math.sin(u*Math.PI),z,.032,span/24+.009,.032,
            i%2?'#876747':'#ae9474',tube,0,0,Math.PI/2-Math.atan(.091*Math.PI/span*Math.cos(Math.PI*u)));
        }
      }
    }
  }else if(lamp){
    k.add(0,.15,0,.1,.4,.1,gold,tube);
    k.add(0,-.02,0,.17,.14,.17,'#ac6b2d',sphere);
    for(let i=0;i<10;i++){
      const a=i*tau/10,x=.43*Math.cos(a),z=.43*Math.sin(a);
      k.add(x,.02,z,.06,.085,.29,'#905223',undefined,0,-a);
      k.add(x,.09,z,.048,.17,.048,'#fff2bf',tube);
      if(o.hp)k.add(x,.22,z,.054,.12,.054,'#ffb32f',flame,0,0,0,true);
      if(i%2===0)k.add(x*.5,.13,z*.5,.51,.027,.027,gold,undefined,0,-a,-.4);
      k.add(x,-.075,z,.049,.12,.049,'#8bdada',sphere);
    }
  }else if(o.kind==='book'){
    k.add(0,.048,0,.27,.055,.34,'#f9d99b');
    for(const y of [.015,.083])k.add(0,y,0,.3,.022,.36,'#8d231c');
    k.add(-.14,.047,0,.04,.09,.36,rim);
    for(const side of [-1,1]){
      k.add(.123*side,.096,0,.004,.004,.326,gold);
      k.add(0,.096,.16*side,.254,.004,.004,gold);
      for(const end of [-1,1])k.add(.125*side,.098,.15*end,.032,.006,.032,gold,undefined,0,.785);
      for(let j=0;j<3;j++)k.add(-.15,.049,side*(.11+j*.019),.032,.095,.009,'#b58647');
    }
    for(let i=0;i<8;i++){
      const a=i*tau/8;
      k.add(.044*Math.sin(a),.098,.044*Math.cos(a),.013,.004,i%2?.052:.09,gold,undefined,0,a);
    }
    k.add(0,.103,0,.053,.012,.053,gold,tube);
    k.add(0,.11,0,.032,.012,.032,'#42b7ac',sphere);
    k.add(.14,.059,0,.047,.09,.04,'#ba8342');
  }else if(o.kind==='bottle'){
    k.add(0,.107,0,.17,.205,.17,'#1c7759',tube);
    k.add(0,.21,0,.17,.108,.17,'#368c70',sphere);
    k.add(0,.27,0,.071,.122,.071,'#215138',tube);
    k.add(0,.345,0,.064,.045,.064,'#ac7445',tube);
    k.add(0,.11,0,.173,.068,.173,'#f6df9f',tube);
  }else k.add(0,.067,0,.212,.145,.186,'#807664',pebble,.3,.7);
  const group=k.build();
  for(const node of group.children) if(node instanceof T.InstancedMesh && node.geometry===oakBoard)node.material=oakFinish;
  return group;
}


// One instanced draw per burning section. Local phase keeps adjacent flames independent.
const firePlane=new T.PlaneGeometry(1,1);
function blaze(bridge:boolean){
  const material=new T.ShaderMaterial({
    uniforms:{clock:{value:0}},transparent:true,depthWrite:false,
    vertexShader:`
      uniform float clock;
      varying vec2 uv0;
      varying float phase;
      void main(){
        phase=instanceMatrix[3].x*41.+instanceMatrix[3].z*31.;
        uv0=uv;
        vec4 at=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
        float pulse=sin(clock*6.+phase)*.14+sin(clock*11.+phase*2.)*.08;
        at.x+=(position.x*.67+.095*uv.y*sin(clock*3.5+phase+uv.y*2.));
        at.y+=uv.y*(instanceMatrix[1].y+pulse)+.008;
        gl_Position=projectionMatrix*at;
      }`,
    fragmentShader:`
      uniform float clock;
      varying vec2 uv0;
      varying float phase;
      void main(){
        float y=uv0.y;
        float warp=.06*sin(y*6.-clock*5.+phase)+.04*sin(y*10.-clock*3.+phase*2.);
        float x=abs(uv0.x-.5+warp);
        float noise=.08*sin(uv0.x*27.+phase+y*4.-clock*4.)+.06*sin(uv0.x*39.+phase+y*7.-clock*5.);
        float f=1.-y-2.6*x+noise+.14*sin(clock*4.+phase+y*5.);
        float alpha=smoothstep(-.35,.27,f)*smoothstep(0.,.22,y)*(1.-smoothstep(.0,1.05,y))*.92;
        vec3 col=mix(vec3(1.,.15,.016),vec3(1.,.65,.06),smoothstep(.1,.55,f));
        col=mix(col,vec3(1.,.96,.6),smoothstep(.54,.84,f));
        gl_FragColor=vec4(col,alpha);
      }`
  });
  const result=new T.InstancedMesh(firePlane,material,bridge?64:19);
  const k=new Kit();
  for(let i=0;i<result.count;i++)
    result.setMatrixAt(i,new T.Matrix4().makeScale(1,.31+k.rand()*.64,1)
      .setPosition((k.rand()-.5)*(bridge?3.9:1.75),.03,(k.rand()-.5)*(bridge?2.8:.91)));
  result.name='fire';result.frustumCulled=false;
  return result;
}
export function environmentLayer(scene:T.Scene,ground:(x:number,z:number)=>number,original:T.Group,blank:boolean){
  let version=-1;
  let objects:WorldObject[]=[];
  // With no server object the authored ford is scenery. Never invent an ID or
  // substitute scenery for a destroyed bridge that still exists on the server.
  const fixedX=3, fixedZ=2.5;
  if(!blank){
    const deck=make({kind:'bridge',hp:1,burning:false},deckHeight,undefined,true);
    deck.position.set(fixedX,deckHeight,fixedZ);
    original.add(deck);
  }
  function platformHeight(u:number,v:number,bridge:boolean,top:number){
    if(u<=(bridge?2:1)&&v<=(bridge?1.5:.5))return top;
    if(bridge&&v<=stairHalfWidth&&u>2&&u<=2+tread*stairCount)
      return top+stepTop(rise(),Math.min(stairCount-1,Math.floor((u-2)/tread)));
    return -Infinity;
  }
  const coord=(n:number)=>n/2-15;
  function base(o:WorldObject){
    return o.kind==='bridge'&&!blank?deckHeight:ground(coord(o.x),coord(o.y))+(o.kind==='deck' ? .18 : o.kind==='bridge' ? .4 : 0);
  }
  const rise=()=>blank ? .4 : deckHeight;
  function floor(x:number,z:number){
    let support=!blank&&original.visible
      ?platformHeight(Math.abs(x-fixedX),Math.abs(z-fixedZ),true,deckHeight):-Infinity;
    let hole=-Infinity;
    for(const o of objects){
      if(!platform(o))continue;
      const dx=Math.abs(x-coord(o.x)),dz=Math.abs(z-coord(o.y));
      const u=o.across?dz:dx,v=o.across?dx:dz,bridge=o.kind==='bridge';
      if(o.hp)support=Math.max(support,platformHeight(u,v,bridge,base(o)));
      else if(u<=(bridge?2:1)&&v<=(bridge?1.5:.5))hole=Math.max(hole,bridge&&!blank?waterHeight:ground(x,z)-.06);
    }
    return Number.isFinite(support)?support:Number.isFinite(hole)?hole:ground(x,z);
  }
  rainLight.across.value=0;
  rainLight.piers.value.set(fixedX,fixedZ,blank?0:1);
  const roots=new Map<string,T.Group>();
  const falling=new Map<string,number>();
  function clear(){
    for(const g of roots.values()){
      g.removeFromParent();
      g.traverse(n=>{if(n instanceof T.InstancedMesh){n.dispose();if(n.name==='fire')n.material.dispose()}});
    }
    roots.clear();falling.clear();
  }
  let flight:Environment['flight'],travel=0;
  function sync(state?:Environment){
    if(!state||version===state.version)return;
    const before=objects;
    clear();
    flight=version>=0?state.flight:undefined;travel=0;
    objects=state.objects;version=state.version;
    const ford=objects.find(o=>o.kind==='bridge'&&o.hp);
    rainLight.across.value=ford?.across?1:0;
    rainLight.piers.value.set(ford?coord(ford.x):0,ford?coord(ford.y):0,ford&&!blank?1:0);
    original.visible=!blank&&!objects.some(o=>o.kind==='bridge');
    if(original.visible)rainLight.piers.value.set(fixedX,fixedZ,1);
    for(const o of objects){
      const lamp=o.kind==='chandelier',g=new T.Group();
      const x=coord(o.x),z=coord(o.y);
      const dropping=!o.hp&&before.some(a=>a.id===o.id&&a.hp);
      if(dropping)falling.set(o.id,0);
      if(o.hp||lamp||dropping){
        const body=make(o,rise(),(u,v)=>floor(x+(o.across?v:u),z+(o.across?-u:v))>base(o)+.005,o===ford&&!blank);
        body.name='body';g.add(body);
        if(lamp)body.scale.setScalar(.68);
        if(lamp&&!o.hp&&!dropping)body.rotation.z=.23;
        if(lamp&&o.hp){
          const chain=new Kit();
          chain.add(0,.47,0,.026,.55,.026,'#352822',tube);
          // A cantilever keeps the lamp suspended even on an open outdoor map.
          chain.add(0,-.32,-.57,.087,2.14,.087,'#57392b',oakBoard);
          chain.add(0,.704,-.247,.085,.078,.86,'#614234',oakBoard);
          chain.add(0,.52,-.389,.054,.51,.055,'#855c3c',oakBoard,.79);
          for(const y of [.23,.4,.69,-1.28])chain.add(0,y,-.57,.105,.043,.105,'#322822');
          g.add(chain.build());
          g.add(new T.PointLight(0xffaf47,1.3,2.4));
        }
      }
      if(!o.hp&&platform(o)){
        const rubble=new Kit();
        for(let i=0;i<12;i++)
          rubble.add((rubble.rand()-.5)*(o.kind==='bridge'?3.7:1.9),0,(rubble.rand()-.5)*(o.kind==='bridge'?2.7:1),
            .12,.07,.45,'#4e3023',undefined,.09,rubble.rand()*3);
        const remains=rubble.build();remains.position.y=floor(x,z)-base(o)+.095;g.add(remains);
      }
      if(o.burning){
        g.add(blaze(o.kind==='bridge'));
        const sparks=new Kit();
        for(let i=0;i<38;i++)sparks.add((sparks.rand()-.5)*(o.kind==='bridge'?3.74:1.75),
          .21+sparks.rand()*.8,(sparks.rand()-.5)*(o.kind==='bridge'?2.8:.94),.013,.028,.013,
          i%2?'#fda640':'#fff696',undefined,0,0,-.45,true);
        const embers=sparks.build();embers.name='embers';g.add(embers);
        const light=new T.PointLight(0xff7018,3,3);light.position.y=.48;g.add(light);
      }
      g.rotation.y=o.across?Math.PI/2:0;
      g.position.set(x,platform(o)?base(o):floor(x,z)+(lamp?(o.hp||dropping?1.38:.12):.01),z);
      roots.set(o.id,g);scene.add(g);
    }
    if(flight){
      const g=make({kind:flight.kind,burning:false,hp:1});
      roots.set('flight',g);scene.add(g);
    }
  }
  function animate(dt:number,time:number){
    for(const [id,g] of roots){
      const embers=g.getObjectByName('embers');
      if(embers){embers.position.y=.12*Math.sin(time*3);embers.position.x=.1*Math.sin(time*2)}
      const fire=g.getObjectByName('fire');
      if(fire instanceof T.InstancedMesh)fire.material.uniforms.clock.value=time;
      const t=falling.get(id);
      if(t!==undefined){
        const body=g.getObjectByName('body')!,lamp=objects.find(o=>o.id===id)?.kind==='chandelier';
        const u=Math.min(1,t+dt*1.65);
        body.position.y=-(lamp?1.26:1.5)*u*u;body.rotation.z=u*(lamp ? .23 : .58);
        if(u===1){falling.delete(id);if(!lamp)body.visible=false}
        else falling.set(id,u);
      }
    }
    if(flight){
      travel=Math.min(1,travel+dt*1.65);
      const g=roots.get('flight')!,item=roots.get(flight.id);
      if(item)item.visible=travel===1;
      const {from,to}=flight;
      const x=coord(from.x),z=coord(from.y),a=coord(to.x),b=coord(to.y);
      g.position.set(x+(a-x)*travel,(floor(x,z)+.42)*(1-travel)+floor(a,b)*travel+4*travel*(1-travel),z+(b-z)*travel);
      g.rotation.z=travel*tau;g.visible=travel<1;
    }
  }
  // A token and an item can legally occupy one cell. Keep a small offset in
  // presentation space only. Ray picking and the projected label follow the mesh.
  function display(o:WorldObject,occupied:boolean){
    const g=roots.get(o.id);
    if(!g||!o.hp||!(o.kind==='stone'||o.kind==='book'||o.kind==='bottle'))return;
    const x=coord(o.x),z=coord(o.y);
    const shift=occupied ? .19 : 0;
    const side=Math.abs(floor(x,z-shift)-floor(x,z))<=Math.abs(floor(x,z+shift)-floor(x,z))?-1:1;
    g.position.set(x,floor(x,z+side*shift)+.005,z+side*shift);
    g.scale.setScalar(occupied ? .62 : 1);
    g.updateMatrixWorld();
    return g.position;
  }
  function pick(ray:T.Raycaster){
    let best=Infinity,hit:string|undefined;
    for(const o of objects){
      const root=roots.get(o.id);
      if(!root?.visible||!o.hp)continue;
      const body=root.getObjectByName('body');
      if(!body)continue;
      const intersection=ray.intersectObject(body,true)[0];
      if(intersection&&intersection.distance<best){best=intersection.distance;hit=o.id}
    }
    return hit;
  }
  return {sync,floor,animate,clear,pick,display};
}
