import {randomUUID} from 'node:crypto';
import {blankAdventure,createAdventureNode} from '@nri/contracts/adventures';

// Seed only synthetic participants and starting positions. Player decisions use the normal tabletop.
export async function makeItemAdventure(pages,ru=false){
  const [gm,...players]=pages;
  async function send(page,path,data,method='POST'){
    const response=await page.request.fetch(path,{method,data,headers:{'idempotency-key':randomUUID()}});
    if(!response.ok())throw Error(method+' '+path+' '+response.status()+' '+(await response.json()).error);
    return response.json();
  }
  const names=ru?['Хранитель переправы','Мира','Ян']:['Crossing keeper','Mira','Finn'];
  const users=[];
  for(const [index,page] of pages.entries()){
    const {user}=await send(page,'/api/auth/register',{displayName:names[index],email:randomUUID()+'@example.test',password:randomUUID()});users.push(user.id);
  }
  const language=ru?'ru':'en';
  const {ids}=await send(gm,'/api/item-studio/examples/ember',{language});
  const catalog=await (await gm.request.get('/api/item-studio/examples?language='+language)).json();
  const pin=catalog.editions.find(s=>s.key==='ember').pin;
  const title=ru?'Переправа при гаснущем свете':'The Last Light Crossing';
  const {material}=await send(gm,'/api/master-studio/materials',{id:randomUUID(),document:{kind:'ENCOUNTER',
    title:ru?'Таможенный причал':'The customs quay',publicText:ru?'Последний паром ждёт сигнала.':'The last ferry is waiting for a signal.',
    gmNotes:ru?'Мира знает код. Яну нужен ключ с печатью.':'Mira knows the code. Finn needs the stamped key.',
    loot:{name:ru?'Ларь смотрителя':'Keeper’s strongbox',stock:[{definitionId:ids[1],revision:1,quantity:3},{definitionId:ids[2],revision:1,quantity:1}]}}});
  const doc=blankAdventure(title);doc.rulesPin=pin;doc.author='EVERDOOR';doc.cover='tide';
  doc.description=ru?'Откройте ларь, зажгите сигнал и обменяйте находки у причала.':'Open the strongbox, light the beacon and trade the recovered supplies on the quay.';
  const quay=createAdventureNode(ru?'У переправы':'At the crossing',0);quay.publicText=quay.title;quay.materials=[{id:material.id,revision:material.revision}];
  const ending=createAdventureNode(ru?'Последний паром':'The last ferry',1,'ENDING');ending.publicText=ru?'Паром забирает обоих путников.':'The ferry takes both travellers home.';
  doc.nodes=[quay,ending];doc.startNodeId=quay.id;doc.edges=[{id:randomUUID(),from:quay.id,to:ending.id,title:ru?'Подать сигнал':'Signal the ferry',condition:ru?'Передан ключ':'The key has changed hands',description:'',gmNotes:''}];
  const {project}=await send(gm,'/api/adventures',{id:randomUUID(),document:doc});
  await send(gm,'/api/adventures/'+project.id+'/publish',{expectedRevision:1});
  const {campaignId}=await send(gm,'/api/adventures/'+project.id+'/releases/1/deploy',{requestId:randomUUID()});
  const cp='/api/campaigns/'+campaignId;
  const scene=(await (await gm.request.get(cp+'/scenes')).json()).find(s=>s.isActive);
  const placement=(await (await gm.request.get(cp+'/item-exchange?sceneId='+scene.id)).json()).sites.find(s=>s.kind==='CHEST');
  const chest=(await (await gm.request.get('/api/scenes/'+scene.id+'/objects')).json()).find(o=>o.id===placement.objectId);
  const x=Math.floor(scene.width/scene.gridSize/2),y=Math.floor(scene.height/scene.gridSize/2);
  const characters=[],tokens=[];
  for(const [i,page] of players.entries()){
    const {invitation}=await send(gm,'/api/invitations',{campaignId});
    await send(page,'/api/invitations/'+invitation+'/accept',{});
    const {template}=await send(page,'/api/character-templates',{name:names[i+1],pin,formId:'guild-member',values:{}});
    const {admission}=await send(page,cp+'/character-admissions',{templateId:template.id,expectedTemplateRevision:1});
    const approved=await send(gm,cp+'/character-admissions/'+admission.id+'/decision',{decision:'APPROVE',expectedRevision:1});
    const id=approved.admission.characterId;characters.push(id);
    const {token}=await send(gm,'/api/tokens',{sceneId:scene.id,name:names[i+1],x:x+(i?2:-2),y});
    const assigned=await send(gm,'/api/tokens/'+token.id+'/owner',{ownerUserId:users[i+1]});
    await send(gm,cp+'/tokens/'+token.id+'/character',{expectedTokenVersion:assigned.token.version,characterId:id},'PATCH');tokens.push(token.id);
  }
  return {campaignId,scene,chest,characters,tokens,users,title,names,ids,projectId:project.id,materialId:material.id};
}
