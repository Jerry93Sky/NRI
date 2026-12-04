import {useEffect,useState} from 'react';
import {sceneShelfSchema,type SceneShelfEntries} from '@nri/contracts';
import type {Scene} from './models';

const blank={favorite:false,folder:'',category:'',opened:0};
export function SceneShelf({scope,scenes,current,open,ru}:{scope:string;scenes:Scene[];current:string;open:(s:Scene)=>void;ru:boolean}){
  const key='everdoor.scene-shelf.'+scope;
  const [book,setBook]=useState<SceneShelfEntries>(()=>{try{return sceneShelfSchema.parse(JSON.parse(localStorage.getItem(key)??'{}'));}catch{return {};}}),
    [query,setQuery]=useState(''),[mode,setMode]=useState('all'),[folder,setFolder]=useState(''),[category,setCategory]=useState(''),[localError,setLocalError]=useState(false);
  useEffect(()=>{if(current)setBook(b=>({...b,[current]:{...(b[current]??blank),opened:Date.now()}}));},[current]);
  useEffect(()=>{try{localStorage.setItem(key,JSON.stringify(book));setLocalError(false);}catch{setLocalError(true);}},[book,key]);
  const metadata=book[current]??blank;
  function edit(patch:Partial<typeof blank>){setBook(b=>({...b,[current]:{...(b[current]??blank),...patch}}));}
  const scoped=scenes.map(scene=>({scene,entry:book[scene.id]??blank}));
  const listed=scoped.filter(({scene,entry})=>(mode!=='favorites'||entry.favorite)&&(mode!=='recent'||entry.opened>0)&&(!folder||entry.folder===folder)&&(!category||entry.category===category)&&scene.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  if(mode==='recent')listed.sort((a,b)=>b.entry.opened-a.entry.opened);
  return <details className="scene-shelf"><summary>{ru?'Каталог сцен':'Scene catalog'}</summary>
    <input type="search" aria-label={ru?'Поиск сцен':'Search scenes'} placeholder={ru?'Поиск сцен':'Search scenes'} value={query} onChange={e=>setQuery(e.target.value)}/>
    <select aria-label={ru?'Показывать сцены':'Scene collection'} value={mode} onChange={e=>setMode(e.target.value)}><option value="all">{ru?'Все':'All'}</option><option value="favorites">{ru?'Избранное':'Favorites'}</option><option value="recent">{ru?'Недавние':'Recent'}</option></select>
    {(['folder','category'] as const).map(field=><select key={field} aria-label={field==='folder'?(ru?'Отобрать сцены по папке':'Filter scenes by folder'):(ru?'Отобрать сцены по категории':'Filter scenes by category')} value={field==='folder'?folder:category} onChange={e=>(field==='folder'?setFolder:setCategory)(e.target.value)}>
      <option value="">{field==='folder'?(ru?'Все папки':'All folders'):(ru?'Все категории':'All categories')}</option>
      {[...new Set(scoped.map(s=>s.entry[field]).filter(Boolean))].sort().map(v=><option key={v}>{v}</option>)}</select>)}
    <div>{listed.map(({scene})=><button key={scene.id} aria-pressed={scene.id===current} onClick={()=>open(scene)}>{scene.title}</button>)}</div>
    {!listed.length&&<small>{ru?'Нет подходящих сцен':'No matching scenes'}</small>}
    {current&&<fieldset><legend>{ru?'Мои настройки этой сцены':'My settings for this scene'}</legend>
      <label><input type="checkbox" checked={metadata.favorite} onChange={e=>edit({favorite:e.target.checked})}/>{ru?'В избранном':'Favorite scene'}</label>
      <label>{ru?'Папка':'Folder'} <input maxLength={48} value={metadata.folder} onChange={e=>edit({folder:e.target.value})}/></label>
      <label>{ru?'Категория':'Category'} <input maxLength={48} value={metadata.category} onChange={e=>edit({category:e.target.value})}/></label>
    </fieldset>}
    {localError&&<span role="alert">{ru?'Настройки сохраняются только до закрытия страницы':'Settings are available for this visit only'}</span>}
  </details>;
}
