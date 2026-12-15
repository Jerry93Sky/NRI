import * as T from 'three';
const loader =
  typeof document === 'undefined'
    ? { loadAsync: async (_url: string) => new T.Texture() }
    : new T.TextureLoader();
export const [faceAtlas, textile, regalia] = await Promise.all([
  loader.loadAsync(new URL('../player-creator/skin-r92.png', import.meta.url).href),
  loader.loadAsync(new URL('../player-creator/costume.png', import.meta.url).href),
  loader.loadAsync(new URL('../player-creator/regalia.png', import.meta.url).href),
]);
for (const t of [faceAtlas, textile, regalia]) {
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
}
export function playerMaterial(base: T.MeshStandardMaterial) {
  const mat = base.clone();
  const outfit = { value: 0 };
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
      regalia: { value: regalia },
      outfit,
      trimTint: { value: trim },
      irisTone: { value: iris },
      gaze: { value: gaze },
    });
    shader.fragmentShader =
      'uniform float outfit;uniform sampler2D skinAtlas,tailor,regalia;uniform vec3 trimTint,irisTone;uniform vec2 gaze;\n' +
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
      // Use cloth coordinates tied to the unposed body and keep the whole atlas in one sampler.
      float plate=step(6.9,uvDetail.x);
      if(wool>.5 && plate<.5){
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
      vec2 threadTile=.011+.477*abs(fract(vec2(restPoint.x+.6*restPoint.z,restPoint.y)*1.76)*2.-1.);
      if(wool>.5 && outfit==4. && uvDetail.x<2.9 && restPoint.y>.09 && restPoint.y<1.28)
        diffuseColor.rgb=mix(diffuseColor.rgb,texture2D(regalia,threadTile).rgb*1.52,.68);
      if(wool>.5 && outfit==3. && uvDetail.x<2.9 && restPoint.y>.63 && restPoint.y<1.236)
        diffuseColor.rgb=mix(diffuseColor.rgb,texture2D(regalia,threadTile+vec2(.5,0.)).rgb*1.52,.72);
      if(uvDetail.x>2.9 && uvDetail.x<4.1){
        vec2 brocade=vec2(.565+(uvDetail.x-3.)*.076,.014+.47*fract(uvDetail.y));
        diffuseColor.rgb=texture2D(tailor,brocade).rgb*1.6*trimTint;
        } else if(plate>.5){
        vec2 facePlate=vec2(.5+restPoint.x*1.94,(restPoint.y-.948)*2.59);
        vec2 scales=fract(vec2(restPoint.x+.46*restPoint.z,restPoint.y)*vec2(2.4,2.1));
        vec3 metal=texture2D(regalia,.51+.48*scales).rgb;
        if(uvDetail.x<7.5){
          vec3 scroll=texture2D(regalia,vec2(.01,.51)+.48*clamp(facePlate,.0,1.)).rgb;
          float emblem=smoothstep(.112,.19,restPoint.z)*smoothstep(.93,.99,restPoint.y)*(1.-smoothstep(1.285,1.34,restPoint.y));
          metal=mix(texture2D(regalia,vec2(.01,.51)+.48*scales).rgb*.42+vec3(.048,.075,.112),scroll*2.,emblem);
        }
        diffuseColor.rgb=metal*1.42*mix(vec3(1.),trimTint,smoothstep(.038,.2,metal.r-metal.b));
      } else if(uvDetail.x>4.9){
        diffuseColor.rgb=vec3(.69,.49,.28)*(.52+texture2D(tailor,vec2(.52,.52)+abs(fract(restPoint.xy*1.65)*2.-1.)*.46).g);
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
        .replace('(.59+.25*grain*closeup)', '(.47+.11*grain*closeup)')
        .replace('brow*.49', 'brow*.23')
        .replace(
          'outgoingLight+=skin*edgeGlow',
          'outgoingLight+=skin*(.068*diffuseColor.rgb+.009*vec3(1.,.62,.49)); outgoingLight+=skin*edgeGlow',
        )
        .replace('.86-.33*skin-.41*hair-.68*eye', '.8-.46*plate-.27*skin-.43*hair-.42*eye');
  };
  mat.customProgramCacheKey = () => 'player-atelier-v4';
  return { mat, iris, gaze, trim, outfit };
}
