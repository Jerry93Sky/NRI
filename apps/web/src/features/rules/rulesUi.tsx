import { cloneElement, isValidElement, useEffect, useId, useRef, type ReactNode } from 'react';
import { InstrumentIcon } from '../experience/InstrumentIcon';

export type Language = 'ru' | 'en';
export const translator = (language: Language) => (en: string, ru: string) => (language === 'ru' ? ru : en);
export type T = ReturnType<typeof translator>;

export function nextId(prefix: string, items: ReadonlyArray<{ id: string }>) {
  const ids = new Set(items.map((item) => item.id));
  let n = 1;
  while (ids.has(prefix + '-' + n)) n++;
  return prefix + '-' + n;
}

export function reorder<TItem>(items: TItem[], index: number, direction: -1 | 1) {
  const next = index + direction;
  if (next < 0 || next >= items.length) return items;
  const copy = items.slice();
  [copy[index], copy[next]] = [copy[next]!, copy[index]!];
  return copy;
}

export function OrderButtons({
  label,
  index,
  length,
  move,
  t,
}: {
  label: string;
  index: number;
  length: number;
  move: (direction: -1 | 1) => void;
  t: T;
}) {
  return (
    <span className="rules-order">
      <button
        type="button"
        disabled={index === 0}
        onClick={() => move(-1)}
        aria-label={t('Move up', 'Поднять') + ' · ' + label}
      >
        ↑
      </button>
      <button
        type="button"
        disabled={index + 1 >= length}
        onClick={() => move(1)}
        aria-label={t('Move down', 'Опустить') + ' · ' + label}
      >
        ↓
      </button>
    </span>
  );
}

export function Dialog({
  title,
  onClose,
  children,
  closeLabel,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  closeLabel: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const opener = document.activeElement;
    const dialog = ref.current;
    dialog?.showModal();
    dialog?.querySelector<HTMLElement>('[data-initial-focus]')?.focus();
    return () => {
      dialog?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="rules-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <header>
        <h2 id={titleId}>{title}</h2>
        <button className="quiet-button" type="button" aria-label={closeLabel} onClick={onClose}>
          ×
        </button>
      </header>
      {children}
    </dialog>
  );
}

export function Empty({
  children,
  icon = 'sheet',
}: {
  children: ReactNode;
  icon?: 'sheet' | 'dice' | 'folder';
}) {
  return (
    <div className="rules-empty">
      <InstrumentIcon name={icon} />
      <p>{children}</p>
    </div>
  );
}

export function FieldLabel({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  return (
    <div className="rules-label">
      <label htmlFor={id}>{label}</label>
      {isValidElement<{ id?: string }>(children) ? cloneElement(children, { id }) : children}
    </div>
  );
}

export function messageFor(reason: string, t: T) {
  switch (reason) {
    case 'REVISION_CONFLICT':
    case 'VERSION_CONFLICT':
      return t(
        'A newer revision exists. Reload the saved draft to continue.',
        'Черновик изменён в другой сессии. Загрузите сохранённую редакцию.'
      );
    case 'VERSION_COLLISION':
    case 'VERSION_EXISTS':
      return t(
        'This version already exists. Choose the next version number.',
        'Эта версия уже существует. Выберите новый номер версии.'
      );
    case 'FORBIDDEN':
    case 'NOT_FOUND':
      return t('This system is no longer available to you.', 'Эта система больше недоступна.');
    case 'OUTCOME_UNKNOWN':
      return t(
        'The response was lost. Retry the same operation to recover the result.',
        'Ответ потерян. Повторите ту же операцию для получения результата.'
      );
    case 'INVALID_RULESET':
    case 'INVALID_INPUT':
      return t('Check the definition and its diagnostics.', 'Проверьте определение и сообщения диагностики.');
    case 'DIGEST_MISMATCH':
      return t(
        'The file checksum does not match the published definition.',
        'Сумма файла не совпадает с опубликованным определением.'
      );
    case 'RATE_LIMITED':
      return t(
        'The request limit was reached. Try again shortly.',
        'Достигнут лимит запросов. Повторите позже.'
      );
    case 'INVALID_FILE':
      return t('Choose a valid exported ruleset file.', 'Выберите корректный файл экспорта системы.');
    case 'FILE_TOO_LARGE':
      return t('The package file exceeds the import limit.', 'Размер файла превышает ограничение импорта.');
    default:
      return (
        t('The operation failed.', 'Не удалось выполнить операцию.') + (reason ? ' (' + reason + ')' : '')
      );
  }
}
