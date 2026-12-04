import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { chromium,expect } from '@playwright/test';
import { blankAdventure,createAdventureNode } from '@nri/contracts/adventures';

const origin=new URL(process.env.MATURITY_REVIEW_ORIGIN??'http://127.0.0.1:4253');
if(origin.hostname!=='127.0.0.1'||process.env.MATURITY_ISOLATED!=='1')throw Error('Use an isolated local review installation.');
const browser=await chromium.launch({headless:false,args:['--start-maximized']});
try {
  const session=await browser.newContext({baseURL:origin.origin,locale:'ru-RU',reducedMotion:'reduce',viewport:null});
  const post=async(path,data)=>{
    const response=await session.request.post(path,{data});
    if(!response.ok())throw Error(path+' returned '+response.status());
    return response.json();
  };
  await post('/api/auth/register',{displayName:'Хранительница переправы',email:randomUUID()+'@example.test',password:randomUUID()});
  const {project}=await post('/api/adventures/caravan',{id:randomUUID(),language:'ru'});
  await post('/api/adventures/'+project.id+'/publish',{expectedRevision:project.revision});
  const {campaignId}=await post('/api/adventures/'+project.id+'/releases/'+project.revision+'/deploy',{requestId:randomUUID()});
  const list=await session.request.get('/api/master-studio/materials');
  if(!list.ok())throw Error('Library unavailable');
  const payload=await list.json();
  const materials=payload.items??payload.materials;
  const npc=materials.find(m=>m.title==='Ада, староста'),encounter=materials.find(m=>m.kind==='ENCOUNTER');
  if(!npc||!encounter)throw Error('Expected caravan materials');
  const title='Письма приливной станции';
  const createMaterial=async(kind,name,publicText,extra={})=>{
    const {material}=await post('/api/master-studio/materials',{id:randomUUID(),document:{kind,title:name,publicText,folder:title,...extra}});
    return {id:material.id,revision:material.revision};
  };
  const log=await createMaterial('DOCUMENT','Журнал смотрительницы','## Третья смена\nУровень воды растёт. Сигнал с северного причала не повторился.\n\n- Проверить приливный колокол\n- Ответить с башни');
  const task=await createMaterial('QUEST','Последний сигнал','Успейте предупредить баржу, пока светит фонарь.',{goals:['Восстановить цепь колокола','Ответить на сигнал баржи']});
  const witness=await createMaterial('NPC','Мира, сигнальщица','Знает коды фонаря и расписание приливов.',{motivation:'Вернуть последнюю команду в гавань.'});
  const doc=blankAdventure(title);
  doc.author='EVERDOOR';doc.cover='tide';doc.description='В старой приливной башне зажёгся фонарь. Три коротких сигнала повторяют сообщение исчезнувшей баржи.';
  doc.tags=['побережье','тайна'];doc.duration='30–45 минут';doc.players='2–4';
  doc.nodes=['Письмо с причала','Сигнальная башня','Ответный огонь'].map((name,i)=>({
    ...createAdventureNode(name,i,i===2?'ENDING':'SCENE'),chapter:'Ночная вахта',x:60+i*260,y:100,
    publicText:['На причале найден промокший журнал.','Вас встречает сигнальщица Мира.','За волнорезом вспыхивает ответный огонь.'][i],materials:[[log],[witness,task],[task]][i]}));
  doc.startNodeId=doc.nodes[0].id;
  doc.edges=doc.nodes.slice(1).map((n,i)=>({id:randomUUID(),from:doc.nodes[i].id,to:n.id,title:['Подняться к фонарю','Передать код'][i],description:'',gmNotes:'',condition:''}));
  const second=await post('/api/adventures',{id:randomUUID(),document:doc});
  await post('/api/adventures/'+second.project.id+'/publish',{expectedRevision:1});
  async function tab(hash){const p=await session.newPage();await p.goto('/'+hash);return p;}
  // A populated, independent project for reviewing search, parallel conditions and group movement.
  const coast=blankAdventure('Огни Северного берега');
  const chapters=['Отплытие','Туманные острова','Сломанный маяк','Возвращение'];
  const stations=[
    ['Запечатанное письмо','Ночная пристань','Смотритель лодок','Таможня','Солёный склад','Тихая заводь','Песчаная коса','Устье реки','Красный буй'],
    ['Брошенный паром','Лесной берег','Каменная арка','Старая мельница','Затопленная дорога','Остров чаек','Ржавый колокол','Дальний пролив','Белая скала'],
    ['Дом смотрителя','Сад под стеклом','Потайной причал','Колодец','Мастерская линз','Наружная лестница','Медная дверь','Фонарная палата','Сигнал в тумане'],
    ['Первый ответ','Спасательная лодка','Пропавший штурман','Обратное течение','Край отмели','Огни гавани','Встреча на молу','Последняя запись','Домой']
  ];
  coast.author='EVERDOOR';coast.cover='tide';coast.players='2–4';coast.duration='2–3 часа';
  coast.description='До рассвета нужно провести пропавшую баржу через туман. У Миры есть сигнальный код, у таможни — карта отмелей, у старого маяка — разбитая линза.';
  const leads=[
    ['Найдите судовой журнал и узнайте, кто погасил огни.', 'Таможенник выдаст пропуск в обмен на запись о последнем рейсе. Отлив откроет обход.'],
    ['Проследите путь баржи по меткам бакенщика.', 'Три насечки означают безопасную воду. Одну метку развернуло течением.'],
    ['Восстановите свет маяка и отправьте условный сигнал.', 'Мира узнаёт код. Без линзы сигнал можно передать колоколом, но ответ услышит и береговая стража.'],
    ['Верните команду в порт и решите судьбу судового журнала.', 'Если подать два коротких сигнала, штурман назовёт место спасения последнего матроса.']
  ];
  for(const [chapter,names] of stations.entries())for(const [index,name] of names.entries()){
    const n=createAdventureNode(name,coast.nodes.length,index===8&&chapter===3?'ENDING':index===4?'CHOICE':'SCENE');
    n.chapter=chapters[chapter];n.x=64+index*250;n.y=80+chapter*205;
    n.publicText=index===8&&chapter===3?'Баржа швартуется. Кому вы передадите журнал и чьё имя останется в хронике?':leads[chapter][0]+' Следующая остановка — '+name+'.';
    n.gmNotes=leads[chapter][1];
    if(index===0)n.materials=[witness];
    if(index===4)n.materials=[task];
    if(index===8)n.materials=[log];
    coast.nodes.push(n);
  }
  coast.startNodeId=coast.nodes[0].id;
  function passage(from,to,title,condition=''){coast.edges.push({id:randomUUID(),from:coast.nodes[from].id,to:coast.nodes[to].id,title,condition,description:'',gmNotes:''});}
  for(let i=1;i<coast.nodes.length;i++)passage(i-1,i,'К месту «'+coast.nodes[i].title+'»');
  passage(3,4,'Через проходную','Есть пропуск');passage(3,4,'По настилу','Начался отлив');passage(4,3,'Вернуться в таможню','Пока открыты ворота');
  const {project:chart}=await post('/api/adventures',{id:randomUUID(),document:coast});
  const chartTab=await tab('#adventures/'+chart.id);await expect(chartTab.locator('[data-workspace-title]')).toHaveText(coast.title);
  const master=await tab('#master-studio');await expect(master.getByRole('heading',{name:'Мастерская ведущего',exact:true}).first()).toBeVisible();
  const character=await tab('#master-studio/'+npc.id);await expect(character.locator('[data-workspace-title]')).toHaveText(npc.title);
  const adventure=await tab('#adventures/'+project.id);await expect(adventure.locator('[data-workspace-title]')).toContainText(project.document.title);
  const placements=await tab('#master-studio/'+encounter.id);await expect(placements.locator('[data-workspace-title]')).toHaveText(encounter.title);
  const game=await tab('#campaigns/'+campaignId+'/table');await expect(game.locator('.table-canvas canvas')).toBeVisible();
  await game.getByRole('button',{name:'Режиссёр приключения',exact:true}).click();
  await expect(game.getByTestId('adventure-director')).toBeVisible();
  await master.bringToFront();
  console.log('READY: six review tabs, a 36-node coastal adventure, two published adventures and an independent live campaign.');
  await once(browser,'disconnected');
}finally{await browser.close();}
