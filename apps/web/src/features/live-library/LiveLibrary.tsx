import {useCallback,useEffect,useRef,useState,type MouseEvent} from 'react';
import type {Socket} from 'socket.io-client';
import type {PublicToken} from '@nri/contracts';
import {campaignAdventureViewSchema,campaignImportKinds,
  type AdventureAudience,type DirectorAction,type DirectorView,type LivePlacement} from '@nri/contracts/campaign-adventures';
import {characterPersistenceResponses} from '@nri/contracts/character-persistence';
import {blankItem,itemArtUrl,type ItemRecord} from '@nri/contracts/item-studio';
import type {MapProjectRow} from '@nri/contracts/map-studio';
import {materialDocumentSchema,type Material,type MaterialDocument,type MaterialRow} from '@nri/contracts/master-studio';
import {api} from '../../services/api';
import {term,type Language,type Translate} from '../campaign-adventures/labels';
import type {AssetFolder,CampaignAsset} from '../tabletop/models';
import {LibraryContextMenu} from './LibraryContextMenu';
import {LiveLibraryMapChoice} from './LiveLibraryMapChoice';
import './liveLibrary.css';

type Point={x:number;y:number};
type AssetAction='TOKEN'|'IMAGE'|'BACKGROUND';
type Props={campaignId:string;sceneId?:string|undefined;viewerId?:string;active?:boolean;language:Language;socket?:Socket|undefined;
  assets:CampaignAsset[];folders:AssetFolder[];tokens?:PublicToken[]|undefined;
  onAsset:(id:string,action:AssetAction,point?:Point)=>unknown;onManageAssets:()=>void;
  onMapCreated?:(sceneId:string)=>unknown;onPlaced?:()=>unknown;onQuickNpc?:()=>void};
type AssetRow={type:'ASSET';id:string;title:string;kind:string;folder:string;favorite:boolean;image:string};
type MasterRow={type:'MATERIAL';id:string;revision:number;title:string;kind:string;folder:string;favorite:boolean;image?:string;excerpt?:string};
type ItemRow={type:'ITEM';id:string;revision:number;title:string;kind:string;folder:string;favorite:boolean;image:string;excerpt:string};
type MapRow={type:'MAP';id:string;revision:number;title:string;kind:string;folder:string;favorite:boolean;image:string;projection:'TOP_DOWN'|'DIMETRIC'};
type HeroRow={type:'CHARACTER';id:string;title:string;kind:string;folder:string;favorite:boolean};
type Row=AssetRow|MasterRow|ItemRow|MapRow|HeroRow;
type MapChoice={id:string;sceneId?:string;point?:Point};
type MenuPoint={id:string;x:number;y:number};
type Cards=ReturnType<typeof characterPersistenceResponses.characters.parse>['items'];
type Source=LivePlacement['source'];
const mime='application/x-everdoor-live-material';
const spatialKinds=['NPC','NPC_GROUP','ENCOUNTER','IMAGE'];
const key=(row:Row)=>row.type+':'+row.id;
const quickNote=()=>({id:crypto.randomUUID(),title:'',body:'',notes:''});
const mergeItems=(...lists:ItemRecord[][])=>lists.flat().filter(i=>!i.archived&&i.published.length);
const isAmbiguous=(message:string)=>['Failed to fetch','INTERNAL_ERROR','OUTCOME_UNKNOWN','INVALID_RESPONSE'].includes(message);
const artwork=(id:string)=>'/api/assets/'+id+'?variant=thumbnail';
const sourceIcons:Record<string,string>={CHARACTER:'♙',NPC:'♙',NPC_GROUP:'♟',TOKEN:'●',MAP:'◇',MAP_IMAGE:'◇',
  DECORATION:'✦',IMAGE:'▧',ITEM:'◆',DOCUMENT:'▤',NOTE:'▤',CLUE:'✧',ENCOUNTER:'⚔'};

function visibleAssetKind(category:string) {
  return ['TOKEN','PORTRAIT'].includes(category)?'TOKEN':category==='MAP'?'MAP_IMAGE':category==='DECORATION'?'DECORATION':'IMAGE';
}
function recentIds(storage:string):string[] {
  try {const value:unknown=JSON.parse(localStorage.getItem(storage)??'[]');return Array.isArray(value)?value.filter((v):v is string=>typeof v==='string').slice(0,20):[];}
  catch {return [];}
}
function savedFavorites(storage:string):Record<string,boolean> {
  try {
    const value:unknown=JSON.parse(localStorage.getItem(storage)??'{}');
    return value && typeof value==='object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).filter(([id,selected])=>id.includes(':')&&typeof selected==='boolean').slice(0,2000))
      : {};
  } catch {return {};}
}
function formatKind(kind:string,t:Translate) {
  if(kind==='ITEM')return t('Item','Предмет');
  if(kind==='TOKEN')return t('Token','Токен');
  if(kind==='MAP_IMAGE')return t('Map image','Изображение карты');
  if(kind==='DECORATION')return t('Decoration','Декорация');
  if(kind==='CHARACTER')return t('Character','Персонаж');
  return term(kind,t);
}
function describeError(error:unknown,t:Translate) {
  const code=(error as Error).message;
  if(isAmbiguous(code))return t('The result could not be confirmed. Retry the same action.','Не удалось подтвердить результат. Повторите то же действие.');
  if(['CONFLICT','REVISION_CONFLICT'].includes(code))return t('The scene or material changed. Review it and retry.','Сцена или материал изменились. Проверьте и повторите.');
  if(code==='SHEET_ALREADY_LINKED')return t('This token already has a character sheet.','У этого токена уже есть лист.');
  if(['NOT_FOUND','MATERIAL_UNAVAILABLE'].includes(code))return t('This material or target is no longer available.','Этот материал или выбранная цель больше недоступны.');
  if(code==='MATERIAL_ALREADY_PRESENT')return t('A copy is already in this campaign. Open Session materials.','Копия уже в кампании. Откройте материалы сессии.');
  if(code==='ENCOUNTER_HAS_NO_PLACEMENTS')return t('This encounter has no placements or loot.','У этого столкновения нет расстановки или добычи.');
  if(code==='ITEM_NOT_STACKABLE')return t('Give or place one copy at a time for this definition.','Для этого определения выдавайте или размещайте по одному экземпляру.');
  if(code==='ASSET_ACTION_FAILED')return t('The image could not be placed. Review the scene and retry.','Изображение не удалось разместить. Проверьте сцену и повторите.');
  if(code==='ART_UNAVAILABLE')return t('The portrait is unavailable. Reattach it before saving this token.','Портрет недоступен. Назначьте изображение ещё раз и сохраните токен.');
  return t('Could not complete the action','Не удалось выполнить действие')+' · '+code;
}

