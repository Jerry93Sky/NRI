import {useState} from 'react';
import { InstrumentIcon } from '../experience/InstrumentIcon';
import {assetKind,assetName,nodeIcon,type StoryAsset,type Translate} from './graphModel';
import {storyDragType} from './AdventureGraph';
export function AdventureLibrary({assets,attach,t}:{assets:StoryAsset[];attach:(key:string)=>void;t:Translate}){
  const [query,search]=useState(''),[kind,filter]=useState('ALL');
  const kinds=[...new Set(assets.map(a=>a.kind))];
  const matches=assets.filter(a=>(kind==='ALL'||a.kind===kind)&&a.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  return <section className="adv-library-pane"><label>{t('Find a material','Найти материал')}<input type="search" value={query} onChange={e=>search(e.target.value)}/></label>
    <label>{t('Filter by type','Фильтр по типу')}<select aria-label={t('Filter by type','Фильтр по типу')} value={kind} onChange={e=>filter(e.target.value)}><option value="ALL">{t('All materials','Все материалы')}</option>
      {kinds.map(k=><option key={k} value={k}>{assetName(k,t)}</option>)}</select></label>
    <p>{t('Drag onto a node to attach, or onto the canvas to create a node.','Перетащите на узел, чтобы прикрепить материал, или на холст, чтобы создать узел.')}</p>
    <ul>{matches.map(a=><li key={a.key}><button type="button" className="adv-asset" draggable aria-label={(a.kind==='MAP'&&!a.rawMap?t('Map material','Материал карты'):assetName(a.kind,t))+' · '+a.title}
      onDragStart={e=>{e.dataTransfer.effectAllowed='copy';e.dataTransfer.setData(storyDragType,a.key);}}
      onClick={()=>attach(a.key)}>
      {a.thumbnail?<img src={a.thumbnail} loading="lazy" alt="" draggable={false}/>:<span className="adv-asset-icon"><InstrumentIcon name={nodeIcon(assetKind[a.kind])}/></span>}
      <span><small>{a.rawMap?'Map Studio':assetName(a.kind,t)} · r{a.revision}</small><strong>{a.title}</strong></span></button></li>)}</ul>
    {!matches.length&&<p>{t('No matching materials.','Подходящие материалы не найдены.')}</p>}</section>;
}
