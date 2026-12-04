import {useMemo,useState} from 'react';
import type {AdventureDocument} from '@nri/contracts/adventures';
import type {StorySelection,Translate} from './graphModel';

export function StoryIndex({doc,selection,onSelect,t}:{
  doc:AdventureDocument; selection:StorySelection; onSelect:(value:StorySelection)=>void; t:Translate;
}){
  const [query,setQuery]=useState('');
  const term=query.trim().toLocaleLowerCase();
  const names=useMemo(()=>new Map(doc.nodes.map(node=>[node.id,node.title])),[doc.nodes]);
  const nodes=doc.nodes.filter(node=>(node.title+' '+node.chapter).toLocaleLowerCase().includes(term));
  const results=term?doc.edges.filter(edge=>[edge.title,edge.condition,names.get(edge.from),names.get(edge.to)].join(' ').toLocaleLowerCase().includes(term)):[];
  return <>
    <input type="search" aria-label={t('Find nodes or transitions','Поиск узлов и переходов')} placeholder={t('Find nodes or transitions','Поиск узлов и переходов')} value={query} onChange={event=>setQuery(event.target.value)}/>
    {nodes.map((node,index)=><div key={node.id}>{node.chapter&&nodes[index-1]?.chapter!==node.chapter&&<small>{node.chapter}</small>}
      <button aria-pressed={selection.nodes.includes(node.id)} onClick={()=>onSelect({nodes:[node.id],edge:null})}>{node.title||'…'}</button></div>)}
    {results.map(edge=><div key={edge.id}><button aria-pressed={selection.edge===edge.id} onClick={()=>onSelect({nodes:[],edge:edge.id})}>
      <strong>{edge.title}</strong><br/>{names.get(edge.from)} → {names.get(edge.to)}{edge.condition&&<small>{edge.condition}</small>}
    </button></div>)}
    {term&&!nodes.length&&!results.length&&<p role="status">{t('No matching nodes or transitions','Узлы и переходы не найдены')}</p>}
  </>;
}
