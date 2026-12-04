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
  const master=await tab('#master-studio');await expect(master.getByRole('heading',{name:'Мастерская ведущего',exact:true}).first()).toBeVisible();
  const character=await tab('#master-studio/'+npc.id);await expect(character.locator('[data-workspace-title]')).toHaveText(npc.title);
  const adventure=await tab('#adventures/'+project.id);await expect(adventure.locator('[data-workspace-title]')).toContainText(project.document.title);
  const placements=await tab('#master-studio/'+encounter.id);await expect(placements.locator('[data-workspace-title]')).toHaveText(encounter.title);
  const game=await tab('#campaigns/'+campaignId+'/table');await expect(game.locator('.table-canvas canvas')).toBeVisible();
  await game.getByRole('button',{name:'Режиссёр приключения',exact:true}).click();
  await expect(game.getByTestId('adventure-director')).toBeVisible();
  await master.bringToFront();
  console.log('READY: five workspaces, two editable published adventures, populated library and independent live campaign.');
  await once(browser,'disconnected');
}finally{await browser.close();}
