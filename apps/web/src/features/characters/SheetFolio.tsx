import {useEffect,useRef,useState} from 'react';
import {sheetProfileSchema,type SheetProfile} from '@nri/contracts/sheet-profile';
import {api} from '../../services/api';

async function portrait(file:File){
  if(file.size>8*1024*1024)throw Error('IMAGE_LIMIT');
  const bitmap=await createImageBitmap(file);
  try{
    const c=document.createElement('canvas'),s=Math.min(1,256/Math.max(bitmap.width,bitmap.height));
    c.width=Math.max(1,Math.round(bitmap.width*s));c.height=Math.max(1,Math.round(bitmap.height*s));
    c.getContext('2d')!.drawImage(bitmap,0,0,c.width,c.height);
    return c.toDataURL('image/webp',.78);
  }finally{bitmap.close();}
}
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
    <fieldset disabled={busy||retry||archived}><label>{t('Биография','Biography')}<textarea maxLength={8000} rows={7} value={draft.biography} onChange={e=>setDraft({...draft,biography:e.target.value})}/></label>
    <label>{t('Портрет персонажа','Character portrait')}<input type="file" accept="image/png,image/webp,image/jpeg" onChange={async e=>{
      const file=e.target.files?.[0];if(!file)return;setBusy(true);
      try{const image=await portrait(file);if(alive.current)setDraft(v=>({...v,portrait:image}));}
      catch{if(alive.current)setError(t('Не удалось прочитать изображение. Максимум 8 МБ.','Could not read the image. Maximum 8 MB.'));}finally{if(alive.current)setBusy(false);}
    }}/></label>{draft.portrait&&<><img className="sheet-portrait" src={draft.portrait} alt={t('Портрет','Portrait')}/><button type="button" onClick={()=>setDraft({...draft,portrait:null})}>{t('Убрать портрет','Remove portrait')}</button></>}
    <label>{t('Колонки листа','Sheet columns')}<select value={draft.columns} onChange={e=>setDraft({...draft,columns:e.target.value==='2'?2:1})}><option value="1">1</option><option value="2">2</option></select></label></fieldset>
    <button className="button primary" disabled={busy||archived||JSON.stringify(draft)===JSON.stringify(profile)} onClick={()=>void save()}>{retry?t('Повторить сохранение','Retry save'):t('Сохранить досье','Save profile')}</button>
    {error==='REVISION_CONFLICT'&&<button onClick={async()=>{try{const p=sheetProfileSchema.parse(await api(path+'/profile'));setDraft(p);saved(p);setError('');}catch(e){setError((e as Error).message);}}}>{t('Открыть сохранённую версию','Load saved profile')}</button>}
  </section>;
}
