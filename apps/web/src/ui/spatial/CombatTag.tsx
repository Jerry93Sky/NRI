import {useEffect,useRef,useState} from 'react';
import type {CombatAim,CombatCue,CombatUnit} from '@nri/contracts/spatial';
import type {PublicToken} from '@nri/contracts';
import {dndConditionName} from '../../features/characters/dndPresentationCopy';
import './combat.css';

function forecast(target:PublicToken,unit:CombatUnit,aim:CombatAim,tokens:readonly PublicToken[],units:CombatUnit[],ru:boolean){
  if(target.id===aim.source||aim.selected&&aim.selected!==target.id)return;
  const from=tokens.find(t=>t.id===aim.source);
  const source=units.find(t=>t.id===aim.source);
  const sight=source?.visibleTargets;
  if(!from||!sight)return;
  const feet=Math.max(Math.abs(from.x-target.x),Math.abs(from.y-target.y))*(source?.feetPerCell??5);
  if(feet>aim.limit+1e-6)return {text:ru?'Далеко':'Too far',ok:false};
  if(!sight.includes(target.id))return {text:ru?'Закрыто':'Blocked',ok:false};
  if(unit.armour===undefined)return {text:ru?'В зоне':'In range',ok:true};
  const bonus=aim.advantage||aim.unseen.includes(target.id);
  const penalty=aim.disadvantage||feet>aim.normal+1e-6;
  const p=(21-Math.max(2,Math.min(aim.critical,unit.armour-aim.bonus)))/20;
  const chance=bonus===penalty?p:bonus?1-(1-p)**2:p*p;
  return {text:Math.round(chance*100)+'%'+(bonus===penalty?'':bonus?' ↑':' ↓'),ok:true};
}
export function CombatTag({token,units,aim,cue,tokens,ru}:{
  token:PublicToken;units:CombatUnit[];aim:CombatAim|null|undefined;cue:CombatCue|undefined;tokens:readonly PublicToken[];ru:boolean;
}){
  const u=units.find(t=>t.id===token.id);
  const current=u?.hp===undefined?undefined:u.hp+(u.temp??0);
  const previous=useRef(current);
  const [change,setChange]=useState<{value:number;key:number}>();
  useEffect(()=>{
    const before=previous.current;
    previous.current=current;
    if(current!=null&&before!=null&&current!==before)setChange({value:current-before,key:Date.now()});
  },[current]);
  if(!u||u.hp===undefined&&!aim&&cue?.target!==token.id)return null;
  const result=cue?.target===token.id?cue.result:undefined;
  const text=result==='critical'?(ru?'Критический удар':'Critical hit'):result==='miss'?(ru?'Промах':'Miss'):
    result==='hit'?(ru?'Попадание':'Hit'):'';
  const hit=aim&&forecast(token,u,aim,tokens,units,ru);
  const state=u.dead?(ru?'Погиб':'Dead'):u.hp===0?(ru?'Без сознания':'Unconscious'):'';
  return <>
    <i className="r74-stats" data-down={!!state}>
      {hit&&<em data-ok={hit.ok}>{hit.text}</em>}
      {u.hp!==undefined&&u.maximum&&<>
        <i className="r74-hp"><i style={{width:Math.min(100,u.hp/u.maximum*100)+'%'}}/></i>
        <small>{state||u.hp+' / '+u.maximum}{u.temp?' +'+u.temp:''}</small>
      </>}
      {!!u.conditions.length&&<i className="r74-states">{u.conditions.map(s=>
        <i key={s} title={dndConditionName(s,ru)} aria-label={dndConditionName(s,ru)}>{/rag(e|ing)/i.test(s)?'♨':/shield|ward/i.test(s)?'⛨':/poison/i.test(s)?'☠':'✦'}</i>)}</i>}
    </i>
    {text&&<i key={cue?.id} className={'r74-float '+result}>{text}</i>}
    {change&&current!==undefined&&<i key={change.key} className={'r74-float value '+(change.value>0?'plus':'minus')}>{change.value>0?'+':''}{change.value}</i>}
  </>;
}
