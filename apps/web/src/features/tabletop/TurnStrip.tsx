import type { PublicToken } from '@nri/contracts';
import { useEffect, useRef } from 'react';
import type { InitiativeView } from './models';
import '../characters/battle.css';

export function TurnStrip({view,tokens,ru,manager,pending,select,next}: {
  view: InitiativeView; tokens: PublicToken[]; ru: boolean; manager: boolean; pending:boolean;
  select:(id:string)=>void; next:()=>void;
}) {
  const track = useRef<HTMLDivElement>(null);
  const current = view.tracker?.currentEntryId;
  useEffect(()=>{
    const list=track.current;
    const active=list?.querySelector<HTMLElement>('[aria-current=true]');
    if(list&&active)list.scrollLeft=active.offsetLeft-(list.clientWidth-active.offsetWidth)/2;
  },[current,view.entries.length]);
  if(!view.tracker?.active)return null;
  return <nav className="r7-turn" aria-label={ru?'Очередь ходов':'Turn strip'}>
    <span>{ru?'Раунд':'Round'}<b>{view.tracker.round}</b></span>
    <div ref={track}>
      {view.entries.map(e=>{
        const t=tokens.find(x=>x.id===e.tokenId);
        const label=t&&!manager&&!t.showName?(ru?'Токен':'Token'):e.label;
        const active=e.id===current;
        const title=label+' · '+e.score+(active?(ru?' · Сейчас ходит':' · Current turn'):'');
        return <button key={e.id} title={title} aria-label={title} aria-current={active}
          disabled={!t} onClick={()=>{if(t)select(t.id)}}>
          {t?.imageAssetId?<img src={'/api/assets/'+t.imageAssetId+'?variant=thumbnail'} alt=""/>:
            <i style={{backgroundColor:t?.color??'#42585a'}}>{label.trim().slice(0,2).toUpperCase()}</i>}
          <small>{label}</small><b>{e.score}</b>
        </button>
      })}
    </div>
    {!current&&<small>{ru?'Скрытый ход':'Hidden turn'}</small>}
    {manager&&<button className="r7-advance" disabled={pending} title={ru?'Передать ход':'Advance turn'} onClick={next}>▶</button>}
  </nav>;
}
