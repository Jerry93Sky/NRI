import template from '../../../prototypes/player-creator/index.html?raw';
import logo from '../../../prototypes/player-creator/portal.svg';
import '../../../prototypes/player-creator/studio.css';
import { api } from './services/api';
import { heroListSchema } from '@nri/contracts/spatial';

const page = new DOMParser().parseFromString(template, 'text/html');
page.querySelector('.brand img').src = logo;
document.body.replaceChildren(...page.body.children);
const find = q => document.querySelector(q);
const params = new URLSearchParams(location.search);
async function start(){
  const studio = await import('../../../prototypes/player-creator/studio.ts');
  if(!params.has('campaign')) return;
  const campaign=params.get('campaign'),scene=params.get('scene');
  if(![campaign,scene].every(id=>/^[a-f0-9-]{36}$/.test(id))) throw Error('NOT_FOUND');
  const path='/api/campaigns/'+campaign+'/scenes/'+scene+'/heroes';
  document.body.classList.add('hero-server');
  find('.headerTitle').innerHTML='<select id="roster" aria-label="Мои герои"></select>';
  const list=find('#roster'), status=find('#status');
  find('.system').innerHTML='<a href="/#campaigns/'+campaign+'/table">Вернуться за стол ↗</a>';
  const editor=studio.connectHero(save);
  let current,heroes;
  function select(){
    current=heroes.find(h=>h.id===list.value);
    editor.select(current);
  }
  function options(){
    list.replaceChildren(...heroes.map(h=>new Option(h.name,h.id)),new Option('＋ Новый герой',''));
  }
  async function save(){
    const draft=editor.draft();
    if(!current && (!draft.name || draft.notes.length>512)){
      status.textContent=!draft.name?'Введите имя героя':'Сократите историю на '+(draft.notes.length-512)+' симв.';
      find(!draft.name?'#heroName':'#bio').focus();
      return;
    }
    const input=current?{action:'save',characterId:current.id,revision:current.revision,look:draft.look}
      :{action:'create',...draft};
    editor.pending(true);
    status.textContent='Сохраняем на сервере…';
    try{
      const result=await api(path,{method:'POST',recoverable:true,body:JSON.stringify(input)});
      const created=!current;
      if(created){
        current={id:result.id,name:draft.name,manual:true};
        heroes.push(current);
      }
      current.revision=result.revision;
      current.look=draft.look;
      options();
      list.value=result.id;
      select();
      status.textContent=created?'Герой создан. Фигура на карте.':'Облик сохранён на сервере';
      find('dialog h2').textContent=current.name;
      find('dialog p').textContent=created?'Свободный лист и фигура созданы. Вы можете вернуться к партии.':'Облик обновлён. Игроки увидят изменения на карте.';
      find('#close').textContent='К редактору';
      find('dialog').showModal();
    }catch(error){
      status.textContent=({
        REVISION_CONFLICT:'Облик уже изменён. Обновите страницу для загрузки новой версии.',
        INVALID_TRANSITION:'Проверьте имя и свободное место на карте. До 8 свободных героев.',
        NOT_FOUND:'Карта или права изменились. Откройте редактор заново со стола.',
        UNAUTHENTICATED:'Войдите в игру и откройте редактор со стола.',
        INVALID_REQUEST:'Проверьте имя и описание героя.',
      })[error.message] || 'Не удалось сохранить. Повторите попытку.';
      if(error.message==='REVISION_CONFLICT'){
        const reload=document.createElement('button');
        reload.textContent='Загрузить с сервера';
        reload.onclick=()=>location.reload();
        status.append(reload);
      }
    }finally{editor.pending(false)}
  }
  editor.pending(true);
  heroes=heroListSchema.parse(await api(path)).heroes;
  options();
  list.onchange=select;
  select();
  editor.pending(false);
  const back=find('.system a').cloneNode(true);
  find('dialog').append(back);
}
start().catch(()=>{
  find('#next').disabled=true;
  find('#status').textContent='Не удалось открыть редактор. Проверьте вход, активную карту и WebGL.';
});
