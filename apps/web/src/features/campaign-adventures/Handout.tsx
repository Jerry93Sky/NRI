import type { PublicMaterial } from '@nri/contracts/campaign-adventures';
import { DocumentPreview } from '../master-studio/DocumentPreview';
import { term,type Translate } from './labels';
export function handoutTemplate(m:Pick<PublicMaterial,'kind'|'documentTemplate'>){
  return m.documentTemplate??(m.kind==='DOCUMENT'?'LETTER':m.kind==='QUEST'?'NOTICE':m.kind==='LOCATION'||m.kind==='MAP'?'TECHNICAL':m.kind==='EVENT'?'DIARY':'NOTE');
}
export function Handout({m,t}:{m:PublicMaterial;t:Translate}){
  return <section className="adv-reader"><small>{term(m.kind,t)}{m.personal?' · '+t('Shared privately','Личный материал'):''}{m.stage?' · '+term(m.stage,t):''}</small>
    <DocumentPreview title={m.title} text={m.publicText} image={m.image} template={handoutTemplate(m)}/></section>;
}
