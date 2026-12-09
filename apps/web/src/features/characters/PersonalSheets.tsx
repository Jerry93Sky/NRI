import { PersonalTemplates } from './CharacterWorkflow';
import { english,russian } from './characterCopy';
import './characterStudio.css';

export default function PersonalSheets({language,id,viewerId}:{language:'en'|'ru';id:string|null;viewerId?:string | undefined}) {
  const copy=language==='ru'?russian:english;
  return <section className="character-studio character-collection" aria-label={copy.library}>
    <h1>{copy.library}</h1>
    <PersonalTemplates campaignId="" canManage copy={copy} initialId={id} viewerId={viewerId} onSelect={next=>{location.hash=next?'characters/'+next:'characters';}}/>
  </section>;
}
