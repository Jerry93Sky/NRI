import {rainLight,weatherGLSL} from './rainlight';
import { metre } from './units';
import { grassLayer } from './meadow';
import { planks, meadow, meadowNormals, soil, soilNormals } from './surfaces';
import { prop } from './props';
import { traveller } from './actors';
import { roles } from './world';
import { skiff } from './skiff';
import { floorShading } from './hall';
import { furnishing } from './furniture';
import { furniture } from './interior';
import { stonework, dressed } from './finish';
import { crossing, deckHeight } from './spans';
import { building } from './village';
import { glass } from './architecture';
import * as T from 'three';
import { frontage, roofJoinery, terrace } from './architecture';
import { grove, foliageLight } from './grove';
import { clock, gust } from './weather';
import { Kit, piece } from './art';
import { attachSight, sightline } from './sight';
import {
  terrain as terrainType,
  extras,
  cell,
  edge,
  groundMap,
  key,
  type Kind,
  type Piece,
  type Point,
} from './world';

const load = async (url: string) => {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
};
const [original, tiles, facade, indoor, outdoor] = await Promise.all([
  load(new URL('./village.png', import.meta.url).href),
  load(new URL('./terrain.png', import.meta.url).href),
  load(new URL('./facade.png', import.meta.url).href),
  load(new URL('./indoor.png', import.meta.url).href),
  load(new URL('./outdoor.png', import.meta.url).href),
]);
function surface(size: number) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  return canvas.getContext('2d')!;
}
const faces = [0, 1, 2, 3].map((i) => {
  const c = surface(512),
    s = facade.width / 2;
  c.drawImage(facade, (i % 2) * s + 3, Math.floor(i / 2) * s + 3, s - 6, s - 6, 0, 0, 512, 512);
  // Bake mineral blooms, soot and lichen once, preserving the atlas seams.
  const pixels = c.getImageData(0, 0, 512, 512);
  for (let j = 0; j < pixels.data.length; j += 4) {
    const u = (((j / 4) % 512) * Math.PI) / 256,
      v = (Math.floor(j / 2048) * Math.PI) / 256;
    const tide =
      Math.cos(3 * u + Math.sin(v * 5)) +
      Math.sin(4 * v + Math.cos(u * 7)) +
      0.43 * Math.cos(9 * u + 11 * v) +
      0.24 * Math.sin(29 * v + 19 * u);
    const moss = i === 3 ? T.MathUtils.smoothstep(tide, .66, 2.22) : 0;
    for (let k = 0; k < 3; k++) {
      const channel = pixels.data[j + k];
      const neutral = pixels.data[j + 1];
      pixels.data[j + k] =
        (channel + (neutral - channel) * (i === 3 ? 0.24 : 0.08)) * (0.91 + tide * 0.087) +
        moss * [-65, 16, -12][k];
    }
  }
  c.putImageData(pixels, 0, 0);
  const tex = new T.CanvasTexture(c.canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  if (i === 3) tex.repeat.set(2, 1);
  const material = new T.MeshStandardMaterial({
    map: tex,
    bumpMap: tex,
    bumpScale: i === 3 ? 0.055 : 0.032,
    color: i === 3 ? '#d4c8bd' : '#eeeeee',
  });
  attachSight(material);
  sightline(material);
  return material;
});
const stoneImage = surface(384);
stoneImage.drawImage(
  tiles,
  tiles.width / 2 + 4,
  tiles.height / 2 + 4,
  tiles.width / 2 - 8,
  tiles.height / 2 - 8,
  0,
  0,
  384,
  384,
);
const bricks = new T.CanvasTexture(stoneImage.canvas);
bricks.wrapS = bricks.wrapT = T.RepeatWrapping;
bricks.colorSpace = T.SRGBColorSpace;
bricks.repeat.set(0.22, 0.53);
const masonry = new T.MeshStandardMaterial({
  map: bricks,
  bumpMap: bricks,
  bumpScale: 0.045,
  color: '#c4bcb0',
});
attachSight(masonry);
sightline(masonry);
const stoneFacade = stonework(masonry);
const fieldstone = stonework(masonry);
fieldstone.color.setRGB(1.34, 1.31, 1.23);
const topMap = bricks.clone();
topMap.repeat.set(0.31, 0.31);
topMap.needsUpdate = true;
const paving = new T.MeshStandardMaterial({
  map: topMap,
  color: '#d4c6b6',
  roughness: 0.96,
  bumpMap: topMap,
  bumpScale: 0.061,
});
attachSight(paving);
export const bridgeModel = (map: Piece[]) => crossing(map, paving, masonry, fieldstone);
const box = new T.BoxGeometry();
const mainRoof = faces[3].clone();
mainRoof.map = faces[3].map!.clone();
mainRoof.map.repeat.set(4.25, 2.12);
mainRoof.map.needsUpdate = true;
mainRoof.bumpMap = mainRoof.map;
mainRoof.bumpScale = 0.095;
mainRoof.color.set('#b8a99d');
attachSight(mainRoof);
sightline(mainRoof);
function pitched(x: number, z: number, w: number, h: number) {
  const group = new T.Group(),
    kit = new Kit();
  for (const sign of [-1, 1]) {
    const panel = new T.Mesh(box, mainRoof);
    panel.scale.set(w, 0.137, h * 0.604);
    panel.position.set(x, 2.38 + h * 0.17, z + sign * h * 0.25);
    panel.rotation.x = sign * Math.atan(0.68) + (sign < 0 ? Math.PI : 0);
    panel.castShadow = true;
    group.add(panel);
  }
  const ridge = Math.ceil(w / 0.21);
  for (let j = 0; j < ridge; j++)
    kit.add(
      x - w / 2 + ((j + 0.5) * w) / ridge,
      2.44 + 0.34 * h,
      z,
      (w / ridge) * 0.99,
      0.18,
      0.22,
      kit.pick(['#834126', '#a55a38', '#7b3b23', '#914426']),
    );
  for (const s of [-1, 1])
    for (let n = 0; n < Math.floor(w * 3); n++)
      kit.add(
        x - w / 2 + 0.18 + n / 3,
        2.22,
        z + s * (h * 0.5 - 0.056),
        0.096,
        0.17,
        0.35,
        '#542d1a',
        undefined,
        0.5 * s,
      );
  for (const sign of [-1, 1])
    for (let i = 0; i < 16; i++)
      kit.add(
        x + sign * (w / 2 - 0.25),
        2.27 + (0.34 * h * i) / 16,
        z,
        0.12,
        (0.34 * h) / 16,
        h * 0.94 * (1 - i / 16),
        '#794529',
      );
  roofJoinery(group, kit, x, z, w, h, faces[3]);
  group.add(kit.build());
  return group;
}
const icons: Kind[] = [
  'oak',
  'pine',
  'rock',
  'flowers',
  'chapel',
  'house',
  'stall',
  'well',
  'mira',
  'yan',
  'ruta',
  'lamp',
  'chest',
  'barrel',
  'table',
  'reeds',
  ...extras,
];
const treeSize: Partial<Record<Kind, number>> = { oak: 3.35, pine: 3.8, willow: 3.7, apple: 3.1 };
const textures = icons.map((_, i) => {
  const atlas = [original, indoor, outdoor][Math.floor(i / 16)];
  const ctx = surface(304),
    s = atlas.width / 4;
  ctx.drawImage(
    atlas,
    (i % 4) * s + 3,
    (Math.floor((i % 16) / 4) * atlas.height) / 4 + 3,
    s - 6,
    atlas.height / 4 - 6,
    0,
    0,
    304,
    304,
  );
  // Suppress the light matte left in the alpha channel by the atlas.
  const pixels = ctx.getImageData(0, 0, 304, 304),
    d = pixels.data;
  if (i < 16)
    for (let j = 0; j < d.length; j += 4) {
      const min = Math.min(d[j], d[j + 1], d[j + 2]);
      const saturation = Math.max(d[j], d[j + 1], d[j + 2]) - min;
      if (min > (i >= 4 && i <= 7 ? 200 : 145) && saturation < 42) d[j + 3] *= Math.max(0, (195 - min) / 50);
      if (d[j + 3] < 225 && min > 143) d[j + 3] = 0;
      if (d[j + 3] < 255)
        for (let k = 0; k < 3; k++) d[j + k] = Math.max(0, d[j + k] - (255 - d[j + 3]) * 0.65);
    }
  ctx.putImageData(pixels, 0, 0);
  const t = new T.CanvasTexture(ctx.canvas);
  t.colorSpace = T.SRGBColorSpace;
  return t;
});
export function tint(night: boolean, weather: number, dusk: boolean) {
  foliageLight(night, dusk, weather > 0 && weather < 4);
}
export function icon(kind: Kind) {
  const i = icons.indexOf(kind);
  return i < 0 ? '' : '<img alt="" src="' + thumbs[i] + '">';
}
const thumbs = textures.map((t) => {
  const c = surface(72);
  c.drawImage(t.image as HTMLCanvasElement, 0, 0, 72, 72);
  return c.canvas.toDataURL();
});
export function model(p: Piece, open = false, low = false, ground?: ReadonlyMap<number, Kind>) {
  if (p.kind === 'boat') return skiff(p, ground);
  if (furniture.includes(p.kind)) return furnishing(p, open);
  if (edge(p.kind) && !low && !open) {
    const group = new T.Group();
    const mesh = new T.Mesh(
      box,
      p.kind === 'wall' && p.stone ? masonry : faces[p.kind === 'door' ? 1 : p.kind === 'window' ? 2 : 0],
    );
    mesh.scale.set(0.999, p.side ? 2.296 : 2.3, 0.175);
    mesh.position.y = 1.15;
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    if (p.kind !== 'wall') frontage(group, p.kind === 'door');
    group.position.set(p.x + (p.side ? 0 : 0.5), 0, p.z + (p.side ? 0.5 : 0));
    group.rotation.y = p.side ? Math.PI / 2 : 0;
    return group;
  }
  if (edge(p.kind)) return piece(p, open, low);
  if (p.kind === 'house' || p.kind === 'chapel') return building(p, faces, stoneFacade, glass);
  const size = treeSize[p.kind];
  if (size)
    return grove(
      p,
      size *
        (p.scale ?? 1) *
        (p.kind === 'pine' || p.kind === 'oak' ? 1 + 0.13 * Math.sin(p.x * 87 + p.z * 333) : 1),
    );
  const actor = roles.findIndex((k) => k === p.kind);
  if (actor >= 0) {
    const g = traveller(actor).root;
    g.position.set(p.x + 0.5, 0, p.z + 0.5);
    return g;
  }
  return prop(p, outcrop);
}

const shoreStone = new T.SphereGeometry(1, 16, 10);
const rockVertices = shoreStone.attributes.position;
for (let i = 0; i < rockVertices.count; i++) {
  const x = rockVertices.getX(i),
    y = rockVertices.getY(i),
    z = rockVertices.getZ(i);
  const r = 1 + 0.13 * Math.sin(7 * x + 1.6 * y) * Math.cos(5 * z - 2 * y);
  rockVertices.setXYZ(i, x * r, Math.tanh(y * 1.7) * r * 0.83, z * r);
}
shoreStone.computeVertexNormals();
// A shared mottled albedo and height map breaks up the repeated bank stones.
const mineral = surface(256),
  seedStone = new Kit();
for (let y = 0; y < 256; y++)
  for (let x = 0; x < 256; x++) {
    const band = Math.sin(0.21 * y + Math.sin(0.085 * x) * 1.8 + Math.sin(y * 0.19 + x * 0.034));
    const lichen = Math.sin(x * 0.13 + y * 0.37) + Math.sin(y * 0.09 - x * 0.08) + seedStone.rand();
    const c = Math.floor(143 + band * 23 + seedStone.rand() * 77);
    mineral.fillStyle = lichen > 2.02 ? '#899257' : 'rgb(' + c + ',' + c + ',' + Math.floor(c * 0.97) + ')';
    mineral.fillRect(x, y, 1, 1);
  }
const mineralMap = new T.CanvasTexture(mineral.canvas);
mineralMap.colorSpace = T.SRGBColorSpace;
const bankRock = new T.MeshStandardMaterial({
  map: mineralMap,
  bumpMap: mineralMap,
  bumpScale: 0.043,
  roughness: 0.72,
});
attachSight(bankRock);
sightline(bankRock);
const outcrop = new T.MeshStandardMaterial({
  map: mineralMap,
  bumpMap: mineralMap,
  bumpScale: 0.032,
  roughness: 0.91,
  vertexColors: true,
  color: '#fffefa',
  side: T.DoubleSide,
});
attachSight(outcrop);
sightline(outcrop);
const tuft = new T.BufferGeometry();
const blades: number[] = [];
for (let i = 0; i < 9; i++) {
  const a = i * 2.4,
    s = Math.sin(a),
    c = Math.cos(a),
    r = 0.009 + i * 0.002,
    h = 0.067 + 0.024 * Math.sin(5 * i);
  const x = s * r,
    z = c * r,
    u = 0.003 * c,
    v = -0.003 * s;
  const tip = [x * 2.9, h, z * 2.9],
    mid = [x * 1.65, h * 0.73, z * 1.65];
  const rootA = [x - u, 0, z - v],
    rootB = [x + u, 0, z + v],
    a1 = [mid[0] - u * 0.61, mid[1], mid[2] - v * 0.61],
    b1 = [mid[0] + u * 0.61, mid[1], mid[2] + v * 0.61];
  blades.push(...rootA, ...rootB, ...a1, ...a1, ...rootB, ...b1, ...a1, ...b1, ...tip);
}
tuft.setAttribute('position', new T.Float32BufferAttribute(blades, 3));
tuft.computeVertexNormals();
const grassMat = new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: 0.96 });
attachSight(grassMat);
sightline(grassMat,true);
const unit = 64,
  ctx = surface(30 * unit);
