import { useEffect, useRef, useState } from 'react';
import type { Translate } from '../campaign-adventures/labels';

type Props = {
  translate: Translate;
  title: string;
  image: string;
  projection?: 'TOP_DOWN' | 'DIMETRIC';
  canReplace: boolean;
  canPlaceImage: boolean;
  busy: boolean;
  error?: string;
  close: () => void;
  create: (projection: 'TOP_DOWN' | 'DIMETRIC') => Promise<boolean>;
  replace: () => Promise<boolean>;
  placeImage: () => Promise<boolean>;
};

export function LiveLibraryMapChoice({ translate: t, title, image, projection,
  canReplace, canPlaceImage, busy, error, close, create, replace, placeImage }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [confirm, setConfirm] = useState(false);
  const [view, setView] = useState(projection ?? 'TOP_DOWN');
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);

  async function complete(action: () => Promise<boolean>) {
    if (await action()) close();
  }

  return <dialog ref={dialog} className="live-map-choice" aria-label={t('Use map', 'Использовать карту')}
    onCancel={event => { event.preventDefault(); if (!busy) close(); }}>
    <h2>{title}</h2>
    <img src={image} alt="" />
    {error && <p role="alert">{error}</p>}
    {confirm
      ? <>
        <p>{t('Replace the current scene background? Explored areas will be cleared for this scene.',
          'Заменить фон текущей сцены? Исследованные области этой сцены будут сброшены.')}</p>
        <div className="live-library-actions">
          <button type="button" disabled={busy} onClick={() => setConfirm(false)}>{t('Back to options', 'К вариантам')}</button>
          <button type="button" disabled={busy} onClick={() => void complete(replace)}>{t('Confirm background replacement', 'Подтвердить замену фона')}</button>
        </div>
      </>
      : <>
        {projection && <label>{t('Projection of the new scene', 'Проекция новой сцены')}
          <select value={view} onChange={event => setView(event.target.value === 'DIMETRIC' ? 'DIMETRIC' : 'TOP_DOWN')}>
            <option value="TOP_DOWN">2D</option><option value="DIMETRIC">2.5D</option>
          </select>
        </label>}
        <div className="live-library-actions">
          <button type="button" disabled={busy} onClick={() => void complete(() => create(view))}>{t('Create scene draft', 'Создать черновик сцены')}</button>
          {canReplace && <button type="button" disabled={busy} onClick={() => setConfirm(true)}>{t('Replace current background', 'Заменить текущий фон')}</button>}
          {canPlaceImage && <button type="button" disabled={busy} onClick={() => void complete(placeImage)}>{t('Place as image', 'Разместить как изображение')}</button>}
        </div>
      </>}
    <button type="button" disabled={busy} onClick={close}>{t('Cancel', 'Отмена')}</button>
  </dialog>;
}
