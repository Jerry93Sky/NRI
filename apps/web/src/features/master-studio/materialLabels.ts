import type { MaterialKind } from '@nri/contracts/master-studio';
export const labels:Record<MaterialKind, readonly [string,string]> = {
  LOCATION:['Локация','Location'], NPC:['Персонаж ведущего','NPC'], NPC_GROUP:['Группа NPC','NPC group'],
  QUEST:['Задание','Quest'], ENCOUNTER:['Столкновение','Encounter'], EVENT:['Событие','Event'], DIALOGUE:['Диалог','Dialogue'],
  NOTE:['Заметка','Note'], DOCUMENT:['Документ','Handout'], IMAGE:['Изображение','Image'], CLUE:['Улика','Clue'],
  SITUATION:['Игровая ситуация','Situation'], MAP:['Карта','Map'],
};
export type Localize = (ru:string,en:string)=>string;
export const symbols:Record<MaterialKind,string> = { MAP:'⌖',LOCATION:'⌂',NPC:'♙',NPC_GROUP:'♟',QUEST:'⚑',ENCOUNTER:'⚔',EVENT:'✦',DIALOGUE:'“',NOTE:'✎',DOCUMENT:'▤',IMAGE:'▧',CLUE:'◇',SITUATION:'⌘' };
export const libraryPath='/api/master-studio/materials';
export function errorLabel(error:unknown,t:Localize) {
  const code=error instanceof Error ? error.message : '';
  if (code==='CONFLICT') return t('Версия изменилась. Откройте актуальную версию и перенесите изменения.','The version changed. Open the latest version and reapply your changes.');
  if (code==='REFERENCE_UNAVAILABLE') return t('Одна из закреплённых версий недоступна. Выберите источник снова.','A pinned source is unavailable. Select it again.');
  if (code==='INVALID_IMAGE') return t('Изображение не прошло проверку. Выберите другой файл.','The image could not be verified. Choose another file.');
  return t('Не удалось выполнить действие. Проверьте поля и соединение.','Action failed. Check the fields and connection.');
}
