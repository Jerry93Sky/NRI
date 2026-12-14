import type { PublicToken } from '@nri/contracts';
import { useEffect, useRef } from 'react';
import type { InitiativeView } from './models';
import '../characters/battle.css';

export function TurnStrip({view,tokens,ru,manager,pending,select,next,ownTurn}: {
  view: InitiativeView; tokens: PublicToken[]; ru: boolean; manager: boolean; pending:boolean; ownTurn:boolean;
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
  const entry=view.entries.find(e=>e.id===current);
  const actor=tokens.find(t=>t.id===entry?.tokenId);
  const name=!manager&&actor&&!actor.showName?(ru?'Фигура':'Token'):entry?.label;
  const status=ownTurn&&!manager?(ru?'Ваш ход':'Your turn'):!current?(ru?'Скрытый ход':'Hidden turn'):
    !actor?.ownerUserId?(ru?'Ход мастера':'GM turn'):(ru?'Ход игрока':'Player turn');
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
    <section className="r75-active" aria-live="polite">
      <small>{status}{name&&(!ownTurn||manager)?' · '+name:''}</small>
      {(manager||ownTurn)?<button className="r7-advance" disabled={pending} aria-label={ru?'Завершить ход':'End turn'} onClick={next}>
        {ru?'Завершить ход':'End turn'} <span aria-hidden="true">›</span>
      </button>:<strong>{ru?'Ожидание':'Waiting'}</strong>}
    </section>
  </nav>;
}
