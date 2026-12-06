import {useEffect,useRef,useState,type FormEvent} from 'react';
import type {CreateTokenInput} from '@nri/contracts';
import type {CampaignAsset} from './models';

type Draft=Pick<CreateTokenInput,'name'|'gmNote'|'resources'|'imageAssetId'>;
export function QuickNpc({ru,assets,close,choose}:{ru:boolean;assets:CampaignAsset[];close:()=>void;choose:(draft:Draft,file:File|null)=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [values,setValues]=useState(false);
  useEffect(()=>{const node=dialog.current;node?.showModal();return()=>node?.close();},[]);
  const t=(r:string,e:string)=>ru?r:e;
  function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const data=new FormData(e.currentTarget);
    const name=String(data.get('name')??'').trim();
    if(!name)return;
    const imageAssetId=String(data.get('art')??'')||null;
    const file=data.get('upload');
    const resource=(i:number)=>{
      const label=String(data.get('resource'+i)??'').trim();
      const maximum=Number(data.get('max'+i)??0);
      return {label:label||t('Ресурс ','Resource ')+i,maximum,current:maximum,visible:Boolean(label)};
    };
    choose({name,gmNote:String(data.get('note')??'').trim(),imageAssetId,
      ...(values&&{resources:[resource(1),resource(2)]})},file instanceof File&&file.size>0?file:null);
  }
  return <dialog ref={dialog} className="settings-dialog quick-npc-dialog" aria-label={t('Быстрый NPC','Quick NPC')}
    onCancel={e=>{e.preventDefault();close();}}>
    <form onSubmit={submit}>
      <h2>{t('Быстрый NPC','Quick NPC')}</h2>
      <label>{t('Имя NPC','NPC name')}<input name="name" required maxLength={48} autoFocus/></label>
      <label>{t('Изображение токена','Token artwork')}<select name="art"><option value="">{t('Цветной жетон','Coloured token')}</option>
        {assets.filter(a=>a.category==='TOKEN'||a.category==='PORTRAIT').map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
      <label>{t('Или загрузите изображение','Or upload an image')}<input type="file" name="upload" accept="image/png,image/jpeg,image/webp"/></label>
      <details onToggle={e=>setValues(e.currentTarget.open)}>
        <summary>{t('Ресурсы и заметка ведущего','Resources and GM note')}</summary>
        {[1,2].map(n=><div className="quick-npc-resource" key={n}>
          <label>{t('Ресурс ','Resource ')+n}<input name={'resource'+n} maxLength={24}/></label>
          <label>{t('Начальный максимум ','Starting maximum ')+n}<input name={'max'+n} type="number" step={1} min={0} max={9999} defaultValue={0}/></label>
        </div>)}
        <label>{t('Заметка ведущего','GM note')}<textarea name="note" maxLength={4000} rows={3}/></label>
      </details>
      <div className="quick-npc-actions">
        <button type="button" className="quiet-button" onClick={close}>{t('Отмена','Cancel')}</button>
        <button type="submit" className="button primary">{t('Указать место на карте','Choose map position')}</button>
      </div>
    </form>
  </dialog>;
}
