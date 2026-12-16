import { inInn, innFixtures, innTables, stairWell } from '#inn';
import { furnitureBounds } from '#furniture-bounds';
export { furnitureBounds };
export type Furniture = keyof typeof furnitureBounds;
import { z } from 'zod';
import { obstacleKindSchema, type ScenePoint } from '@nri/contracts/geometry';

// A deliberately narrow adapter. VTT token coordinates are in cells, walls in
// scene pixels. Three's horizontal plane is XZ. Floor scenes have independent IDs.
export const isFordScene = (scene: {
  title: string;
  projection?: string | undefined;
  backgroundAssetId: string | null;
  unitsPerCell: number;
  unitLabel: string;
  gridOffsetX: number;
  gridOffsetY: number;
}) =>
  /^Ольховый брод · 3D(?: · .+)?$/u.test(scene.title) &&
  !scene.backgroundAssetId &&
  (scene.projection ?? 'TOP_DOWN') === 'TOP_DOWN' &&
  scene.gridOffsetX === 0 &&
  scene.gridOffsetY === 0 &&
  scene.unitsPerCell === 5 &&
  scene.unitLabel === 'ft';
export const footInMetres = 0.3048;
export function spatialScale(gridSize: number, unitsPerCell: number) {
  if (!(gridSize > 0 && unitsPerCell > 0 && Number.isFinite(gridSize) && Number.isFinite(unitsPerCell)))
    throw new RangeError('INVALID_SPATIAL_SCALE');
  const cell = unitsPerCell * footInMetres,
    pixel = cell / gridSize;
  return {
    cell,
    pixel,
    token: ({ x, y }: ScenePoint) => ({ x: x * cell, y: 0, z: y * cell }),
    scene: ({ x, y }: ScenePoint) => ({ x: x * pixel, y: 0, z: y * pixel }),
    scenePoint: ({ x, z }: { x: number; z: number }) => ({ x: x / pixel, y: z / pixel }),
    distance: (a: ScenePoint, b: ScenePoint) => (Math.hypot(a.x - b.x, a.y - b.y) / gridSize) * unitsPerCell,
  };
}
const position = z.strictObject({ x: z.number().min(0).max(16384), y: z.number().min(0).max(16384) });
export const extensionModules={
  Gallery:'Галерея',HalfRidge:'Часть конька',HalfSlope:'Полускат',HerbBox:'Цветочный ящик',Jetty:'Вынос этажа',
  LeanEnd:'Боковой торец',LeanSlope:'Односкатная крыша',Oriel:'Эркер',OrielHood:'Козырёк эркера',OrielKnees:'Опоры эркера',
  OutsideStair:'Наружная лестница',RidgeT:'Стык конька',Shutters:'Ставни',ValleyL:'Левая ендова',ValleyR:'Правая ендова'
} as const;
export const moduleLabels={
  ...extensionModules,
  Floor:'Основание',Brace:'Глухая стена',Window:'Окно',StoneWindow:'Каменное окно',Entry:'Проём',DoorLeaf:'Створка',Post:'Угол',
  Deck:'Перекрытие',HalfDeck:'Половина настила',UpperBrace:'Стена мансарды',UpperWindow:'Верхнее окно',UpperEntry:'Верхний проём',
  UpperPost:'Верхний угол',Landing:'Площадка',Guard:'Перила',Stairs:'Лестница',Balcony:'Балкон',
  Slope:'Скат',Copings:'Конёк',Gable:'Фронтон',Verge:'Край кровли',Flue:'Дымовая труба',Dormer:'Слуховое окно',Lichen:'Мох',
  Porch:'Крыльцо',Steps:'Ступени',Arcade:'Аркада',Counter:'Прилавок',Cloth:'Ткань',Ivy:'Плющ',Vine:'Лоза',Flowers:'Цветы',Bench:'Скамья',Cask:'Бочка'
} as const;
export type ModuleName=keyof typeof moduleLabels;
const axis=z.number().min(-20).max(20);
const factor=z.number().min(.1).max(2);
export const housePartSchema=z.strictObject({
  module:z.enum(Object.keys(moduleLabels) as [ModuleName,...ModuleName[]]),
  xyz:z.tuple([axis,axis,z.number().min(0).max(10)]),
  yaw:z.number().min(-360).max(360),
  layer:z.enum(['Ground','Upper','Roof','Garden']),
  scale:z.tuple([factor,factor,factor]).optional(),
});
export type HousePart=z.infer<typeof housePartSchema>;
export const houseSchema=z.strictObject({
  title:z.string().trim().min(1).max(48),
  parts:z.array(housePartSchema).min(1).max(160),
  view:z.enum(['full','open','ground']),
});
export type House=z.infer<typeof houseSchema>;
export const buildingScale=.56;
export function housePoint(p:{x:number;y:number;scale:number;angle:number},x:number,y:number){
  const a=p.angle*Math.PI/180,k=buildingScale*p.scale;
  return {x:p.x/32+k*(x*Math.cos(a)+y*Math.sin(a)),y:p.y/32+k*(x*Math.sin(a)-y*Math.cos(a))};
}
const prop = z.strictObject({
  id: z.uuid(),
  group: z.uuid(),
  kind: z.enum([
    'tent',
    'fire',
    'crates',
    'lamp',
    'barrel',
    'rug',
    'oak',
    'house',
    'well',
    'table',
    'stall',
    'hearth',
    'boat',
    'flowers',
    'horse',
    'rock',
    'pine',
    'shrine',
    'bed',
    'bench',
    'willow',
    'fountain',
    'hay',
    'casks',
    'road',
    'chapel',
  ]),
  x: z.number().min(0).max(1920),
  y: z.number().min(0).max(1920),
  angle: z.number().min(-360).max(360),
  scale: z.number().min(0.35).max(2),
  coverWidth: z.number().min(0).max(8).optional(),
  material: z.int().min(0).max(3),
  house: houseSchema.optional(),
  asset: z.enum(Object.keys(furnitureBounds) as [Furniture,...Furniture[]]).optional(),
  lit: z.boolean().optional(),
  elevation: z.number().min(0).max(4).optional(),
}).refine(p=>!p.house||(p.kind==='house'&&!p.asset)).refine(p => p.asset ? p.kind === 'crates' && (p.lit === undefined || furnitureBounds[p.asset].light)
                       : p.lit === undefined && p.elevation === undefined);
