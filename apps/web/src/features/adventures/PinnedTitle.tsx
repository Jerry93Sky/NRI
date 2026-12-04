import {useEffect,useState} from 'react';
import type {MaterialPin,MaterialRow} from '@nri/contracts/master-studio';
import {api} from '../../services/api';
import type {Translate} from './graphModel';
export function PinnedTitle({pin,row,t}:{pin:MaterialPin;row:MaterialRow|undefined;t:Translate}){
  const [history,setHistory]=useState<{key:string;title:string}|null>(null);
  const key=pin.id+':'+pin.revision;
  useEffect(()=>{
    if(!row||row.revision===pin.revision)return;
    const controller=new AbortController();
    void api<{material:{title:string}}>('/api/master-studio/materials/'+pin.id+'/revisions/'+pin.revision,{signal:controller.signal})
      .then(({material})=>{if(!controller.signal.aborted)setHistory({key,title:material.title});})
      .catch(()=>{if(!controller.signal.aborted)setHistory({key,title:''});});
    return()=>controller.abort();
  },[pin.id,pin.revision,row?.revision]);
  const name=row?.revision===pin.revision?row.title:history?.key===key?history.title:null;
  return <>{name||t('Pinned material','Закреплённый материал')} · r{pin.revision}</>;
}
