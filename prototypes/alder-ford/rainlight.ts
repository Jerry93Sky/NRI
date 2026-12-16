import * as T from 'three';
import { stoneOak } from './surfaces';
import { waterHeight } from './spans';

// Shared by the ground and the individually instanced planks. The two halves of the atlas
// have independent repeat lengths. The sky term is also used without the reflection pass.
export const rainLight={
  fordAtlas:{value:stoneOak},
  piers:{value:new T.Vector3()},
  damp:{value:0},
  across:{value:0},
  villageScene:{value:0},
  lampPower:{value:1},
  frost:{value:0},
  skylight:{value:new T.Color('#a5c4d6')},
  riverMirror:{value:null as T.Texture|null},
  reflectionVP:{value:new T.Matrix4()},
  hasMirror:{value:0},
  sunMod:{value:0},
};
export const weatherGLSL = `
uniform float damp, frost, hasMirror, sunMod, across, villageScene, lampPower;
uniform sampler2D fordAtlas, riverMirror;
uniform vec3 skylight,piers;
uniform mat4 reflectionVP;
// Project a flame onto a horizontal surface along the reflected
// orthographic view vector. Wet roughness broadens its broken streak.
vec3 lantern(vec2 delta,float height,float film,float grain){
  vec3 eye=vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]);
  vec2 aim=eye.xz/max(.24,eye.y);
  vec2 d=delta-height*aim;
  vec2 along=normalize(aim+vec2(.0001));
  float x=dot(d,vec2(along.y,-along.x))+.056*grain;
  float y=dot(d,along);
  float beam=1./(1.+x*x*128.+y*y*6.);
  float broken=smoothstep(-.23,.38,grain+.25*film);
  float spot=1./(1.+dot(delta,delta)*3.1);
  return lampPower*vec3(1.,.405,.093)*(
    spot*spot*.45 + damp*(beam*.7+beam*beam*3.1)*(.07+film)*(.14+broken));
}
vec2 bridgeSpace(vec2 p){
  vec2 d=p-piers.xy;
  return mix(d,vec2(-d.y,d.x),across);
}
float pool(vec2 p) {
  vec2 q=vec2(dot(p,vec2(2.15,3.8)),dot(p,vec2(3.2,-2.62)));
  return smoothstep(.58,.91,.35+.26*sin(q.x+1.12*cos(q.y))+.18*cos(q.y)+.08*sin(p.x*19.+sin(p.y*23.))+.07*cos(p.x*37.+p.y*21.)+.085*sin(p.y*79.+sin(p.x*67.)));
}
float canopy(vec2 p) {
  float s=sin(p.x*1.7+p.y*.92+1.3*sin(p.y*2.7)) + .72*sin(p.y*4.3+cos(p.x*4.))+.38*cos(p.x*9.3-p.y*8.9);
  return 1.-sunMod*smoothstep(.22,1.56,s);
}
vec3 skyGleam(vec2 p,float grain) {
  return skylight * max(.0,.28+.13*sin(p.x*11.+p.y*6.+grain)+.08*cos(4.*p.y+grain*5.));
}
`;

// One extra, lower-resolution colour pass on High and Ultra. The reflected camera has
// reversed handedness on one axis. Sampling by its actual view-projection avoids sliding.
export function riverReflection(size:number) {
  const target=size ? new T.WebGLRenderTarget(size,Math.round(size*.65),{depthBuffer:true}):undefined;
  const mirror=new T.OrthographicCamera();
  const waterLine=waterHeight+.01;
  const gaze=new T.Vector3();
  let stamp=-1;
  return {
    paint(renderer:T.WebGLRenderer, scene:T.Scene, camera:T.OrthographicCamera, ground:T.Mesh, time:number, force:boolean, pressure=0) {
      rainLight.hasMirror.value=0;
      if(!target||pressure===2){stamp=-1;return;}
      if(stamp<0 || force || time-stamp>(pressure===1?.17:1/12)){
        stamp=time;
        mirror.copy(camera);
        mirror.position.y=waterHeight*2-camera.position.y;
        camera.getWorldDirection(gaze);
        gaze.y*=-1;
        mirror.lookAt(gaze.add(mirror.position));
        mirror.updateMatrixWorld();
        // For this orthographic mirror every ray travels upwards. Encode world
        // height as clip depth, so the water is the near plane and the ordering
        // along each ray is unchanged. The mirror now shares the main programs.
        const m=mirror.matrixWorld.elements,proj=mirror.projectionMatrix.elements;
        for(let i=0;i<4;i++)proj[4*i+2]=m[4*i+1]/16;
        proj[14]-=1+waterLine/16;
        mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
        rainLight.reflectionVP.value.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
        const saved=renderer.getRenderTarget(), shadow=renderer.shadowMap.autoUpdate;
        const show=ground.visible;
        try {
          ground.visible=false;
          renderer.shadowMap.autoUpdate=false;
          renderer.setRenderTarget(target);
          renderer.render(scene,mirror);
        } finally {
          renderer.setRenderTarget(saved);
          ground.visible=show;
          renderer.shadowMap.autoUpdate=shadow;
        }
      }
      rainLight.hasMirror.value=1;
      rainLight.riverMirror.value=target.texture;
    },
    dispose(){target?.dispose();rainLight.hasMirror.value=0;rainLight.riverMirror.value=null}
  };
}

