import { Glyph } from '../../features/tabletop/regalia/Glyph';
import {useEffect,useState} from 'react';
import {canSit,innSeats,stairFoot,stairHead,innDefaults,innFixtures,inInn,durability,environmentNames,portable,structure,reachObject,environmentCommand,
  type Environment,type EnvironmentKind,type WorldObject} from '@nri/contracts/spatial';
import {api} from '../../services/api';
import type {TableCanvasProps} from '../TableCanvas';
import './environment.css';

type Point={x:number;y:number};
type Aim={op:'place';kind:EnvironmentKind}|{op:'throw'|'drop';item:Environment['held'][number]};
const errors:Record<string,string>={
  ENV_RANGE:'Слишком далеко. Подойдите ближе.',ENV_TURN:'Нужен участник текущего боя.',ENV_STALE:'Сцена изменилась. Выберите цель заново.',
  ENV_DOWN:'Персонаж без сознания.',ENV_SHEET:'Нужен персонаж с листом.',ENV_SPACE:'Нет места. Проверьте границы и соседние секции.',
  ENV_BLOCKED:'Путь перекрыт укрытием.',ENV_INVALID:'Сейчас это действие недоступно.',
  COMBAT_NOT_TURN:'Дождитесь своего хода.',COMBAT_ACTION:'Основное действие потрачено.',INVENTORY_FULL:'Нет места в инвентаре.',
};
const symbols={bridge:'≋',deck:'▤',chandelier:'✧',book:'▣',bottle:'♙',stone:'⬟'};
export function useEnvironment(board:TableCanvasProps,env:Environment|undefined,anchors:Map<string,HTMLButtonElement>,ford:boolean,upper=false){
  const [open,toggle]=useState(false),[id,select]=useState(''),[aim,setAim]=useState<Aim|null>(null);
  const [point,target]=useState<Point|null>(null),[across,rotate]=useState(false);
  const [busy,wait]=useState(false),[error,fail]=useState('');
  const gm=board.canManage;
  const actors=board.tokens.filter(t=>!t.hidden&&t.sceneId===board.sceneId&&(gm||t.ownerUserId===board.viewAsUserId));
  const initiative=board.studioControls?.initiative;
  const acting=initiative?.tracker?.active?initiative.entries.find(e=>e.id===initiative.tracker?.currentEntryId)?.tokenId:null;
  const actor=actors.find(t=>t.id===acting)??actors.find(t=>t.id===board.selectedTokenIds[0])??actors.find(t=>t.ownerUserId===board.viewAsUserId)??actors.find(t=>t.ownerUserId)??actors[0];
  const held=env?.held.filter(item=>item.tokenId===actor?.id)??[];
  const obj=env?.objects.find(o=>o.id===id);
  function reset(){setAim(null);target(null);fail('')}
  function choose(key:string){reset();select(key);toggle(true)}
  function close(){reset();toggle(false)}
  function start(next:Aim){
    choose('');setAim(next);
    if(next.op==='place'&&next.kind==='bridge'&&ford)target({x:36,y:35});
  }
  useEffect(()=>{if(board.walkId)close()},[board.walkId]);
  useEffect(()=>{setAim(null);target(null)},[actor?.id,board.sceneId,board.aimAt,env?.version]);
  useEffect(()=>{
    if(!open)return;
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')close()};
    window.addEventListener('keydown',escape);return ()=>window.removeEventListener('keydown',escape);
  },[open]);
  function pick(p:Point){
    if(!aim||!open||!env||board.aimAt)return false;
    if(aim.op==='place'&&aim.kind==='bridge'&&ford)return true;
    target({x:Math.round(p.x/16)/2,y:Math.round(p.y/16)/2});fail('');return true;
  }
  async function send(op:string,fixture?:keyof typeof innDefaults,extra?:{seat:number}|{kind:string}){
    if(!env||busy)return;
    const stamp={version:env.version},source={tokenId:actor?.id,tokenVersion:actor?.version};
    const command=environmentCommand.safeParse({...stamp,op,...(
      ['ascend','descend','sit','stand','loot'].includes(op)?{...source,...extra}:op==='inn'?{...source,fixture}:op==='tick'?{}:op==='restore'||op==='remove'?{id}:
      aim?.op==='place'?{kind:aim.kind,across,point}:aim?{...source,point,id:aim.item.id,itemVersion:aim.item.version}:
      {...source,id})});
    if(!command.success){fail('Проверьте фигуру и точку на карте.');return}
    wait(true);fail('');
    try{
      await api('/api/scenes/'+board.sceneId+'/environment',{method:'POST',body:JSON.stringify(command.data)});
      if(['ascend','descend','sit','stand'].includes(op))toggle(false);
      reset();if(['remove','take','place','throw','drop'].includes(op))select('');
    }catch(e){fail(errors[(e as Error).message]??'Действие не подтверждено сервером.')}
    finally{wait(false)}
  }
  if(!env)return {panel:null,inspect:undefined,pick:()=>false,preview:undefined};
  const action=(op:string,label:string,disabled=false)=><button disabled={disabled||busy||Boolean(initiative?.tracker?.active&&actor?.id!==acting&&!['place','restore','remove','tick'].includes(op))} data-env-op={op} onClick={()=>void send(op)}>{label}</button>;
  const name=(o:WorldObject)=>environmentNames[o.kind]+(!o.hp?(o.kind==='chandelier'?' · упала':' · обрушение'):o.burning?' · горит':'');
  const range=obj&&actor?reachObject(obj,actor):Infinity;
  const dist=actor&&point?Math.hypot(actor.x-point.x,actor.y-point.y):Infinity;
  const hit=aim&&point&&aim.op!=='place'?board.tokens.find(a=>!a.hidden&&a.id!==actor?.id&&Math.hypot(a.x-point.x,a.y-point.y)<=.75):undefined;
  const badge=(o:WorldObject)=><button key={o.id} title={name(o)} aria-label={name(o)} className="r73-pin"
    data-kind={o.kind} data-fire={o.burning} aria-pressed={o===obj} ref={el=>{if(el)anchors.set(o.id,el);else anchors.delete(o.id)}}
    onClick={()=>choose(o.id)}>{!o.hp?'×':o.burning?'♨':symbols[o.kind]}</button>;
  const preview=open&&!board.aimAt?(aim&&point?{...point,radius:aim.op==='throw' ? .75 : .45,...(aim.op==='throw'&&actor&&{from:{x:actor.x,y:actor.y}})}:
    obj?.kind==='chandelier'&&obj.hp?{x:obj.x,y:obj.y,radius:1.5}:undefined):undefined;
  const inn=env.inn??innDefaults;
  const labels={hearth:inn.hearth?'Погасить очаг':'Разжечь очаг',chest:inn.chest?'Закрыть сундук':'Открыть сундук',candles:inn.candles?'Погасить свечи':'Зажечь свечи'};
  const guest=ford&&actor&&inInn(actor)&&!aim&&!board.aimAt;
  const seat=actor&&env.seated?.[actor.id];
  const inside=guest&&!upper&&seat===undefined;
  const landing=upper?stairHead:stairFoot;
  const stairs=guest&&actor&&seat===undefined&&Math.hypot(actor.x-landing.x,actor.y-landing.y)<=1.55&&(upper?actor.y<=24.85:actor.y>=28.35);
  const places=actor&&inside?innSeats.map((s,i)=>({...s,i})).filter(s=>canSit(actor,s)):[];
  const occupied=Object.values(env.seated??{});
  const keys=Object.keys(innFixtures) as (keyof typeof innFixtures)[];
  const near=(k:keyof typeof innFixtures)=>actor&&Math.hypot(actor.x-innFixtures[k].x,actor.y-innFixtures[k].y)<=1.75;
  return {pick,inspect:aim?undefined:choose,preview,panel:<>
    {guest&&<div className="inn-options">
      {stairs&&<button disabled={busy} data-stairs={upper?'down':'up'} onClick={()=>void send(upper?'descend':'ascend')}>{upper?'↙ Спуститься в зал':'↗ На второй этаж'}</button>}
      {seat!==undefined&&<button disabled={busy} data-stand onClick={()=>void send('stand')}>Встать · {innSeats[seat]?.name}</button>}
      {places.map(s=><button key={s.i} data-seat={s.i} disabled={busy||occupied.includes(s.i)} onClick={()=>void send('sit',undefined,{seat:s.i})}>{occupied.includes(s.i)?'Занято':'Сесть'} · {s.name}</button>)}
      {!open&&error&&<span role="alert">{error}</span>}
    </div>}
    {inside&&keys.map(k=><button key={k} className="r73-pin inn-pin" data-inn={k}
      aria-label={labels[k]} title={labels[k]+(near(k)?'':' · подойдите ближе')}
      disabled={!near(k)||busy} ref={el=>{if(el)anchors.set('inn-'+k,el);else anchors.delete('inn-'+k)}}
      onClick={()=>{choose('');void send('inn',k)}}>{k==='hearth'?'♨':k==='chest'?'▣':'✧'}</button>)}
    {!upper&&open&&!aim&&!board.aimAt&&env.objects.map(badge)}
    {!upper&&<div className="r73">
      <button className="r73-toggle" aria-expanded={open} onClick={()=>open?close():choose('')}><Glyph id="compass"/> Окружение <b>{env.objects.length}</b></button>
      {open&&<section aria-label="Интерактивное окружение">
        <header><strong>{actor?.name??'Окружение'}</strong><button onClick={close} aria-label="Закрыть окружение">×</button></header>
        {actor&&initiative?.tracker?.active&&<small className="r75-env-cost">{actor.id!==acting?'Дождитесь своего хода':'Первое простое взаимодействие с предметом бесплатно. Остальные требуют основного действия.'}</small>}
        {inside&&<><h4>Ольховый брод · Трактир</h4>
        <div className="r73-row">{keys.map(k=><button key={k} disabled={!near(k)||busy} onClick={()=>void send('inn',k)}>{labels[k]}</button>)}</div>
        {inn.chest&&near('chest')&&<div className="inn-stock">
          <h4>Сундук · {env.loot?.length??0}</h4>
          {env.loot?.map(kind=><button data-loot={kind} key={kind} disabled={busy||!actor} onClick={()=>void send('loot',undefined,{kind})}>В рюкзак · {environmentNames[kind]}</button>)}
          {!env.loot?.length&&<p>Сундук пуст</p>}
        </div>}
        <p>Подойдите к предмету, чтобы воспользоваться им. Лестница у левой стены, рядом со входом.</p></>}
        {aim?<div>
          <h4>{aim.op==='place'?'Разместить':aim.op==='throw'?'Бросить':'Положить'} · {environmentNames[aim.op==='place'?aim.kind:aim.item.kind]}</h4>
          <p>{aim.op==='place'&&ford&&aim.kind==='bridge'?'Заменит каменный пролёт на переправе.':'Выберите точку на земле или фигуру.'}</p>
          {aim.op==='place'&&['bridge','deck'].includes(aim.kind)&&!(ford&&aim.kind==='bridge')&&<button onClick={()=>rotate(!across)}>↻ {across?'Вдоль':'Поперёк'}</button>}
          {point&&<p>{point.x} · {point.y} {aim.op!=='place'&&' / '+Math.ceil(dist*5)+' фт'} {hit?.showName?hit.name:''}</p>}
          <div className="r73-row">{action(aim.op,'Подтвердить',!point||(aim.op!=='place'&&dist>(aim.op==='throw'?6:1.5)))}<button onClick={reset}>Отмена</button></div>
        </div>:<>
          <div className="r73-list">{env.objects.map(o=><button key={o.id} data-object={o.kind} aria-pressed={o===obj} onClick={()=>choose(o.id)}>
            <Glyph id={o.kind}/> {name(o)} <small>{structure(o)?o.hp+'/'+durability(o.kind):''}</small></button>)}</div>
          {!guest&&!env.objects.length&&<p>На сцене пока нет интерактивных предметов.</p>}
          {obj&&<div className="r73-detail">
            <h4>{environmentNames[obj.kind]} {actor&&' · '+Math.ceil(range*5)+' фт'}</h4>
            {obj.hp>0&&actor&&<>
              <p>{obj.kind==='chandelier'?'Подвес · к20 + 5 против 12. Падение наносит 2к6 в радиусе 1,5 клетки.':
                structure(obj)?'Огонь снимает 2 прочности за раунд. При обрушении — падение и 1к6 урона.':'Можно взять в инвентарь и бросить.'}</p>
              <p>{range>(obj.kind==='chandelier'?12:1.75)?'Слишком далеко':portable(obj.kind)?'Подбор · взаимодействие':'◆ Основное действие'}</p>
              <div className="r73-row">
                {portable(obj.kind)&&action('take','Подобрать',range>1.75)}
                {obj.kind==='chandelier'&&action('shoot','Сбить люстру',range>12)}
                {structure(obj)&&<>{obj.burning?action('douse','Потушить',range>1.75):action('ignite','Поджечь',range>1.75)}
                  {action('break','Разломать',range>1.75)}
                  {obj.kind==='bridge'&&action('cut','Перерезать канаты',range>1.75)}</>}
              </div>
            </>}
            {gm&&<div className="r73-row">{action('restore','Восстановить')}{action('remove','Убрать')}</div>}
          </div>}
          <h4>Предметы окружения в рюкзаке · {held.length}</h4>
          {held.map(item=><div key={item.id} className="r73-row"><span>{environmentNames[item.kind]}</span>
            <button onClick={()=>start({op:'throw',item})}>Бросить</button><button onClick={()=>start({op:'drop',item})}>Положить</button></div>)}
          {gm&&<details><summary>Разместить объект</summary><div className="r73-row">
            {(Object.keys(environmentNames) as EnvironmentKind[]).map(kind=><button key={kind} data-place={kind} onClick={()=>start({op:'place',kind})}>{environmentNames[kind]}</button>)}
          </div></details>}
          {gm&&env.objects.some(o=>o.burning)&&action('tick','Шаг огня вне боя')}
        </>}
        {error&&<p role="alert">{error}</p>}
        {env.log.length>0&&<footer>{env.log.slice(0,3).map((msg,i)=><div key={i}>{msg}</div>)}</footer>}
      </section>}
    </div>}
  </>};
}
