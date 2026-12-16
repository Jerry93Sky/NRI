import { useCallback, useEffect, useRef, useState } from 'react';
import { spellLimit, turnPrice, economySchema, type CombatEdit, type Economy } from '@nri/contracts/rule-http';
import type { Socket } from 'socket.io-client';
import { api } from '../../services/api';

type Operation=CombatEdit['operation'];
export function useTurnEconomy(socket:Socket, campaignId:string, tokenId:string, turn:number, refresh:string, manager:boolean) {
  const [data,setData]=useState<Economy|null>(null);
  const [pending,setPending]=useState(false);
  const [error,setError]=useState('');
  const [loadedTurn,setLoadedTurn]=useState(0);
  const [signal,setSignal]=useState(0);
  const generation=useRef(0);
  const path='/api/campaigns/'+campaignId+'/initiative/economy/'+tokenId;
  const reload=useCallback(()=>setSignal(v=>v+1),[]);
  useEffect(()=>{
    if(!turn)return;
    const changed=(e:{campaignId:string})=>{if(campaignId===e.campaignId)reload()};
    socket.on('combat:changed',changed);
    window.addEventListener('focus',reload);
    return ()=>{socket.off('combat:changed',changed);window.removeEventListener('focus',reload)};
  },[socket,campaignId,turn,reload]);
  useEffect(()=>{
    const seq=++generation.current;
    if(!turn){setLoadedTurn(0);setData(null);setError('');return}
    const controller=new AbortController();
    void api(path,{signal:controller.signal}).then(raw=>{
      if(!controller.signal.aborted&&seq===generation.current){
        setData(economySchema.nullable().parse(raw));
        setLoadedTurn(turn);
        setError('');
      }
    }).catch(()=>{if(!controller.signal.aborted&&seq===generation.current)setError('COMBAT_STALE')});
    return ()=>controller.abort();
  },[path,turn,refresh,signal]);
  async function edit(operation:Operation){
    if(!data||pending||data.turn!==turn)return;
    const seq=++generation.current;
    setPending(true);
    try{
      const payload:CombatEdit={entryId:data.entryId,turn,version:data.version,operation};
      const next=economySchema.parse(await api(path,{method:'POST',body:JSON.stringify(payload)}));
      if(generation.current===seq){setData(next);setError('')}
    }catch{setError('COMBAT_STALE');reload()}
    finally{setPending(false)}
  }
  return {state:turn&&data?.turn===turn?data:null,error,pending:pending||loadedTurn!==turn,edit,reload,manager};
}
export type TurnControls=ReturnType<typeof useTurnEconomy>;
export function combatError(code:string,ru:boolean){
  switch(code){
    case 'COMBAT_LONG_CAST':return ru?'Длительное сотворение ведёт мастер':'GM resolves longer casting times';
    case 'COMBAT_SPELL':return ru?'Эти заклинания нельзя совместить в одном ходу':'These spells cannot be combined this turn';
    case 'COMBAT_STALE':return ru?'Состояние боя изменилось. Обновите данные.':'Combat state changed. Refresh first.';
    case 'COMBAT_ACTION':return ru?'Основное действие потрачено':'Action spent';
    case 'COMBAT_BONUS':return ru?'Бонусное действие потрачено':'Bonus action spent';
    case 'COMBAT_REACTION':return ru?'Реакция потрачена':'Reaction spent';
    case 'COMBAT_REST':return ru?'Отдых доступен после боя':'Rest outside combat';
    case 'COMBAT_DISTANCE':return ru?'Не хватает перемещения. Сократите путь или используйте рывок.':'Not enough movement. Shorten the path or Dash.';
    case 'COMBAT_NOT_TURN':return ru?'Дождитесь своего хода':'Wait for your turn';
    default:return '';
  }
}
export function turnInfo(s:Economy|null,ru:boolean,id:string,spell?:string,melee=false){
  if(!s)return null;
  const t=(r:string,en:string)=>ru?r:en;
  const required=turnPrice(s,id,spell);
  const opportunity=(required==='action'||required==='extra')&&!s.active&&melee&&/^(weapon-attack-|unarmed-attack)/.test(id);
  const cost=opportunity?'reaction':required;
  let reason='';
  if(cost==='long')reason='COMBAT_LONG_CAST';
  else if(cost==='rest')reason='COMBAT_REST';
  else if(cost==='reaction'){if(!s.reaction)reason='COMBAT_REACTION'}
  else if(cost!=='free'&&!s.active)reason='COMBAT_NOT_TURN';
  else if((cost==='bonus'||cost==='flame')&&!s.bonus)reason='COMBAT_BONUS';
  else if((cost==='action'||cost==='magic'||cost==='flame')&&!s.action&&!(s.surge&&(cost==='action'||s.edition==='2014')))reason='COMBAT_ACTION';
  if(!reason&&spellLimit(s,id,spell).blocked)reason='COMBAT_SPELL';
  const label={
    long:t('Длительное сотворение','Long casting time'),extra:t('Дополнительная атака','Extra attack'),
    flame:t('Бонусное · создать + основное · метнуть','Bonus · create + Action · hurl'),
    rest:t('Отдых','Rest'),reaction:opportunity?t('Провоцированная атака · реакция','Opportunity attack · reaction'):t('Реакция','Reaction'),
    bonus:t('Бонусное действие','Bonus action'),action:t('Основное действие','Action'),magic:t('Основное действие · магия','Action · magic'),
    surge:t('Добавляет действие','Grants an action'),free:/-check$/.test(id)?t('Проверка · расход определяет мастер','Check · GM determines cost'):t('Без расхода действия','No action cost'),
  }[cost];
  const key=cost==='magic'||cost==='extra'?'action':cost;
  const restriction=reason==='COMBAT_SPELL'?(s.edition==='2024'?t('В этот ход уже потрачена ячейка заклинания','One spell slot per turn'):t('С бонусным заклинанием совместим только заговор за действие','Only an action cantrip may accompany a bonus spell')):combatError(reason,ru);
  return {key,label,opportunity,reason:restriction};
}
export type WalkControl={active:boolean;locked:boolean;budget:(feet:number|undefined)=>void;toggle:()=>void};
export function TurnEconomy({turn,ru,busy,filter,choose,walk,onWalk}:{
  walk:WalkControl|undefined;onWalk:()=>void;turn:TurnControls;ru:boolean;busy:boolean;filter:string;choose:(key:string)=>void}){
  const [menu,setMenu]=useState(false);
  const t=(r:string,en:string)=>ru?r:en;
  const {state:s,manager,edit,pending}=turn;
  if(turn.error)return <button className="r71-refresh" onClick={turn.reload}>{combatError(turn.error,ru)}</button>;
  if(!s)return pending?<div className="r71"><div className="r71-row">{t('Обновление хода…','Updating turn…')}</div></div>:null;
  const total=s.speed+s.dash;
  const left=Math.max(0,total-s.moved);
  const fmt=(n:number)=>Number(n.toFixed(2)).toLocaleString(ru?'ru':'en');
  const reason=!s.active?t('Дождитесь своего хода','Wait for your turn'):
    walk?.locked?t('Фигура заблокирована','Figure locked'):
    !left?t('Перемещение исчерпано','No movement left'):'';
  const distance=fmt(left)+' / '+fmt(total)+' '+t('фт','ft');
  const operations:[Operation,string,boolean][]=[
    ['action',t('Основное','Action'),s.action||s.surge],
    ['bonus',t('Бонусное','Bonus'),s.bonus],
    ['reaction',t('Реакция','Reaction'),s.reaction],
  ];
  return <section className="r71" aria-label={t('Экономика хода','Turn economy')}>
    <div className="r71-row" aria-live="polite">
      <strong data-turn={s.active}>{'D&D '+s.edition}</strong>
      {operations.map(([op,name,ready])=><button type="button" key={op} onClick={()=>choose(op)} aria-pressed={filter===op} data-slot={op} data-ready={ready}
        aria-label={name+' · '+(ready?t('доступно','available'):t('потрачено','spent'))} title={t('Показать умения · ','Filter actions · ')+name+' · '+(ready?t('доступно','available'):t('потрачено','spent'))}>
        <i>{op==='action'?'◆':op==='bonus'?'✦':'↶'}</i> {name}{op==='action'&&s.surge&&s.action?' ×2':''}
      </button>)}
      {s.extraAttack&&s.active&&<small>{t('+1 атака','+1 attack')}</small>}
      {walk?<button type="button" className="r71-move r7-walk" aria-pressed={walk.active}
        disabled={Boolean(reason)||pending||busy} title={reason||t('Выберите точку на земле','Choose a destination')}
        onClick={()=>{setMenu(false);onWalk()}}>
        <span>{t('Идти','Move')} · {distance}</span>
        <progress aria-label={t('Осталось движения','Movement remaining')} value={left} max={total||1}/>
      </button>:<span className="r71-move" title={t('Пройдено ','Moved ')+fmt(s.moved)}>
        {distance}<progress value={left} max={total||1}/>
      </span>}
      <button disabled={!s.active||(!s.action&&!s.surge)||!s.speed||pending||busy}
        title={t('Потратить действие на дополнительное перемещение','Spend an action for extra movement')}
        onClick={()=>void edit('dash')}>{t('◆ Рывок','◆ Dash')}</button>
      {s.bonusDash&&<button disabled={!s.active||!s.bonus||pending||busy} onClick={()=>void edit('bonus-dash')}>{t('✦ Рывок','✦ Dash')}</button>}
      <button aria-expanded={menu} title={t('Ручной расход и поправки','Manual spending and corrections')} onClick={()=>setMenu(!menu)}>{manager?t('Вручную','Manual'):'•••'}</button>
    </div>
    {menu&&<div className="r71-menu">
      <button disabled={pending||busy||!s.active||!!s.objectUsed} onClick={()=>{void edit('object');setMenu(false)}}>{s.objectUsed?t('Взаимодействие потрачено','Interaction spent'):t('Учесть взаимодействие','Spend object interaction')}</button>
      <b>{t('Расход вручную','Manual spending')}</b>
      {operations.map(([op,name,ready])=><button key={op} disabled={pending||busy||!ready||(!s.active&&op!=='reaction')}
        onClick={()=>{void edit(op);setMenu(false)}}>{name}</button>)}
      {manager&&<>
        <b>{t('Восстановить','Restore')}</b>
        {operations.map(([op,name])=><button key={op} disabled={pending||busy} onClick={()=>{void edit(('restore-'+op) as Operation);setMenu(false)}}>{name}</button>)}
        <button disabled={pending||busy} onClick={()=>{void edit('restore-move');setMenu(false)}}>{t('Перемещение','Movement')}</button>
        <button disabled={pending||busy} onClick={()=>{void edit('reset');setMenu(false)}}>{t('Сбросить весь ход','Reset turn')}</button>
      </>}
    </div>}
  </section>;
}