const map = new T.CanvasTexture(ctx.canvas);
map.colorSpace = T.SRGBColorSpace;
map.anisotropy = 8;
const material = new T.MeshStandardMaterial({ map, roughness: 1 });
attachSight(material);
const coverage = new Uint8Array(30 * 30 * 4);
const terrainMask = new T.DataTexture(coverage, 30, 30);
terrainMask.minFilter = terrainMask.magFilter = T.LinearFilter;
const dirt = surface(512);
dirt.drawImage(tiles, tiles.width / 2 + 3, 3, tiles.width / 2 - 6, tiles.height / 2 - 6, 0, 0, 512, 512);
const track = new T.CanvasTexture(dirt.canvas);
track.wrapS = track.wrapT = T.MirroredRepeatWrapping;
track.colorSpace = T.SRGBColorSpace;
const riverCanvas = surface(512);
riverCanvas.drawImage(
  tiles,
  3,
  tiles.height / 2 + 3,
  tiles.width / 2 - 6,
  tiles.height / 2 - 6,
  0,
  0,
  512,
  512,
);
const river = new T.CanvasTexture(riverCanvas.canvas);
river.wrapS = river.wrapT = T.MirroredRepeatWrapping;
river.colorSpace = T.SRGBColorSpace;
const gridOn = { value: 0 };
export function showGrid(on: boolean) {
  gridOn.value = Number(on);
}
const turfLayer = grassLayer();
const mapUnit = { value: metre };
const sightHook = material.onBeforeCompile;
material.onBeforeCompile = (shader, renderer) => {
  sightHook.call(material, shader, renderer);
  Object.assign(shader.uniforms, {
    ...rainLight, mapUnit,
    tufts: { value: turfLayer },
    planks: { value: planks },
    meadow: { value: meadow },
    meadowNormals: { value: meadowNormals },
    soil: { value: soil },
    soilNormals: { value: soilNormals },
    gridOn,
    clock,
    gust,
    terrainMask: { value: terrainMask },
    river: { value: river },
    track: { value: track },
  });
  shader.fragmentShader =
    weatherGLSL + 'uniform float gridOn,clock,gust,mapUnit; uniform sampler2D tufts,planks,terrainMask,river,track,meadow,meadowNormals,soil,soilNormals;\n' +
    shader.fragmentShader
      .replace(
        '#include <map_fragment>',
        `
    vec2 g=worldXZ;
    vec2 bank=g+.068*vec2(sin(g.y*3.1)+.56*sin(g.x*9.+g.y*11.),sin(g.x*4.3)+.48*cos(g.y*8.-g.x*12.));
    vec4 cover=texture2D(terrainMask,bank/30.+.5);
    float water=smoothstep(.435,.49,cover.r);
    vec2 wobble=vec2(sin(g.y*7.-clock*1.1)+cos(g.x*5.+g.y*4.+clock),sin(g.x*7.+clock*1.6)+cos(g.y*13.-clock*3.));
    vec2 flow=g*.148+wobble*.006*gust;
    vec3 current=mix(texture2D(river,flow-vec2(0.,clock*.028)).rgb,texture2D(river,flow.yx*1.26-vec2(clock*.051,0.)).rgb,.39);
    vec2 ripple=texture2D(river,flow*3.25+vec2(.02,-.09)*clock).rg;
    vec2 eddy=texture2D(river,flow.yx*5.7+vec2(-.14,.036)*clock+wobble*.02).gb;
    float shoal=1.-smoothstep(.45,.98,cover.r);
    float crest=smoothstep(.11,.37,length(eddy-ripple));
    current*=vec3(.22,.51,.63);
    current+=vec3(.013,.072,.077)*shoal;
    current+=vec3(.16,.29,.31)*crest*crest*(.25+.75*shoal);
    float foam=1.-smoothstep(.014,.092,abs(cover.r-.505+eddy.x*.12));
    current+=vec3(.35,.47,.42)*foam*(.18+.82*crest);
    float lace=1.-smoothstep(.004,.045,abs(eddy.g-ripple.r+.045*sin(g.x*9.+clock+eddy.x*12.)));
    current+=vec3(.17,.34,.35)*lace*crest*(.27+shoal);
    current+=vec3(.12,.22,.21)*(1.-smoothstep(.46,.59,cover.r))*(.8+.2*sin(clock*3.+g.x*7.));
    vec4 groundTex=texture2D(map,vMapUv);
    float variation=.5+.24*sin(g.x*.859+sin(g.y*1.58))+.24*cos(g.y*1.21+sin(g.x*2.15));
    float turf=1.-smoothstep(.06,.68,cover.a);
    groundTex.rgb*=mix(vec3(1.),mix(vec3(.52,.68,.94),vec3(1.05,.96,.8),variation),turf);
    vec2 pathUV=g+.19*vec2(sin(g.y*1.04)+.35*sin(g.y*2.7),sin(g.x*.81)+.28*cos(g.x*2.9));
    vec3 dirt=texture2D(track,pathUV*.176).rgb;
    float grit=texture2D(track,g*.77).r-.5;
    float worn=texture2D(terrainMask,(pathUV+grit*.33)/30.+.5).g;
    float verge=smoothstep(.22,.74,worn+grit*.46);
    vec2 pair=abs(fract(pathUV)-.5);
    vec2 axis=abs(vec2(texture2D(terrainMask,(g+vec2(1.,0.))/30.+.5).g-texture2D(terrainMask,(g-vec2(1.,0.))/30.+.5).g,texture2D(terrainMask,(g+vec2(0.,1.))/30.+.5).g-texture2D(terrainMask,(g-vec2(0.,1.))/30.+.5).g));
    float lane=mix(pair.x,pair.y,smoothstep(-.35,.35,axis.y-axis.x));
    float rut=(1.-smoothstep(.008,.11,abs(lane-.265)+.04*grit))*smoothstep(.12,.49,length(axis));
    dirt*=vec3(.86,.95,1.08)*(.88+.27*grit-.23*rut);
    vec3 scree=texture2D(track,g*.95+bank*.44).rgb;
    float slope=1.-abs(inverseTransformDirection(normalize(vNormal),viewMatrix).y);
    float exposed=smoothstep(.045,.31,slope+.08*grit)*turf;
    // Staggered setts show through worn soil. Break long mortar lines at the verges.
    vec2 laneUV=(g+.013*vec2(sin(g.y*19.+g.x*4.),sin(g.x*14.+g.y*3.))+.024*grit)*vec2(4.5,6.8);
    laneUV.x+=.5*mod(floor(laneUV.y),2.);
    vec2 tileID=floor(laneUV), face=abs(fract(laneUV)-.5);
    float tone=fract(sin(dot(tileID,vec2(17.39,42.71)))*4375.31);
    float joint=length(max(face-vec2(.356,.303),0.)*vec2(1.3,1.));
    float stone=1.-smoothstep(.119,.208,joint);
    float paving=smoothstep(.35,.9,worn+.34*grit)*(.65+.26*variation);
    vec3 setts=(vec3(.29,.221,.151)+.09*tone)*(.43+.61*stone)*(.8+.55*dirt.r);
    dirt=mix(dirt,setts,paving);
    groundTex.rgb=mix(groundTex.rgb,dirt,verge);
    float grain=dot(scree,vec3(.25,.55,.2));
    float fleck=texture2D(track,g*5.2).r;
    groundTex.rgb*=.69+.55*grain+.39*fleck;
    groundTex.rgb*=1.-.27*smoothstep(.49,.74,fleck);
    groundTex.rgb=mix(groundTex.rgb,vec3(.42,.39,.35)*(.11+grain)*(.81+.34*variation),exposed);
    groundTex.rgb=mix(groundTex.rgb,vec3(dot(groundTex.rgb,vec3(.21,.72,.07))),.21*turf);
    // Real-world scan size. Blend differently oriented samples to disrupt repeating patches.
    vec2 metres=g/mapUnit;
    vec2 sod=metres/2.51;
    vec2 silt=metres;
    float lawn=turf*(1.-verge)*(1.-exposed);
    vec3 grassScan=texture2D(meadow,sod).rgb;
    vec3 micro=texture2D(meadow,mat2(.8,.6,-.6,.8)*sod*.22).rgb;
    vec3 bed=grassScan*vec3(.86,1.41,.84)*(.56+.87*variation)*(.14+6.6*micro.g);
    groundTex.rgb=mix(groundTex.rgb,bed,.86*lawn);
    vec3 earth=texture2D(soil,silt).rgb;
    groundTex.rgb*=mix(vec3(1.),clamp(.42+2.6*earth.g,.37,2.1)*vec3(1.),.78*verge+.42*exposed);
    float fine=texture2D(soil,metres*1.47).g;
    groundTex.rgb*=clamp(.68+fine*1.64,.53,1.58);
    float panel=texture2D(terrainMask,(floor(g)+15.5)/30.).a;
    if(abs(panel-.745)<.01){
      vec3 boards=texture2D(planks,metres.yx*.5).rgb;
      groundTex.rgb=mix(groundTex.rgb,boards*vec3(1.13,.91,.7),.67);
    }
    vec4 sprigs=texture2D(tufts,metres/2.1+grassScan.rg*.002);
    float clump=smoothstep(.03,.24,grassScan.g+.27*variation);
    vec3 stems=sprigs.rgb*mix(vec3(.48,.64,.41),vec3(.98,1.22,.81),variation);
    groundTex.rgb=mix(groundTex.rgb,stems,sprigs.a*lawn*(.31+.47*clump));
    groundTex.rgb*=1.-.52*cover.b;
    groundTex.rgb*=1.-.085*verge;

    vec2 street=(g+vec2(.014*sin(g.y*5.),.016*cos(g.x*4.)))*vec2(.427,.764);
    vec2 atlasUV=vec2(street.x,.004+.489*(1.-abs(mod(street.y,2.)-1.)));
    vec3 slabs=texture2D(fordAtlas,atlasUV).rgb;
    float cobbles=smoothstep(.22,.88,cover.a+grit*.16)*step(.89,panel);
    cobbles=max(cobbles,verge*.86);
    // Laid stone courses. Offset each row and round the chipped corners.
    // Use the scanned atlas for mineral grain rather than baking highlights
    // into the joints. The bevel receives the same moving light as the inn.
    // An apron of irregular granite, scuffed along the two wheel tracks.
    // Fade back into the existing map material outside the public ford.
    vec2 bounds=abs(g-vec2(-2.87,2.38));
    float apron=villageScene*(1.-smoothstep(3.4,4.7,bounds.x))*(1.-smoothstep(1.33,2.15,bounds.y));
    float cart=g.y+.10*sin(g.x*1.63)+.086*cos(g.x*3.1)+grit*.17;
    float wheel=apron*(1.-smoothstep(.025,.16,abs(abs(cart-2.37)-.49)))*smoothstep(.27,.75,variation+.31*grit);
    float streetStone=step(.02,apron);
    vec2 course=metres*mix(vec2(2.46,3.98),vec2(1.74,2.72),streetStone);
    course+=.16*apron*vec2(sin(g.x*5.+g.y*1.32),sin(g.x*2.7+g.y*6.4));
    course+=.036*vec2(sin(6.7*g.y)+sin(11.*g.x+3.*g.y),cos(7.*g.x)+sin(9.*g.y));
    course+=.061*(earth.rg-.17)+.039*(scree.gb-.2);
    float row=floor(course.y);
    course.x*=1.+streetStone*.16*sin(1.91*row);
    course.x+=.5*mod(row,2.)+.21*sin(row*8.15);
    vec2 brick=floor(course);
    vec3 hash3=fract(brick.xyx*vec3(.1031,.103,.0973));
    hash3+=dot(hash3,hash3.yzx+33.33);
    vec2 die=fract((hash3.xx+hash3.yz)*hash3.zy);
    vec2 paver=fract(course)-.5;
    paver.y+=paver.x*(die.y-.5)*.069;
    vec2 corner=max(abs(paver)-vec2(.356,.301),0.)*vec2(1.5,1.);
    float d=length(corner)+.073*grit+.017*sin(73.*g.x+93.*g.y)+.045*(die.x-.5);
    d+=apron*(.063*(die.y-.46)+.039*(scree.g-.21)+.026*sin(51.*g.x-17.*g.y));
    float seams=smoothstep(.143,.208,d);
    vec2 bevel=sign(paver)*corner/max(.015,length(corner))*smoothstep(.076,.199,d)*(1.-seams);
    vec3 mineral=mix(vec3(.092,.092,.084),vec3(.224,.192,.155),die.x)*(.77+.40*die.y);
    mineral*=clamp(.65+2.25*slabs.g+.8*(fine-.2),.53,1.66);
    vec3 grout=vec3(.042,.035,.025)*(.5+2.4*earth.g);
    float erosion=smoothstep(.55,.95,variation+.30*grit+.22*die.y);
    float weeds=seams*clamp(variation*1.6-.41+2.*(grassScan.g-.14),0.,1.);
    slabs=mix(mineral,grout,seams);
    slabs=mix(slabs,vec3(.11,.076,.044)*(.54+2.7*earth.g),.65*erosion);
    slabs=mix(slabs,vec3(.082,.107,.041)*(.51+grassScan.g*4.),weeds*.84);
    float hollow=pool(g*.73+.08*grit);
    float eroded=apron*smoothstep(.43,.88,.57*die.y+.44*variation+.27*wheel+.25*grit);
    slabs=mix(slabs,grout*vec3(2.1,1.98,1.34),eroded*.64);
    slabs*=1.+apron*(.44*(die.x-.45)-.61*seams+.11*wheel);
    float runnel=smoothstep(.28,.64,hollow+.09*wheel+.16*eroded+.19*seams+.23*(die.y-.42));
    float wet=mix(hollow,runnel,apron)*damp*cobbles;
    float moss=cobbles*seams*smoothstep(.12,.81,variation+.41*verge+grassScan.g*.75);
    groundTex.rgb=mix(groundTex.rgb,slabs*vec3(.86,.99,1.14)*(.78+.53*variation),cobbles);
    groundTex.rgb*=mix(vec3(1.),vec3(.57,.91,.86),lawn)* (1.-.24*damp);
    groundTex.rgb=mix(groundTex.rgb,vec3(.083,.102,.042)*(.67+grassScan.g),.64*moss);
    groundTex.rgb*=1.-.33*wet;
    groundTex.rgb*=1.-.42*cover.b*apron;
    groundTex.rgb*=1.-apron*.19*cobbles;
    groundTex.rgb=mix(groundTex.rgb,vec3(.72,.79,.87),frost*(.72+.26*grit-.42*cobbles));
    vec2 curl=vec2(sin(29.*g.x+5.*wobble.x),cos(31.*g.y+4.*wobble.y));
    float foamRim=1.-smoothstep(.0,.11,abs(cover.r-.59+.083*curl.y+.03*curl.x));
    current*=vec3(.153,.464,.415);
    current+=vec3(.035,.17,.122)*shoal + vec3(.36,.39,.39)*foamRim*(.25+.75*crest);

    float rapid=abs(sin(g.x*13.+clock*.97+sin(g.y*3.1-clock*.6)+eddy.r*6.));
    current+=vec3(.19,.28,.26)*smoothstep(.85,1.,rapid)*smoothstep(.18,.37,length(eddy-ripple))*shoal;
    float froth=0.;
    if(piers.z>.5 && water>.0){
      vec2 relative=bridgeSpace(g);
      float bay=clamp(floor((relative.x+1.9)/.76+.5),0.,5.);
      vec2 column=vec2(relative.x+1.9-bay*.76,abs(relative.y)-1.41);
      float downstream=max(column.y,0.);
      column.x+=downstream*(.095*sin(clock*1.7+bay*2.35+g.y*4.)+.037*curl.y);
      float radius=length(column*vec2(1.,.78));
      float phase=radius*39.-clock*4.+curl.y*.94+eddy.x*15.+ripple.g*7.;
      float ring=smoothstep(.71,.99,sin(phase));
      float wash=1.-smoothstep(.07,.38+eddy.g*.39,radius);
      float tail=abs(abs(column.x)-.053-.129*downstream+eddy.r*.055);
      float wake=(1.-smoothstep(.0,.096,tail))*(1.-smoothstep(.18,1.21,downstream))*step(0.,column.y);
      froth=(.058+ring*.38+crest*.39)*wash + wake*(.058+.33*crest+.19*lace);
      current*=1.-.44*(1.-smoothstep(1.3,1.81,abs(relative.y)))*(1.-smoothstep(1.75,2.1,abs(relative.x)));
    }
    diffuseColor*=mix(groundTex,vec4(current,1.),water);
    `,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `
      #include <normal_fragment_maps>
      vec2 relief=(texture2D(meadowNormals,sod).xy-.5)*lawn+(texture2D(soilNormals,silt).xy-.5)*(verge+.65*exposed);

      // Suppress the soil normal below the paving. A wet sett reflects as
      // one slab, without pinpricks of sky in every grain of dirt.
      relief*=1.-.82*cobbles;
      relief+=(bevel*.77+(die-.5)*.12+(earth.rg-.16)*.36)*cobbles*(1.-wet);
      normal=normalize(normal+mat3(viewMatrix)*vec3(relief.x,0.,relief.y)*.86);
      vec3 flowNormal=normalize(vec3(.33*(eddy.x-ripple.x),1.,.51*(eddy.y-ripple.y)));
      normal=normalize(mix(normal,mat3(viewMatrix)*flowNormal,water));
      `,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `
      #include <roughnessmap_fragment>
      roughnessFactor=mix(clamp(roughnessFactor-.24*damp-.35*wet,.22,1.),.21+.19*shoal,water);`,
      )
      .replace(
        '#include <opaque_fragment>',
        `

 outgoingLight*=canopy(worldXZ);
 outgoingLight+=skyGleam(g,die.x+.46*seams)*(wet*.48+.011*damp*cobbles);
 // Warm, broken highlights below the windows on the south face of the inn.
 vec2 nearInn=vec2(max(abs(g.x+5.25)-3.36,0.),max(g.y-.22,0.));
 float windowBand=pow(.5+.5*cos(g.x*6.86+grit*.65),7.);
 float amber=exp(-dot(nearInn,nearInn)*.67)*step(-.05,g.y);
 outgoingLight+=vec3(.68,.27,.059)*amber*(.12+windowBand)*cobbles*damp*(wet+.13)*(.65+.37*seams);
 if(apron>.001 && water<.5){
    float chipped=clamp(3.*(fine-.15)+grit+.64*(die.x-.52),-.69,.69);
    float film=clamp(.24+wet+.33*runnel-.15*seams,0.,1.);
    vec3 gleam=lantern(g-vec2(-4.52,.38),.82,film,chipped)
             +lantern(g-vec2(-2.87,.42),.72,film,chipped)
             +lantern(g-vec2(-2.04,1.03),.66,film,chipped)
             +lantern(g-vec2(-.42,1.04),.66,film,chipped);
    outgoingLight+=apron*gleam*(1.-.58*seams)*(.45+.72*cobbles);
    outgoingLight+=apron*wet*(1.-seams)*skylight*max(.0,.071+.22*chipped);
    outgoingLight+=vec3(.32,.23,.093)*sunMod*apron*max(.0,bevel.x*-1.2+bevel.y*.55)*(.28+film);
 }
 if(water>.01){
    vec3 skySpec=skylight*(.008+.035*crest);
    if(hasMirror>.5) {
      vec4 viewHit=reflectionVP*vec4(g.x,-.58,g.y,1.);
      vec2 uvHit=.5+.5*viewHit.xy/viewHit.w+(eddy-ripple)*.027+.0018*curl;
      vec3 mirrored=texture2D(riverMirror,clamp(uvHit,vec2(.001),vec2(.999))).rgb;
      skySpec=mix(skySpec,mirrored*vec3(.21,.41,.42),.34);
    }
    outgoingLight+=water*skylight*vec3(.69,.85,.82)*(froth+foamRim*(.15+.29*crest));
    outgoingLight+=skySpec*water*(.72-.33*shoal);
    outgoingLight+=water*skylight*lace*crest*crest*.54;
 }
 vec2 distGrid=abs(fract(worldXZ+.5)-.5)/max(fwidth(worldXZ),vec2(.0001));
 float line=1.-smoothstep(.0,.85,min(distGrid.x,distGrid.y));
 if(diffuseColor.a<.5)outgoingLight=vec3(.012,.018,.032)+.017*exp(-length(worldXZ)*.18);
 outgoingLight=mix(outgoingLight,vec3(.95,.83,.5),line*.18*gridOn);
 #include <opaque_fragment>`,
      );
};
sightline(material,true);
export const field = new T.Mesh(new T.PlaneGeometry(30, 30, 120, 120), material);
field.rotation.x = -Math.PI / 2;
field.receiveShadow = true;
const swatches = ['grass', 'road', 'water', 'paving'].map((_, i) => {
  const c = surface(unit * 6),
    s = tiles.width / 2;
  c.drawImage(
    tiles,
    (i % 2) * s + 3,
    Math.floor(i / 2) * s + 3,
    s - 6,
    s - 6,
    0,
    0,
    c.canvas.width,
    c.canvas.height,
  );
  return ctx.createPattern(c.canvas, 'repeat')!;
});
// Copy only the 30x30 mask when brushing paths. Leave the river and village texture intact.
export function studioPaths() {
  const baseline = coverage.slice();
  return (paths: { x: number; y: number }[]) => {
    coverage.set(baseline);
    for (const p of paths) {
      const cell = Math.floor(p.x / 64) + Math.floor(p.y / 64) * 30;
      if (cell >= 0 && cell < 900) coverage[cell * 4 + 1] = 255;
    }
    terrainMask.needsUpdate = true;
  };
}
// Occupancy is independent of the shore mesh and painted floor texture.
const cover = new Uint8Array(900);
export function updateCover(pieces: Piece[]) {
  cover.fill(0);
  for (const p of pieces)
    if (['oak', 'pine', 'willow', 'apple', 'rock', 'house', 'chapel'].includes(p.kind))
      cover[(p.z + 15) * 30 + p.x + 15] = 255;
  for (let i = 0; i < cover.length; i++)
    if (coverage[i * 4 + 2] !== cover[i]) {
      coverage[i * 4 + 2] = cover[i];
      terrainMask.needsUpdate = true;
    }
}
export function paint(pieces: Piece[], interior = false, surfaceHeight?: (x: number, z: number) => number) {
  mapUnit.value = interior ? 1 : metre;
  const ground = groundMap(pieces);
  coverage.fill(0);
  for (const p of pieces)
    if (terrainType(p.kind)) {
      const id = ((p.z + 15) * 30 + p.x + 15) * 4;
      if (p.kind === 'road') coverage[id + 1] = 255;
      if (p.kind === 'water' || p.kind === 'bridge') coverage[id] = 255;
      if (p.kind === 'wood') coverage[id + 3] = 190;
      if (p.kind === 'paving' || p.kind === 'road') coverage[id + 3] = 255;
    }
  updateCover(pieces);
  terrainMask.needsUpdate = true;

  const k = new Kit(),
    rail = new Kit();
  ctx.clearRect(0, 0, 1920, 1920);
  if (!interior) {
    ctx.fillStyle = swatches[0];
    ctx.fillRect(0, 0, 1920, 1920);
  }
  for (const kind of ['water', 'paving', 'wood', 'bridge'] as const) {
    for (const p of pieces) {
      if (p.kind !== kind) continue;
      const x = (p.x + 15) * unit,
        z = (p.z + 15) * unit;
      ctx.fillStyle = swatches[3];
      if (kind === 'water') {
        ctx.fillStyle = swatches[0];
        ctx.fillRect(x, z, 64, 64);
      } else if (kind === 'wood') {
        for (let j = 0; j < 5; j++) {
          ctx.fillStyle = k.pick(['#845335', '#996342', '#935c3b', '#a77148']);
          ctx.fillRect(x, z + j * 13, 64, j === 4 ? 12 : 13);
          ctx.fillStyle = '#452b20';
          ctx.fillRect(x, z + j * 13, 64, 1);
          ctx.fillRect(x, z + j * 13, 1, 13);
          for (let b = 0; b < 6; b++) {
            ctx.fillStyle = '#452b2028';
            ctx.fillRect(x + k.rand() * 32, z + j * 13 + k.rand() * 12, k.rand() * 32, 1);
          }
        }
      } else ctx.fillRect(x, z, 64, 64);
      if (kind === 'bridge' || kind === 'water') {
        for (const [dx, dz] of [
          [1, 0],
          [0, 1],
          [-1, 0],
          [0, -1],
        ]) {
          const neighbor = ground.get(cell(p) + dx + dz * 32);
          if (kind === 'bridge' && neighbor === 'water') {
            const bx = p.x + 0.5 + dx * 0.44,
              bz = p.z + 0.5 + dz * 0.44;
            const along = (t: number, y: number, width: number, h: number, depth: number, color: string) =>
              rail.add(
                bx + dz * t,
                y + deckHeight,
                bz + dx * t,
                dx ? depth : width,
                h,
                dx ? width : depth,
                color,
              );
            for (let j = 0; j < 4; j++)
              along(-0.375 + j * 0.25, 0.259, 0.245, 0.079, 0.199, k.pick(['#d0b790', '#b19373', '#c4a684']));
            along(0, -0.076, 0.995, 0.18, 0.38, '#92755a');
            for (const sign of [-1, 1]) {
              const near = ground.get(cell(p) + sign * (dz + dx * 32));
              if (near === 'bridge') continue;
              for (let n = 0; n < 8; n++)
                along(
                  sign * 0.335,
                  -0.376 + n * 0.143,
                  n % 2 ? 0.33 : 0.365,
                  0.136,
                  0.4,
                  k.pick(['#937b60', '#aa8b69', '#776450']),
                );
              along(sign * 0.335, 0.691, 0.405, 0.1, 0.47, '#d7bd99');
              along(sign * 0.335, 1.024, 0.04, 0.68, 0.04, '#553221');
              along(sign * 0.335, 1.019, 0.226, 0.401, 0.033, '#862a17');
              along(sign * 0.335, 1.044, 0.038, 0.223, 0.045, '#ffb74c');
              along(sign * 0.335, 1.082, 0.142, 0.035, 0.046, '#ffb74c');
              along(sign * 0.335, 1.254, 0.276, 0.038, 0.053, '#ba8542');
            }

            for (let row = 0; row < 3; row++)
              for (let j = -1; j <= 1; j++)
                rail.add(
                  p.x + 0.5 + dx * 0.44 + dz * j * 0.33,
                  deckHeight + 0.036 + row * 0.074,
                  p.z + 0.5 + dz * 0.44 + dx * j * 0.33,
                  dx ? 0.156 : 0.325,
                  0.071,
                  dx ? 0.325 : 0.156,
                  k.pick(['#ab9274', '#c7b59d', '#beac91']),
                );
          } else if (kind === 'water' && neighbor !== 'water' && neighbor !== 'bridge') {
            for (let j = 0; j < 5; j++) {
              const r = 0.044 + k.rand() ** 1.6 * 0.229,
                offset = 0.407 + k.rand() * 0.238;
              k.add(
                p.x + 0.5 + dx * offset + dz * (j - 2) * 0.2,
                -0.242 + k.rand() * 0.097,
                p.z + 0.5 + dz * offset + dx * (j - 2) * 0.2,
                r * (1.1 + k.rand() * 0.47),
                r,
                r,
                k.pick(['#67645e', '#9d8a70', '#777560', '#b8a881']),
                shoreStone,
                k.rand(),
                k.rand(),
              );
              if (j % 2 === 0)
                for (let t = 0; t < 6; t++) {
                  const angle = t * 2.39;
                  k.add(
                    p.x + 0.5 + dx * (offset + 0.12) + dz * ((j - 2) * 0.2 + 0.12 * Math.sin(angle)),
                    -0.064 + k.rand() * 0.06,
                    p.z + 0.5 + dz * (offset + 0.12) + dx * ((j - 2) * 0.2 + 0.12 * Math.cos(angle)),
                    0.024,
                    0.12 + k.rand() * 0.17,
                    0.026,
                    k.pick(['#8d9f36', '#8a912c', '#777122', '#cec665']),
                    undefined,
                    0.45 * Math.sin(angle),
                    0,
                    0.47 * Math.cos(angle),
                  );
                }
              ctx.fillStyle = k.pick(['#897857', '#878364', '#696956']);
              ctx.beginPath();
              ctx.arc(
                x + 32 + dx * 32 + dz * (j * 13 - 26),
                z + 32 + dz * 32 + dx * (j * 13 - 26),
                2 + k.rand() * 5,
                0,
                7,
              );
              ctx.fill();
              ctx.strokeStyle = '#48382488';
              ctx.stroke();
            }
          }
        }
      }
    }
  }
  if (surfaceHeight && !interior) {
    const grass = new Kit();
    for (let z = -15; z < 15; z++)
      for (let x = -15; x < 15; x++) {
        if (ground.has(cell({ x, z }))) continue;
        const count = 3 + Math.floor(4 * (1 + Math.sin(1.7 * x + Math.sin(z)) * Math.cos(z * 1.13)));
        for (let j = 0; j < count; j++) {
          const a = x + grass.rand(),
            b = z + grass.rand(),
            size = 0.53 + 0.55 * grass.rand();
          k.add(
            a,
            surfaceHeight(a, b) - 0.006,
            b,
            size,
            size,
            size,
            grass.pick(['#96a951', '#77894a', '#b3a858', '#899952']),
            tuft,
            0,
            grass.rand() * 6.28,
          );
        }
      }
  }
  if (interior) floorShading(ctx, pieces);
  map.needsUpdate = true;
  const group = dressed(k);
  const parapet = rail.build();
  for (const mesh of parapet.children) if (mesh instanceof T.InstancedMesh) mesh.material = fieldstone;
  parapet.name='ford-parapet';
  group.add(parapet);
  for (const o of group.children)
    if (o instanceof T.InstancedMesh) {
      if (o.geometry === shoreStone) o.material = bankRock;
      else if (o.geometry === tuft) {
        o.material = grassMat;
        o.userData.grass = true;
      }
    }
  return group;
}

