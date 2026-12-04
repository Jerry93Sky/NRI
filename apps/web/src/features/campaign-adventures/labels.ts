import type { DirectorAction } from '@nri/contracts/campaign-adventures';
export type Language='ru'|'en';
export type Translate=(en:string,ru:string)=>string;
export type Edit=(action:DirectorAction,expectedVersion?:number)=>Promise<boolean>;
const terms:Record<string,[string,string]>={
  UNAVAILABLE:['Unavailable','Недоступно'],AVAILABLE:['Available','Доступно'],ACCEPTED:['Accepted','Принято'],
  IN_PROGRESS:['In progress','Выполняется'],COMPLETED:['Completed','Выполнено'],FAILED:['Failed','Провалено'],CANCELLED:['Cancelled','Отменено'],
  MAP:['Map','Карта'],LOCATION:['Location','Локация'],NPC:['NPC','Персонаж'],NPC_GROUP:['NPC group','Группа NPC'],
  QUEST:['Quest','Задание'],ENCOUNTER:['Encounter','Столкновение'],EVENT:['Event','Событие'],DIALOGUE:['Dialogue','Диалог'],
  NOTE:['Note','Заметка'],DOCUMENT:['Document','Документ'],IMAGE:['Image','Изображение'],CLUE:['Clue','Улика'],SITUATION:['Situation','Ситуация'],
};
export function term(key:string,t:Translate){const pair=terms[key];return pair?t(...pair):key;}
