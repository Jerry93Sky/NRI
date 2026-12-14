import { StealthPanel, type ShowZones, type StealthControls } from './Stealth';
import { TurnEconomy, turnInfo, type TurnControls } from './TurnEconomy';
import { spellArt } from './spellArt';
import spellAtlas from './spells.png';
import { useEffect, useRef, useState } from 'react';
import type { RuleActionsResponse } from '@nri/contracts/rule-http';
import type { ActionCard } from './TabletopActionCards';
import { dndActionDescription, dndActionName, dndOptionName } from './dndPresentationCopy';
import './battle.css';
import './turn-ui.css';

export type BattleControls = {
  showZones?:ShowZones; stealth?:StealthControls;
  turnVersion:number;
  turn?:TurnControls;
  sheet: () => void;
  inventory: () => void;
  dice: () => void;
  rollPending: boolean;
  preview?: (data:import('@nri/contracts/spatial').CombatPreview|null)=>void;
  aim: (select: ((id: string) => void) | null) => void;
};
type Action = RuleActionsResponse['actions'][number];
type Slot = { id: string; label: string; detail: string; cost: string; icon: number; group: number; action: Action; card?: ActionCard };
const art: [RegExp,number][] = [
  [/crossbow|bow|arrow|ranged/,1],[/mace|hammer|club|flail/,2],[/axe|halberd/,3],[/dagger|knife|sickle/,4],[/staff|shillelagh/,5],
  [/sacred-flame|smite/,33],[/fire|flame|burning/,6],[/frost|ice|cold/,7],[/shock|thunder|lightning|witch-bolt/,8],
  [/guiding-bolt|radiant|star/,9],[/poison|necrotic|death|inflict/,10],[/missile|eldritch|blast/,11],
  [/shield-of-faith|bless|protection/,12],[/heal|cure|lay-on-hands|second-wind/,13],[/mage-hand|touch/,14],
  [/light|sun/,15],[/sleep|dark|hex|bane/,16],[/bard|inspiration|music|performance|mockery/,17],
  [/rage|intimidation/,18],[/defense|defence|parry|guard/,19],[/dash|acrobat|jump|speed|movement/,20],
  [/perception|insight|investigation|detect/,21],[/stealth|hide|sneak|deception/,22],[/sleight|thieves/,23],
  [/potion|medicine/,24],[/rest|recover/,28],[/unarmed|martial|flurry|strength|athletics/,30],
  [/surge|extra-attack/,31],[/vine|entangle|druid|nature|thorn|animal|survival/,32],[/shield|ward|armor|armour/,34],
  [/arcana|magic|wizard/,35],[/save|check/,25],[/sword|weapon|attack/,0],
];
function symbol(key: string, fallback: number) {
  return art.find(([pattern]) => pattern.test(key.toLowerCase()))?.[1] ?? fallback;
}
export function paint(icon: number) {
  return { ...(icon >= 36 && {backgroundImage:'url('+spellAtlas+')'}), backgroundPosition: (icon % 6) * 20 + '% ' + Math.floor((icon%36) / 6) * 20 + '%' };
}
function read(key: string) {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string').slice(0,512) : [];
  } catch { return []; }
}
export function BattleBar({ controls, ru, translated, actions, cards, values, storage, choose, busy, current, name, close }: {
  controls: BattleControls; ru: boolean; translated: boolean; actions: Action[]; cards: ActionCard[];
  values: Record<string,unknown>; storage: string; choose: (slot: Slot) => void; busy: boolean;
  current: string; name: string; close: () => void;
}) {
  const hp=values['hit-points'];
  const [price,setPrice]=useState('');
  useEffect(()=>{setPrice('');setTip('');setPage(0)},[controls.turnVersion]);
  const [filter,setFilter] = useState(0);
  const [order,setOrder] = useState(() => storage ? read(storage) : []);
  const [pins,setPins] = useState(() => storage ? read(storage+'-pins') : []);
  const [page,setPage] = useState(0);
  const [tip,setTip] = useState('');
  const [mini,setMini] = useState(false);
  const [width,setWidth] = useState(600);
  const root = useRef<HTMLDivElement>(null);
  const drag = useRef('');
  const local = (r:string,e:string) => ru ? r : e;
  const labels = ru ? ['Все','Атаки','Магия','Умения','Проверки','★'] : ['All','Attacks','Spells','Abilities','Checks','★'];
  const combat=Boolean(controls.turnVersion);
  if(combat){labels[0]=local('Бой','Combat');labels[4]=local('Броски','Rolls')}
  const slots: Slot[] = [];
  for (const action of actions) {
    if(controls.turnVersion&&/^(short-rest|long-rest|arcane-recovery|spend-hit-die)/.test(action.id))continue;
    const cost = action.costs.map(c => dndOptionName(c.fieldId,c.label,translated)+' ×'+c.amount+
      (typeof values[c.fieldId] === 'number' ? ' · '+local('осталось ','left ')+String(values[c.fieldId]) : '')).join(' / ');
    const related = cards.filter(c => c.actionId === action.id);
    for (const card of related) {
      const info=card.spellId ? spellArt(card.spellId,ru) : undefined;
      slots.push({id: card.style+':'+card.id, action, card, label:card.name, detail:info ? info.note+' '+card.note : card.note, cost,
        group:card.style==='weapon'?1:2, icon:info?.icon ?? symbol(card.spellId ?? action.id+' '+(action.attackCard?.name ?? ''),card.spellId?26:0)});
    }
    if (related.length || cards.length && action.spells?.length && action.spells.every(s=>cards.some(c=>c.spellId===s.id))) continue;
    const group = /-check$|-save$/.test(action.id)||combat&&/^(weapon-(damage|critical)-|martial-arts-damage)/.test(action.id) ? 4 : action.spells?.length ? 2 : /attack/.test(action.id) ? 1 : 3;
    slots.push({id:'action:'+action.id,action,cost,group,label:dndActionName(action.id,action.label,translated),
      detail:action.description ? dndActionDescription(action.description,translated) : action.label,
      icon:symbol(action.id,group===2?26:group===4?25:29)});
  }
  const rank = (s:Slot) => order.includes(s.id) ? order.indexOf(s.id) : order.length+s.group;
  slots.sort((a,b)=>rank(a)-rank(b));
  const shown = slots.filter(s=>price&&controls.turn?.state?
    (economy(s)?.key===price||economy(s)?.key==='flame'&&price!=='reaction'):!filter ? (!combat||s.group!==4) : (filter===5 ? pins.includes(s.id) : filter===s.group));
  const count = Math.max(1,Math.min(10,Math.floor((width-211)/52)));
  const pages = Math.max(1,Math.ceil(shown.length/count));
  const index = Math.min(page,pages-1);
  const row = shown.slice(index*count,(index+1)*count);
  const hover = row.find(s=>s.id===tip);
  function economy(slot:Slot){
    return turnInfo(controls.turn?.state??null,ru,slot.action.id,slot.card?.spellId,Boolean(slot.action.attackCard&&controls.stealth?.view?.ready)||(slot.action.attackCard?.reach[1]??Infinity)<=5);
  }
  function exhausted(slot:Slot) {
    return slot.action.costs.some(c=>{const left=values[c.fieldId];return typeof left==="number"&&left<c.amount});
  }
  function save(key:string,ids:string[]) {
    try { localStorage.setItem(key,JSON.stringify(ids)); } catch { /* session-only layout */ }
  }
  function pin(id:string) {
    const next = pins.includes(id) ? pins.filter(p=>p!==id) : [...pins,id];
    setPins(next);save(storage+'-pins',next);
  }
  function move(from:string,to:string) {
    const all=slots.map(s=>s.id);
    if (!all.includes(from)||!all.includes(to)||from===to) return;
    const at=all.indexOf(to);
    all.splice(all.indexOf(from),1);all.splice(at,0,from);
    setOrder(all);save(storage,all);
  }
  useEffect(()=>{
    const observer = new ResizeObserver(entries=>setWidth(entries[0]?.contentRect.width ?? 600));
    if(root.current)observer.observe(root.current);
    return ()=>observer.disconnect();
  },[]);
  useEffect(()=>{
    function keys(e:KeyboardEvent) {
      if(e.defaultPrevented||e.ctrlKey||e.altKey||e.metaKey||e.repeat||busy||mini||
        (e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable=true]'))||
        document.querySelector('dialog[open],.modal-backdrop,[aria-modal=true]')) return;
      if(e.key==='Escape'){setTip('');close();return}
      if(!/^[0-9]$/.test(e.key))return;
      const slot=row[(Number(e.key)||10)-1];
      if(slot){e.preventDefault();setTip('');choose(slot)}
    }
    window.addEventListener('keydown',keys);
    return ()=>window.removeEventListener('keydown',keys);
  });
  const utility = (id:number,label:string,run:()=>void,disabled=false)=>
    <button className="r7-art utility" style={paint(id)} aria-label={label} title={label} disabled={disabled} onClick={run}/>;
  return <div ref={root} className={'r7-bar'+(mini?' mini':'')} role="region" aria-label={local('Быстрые действия','Hotbar')}>

    {controls.turn&&!mini&&<TurnEconomy turn={controls.turn} ru={ru} busy={busy} filter={price}
      choose={key=>{setPrice(v=>v===key?'':key);setFilter(0);setPage(0);setTip('');close()}}/>}
    {hover&&!mini&&<div role="tooltip" id="r7-tip"><i className="r7-art" style={paint(hover.icon)}/>
      <strong>{hover.label}</strong>{economy(hover)&&<div className="r71-cost" data-cost={economy(hover)?.key}>{economy(hover)?.label}</div>}<p>{hover.detail}</p>{hover.cost&&<b>{hover.cost}</b>}
      {economy(hover)?.opportunity&&<p>{local('Мастер определяет, спровоцирована ли атака.','The GM determines whether the attack was provoked.')}</p>}
      {economy(hover)?.reason&&<p className="r71-denied">{economy(hover)?.reason}</p>}
      {exhausted(hover)&&<p>{local('Недостаточно ресурсов','Insufficient resources')}</p>}
      <small>{local('ПКМ или F — избранное · Перетащите для сортировки','Right click or F to pin · Drag to rearrange')}</small></div>}
    <div className="r7-tabs">
      <strong title={name}>{name}</strong>
      {!mini&&typeof hp==='number'&&<small className="r7-health">♥ {hp}</small>}
      {!mini&&!!slots.length&&labels.map((label,i)=>(!i||i===5||slots.some(s=>s.group===i))&&
        <button key={i} aria-pressed={!price&&i===filter} aria-label={i===5?local('Избранное','Favorites'):label}
          onClick={()=>{setPrice('');setFilter(i);setPage(0);setTip('');close()}}>{label}</button>)}
      {controls.stealth&&!mini&&<StealthPanel control={controls.stealth} turn={controls.turn} ru={ru} busy={busy}/>}
      <button aria-expanded={!mini} aria-label={local('Свернуть или развернуть панель','Toggle hotbar')} onClick={()=>{setMini(!mini);close()}}>{mini?'▲':'▼'}</button>
    </div>
    {!mini&&<div className="r7-line">
      {utility(26,local('Лист героя','Hero sheet'),controls.sheet)}
      {utility(27,local('Инвентарь','Inventory'),controls.inventory)}
      {utility(25,local('Бросить к20','Roll d20'),controls.dice,controls.rollPending)}
      {!!slots.length&&<span className="r7-divider"/>}
      {pages>1&&<button aria-label={local('Предыдущие действия','Previous actions')} onClick={()=>setPage((index+pages-1)%pages)}>‹</button>}
      {row.map((s,i)=><button key={s.id} draggable={!busy} disabled={busy} className="r7-art" data-empty={exhausted(s)||Boolean(economy(s)?.reason)} style={paint(s.icon)}
        data-cost={economy(s)?.key} aria-description={economy(s)?.label} aria-label={s.label} aria-pressed={current===s.id} aria-describedby={tip===s.id?'r7-tip':undefined}
        onMouseEnter={()=>setTip(s.id)} onMouseLeave={()=>setTip('')} onFocus={()=>setTip(s.id)} onBlur={()=>setTip('')}
        onContextMenu={e=>{e.preventDefault();pin(s.id)}} onKeyDown={e=>{
          if(e.altKey&&['ArrowLeft','ArrowRight'].includes(e.key)){
            e.preventDefault();
            const j=shown.indexOf(s)+(e.key==='ArrowLeft'?-1:1);
            const other=shown[j];
            if(other){move(s.id,other.id);setPage(Math.floor(j/count))}
          }
          if(e.key.toLowerCase()==='f'){e.preventDefault();pin(s.id)}}}
        onDragStart={e=>{drag.current=s.id;e.dataTransfer.setData('application/x-everdoor-action',s.id);setTip('')}}
        onDragEnd={()=>{drag.current=''}} onDragOver={e=>{if(drag.current)e.preventDefault()}}
        onDrop={e=>{e.preventDefault();move(drag.current,s.id)}} onClick={()=>{setTip('');choose(s)}}>
        <kbd>{(i+1)%10}</kbd>{row.some(other=>other!==s&&other.icon===s.icon)&&<span>{s.label.slice(0,5)}</span>}{pins.includes(s.id)&&<b>★</b>}
      </button>)}
      {combat&&!filter&&!price&&!slots.some(s=>s.group===1||s.group===2)&&<small className="r75-manual">{local('Атаки не заданы · бросок к20 и ручной расход','No attacks configured · roll d20 and spend manually')}</small>}
      {!row.length&&price&&<small>{local('Нет подходящих умений','No matching abilities')}</small>}
      {!row.length&&filter===5&&<small>{local('ПКМ по умению','Right click an action')}</small>}
      {pages>1&&<button aria-label={local('Следующие действия','Next actions')} onClick={()=>setPage((index+1)%pages)}>›</button>}
      {pages>1&&<small>{index+1}/{pages}</small>}
    </div>}
  </div>;
}
