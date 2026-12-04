import type {MaterialDocument,MaterialRow} from '@nri/contracts/master-studio';
import {DocumentPreview} from './DocumentPreview';
import {labels,symbols,type Localize} from './materialLabels';
import './materialReader.css';

type Props={doc:MaterialDocument;rows:MaterialRow[];t:Localize};
export function MaterialReader({doc:d,rows,t}:Props) {
  if(['DOCUMENT','NOTE','CLUE','IMAGE','DIALOGUE'].includes(d.kind))return <DocumentPreview title={d.title} text={d.publicText} image={d.image} template={d.documentTemplate}/>;
  const pin=d.mapPins[0];
  const art=d.coverImage??d.image??(pin?'/api/master-studio/maps/'+pin.id+'/revisions/'+pin.revision+'/thumbnail?projection='+pin.projection:null);
  const links=d.links.map(p=>({pin:p,row:rows.find(r=>r.id===p.id)}));
  const mapName=t('Карта','Map');
  const sections=[{name:t('Внешность','Appearance'),value:d.appearance},{name:t('Биография','Biography'),value:d.biography},
    {name:t('Характер','Personality'),value:d.personality},{name:t('Мотивация','Motivation'),value:d.motivation},
    {name:t('Отношения','Relationships'),value:d.relationships}].filter(s=>s.value);
  return <article className={'ms-reader reader-'+d.kind.toLowerCase()}>
    <header>{art?<img alt="" src={art}/>:<span aria-hidden="true" className={'ms-symbol kind-'+d.kind}>{symbols[d.kind]}</span>}
      <div><small>{t(...labels[d.kind])}{d.folder?' · '+d.folder:''}</small><h2>{d.title}</h2>
      {d.role&&<strong>{d.role}</strong>}{d.publicText&&<p>{d.publicText}</p>}{!!d.tags.length&&<small>{d.tags.map(x=>'#'+x).join(' · ')}</small>}</div></header>
    {!!sections.length&&<dl>{sections.map(s=><div key={s.name}><dt>{s.name}</dt><dd>{s.value}</dd></div>)}</dl>}
    {!!d.goals.length&&<section><h3>{t('Цели','Objectives')}</h3><ul>{d.goals.map((v,i)=><li key={i}>{v}</li>)}</ul></section>}
    {!!d.mapPins.length&&<section><h3>{t('Карты места','Maps')}</h3><div className="ms-reader-links">{d.mapPins.map((m,i)=><a key={m.id} href={'#maps/'+m.id}>
      <img alt="" src={'/api/master-studio/maps/'+m.id+'/revisions/'+m.revision+'/thumbnail?projection='+m.projection}/>{mapName} {i+1} · v{m.revision} ↗</a>)}</div></section>}
    {d.characterPin&&<section><a href={'#characters/'+d.characterPin.id}>Character Studio · v{d.characterPin.revision} ↗</a></section>}
    {!!links.length&&<section><h3>{t('Связанные материалы','Related materials')}</h3><div className="ms-reader-links">{links.map(({pin,row})=><a key={pin.id} href={'#master-studio/'+pin.id}>
      <small>{row?t(...labels[row.kind]):t('Материал','Material')} · v{pin.revision}</small>{row?.title} ↗</a>)}</div></section>}
    {(d.gmNotes||d.locationSecrets)&&<details><summary>{t('Секреты ведущего','GM secrets')}</summary>{d.gmNotes&&<p>{d.gmNotes}</p>}{d.locationSecrets&&<p>{d.locationSecrets}</p>}</details>}
  </article>;
}
