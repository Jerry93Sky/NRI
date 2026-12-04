import { PersonalTemplates } from './CharacterWorkflow';
import { english,russian } from './characterCopy';
import './characterStudio.css';

export default function PersonalSheets({language,id}:{language:'en'|'ru';id:string|null}) {
  const copy=language==='ru'?russian:english;
  return <section className="character-studio" aria-label={copy.library} style={{padding:'clamp(1rem, 3vw, 3rem)',maxWidth:1040,margin:'auto'}}>
    <h1>{copy.library}</h1>
    <PersonalTemplates campaignId="" canManage copy={copy} initialId={id} onSelect={next=>{location.hash=next?'characters/'+next:'characters';}}/>
  </section>;
}
