import { useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  defaultCampaignDoor, doorGenres, doorIllustrations, suggestedCampaignDoor,
  type CampaignDoor, type CampaignDoorDraft,
} from '@nri/contracts/campaign-doors';
import { api } from '../../services/api';
import type { Campaign } from '../tabletop/models';
import { DoorArt } from './DoorArt';
import './doorStudio.css';

type StudioDoor = Extract<CampaignDoor, { mode: 'studio' }>;
const fields = [
  { field: 'base', label: ['Door structure', 'Основа двери'], values: [['planked', 'Planked', 'Доски'], ['panelled', 'Panelled', 'Панели'], ['vault', 'Bulkhead', 'Шлюз']] },
  { field: 'frame', label: ['Door frame', 'Форма рамы'], values: [['square', 'Square', 'Прямая'], ['arched', 'Arch', 'Арка'], ['bevelled', 'Chamfered', 'Скошенная']] },
  { field: 'material', label: ['Door material', 'Материал двери'], values: [['timber', 'Timber', 'Дерево'], ['brushed-metal', 'Brushed metal', 'Шлифованный металл'], ['frosted-glass', 'Frosted glass', 'Матовое стекло']] },
  { field: 'hardware', label: ['Handle', 'Ручка'], values: [['ring', 'Ring', 'Кольцо'], ['lever', 'Lever', 'Рычаг'], ['pull', 'Pull bar', 'Скоба']] },
  { field: 'symbol', label: ['Symbol', 'Символ'], values: [['none', 'None', 'Без символа'], ['sun', 'Sun', 'Солнце'], ['compass', 'Compass rose', 'Роза ветров'], ['keyhole', 'Seal', 'Печать']] },
  { field: 'ornament', label: ['Decoration', 'Декор'], values: [['none', 'None', 'Без декора'], ['rivets', 'Rivets', 'Заклёпки'], ['inlay', 'Inlay', 'Инкрустация']] },
] as const;
const illustrations = [
  ['Hearth', 'Очаг'], ['Gothic', 'Готика'], ['Victorian', 'Викторианская'], ['Orbital', 'Орбитальная'], ['Neon', 'Неоновая'], ['Salvage', 'Утиль'],
] as const;
const genres = [['Fantasy', 'Фэнтези'], ['Science fiction', 'Научная фантастика'], ['Modern', 'Современность']] as const;

export function doorImageUrl(campaign: Campaign['campaign']): string | undefined {
  if (campaign.doorSettings?.mode === 'image') return '/api/campaigns/' + campaign.id + '/door/image?v=' + campaign.doorVersion;
  return undefined;
}

async function prepareImage(file: File): Promise<string> {
  if (file.size > 12 * 1024 * 1024 || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error('INVALID_IMAGE');
  const image = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 448 / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [.84, .72, .6, .48]) {
      const source = canvas.toDataURL('image/webp', quality);
      if (source.startsWith('data:image/webp;base64,') && source.length <= 120000) return source;
    }
    throw new Error('INVALID_IMAGE');
  } finally { image.close(); }
}