export const oakFinish=new T.MeshStandardMaterial({roughness:.71,metalness:.015});
oakFinish.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,rainLight);
  shader.vertexShader='varying vec3 timberPos; varying vec2 grainUV;\n'+shader.vertexShader.replace('#include <project_vertex>',`
    #include <project_vertex>
    vec3 loc=(instanceMatrix*vec4(transformed,1.)).xyz;
    timberPos=(modelMatrix*vec4(loc,1.)).xyz;
    float id=instanceMatrix[3].x*31.427+instanceMatrix[3].z*10.15;
    vec3 axis=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
    float l=axis.x>axis.z?loc.x:loc.z;
    if(axis.y>max(axis.x,axis.z))l=loc.y;
    grainUV=vec2(l*.32+fract(id*.37),.518+fract(id)*.39+(uv.y-.5)*.043);
    if(axis.y>max(axis.x,axis.z)) grainUV.y=.55+fract(id)*.39+(uv.x-.5)*.049;
    if(abs(normal.y)>.5) grainUV.y=.55+fract(id)*.39+position.x*.051;
  `);
  shader.fragmentShader=weatherGLSL+'varying vec3 timberPos; varying vec2 grainUV;\n'+shader.fragmentShader
    .replace('#include <color_fragment>',`
      #include <color_fragment>
      vec3 oak=texture2D(fordAtlas,grainUV).rgb;
      // Water gathers along the fibres, broken at raised bands of latewood.
      float basin=pool(timberPos.xz*vec2(.91,.67)+oak.g*.083);
      float puddle=smoothstep(.16,.71,basin+.36*(.11-oak.g))*damp;
      float grain=texture2D(fordAtlas,grainUV+vec2(0.,.0012)).g-oak.g;
      diffuseColor.rgb*=oak*vec3(1.14,1.24,1.49)*(1.-damp*.27)*(1.+1.45*grain);
      float stain=1.-smoothstep(-.44,-.13,timberPos.y+oak.g*.32);
      diffuseColor.rgb*=mix(vec3(1.),vec3(.21,.41,.27),stain);
      float lichen=smoothstep(.22,.38,oak.g)*smoothstep(.76,.97,pool(timberPos.zx*2.7));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.117,.134,.051),lichen*.69);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.69,.77,.84),frost*smoothstep(.02,.19,oak.g)*.79);
    `)
    .replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor=clamp(.79-damp*.28-puddle*.32+oak.g*.45,.16,.98);
    `)
    .replace('#include <opaque_fragment>',`
      outgoingLight*=canopy(timberPos.xz);
      float faceUp=smoothstep(.48,.97,inverseTransformDirection(normal,viewMatrix).y);
      float film=puddle*faceUp*(.57+.43*canopy(timberPos.xz));
      vec3 glint=skyGleam(timberPos.xz,oak.g*7.+grain*3.);
      outgoingLight=mix(outgoingLight,glint*vec3(.69,.85,.96),film*.59);
      // Patches of sunlight reflected along the grain of the wet deck.
      vec2 uvDeck=bridgeSpace(timberPos.xz);
      float sunPatch=exp(-pow(abs(uvDeck.x+.33*uvDeck.y+.78+.2*sin(uvDeck.y*5.)),2.)*4.);
      float fibre=smoothstep(.04,.24,oak.g+grain*1.6);
      outgoingLight+=glint*(damp*.041+film*.14)*faceUp;
      outgoingLight+=sunMod*vec3(1.,.53,.20)*sunPatch*faceUp*(.071+.87*film+.35*damp*fibre);
      outgoingLight*=1.-.4*smoothstep(1.09,1.49,abs(uvDeck.y))*faceUp*step(.5,piers.z);
      if(piers.z>.5 && faceUp>.0 && abs(uvDeck.x)<3.05 && abs(uvDeck.y)<1.55){
        vec2 post=sign(uvDeck)*vec2(1.9,1.41);
        vec2 delta=uvDeck-post;
        float fibreGlint=clamp((oak.g-.16)*3.+grain*8.,-.65,.65);
        float salt=texture2D(fordAtlas,grainUV*vec2(2.,1.)).g;
        float polish=.23+film*.7+.42*smoothstep(.04,.31,salt);
        vec2 offset=mix(delta,vec2(delta.y,-delta.x),across);
        float fade=smoothstep(.0,.44,abs(uvDeck.y))*smoothstep(.0,.72,abs(uvDeck.x));
        outgoingLight+=lantern(offset,.635,polish,fibreGlint)*faceUp*fade;
        outgoingLight*=.73+.27*smoothstep(.035,.21,length(delta));
      }
      #include <opaque_fragment>
    `);
};
