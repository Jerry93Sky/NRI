import {useEffect,useRef,useState} from 'react';
import {sheetProfileSchema,type SheetProfile} from '@nri/contracts/sheet-profile';
import {api} from '../../services/api';
import { CharacterImageEditor } from './CharacterImageEditor';
export function SheetFolio({path,profile,ru,saved,archived}:{path:string;profile:SheetProfile;ru:boolean;saved:(p:SheetProfile)=>void;archived:boolean}){
  const [draft,setDraft]=useState(profile),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [retry,setRetry]=useState(false),[confirmed,setConfirmed]=useState(false);
  const alive=useRef(true);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false};},[]);
  const t=(r:string,e:string)=>ru?r:e;
  async function save(){
    setBusy(true);setError('');setConfirmed(false);
    try{const p=sheetProfileSchema.parse(await api(path+'/profile',{method:'PATCH',recoverable:true,body:JSON.stringify(draft)}));
      saved(p);
      if(alive.current){setDraft(p);setRetry(false);setConfirmed(true);}
    }catch(e){if(alive.current){setError((e as Error).message);setRetry((e as Error).message==='OUTCOME_UNKNOWN');}}
    finally{if(alive.current)setBusy(false);}
  }
  return <section className="sheet-folio">
    {confirmed&&JSON.stringify(draft)===JSON.stringify(profile)&&<p role="status">{t('Досье сохранено','Profile saved')}</p>}
    {error&&<p role="alert">{error}</p>}
    <fieldset disabled={busy||retry||archived} data-workspace-dirty={JSON.stringify(draft)!==JSON.stringify(profile)}>
    <label>{t('Биография','Biography')}<textarea maxLength={8000} rows={7} value={draft.biography} onChange={e=>setDraft({...draft,biography:e.target.value})}/></label>
    <CharacterImageEditor portrait={draft.portrait} tokenImage={draft.tokenImage} ru={ru} disabled={busy||retry||archived}
      onChange={images=>setDraft(value=>({...value,...images}))}/>
    <label>{t('Колонки листа','Sheet columns')}<select value={draft.columns} onChange={e=>setDraft({...draft,columns:e.target.value==='2'?2:1})}><option value="1">1</option><option value="2">2</option></select></label></fieldset>
    <button className="button primary" disabled={busy||archived||JSON.stringify(draft)===JSON.stringify(profile)} onClick={()=>void save()}>{retry?t('Повторить сохранение','Retry save'):t('Сохранить досье','Save profile')}</button>
    {error==='REVISION_CONFLICT'&&<button onClick={async()=>{try{const p=sheetProfileSchema.parse(await api(path+'/profile'));setDraft(p);saved(p);setError('');}catch(e){setError((e as Error).message);}}}>{t('Открыть сохранённую версию','Load saved profile')}</button>}
  </section>;
}