export function DoorStudio({ draft, onChange, savedImage, onPending }: {
  draft: CampaignDoorDraft; onChange: (draft: CampaignDoorDraft) => void; savedImage?: string | undefined;
  onPending?: ((pending: boolean) => void) | undefined;
}) {
  const ru = useTranslation().i18n.language.startsWith('ru');
  const label = (en: string, local: string) => ru ? local : en;
  const [previewOpen, setPreviewOpen] = useState(false);
  const [detail, setDetail] = useState<(typeof fields)[number]['field']>('material');
  const [pending, setPending] = useState(false);
  const [uploadError, setUploadError] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const door = draft.appearance;
  const choices = fields.find(({ field }) => field === detail) ?? fields[0];
  const image = draft.image ?? savedImage;
  const update = (appearance: CampaignDoor) => onChange(appearance.mode === 'image' && draft.image ? { appearance, image: draft.image } : { appearance });
  const selectMode = (mode: CampaignDoor['mode']) => {
    const shared = { genre: door.genre, lightColor: door.lightColor, lightIntensity: door.lightIntensity };
    if (mode === 'studio') update({ ...suggestedCampaignDoor(door.genre), ...shared });
    else if (mode === 'illustrated') update({ ...defaultCampaignDoor, ...shared });
    else update({ mode, ...shared });
  };
  function colorControl(field: 'leafColor' | 'frameColor' | 'trimColor', captions: readonly [string, string], styled: StudioDoor) {
    return <label>{label(...captions)}<input type="color" value={styled[field]} onChange={event => update({ ...styled, [field]: event.currentTarget.value })} /></label>;
  }
  return <div className="door-studio">
    <div className="door-studio-fields">
      <label>{label('Genre', 'Жанр')}<select aria-label={label('Genre', 'Жанр')} value={door.genre ?? ''}
        onChange={event => update({ ...door, genre: (event.currentTarget.value || null) as CampaignDoor['genre'] })}>
        <option value="">{label('Any setting', 'Любой сеттинг')}</option>
        {doorGenres.map((value, i) => <option key={value} value={value}>{label(genres[i]![0], genres[i]![1])}</option>)}
      </select></label>
      <label>{label('Door artwork', 'Оформление двери')}<select aria-label={label('Door artwork', 'Оформление двери')} value={door.mode} disabled={pending}
        onChange={event => { setUploadError(false); selectMode(event.currentTarget.value as CampaignDoor['mode']); }}>
        <option value="studio">{label('Custom-built', 'Из деталей')}</option>
        <option value="illustrated">{label('Illustrated door', 'Иллюстрация')}</option>
        <option value="image">{label('My image', 'Моё изображение')}</option>
      </select></label>
      {door.mode === 'studio' && <>
        <label>{label('Detail to edit', 'Деталь двери')}
          <select value={detail} onChange={event => setDetail(event.currentTarget.value as typeof detail)}>
            {fields.map(({ field, label: title }) => <option key={field} value={field}>{label(title[0], title[1])}</option>)}
          </select>
        </label>
        <div className="door-choice-grid" role="group" aria-label={label(choices.label[0], choices.label[1])}>
          {choices.values.map(([value, en, local]) => {
            const appearance = { ...door, [choices.field]: value } as StudioDoor;
            return <button key={value} type="button" aria-pressed={door[choices.field] === value} onClick={() => update(appearance)}>
              <span className="door-choice-art"><DoorArt appearance={appearance} /></span><span>{label(en, local)}</span>
            </button>;
          })}
        </div>
        <div className="door-studio-colors">
          {colorControl('leafColor', ['Leaf color', 'Цвет полотна'], door)}
          {colorControl('frameColor', ['Frame color', 'Цвет рамы'], door)}
          {colorControl('trimColor', ['Hardware color', 'Цвет фурнитуры'], door)}
        </div>
      </>}
      {door.mode === 'illustrated' && <div className="door-choice-grid" role="group" aria-label={label('Illustration', 'Иллюстрация')}>
        {doorIllustrations.map((value, i) => <button key={value} type="button" aria-pressed={door.illustration === value}
          onClick={() => update({ ...door, illustration: value })}>
          <span className="door-choice-art"><DoorArt appearance={{ ...door, illustration: value }} /></span><span>{label(illustrations[i]![0], illustrations[i]![1])}</span>
        </button>)}
      </div>}
      {door.mode === 'image' && <>
        <label>{label('Door image', 'Изображение двери')}<input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" disabled={pending}
          onChange={async event => {
            const file = event.currentTarget.files?.[0];
            if (!file) return;
            setPending(true); onPending?.(true); setUploadError(false);
            try { onChange({ appearance: door, image: await prepareImage(file) }); }
            catch { setUploadError(true); if (fileInput.current) fileInput.current.value = ''; }
            finally { setPending(false); onPending?.(false); }
          }} /></label>
        {pending && <p role="status">{label('Preparing image…', 'Подготовка изображения…')}</p>}
        {uploadError && <p role="alert">{label('Choose a readable PNG, JPEG or WebP under 12 MB.', 'Выберите PNG, JPEG или WebP размером до 12 МБ.')}</p>}
      </>}
      <div className="door-studio-colors">
        <label>{label('Light color', 'Цвет света')}<input type="color" value={door.lightColor} onChange={event => update({ ...door, lightColor: event.currentTarget.value })} /></label>
        <label>{label('Light intensity', 'Интенсивность света')}<input type="range" min="0" max="100" value={door.lightIntensity}
          onChange={event => update({ ...door, lightIntensity: Number(event.currentTarget.value) })} /></label>
      </div>
      <div className="door-studio-actions">
        {door.genre && <button type="button" className="quiet-button" disabled={pending}
          onClick={() => update(suggestedCampaignDoor(door.genre))}>{label('Use genre suggestion', 'Применить вариант жанра')}</button>}
        <button type="button" className="quiet-button" disabled={pending}
          onClick={() => { setUploadError(false); update(suggestedCampaignDoor(null)); }}>{label('Reset design', 'Сбросить оформление')}</button>
      </div>
    </div>
    <div className="door-studio-preview">
      <div className="door-card" data-phase={previewOpen ? 'OPENING' : 'CLOSED'}><DoorArt appearance={door} {...(image && { image })} eager /></div>
      <button type="button" className="quiet-button" aria-pressed={previewOpen} onClick={() => setPreviewOpen(value => !value)}>
        {previewOpen ? label('Close preview', 'Закрыть дверь') : label('Preview opening', 'Посмотреть открытие')}
      </button>
    </div>
  </div>;
}

