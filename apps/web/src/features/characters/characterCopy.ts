export const english = {
  formLabel: 'Character form',
  characteristics: 'Characteristics', resources: 'Resources', calculated: 'Calculated values', protected: 'Read only',
  compact: 'Compact sheet', expanded: 'Expanded sheet',
  title: 'Character Studio', close: 'Close', back: 'Campaign characters', more: 'More characters',
  empty: 'This campaign has no characters available to you.', archived: 'Archived', name: 'Character name',
  save: 'Save sheet', saved: 'Character sheet saved.', retry: 'Retry save', reload: 'Reload',
  loading: 'Loading characters…', loadingSheet: 'Loading the sheet…', reconnect: 'Reconnecting…',
  conflict: 'A newer revision was saved. Review the current sheet before editing again.',
  unavailable: 'This character sheet is no longer available.', failed: 'The request could not be completed.',
  unknown: 'Save confirmation was lost. Retry to recover the result of the same edit.',
  invalid: 'Check the sheet values and try again.', yes: 'Yes', no: 'No', derived: 'Calculated',
  PC: 'Player character', NPC: 'Non-player character',
  characterOwner: 'Sheet owner', noOwner: 'Unassigned', changeOwner: 'Change owner', archiveSheet: 'Archive sheet', restoreSheet: 'Restore sheet',
  library: 'Personal templates', emptyLibrary: 'You have no personal templates.', newTemplate: 'New template',
  addTemplate: 'Create template', templateSaved: 'Template saved.', submitTemplate: 'Apply with this template',
  submitted: 'Application submitted.', admissions: 'Applications', emptyAdmissions: 'There are no applications.',
  approve: 'Approve', reject: 'Reject', cancelApplication: 'Withdraw application', backToApplications: 'Back to applications',
  PENDING: 'Pending', APPROVED: 'Approved', REJECTED: 'Rejected', CANCELLED: 'Withdrawn',
  rules: 'Campaign rules', choosePackage: 'Choose a rules package', saveRules: 'Set campaign rules',
  rulesRequired: 'The GM needs to set the campaign rules package.', rulesLocked: 'Existing characters or applications lock the rules package.',
  incompatible: 'This template uses a different rules package.', alreadyPending: 'This template already has a pending application.',
  characterReady: 'Open approved character', less: 'Previous page', next: 'Next page',
};

export type CharacterCopy = typeof english;

export const russian: CharacterCopy = {
  formLabel: 'Форма персонажа',
  characteristics: 'Характеристики', resources: 'Ресурсы', calculated: 'Вычисляемые значения', protected: 'Только чтение',
  compact: 'Компактный лист', expanded: 'Развёрнутый лист',
  title: 'Студия персонажей', close: 'Закрыть', back: 'Персонажи кампании', more: 'Ещё персонажи',
  empty: 'В этой кампании пока нет доступных вам персонажей.', archived: 'В архиве', name: 'Имя персонажа',
  save: 'Сохранить лист', saved: 'Лист персонажа сохранён.', retry: 'Повторить сохранение', reload: 'Обновить',
  loading: 'Загрузка персонажей…', loadingSheet: 'Загрузка листа…', reconnect: 'Восстановление соединения…',
  conflict: 'Сохранена более новая редакция. Проверьте текущий лист перед повторным редактированием.',
  unavailable: 'Этот лист персонажа больше недоступен.', failed: 'Не удалось выполнить запрос.',
  unknown: 'Подтверждение потеряно. Повторите сохранение, чтобы получить результат той же правки.',
  invalid: 'Проверьте значения листа и повторите попытку.', yes: 'Да', no: 'Нет', derived: 'Вычисляется',
  PC: 'Персонаж игрока', NPC: 'Неигровой персонаж',
  characterOwner: 'Владелец листа', noOwner: 'Не назначен', changeOwner: 'Сменить владельца', archiveSheet: 'Архивировать лист', restoreSheet: 'Восстановить лист',
  library: 'Личные шаблоны', emptyLibrary: 'У вас пока нет личных шаблонов.', newTemplate: 'Новый шаблон',
  addTemplate: 'Создать шаблон', templateSaved: 'Шаблон сохранён.', submitTemplate: 'Подать заявку с этим шаблоном',
  submitted: 'Заявка отправлена.', admissions: 'Заявки', emptyAdmissions: 'Заявок пока нет.',
  approve: 'Одобрить', reject: 'Отклонить', cancelApplication: 'Отозвать заявку', backToApplications: 'Назад к заявкам',
  PENDING: 'На рассмотрении', APPROVED: 'Одобрена', REJECTED: 'Отклонена', CANCELLED: 'Отозвана',
  rules: 'Правила кампании', choosePackage: 'Выберите пакет правил', saveRules: 'Установить правила кампании',
  rulesRequired: 'Ведущему нужно выбрать пакет правил кампании.', rulesLocked: 'Персонажи или заявки уже закрепили пакет правил кампании.',
  incompatible: 'Шаблон использует другой пакет правил.', alreadyPending: 'Заявка для этого шаблона уже на рассмотрении.',
  characterReady: 'Открыть одобренного персонажа', less: 'Предыдущая страница', next: 'Следующая страница',
};

export function characterMessage(reason: string, copy: CharacterCopy) {
  switch (reason) {
    case 'REVISION_CONFLICT': return copy.conflict;
    case 'FORBIDDEN':
    case 'NOT_FOUND':
    case 'UNAUTHENTICATED': return copy.unavailable;
    case 'OUTCOME_UNKNOWN': return copy.unknown;
    case 'INVALID_CHARACTER_STATE':
    case 'INVALID_REQUEST': return copy.invalid;
    case 'RULESET_REQUIRED': return copy.rulesRequired;
    case 'RULESET_LOCKED': return copy.rulesLocked;
    case 'RULESET_MISMATCH': return copy.incompatible;
    case 'PENDING_ADMISSION_EXISTS': return copy.alreadyPending;
    default: return copy.failed;
  }
}