export function LiveLibrary(props:Props) {
  return <Library key={props.campaignId+':'+(props.viewerId??'')} {...props}/>;
}
function Library({campaignId,sceneId,viewerId,active=true,language,socket,assets,folders,tokens=[],onAsset,onManageAssets,onMapCreated,onPlaced,onQuickNpc}:Props) {
  const t:Translate=(en,ru)=>language==='ru'?ru:en;
  const path='/api/campaigns/'+campaignId+'/adventure';
  const [open,setOpen]=useState(true),[tab,setTab]=useState<'sources'|'session'|'quick'>('sources');
  const [update,setUpdate]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState(''),[status,setStatus]=useState('');
  const [view,setView]=useState<DirectorView|null>(null),[materials,setMaterials]=useState<MaterialRow[]>([]),
    [maps,setMaps]=useState<MapProjectRow[]>([]),[published,setPublished]=useState<ItemRecord[]>([]),[sessionItems,setSessionItems]=useState<ItemRecord[]>([]),[sheets,setSheets]=useState<Cards>([]);
  const [search,setSearch]=useState(''),[kind,setKind]=useState(''),[folder,setFolder]=useState('');
  const [collection,setCollection]=useState<'all'|'favorites'|'recent'>('all'),[selected,setSelected]=useState('');
  const [recipient,setRecipient]=useState(''),[selectedMaterial,setSelectedMaterial]=useState(''),[archive,setArchive]=useState(false);
  const [choice,setChoice]=useState<MapChoice|null>(null),[menu,setMenu]=useState<MenuPoint|null>(null);
  const [detail,setDetail]=useState<{path:string;material?:Material;failed?:true}|null>(null);
  const storage='everdoor.live-library.'+[viewerId,campaignId].filter(Boolean).join('.');
  const [recent,setRecent]=useState(()=>recentIds(storage)),[favorites,setFavorites]=useState(()=>savedFavorites(storage+'.favorites'));
  const pending=useRef<{fingerprint:string;requestId:string}|null>(null),locking=useRef(false);
  const committedVersion=useRef(0);
  const alive=useRef(true);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  useEffect(()=>{try{localStorage.setItem(storage,JSON.stringify(recent));}catch{/* The recent view works in memory. */}},[storage,recent]);
  useEffect(()=>{try{localStorage.setItem(storage+'.favorites',JSON.stringify(favorites));}catch{/* Favorites still work in memory. */}},[storage,favorites]);
  function remember(id:string){setRecent(old=>[id,...old.filter(i=>i!==id)].slice(0,20));}
  const definitions = mergeItems(published, sessionItems);
  const refresh=useCallback(()=>setUpdate(i=>i+1),[]);
  const [catalog, setCatalog] = useState(0);
  const refreshAll = useCallback(() => { refresh(); setCatalog(i => i + 1); }, [refresh]);
  useEffect(()=>{
    if(!active||!open)return;
    const reload=(message:{campaignId:string})=>{if(message.campaignId===campaignId)refresh();};
    socket?.on('adventure:changed',reload);socket?.on('character:changed',reload);socket?.on('membership:list_changed',reload);
    window.addEventListener('focus',refreshAll);
    return ()=>{socket?.off('adventure:changed',reload);socket?.off('character:changed',reload);socket?.off('membership:list_changed',reload);window.removeEventListener('focus',refreshAll);};
  },[active,open,socket,campaignId,refresh,refreshAll]);
  useEffect(()=>{
    if(!active||!open)return;
    const c=new AbortController(),opt={signal:c.signal};
    // Permission and revision on the campaign copy are refreshed independently of the personal library.
    void api<{adventure:unknown}>(path,opt).then(({adventure})=>{
      if(c.signal.aborted)return;
      const current=campaignAdventureViewSchema.parse(adventure);
      if(current.view!=='DIRECTOR'){setView(null);return;}
      if(current.version>=committedVersion.current){
        committedVersion.current=current.version;
        setView(current);
      }
    }).catch(()=>{if(!c.signal.aborted)setView(null);});
    void Promise.all([
      api<{items:ItemRecord[]}>(path+'/session-items',opt),
      api<unknown>('/api/campaigns/'+campaignId+'/characters',opt),
    ]).then(([session,characters])=>{
      if(c.signal.aborted)return;
      setSessionItems(session.items);
      setSheets(characterPersistenceResponses.characters.parse(characters).items.filter(c=>!c.archivedAt));
    }).catch(e=>{if(!c.signal.aborted)setError(describeError(e,(en,ru)=>language==='ru'?ru:en));});
    return ()=>c.abort();
  },[active,open,path,update,campaignId,language]);

  // Personal catalogs cannot change as a result of a party member editing a sheet.
  useEffect(() => {
    if (!active || !open) return;
    const c = new AbortController(), opt = {signal: c.signal};
    void Promise.all([
      api<{materials:MaterialRow[]}>('/api/master-studio/materials', opt),
      api<{projects:MapProjectRow[]}>('/api/map-studio/projects', opt),
      api<{items:ItemRecord[]}>('/api/item-studio/definitions?view=published', opt),
    ]).then(([master, maps, library]) => {
      if (c.signal.aborted) return;
      setMaterials(master.materials.filter(m => !m.archived));
      setMaps(maps.projects.filter(m => !m.archivedAt));
      setPublished(library.items);
    }).catch(e => { if (!c.signal.aborted) setError(describeError(e,(en,ru)=>language==='ru'?ru:en)); });
    return () => c.abort();
  }, [active, open, campaignId, language, catalog]);

  async function perform(work:(requestId:string)=>Promise<unknown>,payload:unknown,message:string){
    if(locking.current)return false;
    const fingerprint=JSON.stringify(payload);
    const requestId=pending.current?.fingerprint===fingerprint?pending.current.requestId:crypto.randomUUID();
    pending.current={fingerprint,requestId};
    locking.current=true;setBusy(true);setError('');setStatus('');
    try {
      await work(requestId);
      pending.current=null;
      if(alive.current){setStatus(message);refresh();}
      return true;
    }catch(e){
      if(!isAmbiguous((e as Error).message))pending.current=null;
      if(alive.current){setError(describeError(e,t));refresh();}
      return false;
    }finally{locking.current=false;if(alive.current)setBusy(false);}
  }
  const write=(action:DirectorAction,message:string)=>{
    if(!view)return Promise.resolve(false);
    // Keep an ambiguous request byte-identical across refresh when retrying the same edit.
    const fingerprint=JSON.stringify(['director',action]);
    const pendingVersion=directorAttempt.current?.fingerprint===fingerprint?directorAttempt.current.version:committedVersion.current;
    directorAttempt.current={fingerprint,version:pendingVersion};
    return perform(async requestId=>{
      try{
        const {version}=await api<{version:number}>(path+'/commands',{method:'POST',body:JSON.stringify({action,requestId,expectedVersion:pendingVersion})});
        committedVersion.current=Math.max(committedVersion.current,version);
      }
      catch(e){if(!isAmbiguous((e as Error).message))directorAttempt.current=null;throw e;}
      directorAttempt.current=null;
    },['director',action],message);
  };
  const directorAttempt=useRef<{fingerprint:string;version:number}|null>(null);
  const place=(source:Source,message=t('Placed on the map','Размещено на карте'))=>{
    if(!sceneId)return Promise.resolve(false);
    return perform(async requestId=>{
      await api(path+'/place-live',{method:'POST',body:JSON.stringify({source,sceneId,requestId})});
      if(alive.current)onPlaced?.();
    },['place',sceneId,source],message);
  };
  const rows:Row[]=[
    ...assets.map((a):AssetRow=>({type:'ASSET',id:a.id,title:a.name,kind:visibleAssetKind(a.category),folder:folders.find(f=>f.id===a.folderId)?.name??'',favorite:false,
      image:artwork(a.id)})),
    ...materials.map((m):MasterRow=>({type:'MATERIAL',id:m.id,revision:m.revision,title:m.title,kind:m.kind,folder:m.folder,favorite:m.favorite,
      ...(m.hasCover||m.hasImage||m.mapPreview?{image:'/api/master-studio/materials/'+m.id+'/'+(m.hasCover?'cover':m.hasImage?'image':'thumbnail')+'?revision='+m.revision}:{}),
      ...(m.excerpt?{excerpt:m.excerpt}:{})})),
    ...maps.map((m):MapRow=>({type:'MAP',id:m.id,revision:m.revision,title:m.title,kind:'MAP',folder:m.library?.folder??'',favorite:m.library?.favorite??false,
      image:'/api/map-studio/projects/'+m.id+'/thumbnail',projection:m.projection??'TOP_DOWN'})),
    ...definitions.map((i):ItemRow=>({type:'ITEM',id:i.id,revision:Math.max(...i.published),title:i.document.title,kind:'ITEM',folder:i.document.folder,favorite:i.favorite,
      image:itemArtUrl(i.document),excerpt:i.document.description})),
    ...sheets.map((i):HeroRow=>({type:'CHARACTER',id:i.id,title:i.name,kind:'CHARACTER',folder:'',favorite:false})),
  ];
  const row=rows.find(i=>key(i)===selected);
  const detailPath=row?.type==='MATERIAL'?'/api/master-studio/materials/'+row.id+'/revisions/'+row.revision:null;
  useEffect(()=>{
    if(!active||!open||tab!=='sources'||!detailPath)return;
    const request=new AbortController();
    void api<{material:Material}>(detailPath,{signal:request.signal}).then(({material})=>{
      if(!request.signal.aborted)setDetail({path:detailPath,material});
    }).catch(()=>{if(!request.signal.aborted)setDetail({path:detailPath,failed:true});});
    return ()=>request.abort();
  },[active,open,tab,detailPath]);
  const menuRow=menu&&rows.find(i=>key(i)===menu.id);
  const mapRow=choice && choice.sceneId===sceneId ? rows.find(r=>key(r)===choice.id) : null;
  const starred=(r:Row)=>favorites[key(r)]??r.favorite;
  const toggleFavorite=(r:Row)=>setFavorites(old=>({...old,[key(r)]:!(old[key(r)]??r.favorite)}));
  const visible=rows.filter(r=>(collection!=='favorites'||starred(r))&&(collection!=='recent'||recent.includes(key(r)))&&(!folder||r.folder===folder)&&(!kind||r.kind===kind)&&
    (r.title+' '+('excerpt'in r?r.excerpt??'':'')).toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  if(collection==='recent')visible.sort((a,b)=>recent.indexOf(key(a))-recent.indexOf(key(b)));
  const filtered=visible.slice(0,200);
  const kinds=[...new Set(rows.map(r=>r.kind))].sort(),catalogFolders=[...new Set(rows.map(r=>r.folder).filter(Boolean))].sort();
  function spatial(row:Row,point?:Point):Source|null {
    if(row.type==='MATERIAL'&&spatialKinds.includes(row.kind))return {kind:'MATERIAL',id:row.id,revision:row.revision,hidden:false,...(point&&{point})};
    if(row.type==='ITEM')return {kind:'ITEM',id:row.id,revision:row.revision,quantity:1,target:{kind:'MAP',...(point&&{point})}};
    if(row.type==='CHARACTER')return {kind:'CHARACTER',id:row.id,hidden:false,...(point&&{point})};
    return null;
  }
  const isMap=(r:Row)=>r.type==='MAP'||r.kind==='MAP_IMAGE';
  const canAdd=(r:Row)=>isMap(r)||(Boolean(sceneId)&&(r.type!=='MATERIAL'||Boolean(spatial(r))||Boolean(view&&(campaignImportKinds as readonly string[]).includes(r.kind))));
  const primaryAction=(r:Row)=>isMap(r)?t('Use map','Использовать карту')
    :r.type==='MATERIAL'&&!spatial(r)?t('Copy to session','Скопировать в сессию'):t('Place on map','Разместить на карте');
  async function useAsset(row:AssetRow,action:AssetAction,point?:Point) {
    const feedback=action==='BACKGROUND'?t('Scene background changed','Фон сцены изменён'):t('Placed on the map','Размещено на карте');
    const ok=await perform(async()=>{
      if(await onAsset(row.id,action,point)===false)throw Error('ASSET_ACTION_FAILED');
    },['asset',sceneId,row.id,action,point],feedback);
    if(ok)remember(key(row));
    return ok;
  }
  async function createMap(row:AssetRow|MapRow,projection:'TOP_DOWN'|'DIMETRIC') {
    const ok=await perform(async requestId=>{
      const {id}=row.type==='MAP'
        ? await api<{sceneId:string}>('/api/map-studio/projects/'+row.id+'/publish',{
          method:'POST',body:JSON.stringify({campaignId,revision:row.revision,projection,requestId}),
        }).then(({sceneId})=>({id:sceneId}))
        : await api<{scene:{id:string}}>('/api/scenes',{
          method:'POST',headers:{'idempotency-key':requestId},
          body:JSON.stringify({campaignId,title:row.title.slice(0,80),backgroundAssetId:row.id}),
        }).then(({scene})=>scene);
      if(alive.current)onMapCreated?.(id);
    },['map',key(row),row.title,'revision' in row?row.revision:null,projection],t('Draft scene created','Черновик сцены создан'));
    if(ok)remember(key(row));
    return ok;
  }
  async function add(row:Row,point?:Point) {
    if(!canAdd(row))return;
    if(isMap(row)){
      setError('');
      setChoice({id:key(row),...(sceneId&&{sceneId}),...(point&&{point})});
      return;
    }
    if(row.type==='ASSET'){
      await useAsset(row,row.kind==='TOKEN'?'TOKEN':'IMAGE',point);
      return;
    }
    const source=spatial(row,point);
    const ok=source?await place(source):row.type==='MATERIAL'&&await write(
      {type:'IMPORT',id:row.id,revision:row.revision,place:false},t('Private copy added','Закрытая копия добавлена'),
    );
    if(ok){
      remember(key(row));
      if(!source)setTab('session');
    }
  }
  function openMenu(row:Row,event:MouseEvent<HTMLElement>,pointer:boolean) {
    event.preventDefault();
    const rect=event.currentTarget.getBoundingClientRect();
    setSelected(key(row));
    setMenu({id:key(row),x:pointer?event.clientX:rect.right,y:pointer?event.clientY:rect.bottom});
  }
  const dropped=useRef<(event:Event)=>void>(()=>{});
  dropped.current=event=>{
    if(!active||!open)return;
    const {detail}=event as CustomEvent<{campaignId:string;sceneId:string;data:string;x:number;y:number}>;
    if(!detail||detail.campaignId!==campaignId||detail.sceneId!==sceneId)return;
    const item=rows.find(r=>key(r)===detail.data);
    if(item&&(isMap(item)||item.type==='ASSET'||spatial(item)))void add(item,{x:detail.x,y:detail.y});
  };
  useEffect(()=>{
    const listener=(e:Event)=>dropped.current(e);
    window.addEventListener('everdoor-live-library-drop',listener);
    return ()=>window.removeEventListener('everdoor-live-library-drop',listener);
  },[]);
  const campaignMaterials=view?.materials.filter(m=>Boolean(m.archived)===archive)??[];
  const copy=campaignMaterials.find(m=>m.id===selectedMaterial)??campaignMaterials[0];
  const preview=detail&&detail.path===detailPath?detail:null;
  const excerpt=row&&'excerpt'in row?row.excerpt??'':'';
  const saveItem=(draft:{title:string;description:string;quantity:number})=>place({kind:'MANUAL_ITEM',...draft,target:recipient?{kind:'CHARACTER',characterId:recipient}:{kind:'MAP'}},
    recipient?t('Added to inventory','Добавлено в инвентарь'):undefined);
  const savePersonalMaterial=(document:PersonalMaterial)=>perform(async id=>{
    await api('/api/master-studio/materials',{method:'POST',body:JSON.stringify({id,document:materialDocumentSchema.parse(document)})});
    setCatalog(i => i + 1);
  },['personal-material',document],t('Saved to your personal library','Сохранено в личную библиотеку'));
  const saveItemDraft=(draft:{title:string;description:string;quantity:number})=>{
    const document={...blankItem(draft.title.trim()),description:draft.description,stackable:draft.quantity>1,defaultQuantity:draft.quantity};
    return perform(async id=>{
      try {await api('/api/item-studio/definitions',{method:'POST',body:JSON.stringify({id,document})});}
      catch(cause){
        if((cause as Error).message!=='REVISION_CONFLICT')throw cause;
        const {item}=await api<{item:ItemRecord}>('/api/item-studio/definitions/'+id);
        // A replay of this creation may already be stored as its first draft.
        if(item.revision!==1||item.document.title!==document.title||item.document.description!==document.description||
          item.document.stackable!==document.stackable||item.document.defaultQuantity!==document.defaultQuantity)throw cause;
      }
    },['personal-item',document],t('Saved as an Item Studio draft','Сохранено как черновик в Item Studio'));
  };
  const saveNpc=(token:PublicToken,includeNote:boolean)=>perform(async id=>{
    let image:string|null=null;
    if(token.imageAssetId){
      const response=await fetch(artwork(token.imageAssetId),{credentials:'same-origin'});
      if(!response.ok)throw Error('ART_UNAVAILABLE');
      const portrait=await response.blob();
      image=await new Promise<string>((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(String(reader.result));
        reader.onerror=()=>reject(Error('ART_UNAVAILABLE'));
        reader.readAsDataURL(portrait);
      });
    }
    const document=materialDocumentSchema.safeParse({kind:'NPC',title:token.name,gmNotes:includeNote?token.gmNote??'':'',image});
    if(!document.success)throw Error('ART_UNAVAILABLE');
    await api('/api/master-studio/materials',{method:'POST',body:JSON.stringify({id,document:document.data})});
    setCatalog(i => i + 1);
  },['personal-npc',sceneId,token.id,token.version,includeNote],t('NPC copied to your personal library','NPC скопирован в личную библиотеку'));
  return <details open={open} className="live-library" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>{t('Live Library','Библиотека сессии')}</summary>
    {open&&<div className="live-library-body">
      <nav aria-label={t('Live library sections','Разделы библиотеки сессии')}>
        <button type="button" aria-pressed={tab==='sources'} onClick={()=>setTab('sources')}>{t('Sources','Источники')}</button>
        <button type="button" aria-pressed={tab==='session'} onClick={()=>setTab('session')}>{t('Session materials','Материалы сессии')}</button>
        <button type="button" aria-pressed={tab==='quick'} onClick={()=>setTab('quick')}>{t('Create here','Создать здесь')}</button>
      </nav>
      {error&&!mapRow&&<p role="alert">{error}</p>}{status&&<p role="status">{status}</p>}
      {tab==='sources'&&<>
        <div className="live-library-filters">
          <label>{t('Find a source','Найти источник')}<input type="search" value={search} onChange={e=>setSearch(e.target.value)}/></label>
          <label>{t('Source type','Тип источника')}<select value={kind} onChange={e=>setKind(e.target.value)}><option value="">{t('All types','Все типы')}</option>
            {kinds.map(k=><option key={k} value={k}>{formatKind(k,t)}</option>)}</select></label>
          {catalogFolders.length>0&&<label>{t('Source folder','Папка источника')}<select value={folder} onChange={e=>setFolder(e.target.value)}><option value="">{t('All folders','Все папки')}</option>
            {catalogFolders.map(k=><option key={k}>{k}</option>)}</select></label>}
          <label>{t('Source collection','Подборка')}<select value={collection} onChange={e=>setCollection(e.target.value as typeof collection)}>
            <option value="all">{t('All sources','Все источники')}</option><option value="favorites">{t('Favorites','Избранное')}</option><option value="recent">{t('Recently used','Недавние')}</option></select></label>
        </div>
        <button type="button" onClick={onManageAssets}>{t('Upload or manage images','Загрузить изображения или управлять ими')}</button>
        <div className="live-library-rows">
          {filtered.map(r=><article key={key(r)} className="live-library-card" onContextMenu={event=>openMenu(r,event,true)}>
            <button type="button" draggable={Boolean(sceneId&&(r.type==='ASSET'||isMap(r)||spatial(r)))} aria-pressed={key(r)===selected}
              onDragStart={e=>{e.dataTransfer.effectAllowed='copy';e.dataTransfer.setData(mime,key(r));}} onClick={()=>setSelected(key(r))}>
              {'image'in r&&r.image?<img src={r.image} alt="" loading="lazy" draggable={false}/>:
                <span className="live-library-symbol" aria-hidden="true">{sourceIcons[r.kind]??'▤'}</span>}
              <span><strong>{r.title}</strong><small>{formatKind(r.kind,t)}{r.folder?' · '+r.folder:''}</small></span>
            </button>
            <button type="button" className="library-card-more" aria-haspopup="menu" aria-expanded={menu?.id===key(r)}
              aria-label={t('Source actions','Действия с источником')} onClick={event=>openMenu(r,event,false)}>
              <span aria-hidden="true">{starred(r)?'★':'⋯'}</span>
            </button>
          </article>)}
          {!filtered.length&&<p>{t('No matching sources.','Подходящих источников нет.')}</p>}
        </div>
        {row&&<section aria-label={t('Source preview','Предпросмотр источника')} className="live-library-preview">
          {'image'in row&&row.image&&<img src={row.image} alt="" />}
          <div className="live-library-preview-title"><strong>{row.title}</strong>
            <button type="button" aria-pressed={starred(row)} onClick={()=>toggleFavorite(row)} aria-label={t('Favorite source','Избранный источник')}>
              <span aria-hidden="true">{starred(row)?'★':'☆'}</span>
            </button>
          </div>
          {(preview?.material?.publicText||excerpt)&&<p className="live-library-preview-text">{preview?.material?.publicText||excerpt}</p>}
          {preview?.material?.tags.length? <p className="live-library-tags">{preview.material.tags.map(tag=><span key={tag}>{tag}</span>)}</p>:null}
          {preview?.failed&&!excerpt&&<p>{t('Preview unavailable','Предпросмотр недоступен')}</p>}
          {row.type==='ITEM'&&<label>{t('Give to a character','Выдать персонажу')}<select value={recipient} onChange={e=>setRecipient(e.target.value)}>
            <option value="">{t('Choose a character','Выберите персонажа')}</option>{sheets.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
          </select></label>}
          <div className="live-library-actions">
            <button type="button" disabled={busy||!canAdd(row)} onClick={()=>void add(row)}>{primaryAction(row)}</button>
            {row.type==='ITEM'&&recipient&&<button type="button" disabled={busy||!sceneId} onClick={()=>{
              void place({kind:'ITEM',id:row.id,revision:row.revision,quantity:1,target:{kind:'CHARACTER',characterId:recipient}},t('Added to inventory','Добавлено в инвентарь'))
                .then(ok=>{if(ok)remember(key(row));});
            }}>{t('Give item','Выдать предмет')}</button>}
          </div>
        </section>}
      </>}
      {tab==='session'&&<>
        <label><input type="checkbox" checked={archive} onChange={e=>setArchive(e.target.checked)}/>{t('Archived materials','Архив материалов')}</label>
        <div className="live-library-rows">{campaignMaterials.map(i=><button type="button" aria-pressed={i.id===copy?.id} key={i.id} onClick={()=>setSelectedMaterial(i.id)}>{i.title}</button>)}</div>
        {copy&&view?<SessionCopy key={copy.id+Boolean(copy.archived)} copy={copy} members={view.members} write={write} busy={busy} t={t} savePersonal={savePersonalMaterial}/>:
          <p>{t('Copy a source or write a clue here.','Скопируйте источник или создайте улику здесь.')}</p>}
      </>}
      {tab==='quick'&&<QuickEntry t={t} view={view} busy={busy} disabledMap={!sceneId} sheets={sheets} tokens={tokens}
        recipient={recipient} setRecipient={setRecipient} write={write} saveItem={saveItem} saveItemDraft={saveItemDraft} saveNpc={saveNpc}
        {...(onQuickNpc&&{onQuickNpc})}
        attach={token=>place({kind:'MANUAL_SHEET',id:token.id,version:token.version},t('Manual sheet attached. Select it when giving an item.','Ручной лист привязан. Его можно выбрать при выдаче предмета.'))}/>}
      {menu&&menuRow&&active&&<LibraryContextMenu x={menu.x} y={menu.y} label={menuRow.title} close={()=>setMenu(null)} commands={[
        {label:t('Preview','Предпросмотр'),run:()=>setSelected(key(menuRow))},
        {label:starred(menuRow)?t('Remove from favorites','Убрать из избранного'):t('Add to favorites','Добавить в избранное'),run:()=>toggleFavorite(menuRow)},
        ...(!busy&&canAdd(menuRow)?[{label:primaryAction(menuRow),run:()=>void add(menuRow)}]:[]),
      ]}/>}
      {active&&choice&&(mapRow?.type==='ASSET'||mapRow?.type==='MAP')&&<LiveLibraryMapChoice key={choice.id} translate={t} title={mapRow.title} image={mapRow.image}
        {...(mapRow.type==='MAP'&&{projection:mapRow.projection})} canReplace={mapRow.type==='ASSET'&&Boolean(sceneId)} canPlaceImage={mapRow.type==='ASSET'&&Boolean(sceneId)}
        busy={busy} error={error} close={()=>setChoice(null)} create={projection=>createMap(mapRow,projection)}
        replace={()=>mapRow.type==='ASSET'?useAsset(mapRow,'BACKGROUND'):Promise.resolve(false)}
        placeImage={()=>mapRow.type==='ASSET'?useAsset(mapRow,'IMAGE',choice.point):Promise.resolve(false)}/>}
    </div>}
  </details>;
}

type Edit=(action:DirectorAction,status:string)=>Promise<boolean>;
type Members=DirectorView['members'];
function Audience({value,change,members,t}:{value:AdventureAudience;change:(v:AdventureAudience)=>void;members:Members;t:Translate}){
  return <label>{t('Handout audience','Кому раскрыть')}<select value={value.scope==='SELECTED'?value.users[0]:value.scope} onChange={e=>{
    const id=e.target.value;change(id==='GM'||id==='PARTY'?{scope:id}:{scope:'SELECTED',users:[id]});
  }}><option value="GM">{t('Only the GM','Только ведущему')}</option><option value="PARTY">{t('All players','Всем игрокам')}</option>
    {value.scope==='SELECTED'&&value.users.length>1&&<option value={value.users[0]}>{t('Current audience','Текущая аудитория')}</option>}
    {members.filter(m=>value.scope!=='SELECTED'||value.users.length===1||m.id!==value.users[0]).map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
  </select></label>;
}
type PersonalMaterial=Pick<MaterialDocument,'kind'|'title'|'publicText'|'gmNotes'> & Partial<Pick<MaterialDocument,'documentTemplate'>>;
function SessionCopy({copy,members,write,busy,t,savePersonal}:{copy:DirectorView['materials'][number];members:Members;write:Edit;busy:boolean;t:Translate;
  savePersonal:(document:PersonalMaterial)=>Promise<boolean>}){
  const [title,setTitle]=useState(copy.title),[text,setText]=useState(copy.publicText),[notes,setNotes]=useState(copy.gmNotes),[audience,setAudience]=useState(copy.audience);
  if(copy.archived)return <button type="button" disabled={busy} onClick={()=>void write({type:'ARCHIVE_MATERIAL',materialId:copy.id,archived:false},t('Restored privately','Восстановлено для ведущего'))}>{t('Restore privately','Восстановить для ведущего')}</button>;
  return <form className="live-library-form" onSubmit={e=>{e.preventDefault();void write({type:'EDIT_MATERIAL',materialId:copy.id,title,publicText:text,gmNotes:notes},t('Session copy saved','Копия сессии сохранена'));}}>
    <label>{t('Handout title','Название материала')}<input required maxLength={120} value={title} onChange={e=>setTitle(e.target.value)}/></label>
    <label>{t('Player text','Текст для игроков')}<textarea maxLength={16000} rows={4} value={text} onChange={e=>setText(e.target.value)}/></label>
    <label>{t('Private GM notes','Закрытые заметки ведущего')}<textarea maxLength={16000} rows={3} value={notes} onChange={e=>setNotes(e.target.value)}/></label>
    <button disabled={busy}>{t('Save session copy','Сохранить копию сессии')}</button>
    {(copy.kind==='CLUE'||copy.kind==='NOTE'||copy.kind==='DOCUMENT')&&<button type="button" disabled={busy||!title.trim()} onClick={()=>void savePersonal({
      kind:copy.kind as 'CLUE'|'NOTE'|'DOCUMENT',title,publicText:text,gmNotes:'',...(copy.documentTemplate&&{documentTemplate:copy.documentTemplate}),
    })}>{t('Save player text to personal library','Сохранить текст для игроков в личную библиотеку')}</button>}
    <Audience value={audience} change={setAudience} members={members} t={t}/>
    <div className="live-library-actions">
      <button type="button" disabled={busy} onClick={()=>void write({type:'REVEAL',materialId:copy.id,audience},t('Audience updated','Аудитория обновлена'))}>{t('Apply audience','Применить аудиторию')}</button>
      <button type="button" disabled={busy} onClick={()=>void write({type:'ARCHIVE_MATERIAL',materialId:copy.id,archived:true},t('Removed from the session','Убрано из сессии'))}>{t('Remove from session','Убрать из сессии')}</button>
    </div>
  </form>;
}
type ManualItem={title:string;description:string;quantity:number};
function QuickEntry({t,view,busy,disabledMap,sheets,tokens,recipient,setRecipient,write,saveItem,saveItemDraft,saveNpc,onQuickNpc,attach}:{
  t:Translate;view:DirectorView|null;busy:boolean;disabledMap:boolean;sheets:Cards;tokens:PublicToken[];recipient:string;setRecipient:(id:string)=>void;
  write:Edit;saveItem:(value:ManualItem)=>Promise<boolean>;saveItemDraft:(value:ManualItem)=>Promise<boolean>;
  saveNpc:(token:PublicToken,includeNote:boolean)=>Promise<boolean>;onQuickNpc?:()=>void;attach:(token:PublicToken)=>Promise<boolean>;
}){
  const [mode,setMode]=useState<'clue'|'note'|'document'|'item'|'sheet'|'npc'>('clue'),[draft,setDraft]=useState(quickNote),[audience,setAudience]=useState<AdventureAudience>({scope:'GM'});
  const [item,setItem]=useState({title:'',description:'',quantity:1}),[tokenId,setTokenId]=useState('');
  const [includeNote,setIncludeNote]=useState(false);
  const token=tokens.find(x=>x.id===tokenId);
  const itemValid=Boolean(item.title.trim())&&Number.isInteger(item.quantity)&&item.quantity>=1&&item.quantity<=1000;
  const handout=mode==='clue'?{kind:'CLUE' as const,title:t('Clue title','Название улики'),text:t('Clue text','Текст улики'),save:t('Save clue','Сохранить улику'),saved:t('Clue saved','Улика сохранена')}
    :mode==='note'?{kind:'NOTE' as const,title:t('Note title','Название заметки'),text:t('Note text','Текст заметки'),save:t('Save note','Сохранить заметку'),saved:t('Note saved','Заметка сохранена')}
    :mode==='document'?{kind:'DOCUMENT' as const,title:t('Document title','Название документа'),text:t('Document text','Текст документа'),save:t('Save document','Сохранить документ'),saved:t('Document saved','Документ сохранён')}:null;
  return <>
    {onQuickNpc&&<button type="button" disabled={busy||disabledMap} onClick={onQuickNpc}>{t('Create NPC on map','Создать NPC на карте')}</button>}
    <label>{t('New session entry','Новая запись сессии')}<select value={mode} onChange={e=>{setMode(e.target.value as typeof mode);setAudience({scope:'GM'});}}>
      <option value="clue">{t('Text clue','Текстовая улика')}</option><option value="note">{t('Session note','Заметка сессии')}</option>
      <option value="document">{t('Document','Документ')}</option><option value="item">{t('Manual item','Ручной предмет')}</option>
      <option value="sheet">{t('Manual character sheet','Ручной лист персонажа')}</option>
      <option value="npc">{t('Save token as NPC','Сохранить токен как NPC')}</option></select></label>
    {handout&&<form className="live-library-form" onSubmit={e=>{
      e.preventDefault();
      void write({type:'CREATE_HANDOUT',kind:handout.kind,id:draft.id,title:draft.title,publicText:draft.body,gmNotes:draft.notes,audience},handout.saved)
        .then(ok=>{if(ok){setDraft(quickNote());setAudience({scope:'GM'});}});
    }}>
      <label>{handout.title}<input required maxLength={120} value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/></label>
      <label>{handout.text}<textarea required rows={4} maxLength={16000} value={draft.body} onChange={e=>setDraft({...draft,body:e.target.value})}/></label>
      <label>{t('Private GM notes','Закрытые заметки ведущего')}<textarea rows={3} maxLength={16000} value={draft.notes} onChange={e=>setDraft({...draft,notes:e.target.value})}/></label>
      <Audience value={audience} change={setAudience} members={view?.members??[]} t={t}/>
      <button disabled={busy||!view||!draft.title.trim()||!draft.body.trim()}>{handout.save}</button>
    </form>}
    {mode==='item'&&<form className="live-library-form" onSubmit={e=>{e.preventDefault();void saveItem(item).then(ok=>{if(ok)setItem({title:'',description:'',quantity:1});});}}>
      <label>{t('Manual item name','Название ручного предмета')}<input required maxLength={80} value={item.title} onChange={e=>setItem({...item,title:e.target.value})}/></label>
      <label>{t('Manual item description','Описание ручного предмета')}<textarea rows={4} maxLength={2000} value={item.description} onChange={e=>setItem({...item,description:e.target.value})}/></label>
      <label>{t('Quantity','Количество')}<input type="number" min={1} max={1000} value={item.quantity||''} onChange={e=>setItem({...item,quantity:e.target.valueAsNumber||0})}/></label>
      <label>{t('Item destination','Куда добавить предмет')}<select value={recipient} onChange={e=>setRecipient(e.target.value)}><option value="">{t('On the map','На карту')}</option>
        {sheets.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      {!sheets.length&&<button type="button" onClick={()=>setMode('sheet')}>{t('Attach a sheet first to give an item directly','Привязать лист для выдачи персонажу')}</button>}
      <button disabled={busy||disabledMap||!itemValid}>{recipient?t('Create and give','Создать и выдать'):t('Create and place','Создать и разместить')}</button>
      <button type="button" disabled={busy||!itemValid} onClick={()=>void saveItemDraft(item)}>{t('Save as personal item draft','Сохранить черновик предмета')}</button>
    </form>}
    {mode==='sheet'&&<form className="live-library-form" onSubmit={e=>{e.preventDefault();if(token)void attach(token);}}>
      <label>{t('Existing scene token','Токен на сцене')}<select value={tokenId} onChange={e=>setTokenId(e.target.value)}><option value="">{t('Select a token','Выберите токен')}</option>
        {tokens.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <button disabled={busy||disabledMap||!token}>{t('Attach manual sheet','Привязать ручной лист')}</button>
    </form>}
    {mode==='npc'&&<form className="live-library-form" onSubmit={e=>{e.preventDefault();if(token)void saveNpc(token,includeNote);}}>
      <label>{t('Existing scene token','Токен на сцене')}<select value={tokenId} onChange={e=>{setTokenId(e.target.value);setIncludeNote(false);}}>
        <option value="">{t('Select a token','Выберите токен')}</option>
        {tokens.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}
      </select></label>
      {token?.gmNote&&<label><input type="checkbox" checked={includeNote} onChange={e=>setIncludeNote(e.target.checked)}/>
        {t('Include the GM note in the private copy','Включить заметку ведущего в закрытую копию')}</label>}
      <p>{t('The copy keeps the token name and portrait. Its live resources and ownership stay in this scene.',
        'В копию перейдут имя и портрет. Текущие ресурсы и владелец останутся на сцене.')}</p>
      <button disabled={busy||!token}>{t('Save NPC to personal library','Сохранить NPC в личную библиотеку')}</button>
    </form>}
  </>;
}
