import { faceProfile } from './player-faces';
import { muscleDeformation } from './player-reach';
import * as T from 'three';
const loader =
  typeof document === 'undefined'
    ? { loadAsync: async (_url: string) => new T.Texture() }
    : new T.TextureLoader();
export const [
  femaleFaces,
  maleFaces,
  femaleB,
  maleB,
  femaleC,
  maleC,
  textile,
  regalia,
  maleSheet,
  femaleSheet,
] = await Promise.all([
  loader.loadAsync(new URL('../player-creator/lineage-f.webp', import.meta.url).href),
  loader.loadAsync(new URL('../player-creator/lineage-m.webp', import.meta.url).href),
  loader.loadAsync(new URL('../player-creator/lineage-fb.webp', import.meta.url).href),
  loader.loadAsync(new URL('../player-creator/lineage-mb.webp', import.meta.url).href),
  loader.loadAsync(new URL('../player-creator/lineage-fc.webp', import.meta.url).href),
  loader.loadAsync(new URL('../player-creator/lineage-mc.webp', import.meta.url).href),
  loader.loadAsync(
    new URL('../../docs/art/character-reference/r93/material-study.png', import.meta.url).href,
  ),
  loader.loadAsync(new URL('../player-creator/regalia.png', import.meta.url).href),
  loader.loadAsync(new URL('../../docs/art/character-reference/r93/human-male.png', import.meta.url).href),
  loader.loadAsync(new URL('../../docs/art/character-reference/r93/human-female.png', import.meta.url).href),
]);
for (const t of [
  femaleFaces,
  maleFaces,
  femaleB,
  maleB,
  femaleC,
  maleC,
  textile,
  regalia,
  maleSheet,
  femaleSheet,
]) {
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
}
// Centre X, orbital line, lip seam and half pupil separation in each 512px tile.
const referenceF = [
  [260, 196, 365, 78],
  [260, 196, 365, 77],
  [262, 196, 370, 80],
  [259, 192, 356, 80],
  [261, 191, 366, 79],
  [262, 185, 358, 86],
];
const referenceM = [
  [259, 195, 362, 74],
  [258, 192, 356, 74],
  [261, 196, 363, 76],
  [259, 190, 351, 78],
  [260, 188, 359, 76],
  [261, 185, 354, 84],
];
const femaleMarks = [
  referenceF,
  [
    [259, 195, 359, 76],
    [259, 195, 362, 74],
    [263, 196, 363, 79],
    [262, 193, 354, 79],
    [261, 194, 365, 78],
    [265, 191, 358, 81],
  ],
  [
    [261, 192, 353, 75],
    [261, 194, 349, 75],
    [264, 193, 356, 77],
    [261, 192, 348, 76],
    [263, 190, 358, 79],
    [266, 189, 352, 80],
  ],
];
const maleMarks = [
  referenceM,
  [
    [258, 193, 356, 70],
    [259, 194, 355, 69],
    [262, 193, 357, 74],
    [261, 197, 352, 76],
    [261, 194, 362, 75],
    [266, 192, 354, 82],
  ],
  [
    [261, 191, 352, 71],
    [260, 189, 349, 72],
    [265, 189, 354, 75],
    [264, 192, 343, 75],
    [263, 187, 354, 75],
    [269, 187, 354, 79],
  ],
];
// Account for the ancestry pigmentation already applied to the mesh.
const balance = [
  [1.08, 1.08, 1.06],
  [1.5, 1.83, 1.93],
  [1.82, 3.5, 3.2],
  [1.33, 1.57, 1.88],
  [2.2, 1.89, 1.45],
  [2.15, 1.47, 1.82],
];
export function playerMaterial(base: T.MeshStandardMaterial, race = 1, face = 0, male = false, cut = 3) {
  // Updating the portrait only changes uniforms. Keep the rig, cloth and GPU
  // program alive while cycling through a lineage's six presets.
  const data = new T.Vector2(),
    marks = new T.Vector4(),
    compensate = new T.Vector3();
  const skinAtlas = { value: male ? maleFaces : femaleFaces };
  const sheets = male ? [maleFaces, maleB, maleC] : [femaleFaces, femaleB, femaleC];
  function selectFace(index: number) {
    const profile = faceProfile(race, index, male);
    skinAtlas.value = sheets[profile.sheet];
    data.set(profile.finish, profile.seed);
    marks.fromArray((male ? maleMarks : femaleMarks)[profile.sheet][race]);
    compensate.fromArray(balance[race]).multiplyScalar(profile.sheet === 2 && race === 1 ? 1.54 : 1);
  }
  selectFace(face);
  const mat = base.clone();
  const streetKey=new T.Vector4(),expression=new T.Vector4();
  const flexion = new T.Vector4(0, 0, 0, 0),
    hipBend = new T.Vector2();
  const hairRoot = new T.Color();
  const pigment = new T.Color();
  const trim = new T.Color(0xffffff),
    iris = new T.Color(),
    gaze = new T.Vector2();
  mat.onBeforeCompile = (shader, webgl) => {
    base.onBeforeCompile(shader, webgl);
    shader.vertexShader =
      'uniform vec4 expression;varying vec3 sculptPoint;uniform vec4 flexion;uniform vec2 hipBend;attribute vec3 portraitRest;\n' +
      shader.vertexShader.replace(
        'restPoint=position;',
        'restPoint=portraitRest;sculptPoint=position;' + muscleDeformation + `
        // Soft tissue moves in bind space. Exclude the eyes, throat, hair
        // and equipment. Keep the lip seam attached to the head texture.
        if(complexion==1. && portraitRest.y>1.316 && portraitRest.z>.046){
          vec3 q=(portraitRest-vec3(0.,1.438,.009))/vec3(.88,.7,.779);
          float ax=abs(q.x);
          float side=sign(q.x);
          float cheek=1.-smoothstep(.0,.049,distance(vec2(ax,q.y),vec2(.064,-.016)));
          float mouth=1.-smoothstep(.012,.036,distance(vec2(ax,q.y),vec2(.034,-.061)));
          float jaw=(1.-smoothstep(-.076,-.049,q.y))*(1.-smoothstep(.06,.096,ax));
          float arch=1.-smoothstep(.0,1.,length((vec2(ax,q.y)-vec2(.044,.075))/vec2(.047,.023)));
          float mask=smoothstep(.04,.087,q.z);
          transformed.y+=mask*(.0037*arch*(side*expression.y-expression.z)
            +(.0029*mouth+.0016*cheek)*abs(expression.w)*(.91+.24*side)-.0039*jaw*expression.x);
          transformed.z+=mask*(.0015*cheek*abs(expression.w)-.0018*jaw*expression.x);
        }`,
      );
    Object.assign(shader.uniforms, {
      expression:{value:expression},
      streetKey: {value:streetKey},
      flexion: { value: flexion },
      hipBend: { value: hipBend },
      faceData: { value: data },
      ancestryIndex: { value: race },
      hairRoot: { value: hairRoot },
      groomed: { value: cut === 2 || cut === 3 ? 0 : 1 },
      skinAtlas,
      marks: { value: marks },
      compensate: { value: compensate },
      tailor: { value: textile },
      tailoring: { value: shader.uniforms.beard.value ? maleSheet : femaleSheet },
      clothPigment: { value: pigment },
      regalia: { value: regalia },
      trimTint: { value: trim },
      irisTone: { value: iris },
      gaze: { value: gaze },
    });
    shader.fragmentShader =
      'uniform vec4 streetKey;varying vec3 sculptPoint;uniform vec2 faceData;uniform vec4 marks;uniform vec3 compensate,hairRoot;uniform float groomed;uniform float ancestryIndex;uniform sampler2D skinAtlas,tailor,regalia,tailoring; uniform vec3 clothPigment;uniform vec3 trimTint,irisTone;uniform vec2 gaze;\n' +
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
    // Independent horizontal anchors for eyes and lips, with bounded cheek
    // projection to prevent a neighbouring tile leaking onto the temples.
    vec2 origin=vec2(mod(ancestryIndex,3.),floor(ancestryIndex/3.))*512.;
    float ty=marks.y-(h-eY)*1440.;
    if(h<eY)ty=mix(marks.y,marks.z,(h-eY)/(mouthY-eY));
    if(h<mouthY)ty=marks.z+(mouthY-h)*1440.;
    float sx=mix(1660.,marks.w/eX,smoothstep(mouthY,eY,h))-178.*smoothstep(.056,.106,ax);
    float tx=marks.x+headPos.x*sx;
    vec2 samplePoint=(origin+clamp(vec2(tx,ty),vec2(4.),vec2(508.)))/vec2(1536.,1024.);
    float coverageFace=smoothstep(.021,.087,headPos.z)*(1.-smoothstep(.075,.106,ax))*
        (1.-smoothstep(.117,.162,h))*smoothstep(-.123,-.093,h);
    // Fade before the painted jaw contour narrows. Preserve the underlying
    // continuous skin at the ear, throat and on the underside of the chin.
    float lower=1.-smoothstep(-.116,-.032,h);
    float cheekLimit=mix(.091,.045,lower);
    coverageFace*=1.-smoothstep(cheekLimit-.026,cheekLimit+.009,ax);
    coverageFace*=smoothstep(-.123,-.085,h)*(1.-smoothstep(.107,.141,h));
    // Cut out the source eyes. Only sclera and moving iris geometry occupy the sockets.
    float socketEdge=smoothstep(.84,1.14,length(eyelid/vec2(.024,.0097)));
    vec3 detailFace=texture2D(skinAtlas,vec2(samplePoint.x,1.-samplePoint.y)).rgb*compensate;
    float occlusion=1.-.16*smoothstep(.05,.105,ax)-.17*smoothstep(.09,.152,h);
    vec3 socketTone=vec3(.135,.052,.035);
    float chinHair=beard*smoothstep(-.124,-.098,h)*smoothstep(.03,.095,ax+max(0.,-.017-h))*(1.-smoothstep(-.05,.011,h));
    detailFace*=1.-.07*chinHair;
    float lip=1.-smoothstep(.52,1.,length(vec2(ax/.042,(h-mouthY)/.014)));
    detailFace*=mix(vec3(1.),vec3(.97,.91,.94),lip);
    detailFace*=1.-.27*(1.-smoothstep(.72,1.52,length(eyelid/vec2(.026,.015))));

    float pores=fract(sin(dot(floor(sculptPoint.xy*1247.),vec2(12.9898,78.233)))*43758.545);
    float crisp=1.-smoothstep(.00045,.0018,length(fwidth(headPos)));
    // Large features stay pinned to the rest landmarks. Sample fine detail
    // in the final sculpt's local space to keep pore and freckle sizes stable.
    vec3 surface=(sculptPoint-vec3(0.,1.438,.009))/vec3(.88,.7,.779);
    float variant=faceData.x;
    float id=faceData.y;
    float cheekMask=1.-smoothstep(.48,1.,length(vec2((ax-.064)/.052,(h+.001)/.043)));
    float browY=h-.077+.20*abs(ax-.043)+.006*sin(ax*42.+id);
    float arc=length(vec2((ax-.046)/.039,browY/.008));
    float eyebrow=(1.-smoothstep(.6,1.3,arc))*(.22+.42*step(4.5,variant));
    detailFace*=1.-eyebrow;
    if(variant==1. || variant==4.){
      vec2 tile=surface.xy*204.+id;
      vec2 centre=fract(sin(mat2(73.,59.,89.,27.)*floor(tile))*1375.);
      float spot=1.-smoothstep(.066,.24,length(fract(tile)-.64*centre-.18));
      float freckles=spot*smoothstep(.35,.8,centre.x)*crisp;
      detailFace*=1.-freckles*cheekMask*.56;
      detailFace*=mix(vec3(1.),vec3(1.09,.84,.78),cheekMask*.56);
    }
    if(variant==2. || variant==5.){
      float hollow=length(vec2((ax-.071)/.031,(h+.036)/.04));
      detailFace*=1.-.24*(1.-smoothstep(.32,1.,hollow));
      detailFace*=1.-.18*(1.-smoothstep(.98,1.93,length(eyelid/vec2(.03,.015))));
    }
    if(variant==3. || variant==5.){
      float creases=sin(760.*(surface.y+.11*ax+.002*sin(ax*95.+id)));
      float crow=smoothstep(.063,.074,ax)*(1.-smoothstep(.077,.101,ax))*(1.-smoothstep(.006,.026,abs(h-.039)));
      float furrow=(1.-smoothstep(.005,.017,abs(h-.109)))*(1.-smoothstep(.025,.073,ax));
      detailFace*=1.-.21*max(0.,creases)*crisp*(crow+furrow);
    }
    detailFace*=mix(vec3(1.),variant==4.?vec3(1.08,.72,.74):variant==2.?vec3(.84,.72,.81):vec3(1.),lip);
    // Reduce the warm baked light at the transition to the ear and neck.
    float border=smoothstep(1.23,1.36,restPoint.y)*(1.-coverageFace);
    albedo*=mix(vec3(1.),mix(vec3(.84,.9,.98),vec3(.69,.85,.96),beard),border);
    albedo=mix(albedo,mix(socketTone,detailFace,socketEdge)*occlusion,coverageFace);
    albedo*=1.+(pores-.5)*.052*coverageFace*crisp;
    albedo=mix(albedo,vec3(.091,.022,.018),.51*(1.-smoothstep(.73,1.,length(vec2(ax/.04,(h-mouthY)/.0027))))*coverageFace);
    // Accent the lip planes and the transition from tear trough to cheek.
    float softFace=coverageFace*smoothstep(.026,.11,headPos.z);
    float bridge=1.-smoothstep(.003,.017,ax);
    float tear=1.-smoothstep(.002,.012,abs(h-eY+.018+.09*(ax-.044)));
    float lipBand=1.-smoothstep(.024,.043,ax);
    float mouthFold=(h-mouthY)+.003*cos(104.*ax);
    float upperLip=1.-smoothstep(.001,.006,abs(mouthFold-.003));
    float lowerLip=1.-smoothstep(.0,.007,abs(mouthFold+.006));
    albedo*=1.+softFace*(.13*bridge*smoothstep(-.02,.04,h)-.12*tear*cheekMask);
    albedo*=mix(vec3(1.),vec3(1.09,.97,.93),softFace*cheekMask);
    albedo*=1.+softFace*lipBand*(.18*lowerLip-.22*upperLip);
    float jawPlane=smoothstep(-.145,-.113,h)*(1.-smoothstep(-.10,-.071,h));
    float jawFront=smoothstep(.058,.136,headPos.z);
    albedo*=1.+beard*jawPlane*jawFront*.26;
    float hairEdge=.143-.061*pow(min(1.,ax/.103),3.)+.004*sin(114.*headPos.x);
    float undercoat=smoothstep(hairEdge-.013,hairEdge+.019,h+.005*(pores-.5));
    undercoat*=smoothstep(.018,.081,headPos.z)*(1.-smoothstep(.098,.115,ax));
    albedo=mix(albedo,hairRoot*(.26+.2*pores),.88*undercoat*groomed);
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
     vec3 naturalIris=mix(irisTone,dot(irisTone,vec3(.21,.72,.07))*vec3(.91,.97,.99),.24);
     vec3 irisTint=naturalIris*(.50+visibleDetail*fibres);
     irisTint*=.52+.6*smoothstep(.002,.007,radius);
     irisTint=mix(irisTint,vec3(.012,.009,.006),smoothstep(.0069,.0091,radius));
     irisTint=mix(vec3(.003),irisTint,smoothstep(.0038,.0046,radius));
     irisTint*=.99+.13*visibleDetail*sin(phase*31.+radius*700.);
     float shade=.79-.56*smoothstep(-.002,.005,ball.y);
     float corners=smoothstep(.008,.021,abs(ball.x));
     vec3 white=mix(vec3(.31,.263,.235),vec3(.13,.057,.044),corners);
     diffuseColor.rgb=shade*mix(irisTint,white,smoothstep(.009,.0102,radius));
     if(ancestryIndex==2.){
       float vertical=length(focus*vec2(2.4,.74));
       vec3 fire=mix(vec3(.054,.01,.004),vec3(1.,.51,.086)+irisTone,.82*(1.-smoothstep(.005,.012,radius)));
       diffuseColor.rgb=mix(vec3(.006,.002,.001),fire,smoothstep(.0029,.004,vertical));
     }
     if(ancestryIndex==4.)diffuseColor.rgb=mix(irisTint*1.82+vec3(.036,.008,.072),vec3(.096,.062,.105),smoothstep(.008,.0105,radius));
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
          `outgoingLight+=skin*(.068*diffuseColor.rgb+.009*vec3(1.,.62,.49));
          if(streetKey.w>.0){
            // Broad sky bounce into the sockets and a small corneal catchlight.
            float cheekLight=softFace*skin*streetKey.w;
            float skyFill=smoothstep(-.66,.68,dot(normal,normalize(vec3(.32,.54,.91))));
            outgoingLight+=cheekLight*(diffuseColor.rgb*vec3(.28,.29,.32)*skyFill
              +vec3(.009,.004,.003)*cheekMask);
            outgoingLight+=eye*streetKey.w*(vec3(.005,.006,.007)+.09*diffuseColor.rgb);
            outgoingLight+=beard*skin*jawPlane*jawFront*vec3(.035,.021,.015)*streetKey.w;
            vec3 wn=inverseTransformDirection(normal,viewMatrix);
            float wrap=max(0.,dot(wn,normalize(streetKey.xyz))*.72+.28);
            float top=smoothstep(.15,1.34,restPoint.y);
            vec3 warm=vec3(1.,.59,.23)*wrap;
            vec3 sky=vec3(.16,.27,.39)*max(.0,wn.y+.37);
            outgoingLight+=streetKey.w*(.33+.67*top)*(
               diffuseColor.rgb*(warm*1.35+sky)+(.024+.37*edgeGlow+.09*plate)*(warm+sky));
          }
          outgoingLight+=skin*edgeGlow`,
        )
        .replace('.86-.33*skin-.41*hair-.68*eye', '.8-.46*plate-.27*skin-.43*hair-.42*eye');
  };
  mat.customProgramCacheKey = () => 'player-atelier-v8';
  return { mat, streetKey, expression, selectFace, iris, gaze, trim, pigment, hairRoot, flexion, hipBend };
}