const props = z
  .array(prop)
  .max(256)
  .refine(rows=>rows.reduce((n,p)=>n+(p.house?.parts.length??0),0)<=640)
  .refine((rows) => new Set(rows.map((r) => r.id)).size === rows.length);
export const atmosphereSchema = z.strictObject({
  time: z.enum(['dawn','day','sunset','night']),
  weather: z.enum(['clearing','clear','rain','snow','mist','wind','storm']),
  intensity: z.int().min(1).max(3),
});
export type Atmosphere = z.infer<typeof atmosphereSchema>;
export const studioSchema = z.strictObject({
  revision: z.int().nonnegative(),
  props,
  dusk: z.boolean(),
  atmosphere: atmosphereSchema.optional(),
  private: z
    .strictObject({
      shareNpcDefence:z.boolean().optional(),
      kits: z
        .array(z.strictObject({ name: z.string().trim().min(1).max(32), parts: props.min(1).max(40) }))
        .max(12),
      scores: z
        .record(z.uuid(), z.int().min(-9999).max(9999))
        .refine((v) => Object.keys(v).length <= 256)
        .optional(),
      enemies: z.array(z.uuid()).max(24),
      note: z.string().max(800),
      zone: z
        .strictObject({
          x: z.number().min(0).max(1920),
          y: z.number().min(0).max(1920),
          radius: z.number().min(32).max(512),
        })
        .nullable(),
    })
    .optional(),
});
export const studioStartSchema = z.strictObject({
  revision: z.int().nonnegative(),
  reveal: z.array(z.strictObject({ id: z.uuid(), expectedVersion: z.int().positive() })).max(24),
});
export type StudioStart = z.infer<typeof studioStartSchema>;
export type Studio = z.infer<typeof studioSchema>;
export type Prop = Studio['props'][number];
// Width is in unscaled five-foot cells. Village Studio uses 32 pixels per cell.
export function coverCorners(p:Pick<Prop,'x'|'y'|'scale'|'angle'|'coverWidth'>):ScenePoint[]{
  if(!p.coverWidth)return [];
  const angle=p.angle*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  const w=p.coverWidth*16*p.scale,h=Math.min(8*p.scale,w);
  return [[-w,-h],[w,-h],[w,h],[-w,h]].map(([x=0,y=0])=>({x:p.x+x*c-y*s,y:p.y+x*s+y*c}));
}
export const environmentKind=z.enum(['bridge','deck','chandelier','book','bottle','stone']);
export type EnvironmentKind=z.infer<typeof environmentKind>;
const point=z.strictObject({x:z.number().min(0).max(60),y:z.number().min(0).max(60)});
export const worldObjectSchema=point.extend({
  id:z.uuid(),kind:environmentKind,hp:z.int().min(0).max(6),burning:z.boolean(),across:z.boolean(),
});
export type WorldObject=z.infer<typeof worldObjectSchema>;
export * from '#inn';
const treasure=z.enum(['book','bottle']);
export const environmentSchema=z.strictObject({
  upstairs:z.array(z.uuid()).optional(),
  seated:z.record(z.uuid(),z.int().min(0).max(7)).optional(),
  loot:z.array(treasure).max(2).optional(),
  inn:z.strictObject({hearth:z.boolean(),chest:z.boolean(),candles:z.boolean()}).optional(),
  flight:z.strictObject({id:z.uuid(),kind:environmentKind,from:point,to:point}).optional(),
  version:z.int().nonnegative(),objects:z.array(worldObjectSchema).max(96),
  held:z.array(z.strictObject({id:z.uuid(),kind:environmentKind,tokenId:z.uuid(),version:z.int()})),
  log:z.array(z.string().max(250)).max(8),
});
export type Environment=z.infer<typeof environmentSchema>;
const stamp={version:z.int().nonnegative()};
const actor={...stamp,tokenId:z.uuid(),tokenVersion:z.int().positive()};
export const environmentCommand=z.discriminatedUnion('op',[
  z.strictObject({...actor,op:z.enum(['ascend','descend','stand'])}),
  z.strictObject({...actor,op:z.literal('sit'),seat:z.int().min(0).max(7)}),
  z.strictObject({...actor,op:z.literal('loot'),kind:treasure}),
  z.strictObject({...actor,op:z.literal('inn'),fixture:z.enum(['hearth','chest','candles'])}),
  z.strictObject({...stamp,op:z.literal('place'),kind:environmentKind,point,across:z.boolean()}),
  z.strictObject({...stamp,op:z.enum(['restore','remove']),id:z.uuid()}),
  z.strictObject({...stamp,op:z.literal('tick')}),
  z.strictObject({...actor,op:z.enum(['take','ignite','break','douse','shoot','cut']),id:z.uuid()}),
  z.strictObject({...actor,op:z.enum(['throw','drop']),id:z.uuid(),itemVersion:z.int().positive(),point}),
]);
export type EnvironmentCommand=z.infer<typeof environmentCommand>;
export const structure=(o:WorldObject)=>o.kind==='bridge'||o.kind==='deck';
export const portable=(k:EnvironmentKind)=>k==='book'||k==='bottle'||k==='stone';
export const durability=(k:EnvironmentKind)=>k==='bridge'?6:k==='deck'?4:1;
export function extent(o:WorldObject){
  const [a,b]=o.kind==='bridge'?[4,3]:o.kind==='deck'?[2,1]:[0,0];
  return o.across?{x:b,y:a}:{x:a,y:b};
}
export function reachObject(o:WorldObject,p:ScenePoint){
  const e=extent(o);
  return Math.hypot(Math.max(0,Math.abs(p.x-o.x)-e.x),Math.max(0,Math.abs(p.y-o.y)-e.y));
}
export const environmentNames:Record<EnvironmentKind,string>={bridge:'Деревянный мост',deck:'Настил',chandelier:'Люстра',book:'Книга',bottle:'Бутылка',stone:'Камень'};
export const combatCueSchema=z.strictObject({
  id:z.uuid(),sceneId:z.uuid(),source:z.uuid(),target:z.uuid(),
  kind:z.enum(['strike','shot','flare','ice','calm','guard','heal','impact']),
  tint:z.enum(['radiant','lightning','nature']).optional(),
  result:z.enum(['miss','hit','critical','cast']),
});
export type CombatCue=z.infer<typeof combatCueSchema>;
export const combatUnitSchema=z.strictObject({
  id:z.uuid(),hp:z.int().optional(),maximum:z.int().positive().optional(),temp:z.int().optional(),
  armour:z.int().optional(),dead:z.boolean().optional(),conditions:z.array(z.string()),
  feetPerCell:z.number().positive().optional(),visibleTargets:z.array(z.uuid()).optional(),
});
export type CombatUnit=z.infer<typeof combatUnitSchema>;
export type SpellTemplate={source:string;shape:'AREA_CONE'|'AREA_CIRCLE'|'AREA_SQUARE';feet:number;origin:boolean};
export type CombatPreview=CombatAim|SpellTemplate;
export type CombatAim={
  source:string;selected?:string|undefined;normal:number;limit:number;bonus:number;critical:number;
  advantage:boolean;disadvantage:boolean;unseen:string[];
};
const choice = (max:number) => z.int().min(0).max(max);
export const heroLookSchema = z.strictObject({
  gender:choice(1),race:choice(5),skin:choice(4),eyes:choice(4),face:choice(5),cut:choice(6),
  hair:choice(6),cloth:choice(6),outfit:choice(6),circlet:choice(1),
  // Older character_looks records have no sculpt or body offsets.
  stature:choice(10).optional(), build:choice(10).optional(),
  cheeks:choice(10).optional(),jaw:choice(10).optional(),chin:choice(10).optional(),
  nose:choice(10).optional(),lips:choice(10).optional(),brows:choice(10).optional(),
  trim:choice(4).optional(),style:choice(12).optional(),custom:choice(15).optional(),
});
export type HeroLook = z.infer<typeof heroLookSchema>;
export const heroCommandSchema = z.discriminatedUnion('action',[
  z.strictObject({action:z.literal('create'),name:z.string().trim().min(1).max(48).regex(/^[^\p{Cc}\p{Cs}]+$/u),
    notes:z.string().max(512).regex(/^[^\0\p{Cs}]*$/u),look:heroLookSchema}),
  z.strictObject({action:z.literal('save'),characterId:z.uuid(),revision:z.int().nonnegative(),look:heroLookSchema}),
]);
export const heroListSchema = z.object({
  viewer:z.uuid(),heroes:z.array(z.object({id:z.uuid(),name:z.string(),manual:z.boolean(),
    revision:z.int().nonnegative(),look:heroLookSchema.nullable()})),
});
export const spatialSceneSchema = z.strictObject({
  looks:z.record(z.uuid(),heroLookSchema).optional(),
  combat:z.array(combatUnitSchema).optional(),
  environment:environmentSchema.optional(),
  studio: studioSchema.optional(),
  sceneId: z.uuid(),
  revision: z.int().nonnegative(),
  segments: z
    .array(
      z.strictObject({
        id: z.uuid(),
        start: position,
        end: position,
        kind: obstacleKindSchema,
        open: z.boolean(),
      }),
    )
    .max(2048),
});
export type SpatialScene = z.infer<typeof spatialSceneSchema>;

