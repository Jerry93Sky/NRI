import { Fragment } from 'react';
import { documentTemplates } from '@nri/contracts/master-studio';
import './documentPreview.css';

const styles = new Set<string>(documentTemplates);
export const templateNames = {
  LETTER:['Письмо','Letter'], DIARY:['Дневник','Diary'], NOTICE:['Объявление','Notice'],
  NOTE:['Записка','Note'], SCROLL:['Свиток','Scroll'], TECHNICAL:['Технический документ','Technical document'],
} as const;

function inline(text:string) {
  return text.split(/(\*\*[^*\n]+\*\*|\*[^*\n]+\*)/).map((part,i)=>
    part.startsWith('**')&&part.endsWith('**')?<strong key={i}>{part.slice(2,-2)}</strong>
    :part.startsWith('*')&&part.endsWith('*')?<em key={i}>{part.slice(1,-1)}</em>:<Fragment key={i}>{part}</Fragment>);
}
export function DocumentPreview({title,text,image,template}:{title:string;text:string;image?:string|null|undefined;template?:string|null|undefined}) {
  const blocks:{type:'p'|'h3'|'h4'|'ul';lines:string[]}[]=[];
  for(const line of text.split(/\r?\n/)){
    const value=line.trim();
    if(!value){blocks.push({type:'p',lines:[]});continue}
    const type=value.startsWith('## ')?'h4':value.startsWith('# ')?'h3':value.startsWith('- ')?'ul':'p';
    const body=value.replace(/^(#{1,2}|-) /,'');
    const last=blocks[blocks.length-1];
    if((type==='ul'||type==='p')&&last?.type===type)last.lines.push(body);
    else blocks.push({type,lines:[body]});
  }
  return <article className={'ms-handout sheet-'+(template&&styles.has(template)?template:'NOTE').toLowerCase()}>
    <h2>{title}</h2>{image&&<img src={image} alt="" loading="lazy"/>}
    {blocks.filter(b=>b.lines.length).map((block,i)=>{
      const Tag=block.type;
      return Tag==='ul'?<ul key={i}>{block.lines.map((s,j)=><li key={j}>{inline(s)}</li>)}</ul>:<Tag key={i}>{inline(block.lines.join(' '))}</Tag>;
    })}
  </article>;
}