// One shared ridge surface for concave and courtyard footprints.
function hipRoof(floor: Point[], ids: Set<number>) {
  const pos: number[] = [],
    uv: number[] = [];
  const kit = new Kit();

  // Sample a half-cell distance field from the eaves. Adjacent odd-width bays
  // now share their ridge vertices instead of producing one pyramid per tile.
  const nodes = new Set<number>(),
    depth = new Map<number, number>();
  const address = (x: number, z: number) => 2 * x + 128 * z;
  const queue: number[] = [];
  for (const { x, z } of floor)
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++) {
        const u = x + i / 2,
          v = z + j / 2,
          id = address(u, v);
        if (nodes.has(id)) continue;
        nodes.add(id);
        for (const a of [Math.ceil(u) - 1, Math.floor(u)])
          for (const b of [Math.ceil(v) - 1, Math.floor(v)])
            if (!ids.has(cell({ x: a, z: b })) && !depth.has(id)) {
              depth.set(id, 0);
              queue.push(id);
            }
      }
  for (const id of queue)
    for (const d of [-65, -64, -63, -1, 1, 63, 64, 65]) {
      if (nodes.has(id + d) && !depth.has(id + d)) {
        depth.set(id + d, depth.get(id)! + 1);
        queue.push(id + d);
      }
    }
  const corner = (x: number, z: number) => new T.Vector3(x, 2.38 + 0.64 * depth.get(address(x, z))!, z);
  function face(a: T.Vector3, b: T.Vector3, c: T.Vector3) {
    const normal = new T.Triangle(a, b, c).getNormal(new T.Vector3());
    for (const v of [a, b, c]) {
      pos.push(v.x, v.y, v.z);
      uv.push((Math.abs(normal.x) > Math.abs(normal.z) ? v.z : v.x) / 7.2, v.y / 3.9);
    }
  }
  for (const { x, z } of floor) {
    for (const u of [x, x + 0.5])
      for (const v of [z, z + 0.5]) {
        const a = corner(u, v),
          b = corner(u, v + 0.5),
          c = corner(u + 0.5, v + 0.5),
          d = corner(u + 0.5, v);
        if (a.y + c.y > b.y + d.y) {
          face(a, b, c);
          face(a, c, d);
        } else {
          face(a, b, d);
          face(b, c, d);
        }
      }
    for (const [a, b] of [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ])
      if (!ids.has(cell({ x: x + a, z: z + b })))
        kit.add(x + 0.5 + a * 0.5, 2.31, z + 0.5 + b * 0.5, a ? 0.22 : 1, 0.16, a ? 1 : 0.22, '#67412b');
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  const mesh = new T.Mesh(geo, faces[3]);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  mesh.userData.unique = true;
  const g = kit.build();
  g.add(mesh);
  return g;
}
export function rooms(map: Piece[]) {
  const floors = new Set(map.filter((p) => p.kind === 'wood').map(cell));
  const walls = new Set(map.filter((p) => edge(p.kind)).map(key));
  const result: { tiles: Set<number>; border: Set<string>; roof: T.Group }[] = [];
  for (const start of map) {
    if (!floors.delete(cell(start))) continue;
    const q: Point[] = [start];
    for (const p of q)
      for (const d of [
        { x: 1, z: 0 },
        { x: -1, z: 0 },
        { x: 0, z: 1 },
        { x: 0, z: -1 },
      ]) {
        const n = { x: p.x + d.x, z: p.z + d.z };
        if (floors.delete(cell(n))) q.push(n);
      }
    const xs = q.map((p) => p.x),
      zs = q.map((p) => p.z),
      x = Math.min(...xs),
      z = Math.min(...zs),
      w = Math.max(...xs) + 1 - x,
      h = Math.max(...zs) + 1 - z;
    const ids = new Set(q.map(cell)),
      border = new Set<string>();
    for (const p of q) {
      if (!ids.has(cell(p) - 1)) border.add(p.x + ':' + p.z + ':v');
      if (!ids.has(cell(p) + 1)) border.add(p.x + 1 + ':' + p.z + ':v');
      if (!ids.has(cell(p) - 32)) border.add(p.x + ':' + p.z + ':h');
      if (!ids.has(cell(p) + 32)) border.add(p.x + ':' + (p.z + 1) + ':h');
    }
    if ([...border].some((k) => !walls.has(k))) continue;
    const style = map.find((p) => p.kind === 'wood' && p.roof && ids.has(cell(p)))?.roof;
    result.push({
      tiles: new Set(q.map(cell)),
      border,
      roof:
        style === 2
          ? terrace(q, ids, masonry)
          : style === 1 || w * h !== q.length
            ? hipRoof(q, ids)
            : pitched(x + w / 2, z + h / 2, w + 0.5, h + 0.5),
    });
  }
  return result;
}

