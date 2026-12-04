import { useEffect,useRef,useState } from 'react';
import { questStages,type CardLayout,type DirectorView } from '@nri/contracts/campaign-adventures';
import { DocumentPreview,templateNames } from '../master-studio/DocumentPreview';
import { CopyHistory } from './CopyHistory';
import { Handout,handoutTemplate } from './Handout';
import { AudiencePicker,validAudience,type DraftAudience } from './AudiencePicker';
import { term,type Translate,type Edit } from './labels';

export function LayoutFields({layout,onSave,t,front=1}:{front?:number;layout:CardLayout|null;onSave:(v:CardLayout|null)=>void;t:Translate}){
  const saved=JSON.stringify(layout??{x:5,y:5,width:32,height:30,order:front});
  const [values,set]=useState<CardLayout>(()=>JSON.parse(saved));
  useEffect(()=>{set(JSON.parse(saved));},[saved]);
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
export function MaterialEditor({path,front,material:m,members,related,select,version,edit,t}:{path:string;front:number;related:DirectorView['materials'];select:(id:string)=>void;version:number;material:DirectorView['materials'][number];members:DirectorView['members'];edit:Edit;t:Translate}){
  const [title,setTitle]=useState(m.title),[publicText,setPublicText]=useState(m.publicText),[gmNotes,setNotes]=useState(m.gmNotes);
  useEffect(()=>{setTitle(m.title);setPublicText(m.publicText);setNotes(m.gmNotes);},[m.title,m.publicText,m.gmNotes]);
  const [template,setTemplate]=useState(handoutTemplate(m)),[preview,setPreview]=useState(false);
  useEffect(()=>setTemplate(handoutTemplate(m)),[m.documentTemplate,m.kind]);
  const [audience,setAudience]=useState<DraftAudience>(m.audience);
  const [stage,setStage]=useState(m.stage??'UNAVAILABLE'),[goals,setGoals]=useState(m.goals.join('\n'));
  const sourceAudience=JSON.stringify(m.audience);
  const sourceGoals=m.goals.join('\n');
  useEffect(()=>{setAudience(JSON.parse(sourceAudience));},[sourceAudience]);
  useEffect(()=>{setStage(m.stage??'UNAVAILABLE');setGoals(sourceGoals);},[m.stage,sourceGoals]);
  const baseline=useRef<number|null>(null);
  const mark=()=>{baseline.current??=version;};
  const submit:Edit=async action=>{
    const saved=await edit(action,baseline.current??version);
    baseline.current=null;
    return saved;
  };
  const [playerId,choosePlayer]=useState(''),[placement,choosePlacement]=useState('');
  const chosenPlayer=members.find(member=>member.id===playerId)?.id??members[0]?.id;
  const chosenPlacement=m.spawns.find(p=>p.id===placement)?.id??m.spawns[0]?.id;
  const validated=validAudience(audience);
  return <article className="adv-sheet" data-testid="director-material" onChangeCapture={mark}>
    <div className="adv-tool-row"><button aria-pressed={m.pinned} onClick={()=>void submit({type:'PIN',materialId:m.id,pinned:!m.pinned})}>
      {m.pinned?t('Unpin','Открепить'):t('Pin material','Закрепить')}</button>
      {m.audience.scope!=='PARTY'&&<button onClick={()=>void submit({type:'REVEAL',materialId:m.id,audience:{scope:'PARTY'}})}>{t('Share with party','Раскрыть группе')}</button>}</div>
    <Handout m={m} t={t}/>
    {m.gmNotes&&<aside><strong>{t('GM notes','Заметки ведущего')}</strong><p>{m.gmNotes}</p></aside>}
    {m.details&&<p>{m.details}</p>}
    {!!related.length&&<section aria-label={t('Related materials','Связанные материалы')}>
      <h4>{t('Related materials','Связанные материалы')}</h4><div className="adv-row">{related.map(link=>
        <button key={link.id} onClick={()=>select(link.id)}>{link.title}</button>)}</div></section>}
    <details><summary>{t('Edit campaign copy','Изменить копию в кампании')}</summary>
      <form onSubmit={e=>{e.preventDefault();void submit({type:'EDIT_MATERIAL',materialId:m.id,title,publicText,gmNotes,documentTemplate:template});}}>
        <label>{t('Campaign material title','Название материала кампании')}<input value={title} required maxLength={120} onChange={e=>setTitle(e.target.value)}/></label>
        <label>{t('Text for recipients','Текст для получателей')}<textarea value={publicText} maxLength={16000} onChange={e=>setPublicText(e.target.value)}/></label>
        <label>{t('Document style','Оформление документа')}<select value={template} onChange={e=>setTemplate(e.target.value as typeof template)}>{Object.entries(templateNames).map(([v,[ru,en]])=><option key={v} value={v}>{t(en,ru)}</option>)}</select></label>
        <button type="button" aria-expanded={preview} onClick={()=>setPreview(!preview)}>{t('Preview handout','Предпросмотр документа')}</button>
        {preview&&<DocumentPreview title={title} text={publicText} image={m.image} template={template}/>}
        <label>{t('Private campaign notes','Закрытые заметки кампании')}<textarea value={gmNotes} maxLength={16000} onChange={e=>setNotes(e.target.value)}/></label>
        {m.audience.scope!=='GM'&&<p>{t('Current recipients will see the revised title and text.','Текущие получатели увидят обновлённое название и текст.')}</p>}
        <button disabled={!title.trim()}>{t('Save campaign material','Сохранить материал кампании')}</button>
      </form></details>
    {m.historyCount>0&&<CopyHistory path={path+'/materials/'+m.id+'/history'} version={version} t={t} onRestore={r=>submit({type:'EDIT_MATERIAL',materialId:m.id,title:r.title,
      publicText:r.publicText,gmNotes:r.gmNotes,documentTemplate:r.documentTemplate??handoutTemplate({...m,documentTemplate:null})})}/>}
    {!!m.spawns.length&&<fieldset className="adv-audience"><legend>{t('Player starting positions','Стартовые позиции игроков')}</legend>
      <label>{t('Player','Игрок')}<select value={chosenPlayer??''} onChange={e=>choosePlayer(e.target.value)}>
        {!members.length&&<option value="">{t('Invite a player first','Сначала пригласите игрока')}</option>}
        {members.map(member=><option key={member.id} value={member.id}>{member.name}</option>)}</select></label>
      <label>{t('Starting position','Стартовая позиция')}<select value={chosenPlacement??''} onChange={e=>choosePlacement(e.target.value)}>
        {m.spawns.map(point=><option key={point.id} value={point.id}>{point.label} ({point.x}, {point.y})</option>)}</select></label>
      <button disabled={!chosenPlayer||!chosenPlacement} onClick={()=>chosenPlayer&&chosenPlacement&&void submit({type:'SPAWN_PLAYER',
        materialId:m.id,placementId:chosenPlacement,playerId:chosenPlayer})}>{t('Place player token','Разместить токен игрока')}</button>
    </fieldset>}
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
    <LayoutFields front={front} layout={m.layout} t={t} onSave={layout=>void submit({type:'LAYOUT',materialId:m.id,layout})}/>
  </article>;
}
