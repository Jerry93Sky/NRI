import {useState} from 'react';
import {styleSchema,presetsSchema,type Preset} from '@nri/contracts';
import type {PublicToken} from '@nri/contracts';

export function TokenAppearance({token,ru,scope,save}:{token:PublicToken;ru:boolean;scope:string;save:(token:PublicToken,patch:Partial<PublicToken>)=>void}){
  const key='everdoor.token.styles.'+scope;
  const [presets,setPresets]=useState<Preset[]>(()=>{try{return presetsSchema.parse(JSON.parse(localStorage.getItem(key)??'[]'));}catch{return [];}});
  const [name,setName]=useState(''),[error,setError]=useState('');
  function persist(next:Preset[]){try{localStorage.setItem(key,JSON.stringify(next));setPresets(next);setError('');}catch{setError(ru?'Не удалось сохранить на устройстве':'Could not save on this device');}}
  const preset=presets.find(p=>p.name===name.trim());
  return <details><summary>{ru?'Вид и маркеры':'Appearance and markers'}</summary>
    <label>{ru?'Видимый маркер':'Visible marker'} <input key={token.version+'marker'} maxLength={24} defaultValue={token.marker??''} onBlur={e=>{if(e.target.value!==(token.marker??''))save(token,{marker:e.target.value});}}/></label>
    <label>{ru?'Радиус ауры в клетках':'Aura radius in cells'} <input key={token.version+'aura'} type="number" min="0" max="32" step=".25" defaultValue={token.auraRadius??0} onBlur={e=>{const value=e.target.valueAsNumber;if(Number.isFinite(value)&&value>=0&&value<=32&&value!==(token.auraRadius??0))save(token,{auraRadius:value});}}/></label>
    <label><input type="checkbox" checked={token.showName} onChange={e=>save(token,{showName:e.target.checked})}/>{ru?'Показывать имя':'Show name'}</label>
    <label>{ru?'Шаблон вида на устройстве':'Appearance preset on this device'} <input list="token-styles" maxLength={48} value={name} onChange={e=>setName(e.target.value)}/></label>
    <datalist id="token-styles">{presets.map(p=><option key={p.name} value={p.name}/>)}</datalist>
    <button disabled={!name.trim()||(!preset&&presets.length>=32)} onClick={()=>persist([...presets.filter(p=>p!==preset),{name:name.trim(),style:styleSchema.parse({...token,marker:token.marker??'',auraRadius:token.auraRadius??0})}])}>{ru?'Сохранить вид':'Save appearance'}</button>
    {preset&&<><button onClick={()=>save(token,preset.style)}>{ru?'Применить вид':'Apply appearance'}</button><button onClick={()=>persist(presets.filter(p=>p!==preset))}>{ru?'Удалить шаблон':'Delete preset'}</button></>}
    {error&&<span role="alert">{error}</span>}
  </details>;
}
