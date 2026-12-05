import {useCallback,useEffect,useRef,useState} from 'react';
import {useTranslation} from 'react-i18next';
import {exchangeState,type ExchangeCommand,type ExchangeLine,type ExchangeState,type ExchangeSite,type SiteKind,type SiteAccess} from '@nri/contracts/item-exchange';
import type {ItemRecord} from '@nri/contracts/item-studio';
import {api} from '../../services/api';
import {currentLines,LotPicker} from './LotPicker';
import './exchange.css';

type Props={campaignId:string;canManage:boolean;characterId?:string|null|undefined;sceneId?:string|null|undefined;objectId?:string|null|undefined;mapPlacements?:string};
const empty:ExchangeState={controlled:[],contacts:[],listed:false,mayOffer:false,wallet:{},bag:[],sites:[],trades:[]};
export function ItemExchange(props:Props){
  return <ExchangePanel key={[props.campaignId,props.characterId,props.sceneId,props.objectId].join('/')} {...props}/>;
}
function ExchangePanel({campaignId,characterId,sceneId,objectId,canManage,mapPlacements}:Props){
  const ru=useTranslation().i18n.language.startsWith('ru'),t=(en:string,ruText:string)=>ru?ruText:en;
  const [char,setChar]=useState(characterId??''),[state,setState]=useState(empty),[siteId,setSiteId]=useState(''),[mode,setMode]=useState<'sites'|'trades'>('sites');
  const [bag,setBag]=useState<ExchangeLine[]>([]),[stock,setStock]=useState<ExchangeLine[]>([]),[recipient,setRecipient]=useState('');
  const [definitions,setDefinitions]=useState<ItemRecord[]>([]),[definition,setDefinition]=useState(''),[issueQty,setIssueQty]=useState(1);
  const [name,setName]=useState(''),[kind,setKind]=useState<SiteKind>('CHEST'),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [loaded,setLoaded]=useState(false);
  const serial=useRef(0),working=useRef(false);
  const endpoint='/api/campaigns/'+campaignId+'/item-exchange';
  const refresh=useCallback(async()=>{
    const ticket=++serial.current;
    const search=new URLSearchParams();
    if(char)search.set('characterId',char);if(sceneId)search.set('sceneId',sceneId);if(objectId)search.set('objectId',objectId);
    try{
      const payload=exchangeState.parse(await api(endpoint+'?'+search));
      if(ticket!==serial.current)return;
      setState(payload);setLoaded(true);
      if(!char&&payload.controlled.length)setChar(payload.controlled[0]!.id);
      setSiteId(id=>id||payload.sites[0]?.id||'');
    }catch(e){if(ticket===serial.current){setState(empty);setLoaded(false);setError((e as Error).message);}}
  },[endpoint,char,objectId,sceneId]);
  useEffect(()=>{
    void refresh();
    const poll=window.setInterval(()=>{if(!document.hidden&&!working.current)void refresh();},4000);
    const changed=()=>{if(!working.current)void refresh();};
    window.addEventListener('nri-inventory-changed',changed);
    return()=>{serial.current++;clearInterval(poll);window.removeEventListener('nri-inventory-changed',changed);};
  },[refresh,mapPlacements]);
  useEffect(()=>{
    if(!canManage)return;
    let active=true;
    async function read(){try{const result=await api<{items:ItemRecord[]}>('/api/item-studio/definitions');
      if(active)setDefinitions(result.items.filter(x=>!x.archived&&x.published.length));
    }catch(e){if(active)setError((e as Error).message);}}
    void read();window.addEventListener('focus',read);
    return()=>{active=false;window.removeEventListener('focus',read);};
  },[canManage]);
  function selectCharacter(id:string){serial.current++;setState(empty);setLoaded(false);setChar(id);setSiteId('');setBag([]);setStock([]);setError('');setNotice('');}
  async function send(c:ExchangeCommand){
    if(working.current)return;
    working.current=true;setBusy(true);setError('');setNotice('');
    try{
      await api(endpoint,{method:'POST',body:JSON.stringify(c),recoverable:true});
      setBag([]);setStock([]);setNotice(t('Changes saved','Изменения сохранены'));
      window.dispatchEvent(new CustomEvent('nri-inventory-changed'));
    }catch(e){setError((e as Error).message);}
    finally{await refresh();working.current=false;setBusy(false);}
  }
  const site=state.sites.find(s=>s.id===siteId),held=currentLines(state.bag,bag),at=currentLines(site?.contents??[],stock);
  const chosen=definitions.find(d=>d.id===definition),peers=state.contacts.filter(p=>p.id!==char);
  const messages:Record<string,string>={
    REVISION_CONFLICT:t('The version changed. Review the current selection.','Версия изменилась. Проверьте выбор.'),
    TRADE_CHANGED:t('The offer changed. Review the current offer.','Предложение изменилось. Проверьте его снова.'),
    ITEM_CHANGED:t('The item moved or its quantity changed. Select it again.','Предмет переместили или изменили его количество. Выберите его заново.'),
    PRICE_UNAVAILABLE:t('This character cannot use the price currency.','Валюта цены недоступна персонажу.'),
    CURRENCY_LIMIT:t('The balance is outside the limits of this sheet.','Недостаточный баланс или превышен лимит листа.'),
    MERCHANT_FUNDS:t('The merchant has insufficient funds.','У торговца недостаточно средств.'),
    PLACE_CHARACTER_FIRST:t('Place this character on the active scene first.','Сначала разместите персонажа на активной сцене.'),
    EMPTY_CONTAINER_FIRST:t('Empty the container before exchanging it.','Перед обменом освободите контейнер.'),
    NOT_FOUND:t('This placement or character is unavailable.','Этот объект или персонаж недоступен.'),
    FORBIDDEN:t('The current role cannot perform this action.','Действие недоступно для текущей роли.')
  };
  return <section className="item-exchange" aria-label={t('Loot and trade','Добыча и обмен')} data-testid="item-exchange" aria-busy={busy}>
    <header><h2>{t('Loot and trade','Добыча и обмен')}</h2><button type="button" onClick={()=>void refresh()}>{t('Refresh','Обновить')}</button></header>
    <div className="exchange-controls"><label>{t('Character','Персонаж')}<select aria-label={t('Character','Персонаж')} value={char} onChange={e=>selectCharacter(e.target.value)} disabled={busy||!!characterId}>
      {!state.controlled.length&&<option value={char}>—</option>}{state.controlled.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      {Object.entries(state.wallet).map(([id,value])=><output key={id}>{id} · {value}</output>)}</div>
    <nav aria-label={t('Exchange tools','Инструменты обмена')}><button aria-pressed={mode==='sites'} onClick={()=>setMode('sites')}>{t('Loot & shops','Добыча и лавки')}</button>
      <button aria-pressed={mode==='trades'} onClick={()=>setMode('trades')}>{t('Character trade','Обмен персонажей')}</button></nav>
    {error&&<p role="alert">{messages[error]??error}</p>}{(busy||notice)&&<p role="status">{busy?t('Saving…','Сохранение…'):notice}</p>}
    <fieldset className="exchange-body" disabled={busy||!loaded}>
    {mode==='sites'&&<>
      {canManage&&sceneId&&(!objectId||!state.sites.length)&&<form onSubmit={e=>{e.preventDefault();if(name.trim())void send({type:'place',sceneId,...(objectId&&{objectId}),name:name.trim(),kind});}}>
        <label>{t('Map placement','Размещение на карте')}<select aria-label={t('Map placement','Размещение на карте')} value={kind} onChange={e=>setKind(e.target.value as SiteKind)}><option value="CHEST">{t('Chest','Сундук')}</option><option value="MERCHANT">{t('Merchant','Торговец')}</option></select></label>
        <label>{t('Placement name','Название на карте')}<input value={name} onChange={e=>setName(e.target.value)} maxLength={80} required/></label>
        <button>{objectId?t('Link selected object','Связать выбранный объект'):t('Place on map','Разместить на карте')}</button></form>}
      {!!state.sites.length&&<label>{t('Map object','Объект карты')}<select aria-label={t('Map object','Объект карты')} value={site?.id??''} onChange={e=>{setSiteId(e.target.value);setStock([]);}}>
        <option value="" disabled>—</option>{state.sites.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
      {siteId&&!site&&<p role="status">{t('Selected placement is unavailable.','Выбранный объект сейчас недоступен.')}</p>}
      {!state.sites.length&&<p>{t('No accessible placements here. Approach a map object with your character.','Здесь нет доступных объектов. Подойдите к объекту на карте своим персонажем.')}</p>}
      {site&&<>
        {canManage&&<details><summary>{t('Prepare placement','Подготовить объект')}</summary><SiteSettings key={site.id+':'+site.version} site={site} chars={state.controlled} ru={ru} send={send}/>
          <form onSubmit={e=>{e.preventDefault();if(chosen)void send({type:'stock',siteId:site.id,definitionId:chosen.id,revision:Math.max(...chosen.published),quantity:issueQty});}}>
            <label>{t('Published item','Опубликованный предмет')}<select aria-label={t('Published item','Опубликованный предмет')} value={definition} onChange={e=>setDefinition(e.target.value)}><option value="">—</option>{definitions.map(d=><option key={d.id} value={d.id}>{d.document.title} · r{Math.max(...d.published)}</option>)}</select></label>
            <label>{t('Stock quantity','Количество для выкладки')}<input type="number" min={1} max={1000000} value={issueQty} onChange={e=>setIssueQty(e.target.valueAsNumber||1)}/></label>
            <button disabled={!chosen}>{t('Add stock','Добавить предмет')}</button></form>
          {site.treasury&&<p>{t('Till','Касса')} · {Object.entries(site.treasury).map(([k,v])=>k+' '+v).join(' · ')||'0'}</p>}
        </details>}
        {!site.available?<p>{t('Closed to this character','Закрыто для этого персонажа')}</p>:<>
          <LotPicker title={site.kind==='CHEST'?t('Chest contents','Содержимое сундука'):t('Shop stock','Ассортимент')} lots={site.contents} selection={stock} change={setStock} ru={ru}/>
          <button disabled={!char||!at.length||(site.kind==='MERCHANT'&&at.length!==1)} onClick={()=>void send(site.kind==='CHEST'?{type:'take',siteId:site.id,characterId:char,lines:at}:{type:'purchase',siteId:site.id,characterId:char,line:at[0]!})}>{site.kind==='CHEST'?t('Take selected','Взять выбранное'):t('Buy selected','Купить выбранное')}</button>
        </>}
      </>}
    </>}
    {char&&<LotPicker title={t('Available belongings','Доступные предметы')} lots={state.bag} selection={bag} change={setBag} ru={ru}/>}
    {mode==='sites'&&char&&<div className="exchange-controls">
      {site?.available&&<button disabled={!held.length||(site.kind==='MERCHANT'&&held.length!==1)} onClick={()=>void send(site.kind==='CHEST'?{type:'deposit',characterId:char,siteId:site.id,lines:held}:{type:'sell',characterId:char,siteId:site.id,line:held[0]!})}>{site.kind==='CHEST'?t('Deposit selected','Положить выбранное'):t('Sell selected','Продать выбранное')}</button>}
      {sceneId&&<button disabled={!held.length} onClick={()=>void send({type:'drop',sceneId,characterId:char,lines:held})}>{t('Drop on map','Оставить на карте')}</button>}</div>}
    {mode==='trades'&&char&&<>
      {state.mayOffer&&<><label><input type="checkbox" checked={state.listed} onChange={e=>void send({type:'contact',characterId:char,listed:e.target.checked})}/>{t('Accept offers for this character','Принимать предложения этому персонажу')}</label>
      <label>{t('Recipient','Получатель')}<select aria-label={t('Recipient','Получатель')} value={recipient} onChange={e=>setRecipient(e.target.value)}><option value="">—</option>{peers.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <button disabled={!held.length||!peers.some(p=>p.id===recipient)} onClick={()=>void send({type:'offer',characterId:char,recipientId:recipient,lines:held})}>{t('Offer selected items','Предложить выбранное')}</button></>}
      <h3>{t('Trades','Сделки')}</h3>
      {state.trades.map(d=>{
        const mine=d.a.id===char;const peer=mine?d.b:d.a;
        const stateLabel=d.state==='OPEN'?t('Open','Открыта'):d.state==='COMPLETED'?t('Completed','Завершена'):t('Cancelled','Отменена');
        return <article className="exchange-deal" key={d.id}><header><strong>{peer.name}</strong><span>{stateLabel} · r{d.version}</span></header>
          {([['a',d.a,d.offerA,d.acceptedA],['b',d.b,d.offerB,d.acceptedB]] as const).map(([key,p,ls,yes])=><p key={key}><b>{p.name}</b> · {ls.map(l=>l.name+' ×'+l.quantity).join(', ')||'—'} {yes?' ✓':''}</p>)}
          {d.state==='OPEN'&&state.mayOffer&&<div className="exchange-controls"><button onClick={()=>void send({type:'edit',tradeId:d.id,characterId:char,version:d.version,lines:held})}>{t('Replace my offer','Изменить моё предложение')}</button>
            <button disabled={mine?d.acceptedA:d.acceptedB} onClick={()=>void send({type:'confirm',tradeId:d.id,characterId:char,version:d.version})}>{t('Confirm trade','Подтвердить обмен')}</button>
            <button onClick={()=>void send({type:'cancel',tradeId:d.id,characterId:char,version:d.version})}>{t('Cancel trade','Отменить обмен')}</button></div>}</article>;
      })}
    </>}
    </fieldset>
  </section>;
}
function SiteSettings({site,chars,ru,send}:{site:ExchangeSite;chars:{id:string;name:string}[];ru:boolean;send:(c:ExchangeCommand)=>Promise<void>}){
  const [access,setAccess]=useState<SiteAccess>(site.access),[grants,setGrants]=useState(site.characterIds),[reach,setReach]=useState(site.reach);
  return <form onSubmit={e=>{e.preventDefault();void send({type:'access',siteId:site.id,version:site.version,access,characterIds:grants,reach});}}>
    <label>{ru?'Доступ к объекту':'Placement access'}<select aria-label={ru?'Доступ к объекту':'Placement access'} value={access} onChange={e=>setAccess(e.target.value as SiteAccess)}>
      <option value="CLOSED">{ru?'Закрыто':'Closed'}</option><option value="PARTY">{ru?'Персонажи поблизости':'Nearby party'}</option><option value="GRANTED">{ru?'Указанные персонажи':'Selected characters'}</option></select></label>
    {access==='GRANTED'&&chars.map(c=><label key={c.id}><input type="checkbox" checked={grants.includes(c.id)} onChange={e=>setGrants(e.target.checked?[...grants,c.id]:grants.filter(id=>id!==c.id))}/>{c.name}</label>)}
    <label>{ru?'Дистанция в клетках':'Reach in cells'}<input type="number" min={1} max={32} value={reach} onChange={e=>setReach(e.target.valueAsNumber||1)}/></label>
    <button>{ru?'Сохранить доступ':'Save access'}</button>
  </form>;
}