// Inspection view only. Render the same authored footprints at separated heights.
export function section(layers: Piece[][], angle: number) {
  const group = new T.Group();
  const marks: Point[] = [];
  for (const [i, layer] of layers.entries()) {
    const deck = new T.Group(),
      kit = new Kit();
    const floor = new Set(
      layer.filter((p) => p.kind === 'wood' || (i !== 1 && p.kind === 'paving')).map(cell),
    );
    for (const p of layer) {
      if (terrainType(p.kind)) {
        if (!floor.has(cell(p))) continue;
        marks.push(p);
        kit.add(p.x + 0.5, -0.13, p.z + 0.5, 1, 0.23, 1, '#563823');
        for (let j = 0; j < 5; j++)
          kit.add(
            p.x + 0.5,
            -0.015,
            p.z + 0.1 + j * 0.2,
            0.996,
            0.035,
            0.194,
            kit.pick(i === 0 ? ['#8f8074', '#76645b'] : ['#a27350', '#815036', '#955c36']),
          );
        continue;
      }
      if (!floor.has(cell(p)) && !(edge(p.kind) && floor.has(cell(p) - (p.side ? 1 : 32)))) continue;
      const front =
        edge(p.kind) && (floor.has(cell(p)) ? -1 : 1) * (p.side ? Math.sin(angle) : Math.cos(angle)) > 0;
      const item = model(p, false, front && p.kind === 'wall');
      if (front && p.kind !== 'wall') item.scale.y = 0.35;
      deck.add(item);
      if (p.kind === 'stairs')
        for (let j = 0; j < 16; j++) kit.add(p.x + 0.5, j * 0.4, p.z + 0.5, 0.045, 0.23, 0.045, '#ffb33a');
    }
    deck.add(kit.build());
    deck.position.y = 0.35 + i * 6.4;
    group.add(deck);
  }
  const center = new T.Vector3(0, 6.6, 0);
  if (marks.length) {
    const xs = marks.map((p) => p.x),
      zs = marks.map((p) => p.z);
    center.x = (Math.min(...xs) + Math.max(...xs) + 1) / 2;
    center.z = (Math.min(...zs) + Math.max(...zs) + 1) / 2;
  }
  return { group, center };
}
