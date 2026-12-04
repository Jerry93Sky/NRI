import { useRef,useState } from 'react';
import { questStages,type CardLayout,type DirectorView } from '@nri/contracts/campaign-adventures';
import { AudiencePicker,validAudience,type DraftAudience } from './AudiencePicker';
import { term,type Translate,type Edit } from './labels';

export function LayoutFields({layout,onSave,t}:{layout:CardLayout|null;onSave:(v:CardLayout|null)=>void;t:Translate}){
  const [values,set]=useState<CardLayout>(layout??{x:5,y:5,width:32,height:30,order:1});
  const valid=values.x+values.width<=100 && values.y+values.height<=100;
  const labels={x:'X %',y:'Y %',width:t('Width %','Ширина %'),height:t('Height %','Высота %'),order:t('Order','Порядок')};
  return <details><summary>{t('Lobby card','Карточка в лобби')}</summary>
    <form className="adv-layout-form" onSubmit={e=>{e.preventDefault();if(valid)onSave(values);}}>
      {(Object.keys(labels) as Array<keyof CardLayout>).map(k=><label key={k}>{labels[k]}<input type="number" step={1}
        min={k==='width'||k==='height'?10:0} max={k==='x'||k==='y'?90:100} required value={values[k]}
        onChange={e=>set({...values,[k]:Number(e.target.value)})}/></label>)}
      <button disabled={!valid}>{layout?t('Save layout','Сохранить расположение'):t('Place on lobby board','Разместить в лобби')}</button>
      {layout&&<button type="button" onClick={()=>onSave(null)}>{t('Remove from board','Убрать со стола')}</button>}
    </form></details>;
}
export function MaterialEditor({material:m,members,version,edit,t}:{version:number;material:DirectorView['materials'][number];members:DirectorView['members'];edit:Edit;t:Translate}){
  const [audience,setAudience]=useState<DraftAudience>(m.audience);
  const [stage,setStage]=useState(m.stage??'UNAVAILABLE'),[goals,setGoals]=useState(m.goals.join('\n'));
  const baseline=useRef<number|null>(null);
  const mark=()=>{baseline.current??=version;};
  const submit:Edit=async action=>{
    const saved=await edit(action,baseline.current??version);
    baseline.current=null;
    return saved;
  };
  const validated=validAudience(audience);
  return <article className="adv-sheet" data-testid="director-material" onChangeCapture={mark}>
    <small>{term(m.kind,t)}</small><h3>{m.title}</h3>
    {m.image&&<img src={m.image} alt={m.title}/>}
    <p>{m.publicText}</p>
    {m.gmNotes&&<aside><strong>{t('GM notes','Заметки ведущего')}</strong><p>{m.gmNotes}</p></aside>}
    {m.details&&<p>{m.details}</p>}
    {!!m.spawns.length&&<p>{t('Player starting positions','Стартовые позиции игроков')} · {m.spawns.map(p=>p.label+' ('+p.x+', '+p.y+')').join(' · ')}</p>}
    {m.kind==='ENCOUNTER'&&<button disabled={m.launched} onClick={()=>void submit({type:'LAUNCH',materialId:m.id})}>
      {m.launched?t('Encounter launched','Столкновение запущено'):t('Launch encounter','Запустить столкновение')}</button>}
    {m.stage&&<form onSubmit={e=>{e.preventDefault();void submit({type:'QUEST',materialId:m.id,stage,goals:goals.split('\n').map(l=>l.trim()).filter(Boolean)});}}>
      <label>{t('Quest status','Состояние задания')}<select value={stage} onChange={e=>setStage(e.target.value as typeof stage)}>
        {questStages.map(s=><option key={s} value={s}>{term(s,t)}</option>)}</select></label>
      <label>{t('GM objectives · one per line','Цели ведущего · по одной на строку')}<textarea value={goals} maxLength={12000} onChange={e=>setGoals(e.target.value)}/></label>
      <button>{t('Save quest','Сохранить задание')}</button></form>}
    <AudiencePicker value={audience} onChange={setAudience} members={members} t={t}/>
    <button disabled={!validated} onClick={()=>validated&&void submit({type:'REVEAL',materialId:m.id,audience:validated})}>
      {t('Apply audience','Применить доступ')}</button>
    <LayoutFields key={JSON.stringify(m.layout)} layout={m.layout} t={t} onSave={layout=>void submit({type:'LAYOUT',materialId:m.id,layout})}/>
  </article>;
}
