import type { AdventureAudience,DirectorView } from '@nri/contracts/campaign-adventures';
import type { Translate } from './labels';
export type DraftAudience={scope:AdventureAudience['scope'];users?:string[]};
export function validAudience(draft:DraftAudience):AdventureAudience|null {
  if(draft.scope==='SELECTED')return draft.users?.length?{scope:'SELECTED',users:draft.users}:null;
  return {scope:draft.scope};
}
export function AudiencePicker({value,onChange,members,t}:{value:DraftAudience;onChange:(v:DraftAudience)=>void;members:DirectorView['members'];t:Translate}){
  return <fieldset className="adv-audience"><legend>{t('Audience','Аудитория')}</legend>
    <select aria-label={t('Audience','Аудитория')} value={value.scope} onChange={e=>onChange({scope:e.target.value as DraftAudience['scope'],users:[]})}>
      <option value="GM">{t('GM only','Только ведущие')}</option><option value="PARTY">{t('Whole party','Вся группа')}</option>
      <option value="SELECTED">{t('Selected players','Выбранные игроки')}</option>
    </select>
    {value.scope==='SELECTED' && (!members.length?<p>{t('Invite a player to share privately.','Для личного раскрытия пригласите игрока.')}</p>:
      members.map(member=><label key={member.id}><input type="checkbox" checked={value.users?.includes(member.id)??false}
        onChange={e=>onChange({scope:'SELECTED',users:e.target.checked?[...(value.users??[]),member.id]:value.users?.filter(id=>id!==member.id)??[]})}/>{member.name}</label>))}
  </fieldset>;
}
