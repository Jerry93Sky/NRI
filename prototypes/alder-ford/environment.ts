import * as T from 'three';
import type { Environment,WorldObject } from '../../packages/contracts/src/spatial';
import { Kit } from './art';
import { deckHeight,waterHeight } from './spans';

const sphere=new T.DodecahedronGeometry(.5),tube=new T.CylinderGeometry(.5,.5,1,10);
const flame=new T.ConeGeometry(.5,1,6);
const tau=Math.PI*2;
const platform=(o:WorldObject)=>o.kind==='bridge'||o.kind==='deck';
function make(o:WorldObject){
  const k=new Kit(),lamp=o.kind==='chandelier',bridge=o.kind==='bridge';
  const rim='#463026',gold='#e3af54';
  if(platform(o)){
    const half=bridge?2:1,depth=bridge?3:1;
    for(let i=0;i<half*10;i++){
      const x=-half+.1+.2*i;
      const wood=k.pick(o.burning?['#6d311e','#542a1a','#873c1e']:['#ae7040','#96633b','#bc8251','#87502c']);
      k.add(x,-.045,0,.191,.09,depth+.025*k.rand(),wood);
      for(const side of [-1,1]){
        k.add(x,0,side*(depth/2-.14),.026,.009,.026,rim,tube);
        k.add(x,-.012,side*k.rand()*.35,.011,.029,k.rand()*.62,'#623a28');
      }
    }
    if(bridge)for(const side of [-1,1]){
      for(let j=0;j<4;j++)k.add(side*(2.08+j*.14),-.13*(j+1),0,.152,.14,2.77,'#8e5632');
      for(const z of [-1.34,1.34])k.add(side*1.83,-.63,z,.155,1.21,.155,'#563925');
    }
    for(const side of [-1,1]){
      const z=side*(depth/2-.09);
      k.add(0,-.153,z,half*2,.14,.15,rim);
      for(let x=-half+.1;x<=half;x+=.95){
        k.add(x,.035,z,.107,.82,.107,'#60391f');
        k.add(x,.36,z,.116,.067,.117,'#b88e56');
      }
      if(bridge)for(let i=0;i<40;i++){
        const x=i*.095;
        k.add(x-1.855,.35-.08*Math.sin((x%.95)*Math.PI/.95),z,.105,.032,.032,'#d7ad76',undefined,0,0,-.25*Math.cos(x*Math.PI*2/.95));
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
    k.add(0,.099,0,.095,.009,.095,gold,undefined,0,.785);
  }else if(o.kind==='bottle'){
    k.add(0,.107,0,.17,.205,.17,'#1c7759',tube);
    k.add(0,.21,0,.17,.108,.17,'#368c70',sphere);
    k.add(0,.27,0,.071,.122,.071,'#215138',tube);
    k.add(0,.345,0,.064,.045,.064,'#ac7445',tube);
    k.add(0,.11,0,.173,.068,.173,'#f6df9f',tube);
  }else k.add(0,.105,0,.285,.215,.248,'#827c71',sphere,.3,.7);
  return k.build();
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
  const coord=(n:number)=>n/2-15;
  function base(o:WorldObject){
    return o.kind==='bridge'&&!blank?deckHeight:ground(coord(o.x),coord(o.y))+(o.kind==='deck' ? .18 : o.kind==='bridge' ? .4 : 0);
  }
  function floor(x:number,z:number){
    for(const o of objects){
      if(!platform(o))continue;
      const dx=Math.abs(x-coord(o.x)),dz=Math.abs(z-coord(o.y));
      if((o.across?dz:dx)<(o.kind==='bridge'?2:1)&&(o.across?dx:dz)<(o.kind==='bridge'?1.5:.5))
        return o.hp?base(o):o.kind==='bridge'&&!blank?waterHeight:ground(x,z)-.06;
    }
    return ground(x,z);
  }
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
    original.visible=!objects.some(o=>o.kind==='bridge');
    for(const o of objects){
      const lamp=o.kind==='chandelier',g=new T.Group();
      const x=coord(o.x),z=coord(o.y);
      const dropping=!o.hp&&before.some(a=>a.id===o.id&&a.hp);
      if(dropping)falling.set(o.id,0);
      if(o.hp||lamp||dropping){
        const body=make(o);
        body.name='body';g.add(body);
        if(lamp&&!o.hp&&!dropping)body.rotation.z=.23;
        if(lamp&&o.hp){
          const chain=new Kit();chain.add(0,.64,0,.043,.71,.043,'#352822',tube);g.add(chain.build());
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
      const g=make({...flight.to,id:flight.id,kind:flight.kind,burning:false,hp:1,across:false});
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
  return {sync,floor,animate,clear,pick};
}
