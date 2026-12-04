import type { DirectorAction } from '@nri/contracts/campaign-adventures';
export type Language='ru'|'en';
export type Translate=(en:string,ru:string)=>string;
export type Edit=(action:DirectorAction,expectedVersion?:number)=>Promise<boolean>;
const terms:Record<string,[string,string]>={
  UNAVAILABLE:['Unavailable','Недоступно'],AVAILABLE:['Available','Доступно'],ACCEPTED:['Accepted','Принято'],
  IN_PROGRESS:['In progress','Выполняется'],COMPLETED:['Completed','Выполнено'],FAILED:['Failed','Провалено'],CANCELLED:['Cancelled','Отменено'],
  sceneOrder:['Scene order','Порядок сцен'],title:['Title','Название'],revision:['Revision','Редакция'],publicText:['Public text','Открытый текст'],gmNotes:['GM notes','Заметки ведущего'],
  x:['Horizontal position','Положение по горизонтали'],y:['Vertical position','Положение по вертикали'],chapter:['Chapter','Глава'],kind:['Type','Тип'],
  from:['Departure','Откуда'],to:['Destination','Куда'],condition:['Condition','Условие'],description:['Description','Описание'],nodes:['Scenes','Сцены'],
  materials:['Linked materials','Связанные материалы'],startNodeId:['Starting scene','Стартовая сцена'],rulesPin:['Rules edition','Редакция правил'],
  cover:['Cover','Обложка'],tags:['Tags','Метки'],players:['Players','Игроки'],author:['Author','Автор'],duration:['Duration','Длительность'],
  visibility:['Visibility','Видимость'],image:['Artwork','Иллюстрация'],mapPins:['Map editions','Редакции карт'],documentTemplate:['Document style','Оформление'],
  characterSnapshot:['Character sheet','Лист персонажа'],characterPin:['Character edition','Редакция персонажа'],favorite:['Favorite','Избранное'],
  role:['Role','Роль'],motivation:['Motivation','Мотивация'],folder:['Folder','Папка'],goals:['Goals','Цели'],outcomes:['Outcomes','Последствия'],
  conditions:['Conditions','Условия'],actions:['Actions','Действия'],links:['References','Ссылки'],placements:['Placements','Расстановка'],
  locationSecrets:['Location secrets','Секреты места'],coverImage:['Location cover','Обложка локации'],archived:['Archive status','Архив'],appearance:['Appearance','Внешность'],biography:['Biography','Биография'],personality:['Personality','Характер'],
  relationships:['Relationships','Отношения'],subtype:['Subtype','Подтип'],
  RECAP:['Session recap','Итоги сессии'],MATERIAL:['Material','Материал'],SCENE:['Scene','Сцена'],TRANSITION:['Transition','Переход'],ADVENTURE:['Adventure','Приключение'],
  ADDED:['Added','Добавлено'],CHANGED:['Changed','Изменено'],REMOVED:['Removed','Удалено'],
  MAP:['Map','Карта'],LOCATION:['Location','Локация'],NPC:['NPC','Персонаж'],NPC_GROUP:['NPC group','Группа NPC'],
  QUEST:['Quest','Задание'],ENCOUNTER:['Encounter','Столкновение'],EVENT:['Event','Событие'],DIALOGUE:['Dialogue','Диалог'],
  NOTE:['Note','Заметка'],DOCUMENT:['Document','Документ'],IMAGE:['Image','Изображение'],CLUE:['Clue','Улика'],SITUATION:['Situation','Ситуация'],
};
export function term(key:string,t:Translate){const pair=terms[key];return pair?t(...pair):key;}
