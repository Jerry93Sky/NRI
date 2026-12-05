import {useEffect,useRef,useState} from 'react';
import {areaKinds,isArea,type AreaKind,type PublicSceneObject,type PublicToken} from '@nri/contracts';
import {api} from '../../services/api';

export function AreaTools({ru,sceneId,objects,tokens,canCreate,add,change,remove}:{
  ru:boolean;sceneId:string;objects:PublicSceneObject[];tokens:PublicToken[];canCreate:boolean;
  add:(kind:AreaKind)=>Promise<PublicSceneObject|undefined>;change:(o:PublicSceneObject,patch:Partial<PublicSceneObject>)=>void;
  remove:(o:PublicSceneObject)=>void;
}){
  const [kind,setKind]=useState<AreaKind>('AREA_CIRCLE'),[id,setId]=useState('');
  const [preview,setPreview]=useState(''),[busy,setBusy]=useState(false);
  const request=useRef(0);
  const names=ru?['Окружность','Квадрат','Прямоугольник','Конус','Линия']:['Circle','Square','Rectangle','Cone','Line'];
  const areas=objects.filter(o=>isArea(o.kind)),current=areas.find(o=>o.id===id);
  useEffect(()=>{setPreview('');request.current++;return()=>{request.current++;};},[id,current?.version,tokens]);
  async function targets(){
    if(!current)return;
    const seq=++request.current;
    try{
      const data=await api<{targets:{id:string;name:string}[]}>('/api/scenes/'+sceneId+'/areas/preview',{method:'POST',body:JSON.stringify({objectId:current.id,expectedVersion:current.version})});
      if(seq===request.current)setPreview(data.targets.map(t=>t.name).join(', ')||(ru?'Целей нет':'No targets'));
    }catch{if(seq===request.current)setPreview(ru?'Обновите область и повторите проверку':'Refresh the area and try again');}
  }
  return <details className="area-tools table-disclosure"><summary>{ru?'Области воздействия':'Effect areas'}</summary>
    <div className="area-controls">
    <label>{ru?'Форма':'Shape'} <select value={kind} onChange={e=>setKind(e.target.value as AreaKind)}>{areaKinds.map((k,i)=><option key={k} value={k}>{names[i]}</option>)}</select></label>
    <button disabled={!canCreate||busy} onClick={async()=>{setBusy(true);try{const created=await add(kind);if(created)setId(created.id);}finally{setBusy(false);}}}>{ru?'Разместить область':'Place area'}</button>
    {!!areas.length&&<label>{ru?'Область':'Area'} <select value={current?.id??''} onChange={e=>setId(e.target.value)}><option value="">—</option>{areas.map((a,i)=><option key={a.id} value={a.id}>{names[areaKinds.indexOf(a.kind as AreaKind)]} · {i+1}</option>)}</select></label>}
    {current&&<><button disabled={current.locked} onClick={()=>change(current,{rotation:(current.rotation+15)%360})}>{ru?'Повернуть на 15°':'Rotate 15°'}</button>
      <button onClick={()=>void targets()}>{ru?'Проверить цели':'Preview targets'}</button>
      <button disabled={current.locked} onClick={()=>remove(current)}>{ru?'Удалить область':'Delete area'}</button>
      <output>{preview}</output></>}
    </div>
  </details>;
}
