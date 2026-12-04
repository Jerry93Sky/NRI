import { useEffect,useState } from 'react';
import { campaignCopyRevisionSchema,type CampaignCopyRevision } from '@nri/contracts/campaign-adventures';
import { api } from '../../services/api';
import { DocumentPreview } from '../master-studio/DocumentPreview';
import type { Translate } from './labels';
export function CopyHistory({path,version,onRestore,t}:{path:string;version:number;onRestore:(revision:CampaignCopyRevision)=>Promise<boolean>;t:Translate}){
  const [open,setOpen]=useState(false),[items,setItems]=useState<CampaignCopyRevision[]>([]),[selected,select]=useState(0),[error,setError]=useState(false);
  useEffect(()=>{
    if(!open)return;
    const controller=new AbortController();
    setError(false);
    void api<{history:unknown}>(path,{signal:controller.signal}).then(response=>{
      if(!controller.signal.aborted)setItems(campaignCopyRevisionSchema.array().parse(response.history).reverse());
    }).catch(()=>{if(!controller.signal.aborted)setError(true);});
    return ()=>controller.abort();
  },[open,path,version]);
  const current=items.find(r=>r.version===selected)??items[0];
  return <details onToggle={e=>setOpen(e.currentTarget.open)}><summary>{t('Campaign copy history','История копии в кампании')}</summary>
    {error?<p>{t('History is unavailable.','История недоступна.')}</p>:current&&<><label>{t('Previous version','Предыдущая версия')}<select value={current.version} onChange={e=>select(Number(e.target.value))}>
      {items.map(r=><option key={r.version} value={r.version}>v{r.version} · {r.title}</option>)}</select></label>
      <DocumentPreview title={current.title} text={current.publicText} template={current.documentTemplate}/>
      {current.gmNotes&&<aside>{current.gmNotes}</aside>}<p>{t('Restoring creates a new revision for the current recipients. The latest eight edits are available.','Восстановление создаёт новую редакцию для текущих получателей. Доступны восемь последних изменений.')}</p>
      <button onClick={()=>void onRestore(current)}>{t('Restore as new revision','Восстановить новой редакцией')}</button></>}
  </details>;
}
