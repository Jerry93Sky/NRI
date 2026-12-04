import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { blankAdventure,createAdventureNode,adventureDocumentSchema,type AdventurePin } from '@nri/contracts/adventures';
import { materialDocumentSchema,type MaterialDocument } from '@nri/contracts/master-studio';
import { mapDocumentSchema,newMap,mapLimits,type MapProp } from '@nri/contracts/map-studio';
import { mapPropArt } from '@nri/contracts/map-art';
import type { Transaction } from '../../security/commandAccess.js';
import { mapProjects,mapRevisions } from '../../db/schema.js';
import { createMasterMaterial } from '../master-studio/service.js';
import { adventureFault } from './publication.js';

const landmarks:MapProp[][]=[
  ['marketAwning','handcart','crankWell','grainSacks','ironAnvil','roof'],
  ['rockCairn','mossStump','berryBush','log','pine','fernClump'],
  ['handcart','supplyCrate','grainSacks','packBasket','rainBarrel','brokenPillar'],
  ['runeStone','flyAgaric','mossLog','berryBush','deadSnag','fernClump'],
  ['leatherPavilion','ochreTent','rolledBedroll','firewoodStack','cookpot','campBench'],
  ['stoneSarcophagus','brazier','ironGrate','offeringAltar','brokenPillar','bronzeChest'],
];
function caravanMap(title:string,index:number){
  const doc=newMap(title,960,720);doc.seed=1207+index*11;
  doc.fog=index===5;
  doc.ground=index===5?'stone':index===0?'dryGrass':index===4?'earth':'grass';
  doc.projection=index===0||index===4?'DIMETRIC':'TOP_DOWN';
  doc.elements.push({id:randomUUID(),kind:'PATH',layer:'ROADS',material:index===5?'tile':'gravel',width:68,smooth:true,
    points:[{x:0,y:540},{x:220,y:420},{x:420,y:380},{x:640,y:220},{x:960,y:180}]});
  if(index===3)doc.elements.push({id:randomUUID(),kind:'AREA',layer:'WATER',material:'shallows',
    points:[{x:370,y:185},{x:520,y:130},{x:618,y:210},{x:550,y:296},{x:416,y:262}]});
  function add(asset:MapProp,x:number,y:number,scale:number=1){
    const art=mapPropArt[asset];doc.elements.push({id:randomUUID(),kind:'PROP',layer:art.category==='nature'?'NATURE':'DECORATIONS',
      at:{x,y},asset,width:art.width*scale,depth:art.depth*scale,elevation:art.rise*scale,rotation:0,order:0});
  }
  for(let i=0;i<32;i++){
    const x=42+(i*137+index*59)%865,y=36+(i*241+index*37)%645;
    if(Math.abs(y-(540-x*.42))<100) continue;
    const asset:MapProp=index===5?(i%4?'brokenPillar':'brazier'):index===0?(i%3?'fence':'shrub'):i%3===0?'pine':i%3===1?'oak':'fernClump';
    add(asset,x,y,.75+(i%5)*.11);
  }
  const positions=[[225,296],[590,400],[720,315],[345,480],[695,115],[125,530]];
  landmarks[index]!.forEach((asset,i)=>add(asset,positions[i]![0]!,positions[i]![1]!));
  if(index===5){
    for(const [x,y,ex,ey] of [[115,110,790,110],[790,110,790,540],[790,540,470,540],[390,540,115,540],[115,540,115,110]]){
      doc.elements.push({id:randomUUID(),kind:'BARRIER',layer:'WALLS',elevation:54,thickness:8,
        obstacle:{start:{x:x!,y:y!},end:{x:ex!,y:ey!},kind:'WALL',visibility:'STANDARD',blocksVision:true,blocksMovement:true,doorState:null}});
    }
    doc.elements.push({id:randomUUID(),kind:'BARRIER',layer:'OPENINGS',elevation:54,thickness:8,obstacle:{
      start:{x:390,y:540},end:{x:470,y:540},kind:'DOOR',visibility:'STANDARD',blocksVision:true,blocksMovement:true,doorState:'CLOSED'}});
  }
  return mapDocumentSchema.parse(doc);
}
export async function createCaravanDemo(tx:Transaction,owner:string,language:'ru'|'en'){
  const t=(ru:string,en:string)=>language==='ru'?ru:en;
  const title=t('Исчезновение торгового каравана','The Vanishing Caravan');
  const illustrations = await Promise.all(['ada','ruta','il','alder-ford','copper-cup','salt-vault'].map(async name => {
    const bytes = await readFile(new URL('../../../assets/caravan/' + name + '.webp', import.meta.url));
    return 'data:image/webp;base64,' + bytes.toString('base64');
  }));
  const sites=[
    [t('Ольховый брод','Alder Ford'),t('На столбе у колодца три дня висит нераспечатанная ведомость.','A sealed ledger has hung by the village well for three days.')],
    [t('Тракт семи межей','Seven-Marker Road'),t('Старые межевые камни измазаны синей глиной.','Blue clay stains the old boundary stones.')],
    [t('Разбитая стоянка','The Empty Halt'),t('Колесо телеги ещё смазано. Под пологом нет следов борьбы.','The axle is freshly greased. There are no signs of a struggle under the wagon.')],
    [t('Звонкая поляна','The Ringing Clearing'),t('Под корнями ключ стучит в полую медную чашу.','Spring water rings against a hollow copper cup beneath the roots.')],
    [t('Лагерь у ельника','The Spruce Camp'),t('На перекладинах сушатся плащи, на земле рассыпано зерно.','Cloaks dry on a ridgepole beside a trail of scattered grain.')],
    [t('Соляной подвал','The Salt Vault'),t('За решёткой в старом подвале кто-то тихо напевает.','Somebody hums behind the grate in the old salt vault.')],
  ] as const;
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('map-library:' || ${owner},0))`);
  const count=await tx.execute(sql`select count(*)::int as n from map_projects where owner_id=${owner}`);
  if(Number(count.rows[0]?.n)+sites.length>mapLimits.projects)adventureFault(409,'PROJECT_LIMIT');
  const maps=[];
  for(const [index,[name]] of sites.entries()){
    const doc=caravanMap(name,index),id=randomUUID();await tx.insert(mapProjects).values({id,ownerId:owner,title:name});
    await tx.insert(mapRevisions).values({projectId:id,revision:1,document:doc});maps.push({id,revision:1,projection:doc.projection});
  }
  const write=async(kind:MaterialDocument['kind'],name:string,publicText:string,extra:Partial<MaterialDocument>={}):Promise<AdventurePin>=>{
    const row=await createMasterMaterial(tx,owner,materialDocumentSchema.parse({kind,title:name,publicText,folder:title,...extra}));
    return {id:row.id,revision:row.revision};
  };
  const names=[t('Ада, староста','Ada, the reeve'),t('Мар, возчик','Mar, a carter'),t('Рута, следопыт','Ruta, a tracker'),t('Тов, гончар','Tov, a potter'),
    t('Иль, караванщица','Il, caravan captain'),t('Вель, дозорная','Vel, a lookout'),t('Сома, солевар','Soma, salt worker'),t('Нер, певчий','Ner, a singer')];
  const motives=[t('Ищет пропавшую сестру.','Find her missing sister.'),t('Хочет вернуть лошадей живыми.','Bring the horses home alive.'),
    t('Ищет следы большой воды.','Follow the flood marks.'),t('Опознаёт глину из подвала.','Recognise clay from the vault.'),
    t('Увела обоз от паводка.','Led the wagons away from a flood.'),t('Не пускает незнакомцев к больным.','Keep strangers away from the sick.'),
    t('Знает тайный водосток.','Knows a hidden drain.'),t('Слышал, как закрылась решётка.','Heard the grate fall.')];
  const npcs=[];for(const [i,name] of names.entries())npcs.push(await write('NPC',name,name,{motivation:motives[i]!,gmNotes:motives[i]!,image:i===0?illustrations[0]!:i===2?illustrations[1]!:i===4?illustrations[2]!:null}));
  const groups=[await write('NPC_GROUP',t('Дорожный дозор','Road wardens'),t('Двое проверяют путников.','Two wardens question travellers.'),{links:[npcs[2]!,npcs[5]!]}),
    await write('NPC_GROUP',t('Люди каравана','Caravan hands'),t('Охраняют последнее сухое зерно.','They guard the last dry grain.'),{links:[npcs[1]!,npcs[4]!]})];
  const quests=[];for(const [name,goal] of [[t('Найти караван','Find the caravan'),t('Установить, где свернули повозки.','Find where the wagons turned.')],
    [t('Достать письмо','Recover the letter'),t('Вернуть письмо сестре Ады.','Return the letter to Ada’s sister.')],[t('Открыть шлюз','Open the sluice'),t('Отвести воду до следующего ливня.','Divert the water before the next storm.')]]){
    quests.push(await write('QUEST',name!,goal!,{goals:[goal!]}));
  }
  const letter=await write('DOCUMENT',t('Письмо с синей нитью','Letter with a blue thread'),t('Ада, если река встанет у седьмого камня, ищи нас у старого соляного двора. Иль.','Ada, if the water reaches the seventh stone, look for us at the old salt yard. Il.'));
  const clue=await write('CLUE',t('Оттиск медной чаши','Copper cup impression'),t('На глине виден знак водостока и стрелка на восток.','The clay bears a drain mark and an arrow pointing east.'),{image:illustrations[4]!,gmNotes:t('Открывает путь мимо сторожей.','Opens a way around the wardens.')});
  const encounters=[];for(const [n,site] of [2,5].entries()){
    const persons=n===0?[npcs[2]!,npcs[5]!]:[npcs[1]!,npcs[4]!];
    encounters.push(await write('ENCOUNTER',t(n===0?'Дозор на развилке':'Подъём решётки',n===0?'Wardens at the fork':'Lift the grate'),sites[site]![1],{
      links:[groups[n]!,...persons],mapPins:[maps[site]!],conditions:[sites[site]![1]],outcomes:[t('Договориться','Negotiate'),t('Найти обход','Find a detour')],
      placements:[...persons.map((npc,i)=>({id:randomUUID(),kind:'NPC' as const,npc,label:names[n===0?(i?5:2):(i?4:1)]!,x:360+i*120,y:310,hidden:i===1})),
        {id:randomUUID(),kind:'SPAWN',npc:null,label:t('Прибытие','Arrival'),x:290,y:512,hidden:false}],
    }));
  }
  const doc=blankAdventure(title);doc.duration=t('60–120 минут','60–120 minutes');doc.players='2–5';doc.author='EVERDOOR';doc.cover='caravan';
  doc.tags=[t('поиски','mystery'),t('путешествие','travel')];doc.description=t('Обоз пропал в ночь перед паводком. На дороге остались целые тюки, медная чаша и письмо, которого никто не ждал.','A caravan vanished the night before a flood. Intact bundles, a copper cup and an unexpected letter remain.');
  const companions=[[npcs[0]!,quests[0]!],[npcs[2]!,npcs[3]!],[npcs[1]!,encounters[0]!,clue],[npcs[6]!,quests[1]!,letter],[npcs[5]!,npcs[7]!,groups[1]!],[npcs[4]!,encounters[1]!,quests[2]!]];
  for(const [i,[name,description]] of sites.entries()){
    const pins=companions[i]!,location=await write('LOCATION',name,description,{mapPins:[maps[i]!],links:pins,image:i===0?illustrations[3]!:i===3?illustrations[4]!:i===5?illustrations[5]!:null});
    const node=createAdventureNode(name,i,'LOCATION');node.x=40+(i<3?i:i-3)*245;node.y=i<3?60:245;
    node.publicText=[name,description].join('\n');node.gmNotes=motives[[0,2,1,6,5,4][i]!]!;
    node.chapter=i<3?t('По следам обоза','Following the wagons'):t('До паводка','Before the flood');node.materials=[location,...pins];doc.nodes.push(node);
  }
  for(const [i,name] of [t('Возвращение обоза','The wagons return'),t('Последний паром','The last ferry')].entries()){
    const node=createAdventureNode(name,6+i,'ENDING');node.x=785;node.y=70+i*195;
    node.publicText=i?t('Люди спасены, но обоз останется у брода до весны.','Everyone is safe, but the wagons must stay at the ford until spring.'):t('Люди и зерно вернулись в деревню до грозы.','The villagers and grain return before the storm.');doc.nodes.push(node);
  }
  const routes:[number,number,string][]=[[0,1,t('Выйти на тракт','Take the road')],[1,2,t('Следы колёс','Follow wheel tracks')],[1,3,t('Ключ под корнями','Follow the spring')],[2,4,t('Через дозор','Through the wardens')],[3,5,t('По водостоку','Along the drain')],[3,1,t('Вернуться к межам','Return to the markers')],[4,5,t('К запертой решётке','Reach the grate')],[5,6,t('Открыть шлюз','Open the sluice')],[5,7,t('Выбрать паром','Take the ferry')]];
  doc.edges=routes.map(([from,to,label])=>({id:randomUUID(),from:doc.nodes[from]!.id,to:doc.nodes[to]!.id,title:label,description:'',gmNotes:'',condition:from===3&&to===5?t('Узнали знак на чаше','Recognised the cup mark'):''}));
  doc.startNodeId=doc.nodes[0]!.id;return adventureDocumentSchema.parse(doc);
}
