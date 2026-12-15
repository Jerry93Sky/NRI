import * as T from 'three';
const loader = typeof document==='undefined'?{loadAsync:async (_url:string)=>new T.Texture()}:new T.TextureLoader();
export const [faceAtlas, textile] = await Promise.all([
  loader.loadAsync(new URL('../player-creator/complexion.png', import.meta.url).href),
  loader.loadAsync(new URL('../player-creator/costume.png', import.meta.url).href),
]);
for (const t of [faceAtlas, textile]) {
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
}
export function playerMaterial(base: T.MeshStandardMaterial) {
  const mat = base.clone();
  const iris = new T.Color(),
    gaze = new T.Vector2();
  mat.onBeforeCompile = (shader, webgl) => {
    base.onBeforeCompile(shader, webgl);
    Object.assign(shader.uniforms, {
      skinAtlas: { value: faceAtlas },
      tailor: { value: textile },
      irisTone: { value: iris },
      gaze: { value: gaze },
    });
    shader.fragmentShader =
      'uniform sampler2D skinAtlas,tailor;uniform vec3 irisTone;uniform vec2 gaze;\n' +
      shader.fragmentShader
        .replace(
          'diffuseColor.rgb*=mix(vec3(1.),albedo,skin);',
          `
    // Orthonormal coordinates in the rest pose. Never project through the camera.
    vec3 headPos=(restPoint-vec3(0.,1.438,.009))/vec3(.88,.7,.779);
    float ax=abs(headPos.x),h=headPos.y;
    float eX=mix(.044,.046,beard),eY=mix(.044,.041,beard);
    vec2 eyelid=vec2(ax-eX,h-eY);
    float mouthY=mix(-.051,-.064,beard);
    float ty=mix(385.,378.,beard)-(h-eY)*mix(2320.,2040.,beard);
    float chin=mix(638.,636.,beard);
    if(h<eY)ty=mix(mix(385.,378.,beard),chin,(h-eY)/(mouthY-eY));
    if(h<mouthY)ty=chin+(mouthY-h)*2130.;
    float sx=mix(2550.,2440.,beard);
    sx*=1.-.091*(1.-smoothstep(.009,.028,abs(h-mouthY)));
    float tx=mix(448.,1334.,beard)+headPos.x*sx;
    float coverageFace=smoothstep(.04,.108,headPos.z)*(1.-smoothstep(.078,.106,ax))*
        (1.-smoothstep(.139,.19,h))*smoothstep(-.109,-.083,h);
    // Keep the eye socket clear for the actual cornea and moving iris.
    float socketEdge=smoothstep(.73,1.14,length(eyelid/vec2(.024,.009)));
    float lash=1.-smoothstep(.65,1.1,length(eyelid/vec2(.025,.010)));
    vec3 detailFace=texture2D(skinAtlas,vec2(tx/1774.,1.-ty/887.)).rgb;
    float occlusion=1.-.17*smoothstep(.055,.108,ax)-.14*smoothstep(.1,.18,h);
    float malarTint=1.-smoothstep(.008,.053,length((vec2(ax,h)-vec2(.055,.006))*vec2(.93,1.52)));
    float bridge=1.-smoothstep(.001,.017,length(vec2(ax,(h-.025)*.31)));
    float contour=smoothstep(.0,.13,headPos.z);
    detailFace*=mix(vec3(1.),vec3(1.17,.958,.94),malarTint);
    detailFace+=vec3(.039,.023,.014)*bridge*contour;
    float lip=1.-smoothstep(.4,1.,length(vec2(ax/.041,(h-mouthY)/.013)));
    detailFace*=mix(vec3(1.),vec3(1.14,.86,.92),lip*(1.-beard*.7));
    albedo=mix(albedo,mix(vec3(.159,.066,.044),detailFace,socketEdge)*occlusion,coverageFace);
    albedo*=1.-.34*lash;
    float pores=fract(sin(dot(floor(headPos.xy*1067.),vec2(12.9898,78.233)))*43758.545);
    float crisp=1.-smoothstep(.00045,.0018,length(fwidth(headPos)));
    albedo*=1.+(pores-.5)*.084*coverageFace*crisp;
    albedo=mix(albedo,vec3(.08,.017,.012),.8*(1.-smoothstep(.73,1.,length(vec2(ax/.04,(h-mouthY)/.0027))))*coverageFace);
    diffuseColor.rgb*=mix(vec3(1.),albedo,skin);
    if(eye>.5){
     vec2 ball=vec2((headPos.x-sign(headPos.x)*mix(.04327,.04397,beard)),h-.044);
     ball.y+=.001*beard-.0009;ball-=gaze;
     float radius=length(ball)*1.055;
     float phase=atan(ball.y,ball.x);
     vec3 irisTint=irisTone*(.65+.24*sin(47.*phase)+.17*cos(81.*phase+500.*radius));
     irisTint*=.55+.6*smoothstep(.001,.006,radius);
     irisTint=mix(irisTint,vec3(.013,.009,.006),smoothstep(.006,.008,radius));
     irisTint=mix(vec3(.004),irisTint,smoothstep(.0027,.0034,radius));
     diffuseColor.rgb=(.79-.48*smoothstep(.0,.005,ball.y))*mix(irisTint,vec3(.338,.283,.255),smoothstep(.0082,.009,radius));
     diffuseColor.rgb+=vec3(.68)* (1.-smoothstep(.0006,.00125,length(ball-vec2(-.002,.0028))));
    }
    `,
        )
        .replace(
          'float fade=1.-smoothstep',
          `
      // Use cloth coordinates tied to the unposed body and keep the whole atlas in one sampler.
      if(wool>.5){
        vec2 st=vec2(restPoint.x+.75*restPoint.z,restPoint.y-.38*restPoint.z);
        vec2 tile=abs(fract(st*1.83)*2.-1.)*.482+.009;
        vec3 col=diffuseColor.rgb;
        vec3 emboss=texture2D(tailor,tile+vec2(0.,.5)).rgb;
        float hide=texture2D(tailor,tile).r;
        float silk=texture2D(tailor,tile+.5).g;
        bool leather=col.r>col.g*1.65 && col.g>col.b*1.1;
        if(leather&&restPoint.y>.61&&restPoint.y<1.22 && col.r>.065)
          diffuseColor.rgb=mix(col,emboss*1.55,.76);
        else diffuseColor.rgb*=leather?clamp(.24+hide*5.2,.35,1.55):clamp(.48+silk*2.7,.45,1.82);
        diffuseColor.rgb*=.78+.22*smoothstep(.89,.99,restPoint.y);
      }
      if(uvDetail.x>2.9 && uvDetail.x<4.1){
        vec2 brocade=vec2(.565+(uvDetail.x-3.)*.076,.014+.47*fract(uvDetail.y));
        diffuseColor.rgb=texture2D(tailor,brocade).rgb*1.6;
        } else if(uvDetail.x>4.9){
        diffuseColor.rgb=vec3(.69,.49,.28)*(.52+texture2D(tailor,vec2(.52,.52)+abs(fract(restPoint.xy*1.65)*2.-1.)*.46).g);
      }
      float fade=1.-smoothstep`,
        )
        .replace('1.-.39*socket*frontal', '1.-.26*socket*frontal')
        .replace('brow*.49', 'brow*.62')
        .replace('outgoingLight+=skin*edgeGlow', 'outgoingLight+=skin*(.097*diffuseColor.rgb+.016*vec3(1.,.51,.39)); outgoingLight+=skin*edgeGlow')
        .replace('.86-.33*skin-.41*hair-.68*eye', '.8-.20*skin-.43*hair-.68*eye');
  };
  mat.customProgramCacheKey = () => 'player-atelier-v3';
  return { mat, iris, gaze };
}
