import * as T from 'three';
import { riparian } from './surfaces';
import { Kit } from './art';
import { graphics } from './graphics';
import { cell, type Kind } from './world';
import { clock, gust, soft } from './weather';
import { rainLight } from './rainlight';
import { attachSight, sightline } from './sight';

// A folded lanceolate leaf, shared by fern fronds, rushes and the ivy on walls.
const leaf=new T.BufferGeometry();
leaf.setAttribute('position',new T.Float32BufferAttribute([
  0,0,0, -.55,.42,.12, 0,.5,.21, .55,.42,.12, 0,.8,.44, 0,.89,.73,
],3));
leaf.setIndex([0,2,1,0,3,2,1,2,4,4,2,3,1,4,5,4,3,5]);
leaf.computeVertexNormals();
const canopy=new T.MeshStandardMaterial({side:T.DoubleSide,roughness:.72});
attachSight(canopy);
const hook=canopy.onBeforeCompile;
canopy.onBeforeCompile=(shader,renderer)=>{
  hook.call(canopy,shader,renderer);
  Object.assign(shader.uniforms,{clock,gust,frost:rainLight.frost});
  shader.vertexShader='uniform float clock,gust,frost;\n'+shader.vertexShader
    .replace('#include <begin_vertex>',`
      #include <begin_vertex>
      transformed.x+=.093*position.y*position.y*gust*sin(clock*1.6+instanceMatrix[3].z*2.7+instanceMatrix[3].x);
      vColor.rgb=mix(vColor.rgb*(.54+.77*position.y),vec3(.65,.72,.84),frost*position.y*.75);
    `);
};
// Bent branch sprays. Several intersect at each stem, with the tip free to sway.
const sprays=Array.from({length:8},(_,id)=>{
  const geometry=new T.PlaneGeometry(1,1,4,4).translate(0,.5,0);
  const {position:p,uv}=geometry.attributes;
  for(let i=0;i<p.count;i++){
    const u=p.getX(i),v=p.getY(i);
    p.setZ(i,v*(v*.38+u*u*.36));
    uv.setXY(i,((id%4)+.011+.978*uv.getX(i))/4,((id<4?1:0)+.012+.976*uv.getY(i))/2);
  }
  geometry.computeVertexNormals();
  return geometry;
});
const frond=new T.MeshLambertMaterial({map:riparian,side:T.DoubleSide});
attachSight(frond);
const sprayShader=frond.onBeforeCompile;
frond.onBeforeCompile=(shader,renderer)=>{
  sprayShader.call(frond,shader,renderer);
  Object.assign(shader.uniforms,{clock,gust,frost:rainLight.frost});
  shader.vertexShader='uniform float clock,gust,frost;\n'+shader.vertexShader.replace('#include <begin_vertex>',[
    '#include <begin_vertex>',
    'transformed.x+=position.y*position.y*.097*gust*sin(clock*1.72+instanceMatrix[3].x*2.7+instanceMatrix[3].z);',
    'vColor.rgb*=.31+.93*position.y;',
  ].join('\n'));
  shader.fragmentShader='uniform float frost;\n'+shader.fragmentShader.replace('#include <map_fragment>',[
    'vec4 sprig=texture2D(map,vMapUv);',
    'float paper=min(sprig.r,min(sprig.g,sprig.b));',
    'if(sprig.a<.15 || paper>.19)discard;',
    'diffuseColor.rgb*=mix(max(vec3(.002),sprig.rgb-.82*paper),vec3(.62,.67,.71),frost*.71);',
  ].join('\n'));
};
sightline(canopy);
sightline(frond);
const timber=new T.MeshStandardMaterial({roughness:.89,flatShading:true});
attachSight(timber);
sightline(timber);
const rock=new T.IcosahedronGeometry(.5,2);
const petal=new T.IcosahedronGeometry(.5);
// Curled leaves and split twigs gather against the outside edges of the street.
const litter=new T.BufferGeometry();
litter.setAttribute('position',new T.Float32BufferAttribute([
  0,.01,-.58, -.32,.08,-.14, 0,.12,-.1, .32,.1,-.12,
  -.26,.04,.22, 0,.08,.23, .28,.01,.19, .06,.19,.56
],3));
litter.setIndex([0,1,2,0,2,3,1,4,2,4,5,2,2,5,6,2,6,3,4,7,5,5,7,6]);
litter.computeVertexNormals();
const shade=new T.PlaneGeometry(1,1);
const shadow=new T.MeshBasicMaterial({map:soft,color:0x1d0f07,transparent:true,opacity:.83,depthWrite:false});
export function understory(ground:Map<number,Kind>, height:(x:number,z:number)=>number, blank:boolean) {
  const k=new Kit(), low=graphics.profile==='low', density=low?.44:graphics.profile==='balanced'?.74:1;
  const rand=()=>k.rand(), tau=Math.PI*2;
  const palette=['#50612c','#899245','#558246','#aec05a','#375537','#657637','#949744'];
  const attach=(x:number,y:number,z:number,size:number)=>{
    k.add(x,y+.008,z,size,size*.8,1,'#ffffff',shade,-Math.PI/2);
  };
  function tuft(x:number,y:number,z:number,size:number,tile:number,num=3){
    const phi=rand()*tau;
    for(let i=0;i<num;i++){
      const s=size*(.81+rand()*.51);
      k.add(x,y,z,s*(.88+rand()*.62),s,s,k.pick(['#fff9ef','#e1e2bb','#c1ccad','#d5d9ba']),
        sprays[tile],0,phi+i*tau/num,rand()*.78-.39);
    }
  }
  function rosette(x:number,z:number,size:number,flower=false){
    const y=height(x,z)-.009;
    const count=Math.floor(6+10*density);
    for(let i=0;i<count;i++){
      const angle=tau*rand(),s=size*(.18+.45*rand());
      k.add(x,y,z,s*(.13+.3*rand()),s,s*.84,k.pick(palette),leaf,0,angle,rand()*.65-.32);
    }
    if(size>.079 && rand()<.71)tuft(x,y,z,size*1.18,flower?(rand()<.38?7:6):rand()<.6?4:5);
    if(flower) {
      const col=k.pick(['#ffe2a7','#f8dec8','#f3c459','#ae7ab7','#ffe5da']);
      for(let j=0;j<4;j++){
        const a=tau*rand(),dx=x+.21*size*Math.cos(a),dz=z+.21*size*Math.sin(a),h=size*(.75+rand()*.44);
        k.add(dx,y+h*.5,dz,.006,h,.006,'#758336');
        for(let l=0;l<5;l++){
          const b=l*tau/5;
          k.add(dx+size*.088*Math.cos(b),y+h,dz+size*.088*Math.sin(b),size*.135,.014,size*.135,col,petal);
        }
        k.add(dx,y+h+.006,dz,.015,.013,.015,'#e19724',petal);
      }
    }
    if(size>.145)attach(x,y+.009,z,size*1.9);
  }
  for(let n=0;n<Math.floor(3100*density);n++){
    const x=rand()*29-14.5,z=rand()*29-14.5;
    if(ground.has(cell({x:Math.floor(x),z:Math.floor(z)})))continue;
    const cluster=Math.cos(x*2+Math.cos(z*4))+Math.sin(z*1.78-x);
    if(cluster<-.21)continue;
    rosette(x,z,.035+rand()*.057,cluster>1.63&&rand()<.29);
  }
  if(!blank){
    // Use the same fixed river tiles as the authored ford. No decorative obstacles on paths.
    for(let z=-14;z<15;z++)for(const side of [-1,1]){
      const bank=z < -6 ? Math.floor((-z-5)/3) : z>5 ? -Math.floor((z-4)/3):0;
      const x=bank+3+side*2;
      if(z>=1&&z<=3)continue;
      for(let j=0;j<Math.floor(23*density);j++){
        const px=x+side*(rand()*.44+.19), pz=z+rand();
        const size=.065+rand()*.24*(.65+.37*Math.sin(pz*5+side));
        if(rand()<.15)tuft(px,height(px,pz)-.02,pz,.21+rand()*.35,rand()<.47?2:0,5);
        rosette(px,pz,size,rand()<.17);
        if(rand()<.6){
          const a=x-side*(.05+rand()*.28),y=height(a,pz);
          k.add(a,y+.013,pz,.14+rand()*.19,.14+rand()*.25,.13+rand()*.25,k.pick(['#605c4b','#484842','#77734e','#80796b']),rock,rand(),rand());
        }
      }
    }
    for(const z of [.74,4.27])for(let i=0;i<180*density;i++){
      const x=-4+rand()*4.6;
      if(z<1&&x< -2.25)continue;
      rosette(x,z+(rand()-.5)*.49,.045+rand()*.115,rand()<.16);
    }
    for(const [x,z,r] of [[-4.67,5.74,1.04],[.24,5.38,.66],[-.34,-2.34,.92],[6.22,5.22,.84]]){
      for(let j=0;j<52*density;j++){
        const a=tau*rand(), d=r*Math.sqrt(rand());
        const px=x+d*Math.sin(a),pz=z+d*Math.cos(a);
        tuft(px,height(px,pz)+.21*(r-d)-.04,pz,r*(.39+rand()*.49),j%5===0?2:0,4);
        attach(px,height(px,pz),pz,r);
      }
    }
    const verge=['#a36b36','#bf8537','#8d5026','#755e2f','#c4a351','#7c783b'];
    const bits=new Kit();
    for(let i=0;i<Math.floor(85*density);i++){
      const side=i%2===0?-1:1;
      const x=-6.93+bits.rand()*6.68;
      const z=2.36+side*(1.23+bits.rand()*.43);
      for(let j=0;j<7;j++){
        const px=x+(bits.rand()-.5)*.51,pz=z+(bits.rand()-.5)*.55;
        const y=height(px,pz);
        const s=.023+bits.rand()*.058;
        if(j<5) k.add(px,y+.007,pz,s,s*.59,s,bits.pick(verge),litter,0,bits.rand()*tau);
        else k.add(px,y-.006,pz,s,s*.37,s*.63,bits.pick(['#9b8a78','#7a7064','#594f4d']),petal,0,bits.rand()*tau);
      }
    }
    // Wrought-iron bracket and a tankard in brass relief on the inn's hanging sign.
    const iron='#362e28',brass='#e6ac58',oak='#59321b';
    k.add(-2.08,1.02,.08,.063,.58,.067,iron);
    k.add(-1.83,1.19,.08,.65,.033,.039,iron);
    k.add(-1.955,1.086,.08,.34,.031,.034,iron,undefined,0,0,.68);
    for(const s of [-1,1]){
      k.add(-1.72+s*.118,1.127,.08,.014,.134,.014,iron);
      k.add(-1.72+s*.173,.87,.08,.019,.42,.074,brass);
      k.add(-1.72,.87+s*.201,.08,.35,.018,.074,brass);
    }
    k.add(-1.72,.87,.08,.34,.4,.06,oak);
    k.add(-1.74,.855,.119,.133,.17,.029,'#d58b39');
    for(let i=0;i<5;i++)k.add(-1.79+i*.025,.86,.136,.007,.16,.008,brass);
    for(const y of [.785,.917])k.add(-1.74,y,.137,.151,.016,.011,'#f3d288');
    for(let j=0;j<16;j++){
      const a=tau*j/16;
      k.add(-1.66+.043*Math.sin(a),.857+.052*Math.cos(a),.12,.019,.023,.017,brass,petal);
      k.add(-1.805+.009*j,.944+rand()*.015,.124,.04,.034,.024,'#ffe7b0',petal);
    }
    // Grounding for the facade and trailing ivy around the window bays.
    for(let i=0;i<36;i++){
      const x=-2.03-rand()*6.93;
      if(Math.abs(x+4.5)<.51)continue;
      k.add(x,.84,.16,.42,.3+rand()*.56,.23,'#d7e2ae',sprays[3],Math.PI,0,rand()-.5);
      const length=.11+.78*rand();
      for(let j=0;j<length*47*density;j++){
        const t=j/47/density;
        k.add(x+.08*Math.sin(t*7)+rand()*.09,.88-t,.116+rand()*.055,
          .068,.098,.067,k.pick(palette),leaf,2.1,rand()*2-1,rand()-.5);
      }
      rosette(x,.22+rand()*.16,.18+rand()*.17,true);
    }
  }
  const group=k.build();
  for(const n of group.children)if(n instanceof T.InstancedMesh){
    if(sprays.some(g=>g===n.geometry))n.material=frond;
    if(n.geometry===leaf)n.material=canopy;
    if(n.geometry===shade)n.material=shadow;
    if(n.geometry===petal||n.geometry instanceof T.BoxGeometry)n.material=timber;
    n.castShadow=!low&&n.geometry===leaf;
  }
  return group;
}
