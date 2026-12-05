import type {ExchangeLine,ExchangeLot} from '@nri/contracts/item-exchange';
import {itemArtUrl} from '@nri/contracts/item-studio';

export function currentLines(lots:ExchangeLot[],selection:ExchangeLine[]){
  return selection.filter(line=>lots.some(l=>l.id===line.itemId&&l.version===line.version&&line.quantity>0&&line.quantity<=l.quantity));
}
export function LotPicker({title,lots,selection,change,ru}:{title:string;lots:ExchangeLot[];selection:ExchangeLine[];change:(v:ExchangeLine[])=>void;ru:boolean}){
  function edit(l:ExchangeLot,quantity:number){
    const others=selection.filter(x=>x.itemId!==l.id);
    change(quantity?[...others,{itemId:l.id,version:l.version,quantity}]:others);
  }
  return <fieldset className="exchange-lots"><legend>{title}</legend>
    {!lots.length&&<p>{ru?'Пока пусто':'Empty'}</p>}
    {lots.map(l=>{
      const selected=selection.find(s=>s.itemId===l.id&&s.version===l.version);
      return <div key={l.id} className="exchange-lot">
        <label><input type="checkbox" checked={!!selected} onChange={e=>edit(l,e.target.checked?1:0)}/>
          <img alt="" width="42" height="42" src={itemArtUrl({art:l.art,image:null})}/>
          <span><strong>{l.name}</strong><small>×{l.quantity}{l.price?' · '+l.price.amount+' '+l.price.currency:''}</small></span></label>
        {selected&&l.quantity>1&&<label>{ru?'Количество':'Quantity'}<input type="number" min={1} max={l.quantity} value={selected.quantity} onChange={e=>{
          if(Number.isInteger(e.target.valueAsNumber))edit(l,Math.max(1,Math.min(l.quantity,e.target.valueAsNumber)));
        }}/></label>}
      </div>;
    })}
  </fieldset>;
}
