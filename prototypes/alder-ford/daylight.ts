import * as T from 'three';
import type { Atmosphere } from '../../packages/contracts/src/spatial';
import { graphics } from './graphics';
import { rainLight } from './rainlight';
import { soft } from './weather';
import type { Layout } from './studio-layer';
import { tint } from './scenery';

const sunPath = {
  dawn:   {beam:0xffc48a, sky:0xb1caff, haze:0xd9c7bc, direct:2.1, ambient:1.04, x:-21,y:11,z:-18},
  day:    {beam:0xffdfad, sky:0xb5d2ff, haze:0x9cabb6, direct:4.24,ambient:1.02, x:-19,y:13,z:8},
  sunset: {beam:0xffad5c, sky:0x9bafff, haze:0xba8882, direct:2.5,ambient:.91, x:22,y:10,z:-17},
  night:  {beam:0x86b7ff, sky:0x738ddc, haze:0x314866, direct:1.04,ambient:.64, x:9,y:21,z:-20},
};
const modes={clearing:0,clear:0,rain:1,storm:1,snow:2,mist:3,wind:4};

export function daylight(scene:T.Scene,sun:T.DirectionalLight,rim:T.DirectionalLight,objects:T.Group,
  floor:(x:number,z:number)=>number,reduce:boolean){
  const settings=graphics.settings;
  const dome=scene.children.find(c=>c instanceof T.HemisphereLight) as T.HemisphereLight;
  const lights=Array.from({length:settings.lights},()=>new T.PointLight(0xff9a45,0,2.24,1.75));
  scene.add(...lights,sun.target);
  const lamps:T.Vector3[]=[];
  for(const n of objects.children){
    const kind=n.userData.p?.kind;
    if(kind==='lamp'||kind==='fire'||kind==='house'){
      const at=n.position.clone();
      if(kind==='lamp')at.x+=(n.userData.p.flip?1:-1)*.44*n.userData.units;
      if(kind==='house')at.z+=n.userData.p.flip?-1:1;
      at.y+=kind==='lamp'?1.56*n.userData.units:.37;
      lamps.push(at);
    }
  }
  // Cast from the village porch and windows into the street. Empty maps
  // have no baked village objects. Reuse the nearest-light budget.
  if(objects.children.length)lamps.push(new T.Vector3(-4.5,.87,.38),new T.Vector3(-2.89,.70,.42),new T.Vector3(-6.34,.70,.42));
  rainLight.villageScene.value=objects.children.length?1:0;
  const lampCount=lamps.length;
  const pierLights=Array.from({length:4},()=>new T.Vector3());
  const nearby:T.Vector3[]=[];
  // Fade a light in place before handing its slot to the next lantern.
  // Interpolating positions would sweep a bright spot across the road.
  const fades=lights.map(()=>0);
  let lastFrame:number|undefined;
  // Loose pollen by day and pools of fireflies at night. Keep individual sprites off the CPU.
  const particles=new T.BufferGeometry();
  const seed=new T.BufferAttribute(new Float32Array(400*3),3);
  const unit=(i:number)=>Math.abs(Math.sin(i*12.98+5)*43758.545)%1;
  for(let i=0;i<seed.count;i++) seed.setXYZ(i,30*unit(i)-15,unit(i+777)*1.5,30*unit(i+400)-15);
  particles.setAttribute('position',seed);
  particles.setDrawRange(0,Math.floor(seed.count*settings.particles));
  const dust=new T.Points(particles,new T.PointsMaterial({color:0xffefb8,size:4,map:soft,transparent:true,opacity:.66,depthWrite:false,blending:T.AdditiveBlending}));
  const mist=new T.Group();
  const cloud=new T.SpriteMaterial({map:soft,color:0xdfecfa,opacity:.1,transparent:true,depthWrite:false});
  for(let i=0;i<18;i++){
    const s=new T.Sprite(cloud);
    s.position.set(unit(i)*28-14,.32,unit(i+56)*28-14);
    s.scale.set(6+3*unit(i+64),1.2,1);
    mist.add(s);
  }
  const beams=new T.Group();
  const fan=new T.PlaneGeometry(1,1);
  const glint=new T.MeshBasicMaterial({map:soft,depthWrite:false,side:T.DoubleSide,
    transparent:true,blending:T.AdditiveBlending});
  for(let i=0;i<24;i++){
    const shaft=new T.Mesh(fan,glint);
    shaft.scale.set(.4+.94*unit(i),9,1);
    shaft.rotation.z=.61;
    shaft.position.set(1.3*Math.floor(i/2)-9+unit(i+120),2,unit(i+102)*15-9);
    beams.add(shaft);
  }
  scene.add(dust,mist,beams);
  const fog=new T.Fog(0x9faaaf,29,79);
  scene.fog=fog;
  let sky:Atmosphere={time:'day',weather:'clearing',intensity:2};
  let power=1,night=false;
  const src=new T.Color(),light=new T.Color();
  function change(layout?:Layout){
    sky=layout?.atmosphere??{time:layout?.dusk?'sunset':'day',weather:'clearing',intensity:2};
    const {time,weather:w}=sky, phase=sunPath[time];
    power=.4+.3*sky.intensity;
    night=time==='night';
    const rain=w==='rain'||w==='storm', grey=rain||w==='snow'||w==='mist';
    lamps.length=lampCount;
    for(const p of layout?.props??[]){
      if(p.kind!=='lamp'&&p.kind!=='house')continue;
      const x=p.x/64-15,z=p.y/64-15;
      lamps.push(new T.Vector3(x,floor(x,z)+.48*p.scale,z));
    }
    const factor=w==='storm'?.28:grey?.5:w==='clearing'?.89:1;
    sun.position.set(phase.x,phase.y,phase.z);
    light.set(phase.beam).lerp(src.set(0xa6c8ef),grey?.65:0);
    sun.color.copy(light);
    sun.intensity=phase.direct*factor;
    dome.color.set(phase.sky);
    dome.groundColor.set(night?0x695276:0xab9987);
    dome.intensity=phase.ambient*(w==='storm'?.71:.97);
    rim.intensity=night?.27:time==='day'?.27:.47;
    rim.color.set(night?0x6ab4ff:0xffe6c1);
    fog.color.set(phase.haze);
    fog.near=w==='mist'?23:w==='storm'?28:35;
    fog.far=w==='mist'?65-12*power:w==='storm'?68:w==='clear'?170:115;
    scene.background=fog.color;
    rainLight.skylight.value.copy(dome.color).multiplyScalar(night?.18:time==='sunset'?.52:1);
    rainLight.damp.value=rain?1:w==='clearing'?.75:w==='mist'?.34:.06;
    rainLight.frost.value=w==='snow'?.64*power:0;
    rainLight.sunMod.value=night||grey?.09:.61*power;
    beams.visible=!!settings.atmosphere&&!night&&!grey;
    glint.color.copy(sun.color);
    glint.opacity=(w==='clearing'?.009:.024)*power;
    cloud.color.copy(fog.color);
    cloud.opacity=(w==='mist'?.34:time==='dawn'?.19:.022)*power;
    mist.visible=w!=='clear'&&w!=='wind';
    dust.visible=!grey;
    dust.material.color.set(night?0xcaef52:0xffebb2);
    dust.material.size=night?8:4;
    tint(night,modes[w],time==='sunset');
  }
  function frame(t:number,focus:T.Vector3){
    const time=reduce?0:t;
    mist.position.x=Math.sin(time*.12)*1.2;
    dust.position.set(Math.sin(time*.23)*.38,.13*Math.sin(time*.86),.25*Math.cos(time*.51));
    dust.material.opacity=night?.74+.23*Math.sin(time*2.7):.28;
    if(sky.weather==='storm'&&!reduce){
      // A slow sheet of distant light instead of strobing the camera.
      const flash=Math.pow(Math.max(0,Math.sin(time*.52)),40);
      sun.intensity=sunPath[sky.time].direct*.28+flash*1.35*power;
    }
    const piers=rainLight.piers.value,turn=rainLight.across.value;
    nearby.length=0;
    nearby.push(...lamps);
    if(piers.z>.5){
      for(let i=0;i<4;i++){
        const x=i<2?-1.9:1.9, z=i%2?-1.41:1.41;
        nearby.push(pierLights[i].set(piers.x+(turn?z:x),1.18,piers.y+(turn?-x:z)));
      }
    }
    rainLight.lampPower.value=(night?.78:sky.time==='day'?1.1:.99)*(.98+.02*Math.sin(time*5.6));
    nearby.sort((a,b)=>a.distanceToSquared(focus)-b.distanceToSquared(focus));
    nearby.length=Math.min(nearby.length,lights.length);
    const step=lastFrame===undefined||reduce?1:Math.min(1,Math.max(0,t-lastFrame)*6.8);
    lastFrame=t;
    lights.forEach((lamp,i)=>{
      if(!fades[i])return;
      const match=nearby.findIndex(p=>p.distanceToSquared(lamp.position)<.00001);
      if(match>=0){
        nearby.splice(match,1);
        fades[i]=Math.min(1,fades[i]+step);
      }else fades[i]=Math.max(0,fades[i]-step);
    });
    lights.forEach((lamp,i)=>{
      if(!fades[i]&&nearby.length){
        lamp.position.copy(nearby.shift()!);
        fades[i]=step;
      }
      lamp.intensity=fades[i]*(night?1.95:sky.time==='day'?1.26:1.16)*(.96+.04*Math.cos(time*8+i*4));
    });
  }
  return {change,frame,get mode(){return modes[sky.weather]},get night(){return night},
    get density(){return Math.min(1,settings.particles*power*(sky.weather==='storm'?1.8:1))},
    dispose(){particles.dispose();dust.material.dispose();fan.dispose();glint.dispose();cloud.dispose();lights.forEach(l=>l.dispose())}};
}
