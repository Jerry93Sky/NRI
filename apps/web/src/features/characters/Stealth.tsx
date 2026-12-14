import { useEffect, useRef, useState } from 'react';
import { stealthViewSchema,type StealthView,type StealthCommand } from '@nri/contracts/rule-http';
import type { PublicToken } from '@nri/contracts';
import type { Socket } from 'socket.io-client';
import { api } from '../../services/api';
import type { TurnControls } from './TurnEconomy';

type Zones=StealthView['observers'];
export type ShowZones=(data:{id:string;zones:Zones}|null)=>void;
export function stealthError(code:string,ru:boolean){
  switch(code){
    case 'STEALTH_EXPOSED':return ru?'Вы на виду. Отойдите из красной зоны.':'Leave the red zone before hiding.';
    case 'STEALTH_UNSEEN':return ru?'Этот наблюдатель не обнаружил цель.':'This observer has not detected the target.';
    case 'STEALTH_DETECTED':return ru?'Засада раскрыта. Выберите другую цель.':'Ambush exposed. Pick another target.';
    case 'STEALTH_STALE':return ru?'Обстановка изменилась. Повторите выбор.':'Scene changed. Select again.';
    case 'STEALTH_UNAVAILABLE':return ru?'Скрытность недоступна для этой фигуры.':'This token cannot hide.';
    default:return '';
  }
}
export function useStealth(socket:Socket,campaignId:string,token:PublicToken|undefined,tokens:readonly PublicToken[]|undefined,
  show:ShowZones|undefined,revision:string,manager:boolean,ru:boolean){
  const [view,setView]=useState<StealthView|null>(null);
  const [open,setOpen]=useState(false);
  const [error,setError]=useState('');
  const [pending,setPending]=useState(false);
  const [tick,refresh]=useState(0);
  const latest=useRef(0);
  const id=token?.id;
  const path='/api/campaigns/'+campaignId+'/stealth/'+id+'?draw='+(open?'1':'0');
  const stamp=tokens?.map(t=>t.id+':'+t.version).join('|');
  useEffect(()=>{
    if(!show||!id)return;
    const change=(e:{campaignId?:string;sceneId?:string})=>{if(e.campaignId===campaignId||(e.sceneId&&e.sceneId===token?.sceneId))refresh(n=>n+1)};
    socket.on('stealth:changed',change);
    socket.on('spatial:invalidated',change);
    socket.on('geometry:changed',change);
    socket.on('scene:visibility:invalidated',change);
    const interval=open||view?.total!=null?window.setInterval(()=>{if(!document.hidden)refresh(n=>n+1)},5000):undefined;
    return ()=>{socket.off('stealth:changed',change);socket.off('spatial:invalidated',change);socket.off('geometry:changed',change);socket.off('scene:visibility:invalidated',change);clearInterval(interval)};
  },[socket,show,id,token?.sceneId,open,campaignId,view?.total]);
  useEffect(()=>{
    if(!show||!id||pending)return;
    const seq=++latest.current;
    const abort=new AbortController();
    const timer=setTimeout(()=>void api(path,{signal:abort.signal}).then(raw=>{
      if(!abort.signal.aborted&&seq===latest.current)setView(stealthViewSchema.nullable().parse(raw));
    }).catch(()=>{if(!abort.signal.aborted&&seq===latest.current)setView(null)}),100);
    return ()=>{clearTimeout(timer);abort.abort()};
  },[show,id,path,stamp,revision,tick,pending]);
  useEffect(()=>{
    if(!show||!id)return;
    if(open&&view?.tokenId===id){
      const ids=new Set(tokens?.map(t=>t.id));
      show({id,zones:view.observers.filter(o=>ids.has(o.id))});
    }else show(null);
    return ()=>show(null);
  },[id,show,view,open,tokens]);
  async function send(operation:StealthCommand['operation'],target?:string){
    if(!view||pending)return;
    setError('');setPending(true);latest.current++;
    const data:StealthCommand={operation,version:view.version,tokenVersion:view.tokenVersion,...(target&&{target})};
    try{setView(stealthViewSchema.parse(await api(path,{method:'POST',body:JSON.stringify(data)})))}
    catch(e){setError((e as Error).message)}
    finally{setPending(false)}
  }
  return {view:view?.tokenId===id?view:null,open,setOpen,send,pending,error,manager,npc:!token?.ownerUserId,
    name:(id:string)=>{const t=tokens?.find(x=>x.id===id);return t&&(manager||t.showName)?t.name:(ru?'Наблюдатель':'Observer')},
    reload:()=>refresh(n=>n+1)};
}
export type StealthControls=ReturnType<typeof useStealth>;
export function StealthPanel({control:c,turn,ru,busy}:{control:StealthControls;turn:TurnControls|undefined;ru:boolean;busy:boolean}){
  const v=c.view;
  if(!v)return null;
  const t=(r:string,en:string)=>ru?r:en;
  const hidden=v.total!==null;
  const blocked=busy||c.pending||turn?.pending;
  const quick=turn?.state?.active&&turn.state.cunning&&turn.state.bonus;
  const action=!turn?.state||(turn.state.active&&(turn.state.action||turn.state.surge));
  const seen=v.observers.filter(o=>o.detected&&o.id!==v.tokenId);
  const status=c.npc?t('Обзор','Vision'):hidden?
    (seen.length?t('Заметили','Spotted')+' '+seen.length+'/'+v.observers.length:t('Скрыт','Hidden'))+' · '+v.total:t('Скрытность','Stealth');
  return <div className="r72">
    <button className="r72-switch" aria-expanded={c.open} data-alert={hidden&&seen.length>0} onClick={()=>c.setOpen(!c.open)}>
      <i/>{status}{v.ready?' ◆':''}
    </button>
    {c.open&&<aside className="r72-panel">
      <header><b>{t('Поле зрения','Sight lines')}</b><button aria-label={t('Закрыть обзор','Close vision')} onClick={()=>c.setOpen(false)}>×</button></header>
      <div className="r72-key"><span>{t('На виду','Exposed')}</span><span>{t('Восприятие','Perception')}</span></div>
      {c.npc&&c.manager?<div className="r72-tools">
        <button disabled={blocked} onClick={()=>void c.send(v.watcher?'neutral':'watch')}>{v.watcher?t('Снять с поста','Stand down'):t('На пост','Watch')}</button>
        <button disabled={blocked} aria-label={t('Повернуть влево','Turn left')} onClick={()=>void c.send('left')}>↶</button>
        <span>{Math.round(v.bearing)}°</span><button disabled={blocked} aria-label={t('Повернуть вправо','Turn right')} onClick={()=>void c.send('right')}>↷</button>
      </div>:<>
        <button disabled={blocked||(!hidden&&((!quick&&!action)||v.exposed))} className="r72-hide" onClick={()=>void c.send(hidden?'reveal':'hide')}>
          {hidden?t('Выйти из скрытности','Reveal'):t('Спрятаться','Hide')+(quick?t(' · Бонусное',' · Bonus'):turn?.state?t(' · Действие',' · Action'):'')}
        </button>
        <p>{hidden?t('Скрытность','Stealth')+' · '+(ru?'к20':'d20')+' = '+v.roll+' → '+v.total:
          v.exposed?t('Выйдите из красной зоны.','Leave the red zone.'):t('Спрячьтесь за укрытием или за спиной дозорного.','Break sight or slip behind a guard.')}</p>
        {!v.observers.length&&<p>{t('Нет видимых дозорных','No visible guards')}</p>}
        {v.observers.map(o=><div key={o.id} className="r72-guard">
          <strong>{c.name(o.id)}</strong>
          <small>{hidden&&o.detected?t('Вас заметили','Detected'):o.zone==='cover'?t('За укрытием','In cover'):
            o.zone==='center'?t('На виду','Exposed'):o.zone==='edge'?t('Край обзора','Peripheral'):t('Вне обзора','Out of sight')}</small>
          {hidden&&!o.detected&&<button disabled={blocked||((!action||turn?.state?.reaction===false)&&v.ready!==o.id)}
            onClick={()=>void c.send(v.ready===o.id?'cancel':'ready',o.id)}>{v.ready===o.id?t('Снять засаду','Cancel'):t('Засада','Ambush')}</button>}
        </div>)}
        {hidden&&<p>{v.ready?t('Засада · ','Ambush · ')+c.name(v.ready)+t('. Выберите оружие и цель.','. Choose a weapon and target.'):
          t('Если цель вас не видит, атака получит преимущество. После атаки вы раскроетесь.','Advantage against unaware targets. Attacking reveals you.')}</p>}
        {hidden&&turn?.state&&<p>{t('Подготовка засады стоит действия. Удар на чужом ходу — реакция.','Ready costs an action. Strike off turn with a reaction.')}</p>}
      </>}
      {c.error&&<p role="alert">{stealthError(c.error,ru)||t('Проверьте доступность действия.','Check action availability.')}</p>}
    </aside>}
  </div>
}
