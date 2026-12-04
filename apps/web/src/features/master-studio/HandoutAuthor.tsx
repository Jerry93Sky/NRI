import { useRef, useState } from 'react';
import { documentTemplates, type MaterialDocument } from '@nri/contracts/master-studio';
import { DocumentPreview, templateNames } from './DocumentPreview';
import type { Localize } from './materialLabels';

export function HandoutAuthor({d,change,t}:{d:MaterialDocument;change:(p:Partial<MaterialDocument>)=>void;t:Localize}) {
  const input=useRef<HTMLTextAreaElement>(null),[preview,setPreview]=useState(true);
  function insert(prefix:string,suffix='') {
    const field=input.current;if(!field)return;
    const start=field.selectionStart,end=field.selectionEnd;
    const at=suffix?start:d.publicText.lastIndexOf('\n',start-1)+1;
    const text=d.publicText.slice(0,at)+prefix+d.publicText.slice(at,end)+suffix+d.publicText.slice(end);
    if(text.length>16000)return;
    change({publicText:text});requestAnimationFrame(()=>{field.focus();field.setSelectionRange(start+prefix.length,end+prefix.length)});
  }
  return <section className="ms-writing" id="ms-story"><div className="ms-row"><label>{t('Шаблон документа','Document template')}
    <select aria-label={t('Шаблон документа','Document template')} value={d.documentTemplate??'NOTE'} onChange={e=>change({documentTemplate:e.target.value as MaterialDocument['documentTemplate']})}>
      {documentTemplates.map(k=><option key={k} value={k}>{t(templateNames[k][0],templateNames[k][1])}</option>)}</select></label>
    <button type="button" aria-pressed={preview} onClick={()=>setPreview(!preview)}>{t('Предпросмотр документа','Document preview')}</button></div>
    <div className={preview?'ms-writing-pair':''}><div><div className="ms-format">
      {([['# ','','Заголовок','Heading'],['- ','','Список','List'],['**','**','Жирный','Bold'],['*','*','Курсив','Italic']] as const).map(([prefix,suffix,ru,en])=><button type="button" key={ru} onClick={()=>insert(prefix,suffix)}>{t(ru,en)}</button>)}</div>
      <label>{t('Публичное описание','Public description')}<textarea aria-label={t('Публичное описание','Public description')} ref={input} rows={10} maxLength={16000} value={d.publicText} onChange={e=>change({publicText:e.target.value})}/></label>
    </div>{preview&&<DocumentPreview title={d.title} text={d.publicText} image={d.image} template={d.documentTemplate}/>}</div>
  </section>;
}