export function CampaignDoorSettings({ entry, onSaved }: { entry: Campaign; onSaved: (campaign: Campaign['campaign']) => void }) {
  const ru = useTranslation().i18n.language.startsWith('ru');
  const label = (en: string, local: string) => ru ? local : en;
  const [show, setShow] = useState(false);
  const [active, setActive] = useState(entry.campaign);
  const [draft, setDraft] = useState<CampaignDoorDraft>({ appearance: entry.campaign.doorSettings ?? defaultCampaignDoor });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(false);
  const heading = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  if (entry.role === 'PLAYER') return null;
  const picture = doorImageUrl(active);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(''); setBusy(true);
    try {
      const { campaign } = await api<{ campaign: Campaign['campaign'] }>('/api/campaigns/' + active.id + '/door', {
        method: 'PATCH', recoverable: true, body: JSON.stringify({ door: draft, expectedVersion: active.doorVersion ?? 1 }),
      });
      setActive(campaign); onSaved(campaign); dialog.current?.close(); setShow(false);
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }
  async function loadCurrent() {
    setBusy(true);
    try {
      const entries = await api<Campaign[]>('/api/campaigns');
      const saved = entries.find(value => value.campaign.id === entry.campaign.id)?.campaign;
      if (!saved) throw new Error('NOT_FOUND');
      setActive(saved); onSaved(saved); setDraft({ appearance: saved.doorSettings ?? defaultCampaignDoor }); setError('');
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }
  function open() {
    setActive(entry.campaign); setDraft({ appearance: entry.campaign.doorSettings ?? defaultCampaignDoor }); setError('');
    setShow(true); dialog.current?.showModal();
  }
  return <>
    <button className="quiet-button" type="button" onClick={open}>{label('Edit campaign door', 'Оформить дверь кампании')}</button>
    <dialog ref={dialog} className="dialog-card hearth-dialog door-settings-dialog" aria-labelledby={heading}
      onClose={() => setShow(false)}
      onCancel={event => { if (busy) event.preventDefault(); }}>
      <h2 id={heading}>{label('Door Studio', 'Мастерская дверей')}</h2>
      <p className="muted">{active.title}</p>
      {show && <form className="hearth-create" onSubmit={submit}>
        <DoorStudio draft={draft} onChange={setDraft} savedImage={picture} onPending={setPending} />
        {error && <p role="alert">{error === 'CONFLICT'
          ? label('The door was edited elsewhere. Load its saved settings to continue.', 'Дверь изменили в другом окне. Загрузите сохранённое оформление.')
          : error === 'OUTCOME_UNKNOWN' ? label('The result is unknown. Retry to confirm it.', 'Результат неизвестен. Повторите сохранение для проверки.')
          : label('Could not save door settings.', 'Не удалось сохранить оформление двери.')}</p>}
        <div className="dialog-actions">
          {error === 'CONFLICT' && <button type="button" className="quiet-button" disabled={busy} onClick={() => void loadCurrent()}>
            {label('Load saved door', 'Загрузить сохранённую дверь')}</button>}
          <button type="button" className="button secondary" disabled={busy} onClick={() => dialog.current?.close()}>{label('Cancel', 'Отмена')}</button>
          <button type="submit" className="button primary"
            disabled={busy || pending || error === 'CONFLICT' || (draft.appearance.mode === 'image' && !draft.image && !picture)}>
            {label('Save door', 'Сохранить дверь')}</button>
        </div>
      </form>}
    </dialog>
  </>;
}
