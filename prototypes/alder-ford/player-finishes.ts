import * as T from 'three';
const loader =
  typeof document === 'undefined'
    ? { loadAsync: async (_url: string) => new T.Texture() }
    : new T.TextureLoader();
export const [faceAtlas, textile, regalia, maleSheet, femaleSheet] = await Promise.all([
  loader.loadAsync(new URL('../player-creator/skin-r92.png', import.meta.url).href),
  loader.loadAsync(
    new URL('../../docs/art/character-reference/r93/material-study.png', import.meta.url).href,
  ),
  loader.loadAsync(new URL('../player-creator/regalia.png', import.meta.url).href),
  loader.loadAsync(new URL('../../docs/art/character-reference/r93/human-male.png', import.meta.url).href),
  loader.loadAsync(new URL('../../docs/art/character-reference/r93/human-female.png', import.meta.url).href),
]);
for (const t of [faceAtlas, textile, regalia, maleSheet, femaleSheet]) {
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
}
export function playerMaterial(base: T.MeshStandardMaterial) {
  const mat = base.clone();
  const pigment = new T.Color();
  const trim = new T.Color(0xffffff),
    iris = new T.Color(),
    gaze = new T.Vector2();
  mat.onBeforeCompile = (shader, webgl) => {
    base.onBeforeCompile(shader, webgl);
    shader.vertexShader =
      'attribute vec3 portraitRest;\n' +
      shader.vertexShader.replace('restPoint=position;', 'restPoint=portraitRest;');
    Object.assign(shader.uniforms, {
      skinAtlas: { value: faceAtlas },
      tailor: { value: textile },
      tailoring: { value: shader.uniforms.beard.value ? maleSheet : femaleSheet },
      clothPigment: { value: pigment },
      regalia: { value: regalia },
      trimTint: { value: trim },
      irisTone: { value: iris },
      gaze: { value: gaze },
    });
    shader.fragmentShader =
      'uniform sampler2D skinAtlas,tailor,regalia,tailoring; uniform vec3 clothPigment;uniform vec3 trimTint,irisTone;uniform vec2 gaze;\n' +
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
    // Register the orbital line, lip lipRow and cheek planes independently.
    float eyeRow=mix(367.,344.,beard), lipRow=mix(666.,641.,beard);
    float ty=eyeRow-(h-eY)*mix(2560.,2210.,beard);
    if(h<eY)ty=mix(eyeRow,lipRow,(h-eY)/(mouthY-eY));
    if(h<mouthY)ty=lipRow+(mouthY-h)*3020.;
    float sx=mix(3100.,3135.,beard)-385.*smoothstep(.056,.106,ax);
    float tx=mix(450.,1335.,beard)+headPos.x*sx;
    float coverageFace=smoothstep(.021,.087,headPos.z)*(1.-smoothstep(.075,.106,ax))*
        (1.-smoothstep(.117,.162,h))*smoothstep(-.123,-.093,h);
    // Cut out the source eyes. Only sclera and moving iris geometry occupy the sockets.
    float socketEdge=smoothstep(.84,1.14,length(eyelid/vec2(.024,.0097)));
    vec3 detailFace=texture2D(skinAtlas,vec2(tx/1774.,1.-ty/887.)).rgb;
    float occlusion=1.-.16*smoothstep(.05,.105,ax)-.17*smoothstep(.09,.152,h);
    vec3 socketTone=vec3(.135,.052,.035);
    float chinHair=beard*smoothstep(-.124,-.098,h)*smoothstep(.03,.095,ax+max(0.,-.017-h))*(1.-smoothstep(-.05,.011,h));
    detailFace*=1.-.56*chinHair;
    float lip=1.-smoothstep(.52,1.,length(vec2(ax/.042,(h-mouthY)/.014)));
    detailFace*=mix(vec3(1.),vec3(.97,.91,.94),lip);
    detailFace*=1.-.27*(1.-smoothstep(.72,1.52,length(eyelid/vec2(.026,.015))));
    albedo=mix(albedo,mix(socketTone,detailFace,socketEdge)*occlusion,coverageFace);
    float pores=fract(sin(dot(floor(headPos.xy*1067.),vec2(12.9898,78.233)))*43758.545);
    float crisp=1.-smoothstep(.00045,.0018,length(fwidth(headPos)));
    albedo*=1.+(pores-.5)*.052*coverageFace*crisp;
    albedo=mix(albedo,vec3(.091,.022,.018),.51*(1.-smoothstep(.73,1.,length(vec2(ax/.04,(h-mouthY)/.0027))))*coverageFace);
    diffuseColor.rgb*=mix(vec3(1.),albedo,skin);
    if(eye>.5){
     vec2 ball=vec2((headPos.x-sign(headPos.x)*mix(.04327,.04397,beard)),h-.044);
     ball.y+=.0006*beard-.00065;
     ball.x+=sign(headPos.x)*.00042;
     vec2 focus=ball-gaze;
     float radius=length(focus);
     float phase=atan(focus.y,focus.x);
     float fibres=.13*sin(47.*phase)+.1*cos(81.*phase+500.*radius);
     float visibleDetail=1.-smoothstep(.00045,.0018,length(fwidth(headPos)));
     vec3 irisTint=irisTone*(.64+visibleDetail*fibres);
     irisTint*=.52+.6*smoothstep(.002,.007,radius);
     irisTint=mix(irisTint,vec3(.012,.009,.006),smoothstep(.0069,.0091,radius));
     irisTint=mix(vec3(.003),irisTint,smoothstep(.0038,.0046,radius));
     vec3 irisDetail=texture2D(skinAtlas,(vec2(315.,887.-367.)+focus*2680.)/vec2(1774.,887.)).rgb;
     float irisLuma=dot(irisDetail,vec3(.3,.55,.15));
     irisTint*=.83+.44*min(1.,irisLuma*6.);
     float shade=.85-.52*smoothstep(-.002,.005,ball.y);
     float corners=smoothstep(.008,.021,abs(ball.x));
     vec3 white=mix(vec3(.31,.263,.235),vec3(.13,.057,.044),corners);
     diffuseColor.rgb=shade*mix(irisTint,white,smoothstep(.009,.0102,radius));
     diffuseColor.rgb+=vec3(.86,.85,.82)*(1.-smoothstep(.00066,.0014,length(focus-vec2(-.0024,.0018))));
    }
    `,
        )
        .replace(
          'float fade=1.-smoothstep',
          `

      // Each garment has its own UV island. The two sides of the base
      // garments are registered separately and move with the skin.
      float panelId=floor(uvDetail.x);
      float plate=panelId==11. || panelId==14.?1.:0.;
      if(panelId>=20.){
        vec2 st=vec2(fract(uvDetail.x),uvDetail.y);
        vec3 sampleCloth=texture2D(tailoring,st).rgb;
        bool shirt=panelId==20.;
        float luma=dot(sampleCloth,vec3(.24,.62,.14));
        float clean=min(luma,shirt?.117:.096);
        // Keep skin, buckle and background outside the painted fabric.
        float value=mix(clean,shirt?.051:.038,smoothstep(.115,.24,luma));
        vec3 cotton=mix(vec3(.67,.66,.61),clothPigment*5.2,.53);
        diffuseColor.rgb=value*(shirt?cotton:vec3(1.,.88,.84));
      }else if(panelId>=10.){
        vec2 uvPanel=vec2(fract(uvDetail.x),uvDetail.y)*.474+.013;
        vec3 front=texture2D(tailor,uvPanel+vec2(panelId==11.? .5:0.,panelId==12.||panelId==18.?0.:.5)).rgb;
        if(panelId==14.)front=texture2D(regalia,uvPanel+.5).rgb;
        if(panelId==15.)front=texture2D(regalia,uvPanel).rgb;
        if(panelId==13.)front=clothPigment*(.31+2.6*texture2D(tailor,uvPanel+vec2(.5,0.)).g);
        if(panelId==18.)front*=.52;
        diffuseColor.rgb=front*(plate>.5?1.72:1.19)*mix(vec3(1.),trimTint,smoothstep(.04,.18,front.r-front.b));
      }
      float fade=1.-smoothstep`,
        )
        .replace(
          '#include <metalnessmap_fragment>',
          '#include <metalnessmap_fragment>\nmetalnessFactor=.48*plate;',
        )
        .replace('warp*thread.x+weft*thread.y', '(warp*thread.x+weft*thread.y)*(1.-plate)')
        .replace('1.-.39*socket*frontal', '1.-.26*socket*frontal')
        .replace(
          'beard*stubble*(1.-mouth)',
          'beard*stubble*(1.-mouth)*smoothstep(.0,.072,restPoint.z)*(1.-smoothstep(.08,.106,face.x))',
        )
        .replace('(.59+.25*grain*closeup)', '(.56+.20*grain*closeup)')
        .replace('brow*.49', 'brow*.23')
        .replace(
          'outgoingLight+=skin*edgeGlow',
          'outgoingLight+=skin*(.068*diffuseColor.rgb+.009*vec3(1.,.62,.49)); outgoingLight+=skin*edgeGlow',
        )
        .replace('.86-.33*skin-.41*hair-.68*eye', '.8-.46*plate-.27*skin-.43*hair-.42*eye');
  };
  mat.customProgramCacheKey = () => 'player-atelier-v5';
  return { mat, iris, gaze, trim, pigment };
}