// Dusk's original dining set and room use a larger visual scale than the village.
// A server cell spans half a render unit. Gameplay distances remain in scene units.
export function furnishingScale(p: Pick<Prop,'x'|'y'>, hasInn:boolean){
  return hasInn && inInn({x:p.x/32,y:p.y/32}) ? 1 : .56;
}
function footprint(x:number,y:number,w:number,h:number,angle=0){
  const c=Math.cos(angle*Math.PI/180), s=Math.sin(angle*Math.PI/180);
  const contains=(a:number,b:number)=>Math.abs((a-x)*c+(b-y)*s)<w && Math.abs((b-y)*c-(a-x)*s)<h;
  const corners=([[-w,-h],[w,-h],[w,h],[-w,h]] as const).map(([u,v])=>({
    x:32*(x+u*c-v*s),y:32*(y+u*s+v*c)
  }));
  return {contains,corners};
}
export function furnitureFootprints(props: Prop[], hasInn:boolean) {
  const fixtures=hasInn?[...Object.values(innFixtures),...innTables,stairWell].map(f=>
    footprint(f.x,f.y,f.halfX,f.halfY)):[];
  for(const p of props){
    if(p.house){
      for(const {module:m,xyz:[x,y],yaw,layer,scale} of p.house.parts){
        if(layer==='Roof'||layer==='Upper')continue;
        const rad=yaw*Math.PI/180;
        const add=(offset:number,w:number,h:number)=>{
          const k=p.scale*buildingScale;
          const dx=offset*(scale?.[0]??1);
          const center=housePoint(p,x+Math.cos(rad)*dx,y+Math.sin(rad)*dx);
          fixtures.push(footprint(center.x,center.y,k*w*(scale?.[0]??1),k*h*(scale?.[1]??1),p.angle-yaw));
        };
        if(m==='Entry'){add(-.82,.18,.14);add(.82,.18,.14)}
        else if(m==='DoorLeaf')add(.64,.64,.06);
        else if(m==='Brace'||m==='Window'||m==='StoneWindow')add(0,1,.14);
        else if(m==='Post')add(0,.12,.12);
      }
      continue;
    }
    if(!p.asset || ['Carpet','Runner','Hide'].includes(p.asset) || (p.elevation??0)>=1.9) continue;
    const size=furnitureBounds[p.asset], scale=p.scale*furnishingScale(p,hasInn);
    fixtures.push(footprint(p.x/32,p.y/32,size.width*scale/2,size.depth*scale/2,p.angle));
  }
  return fixtures;
}
