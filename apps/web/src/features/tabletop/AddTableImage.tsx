import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { CampaignAsset } from './models';

type Destination = 'map' | 'token' | 'decoration' | 'illustration' | 'library';
export type UploadedTableImage = CampaignAsset & { width: number; height: number };
export type ImagePlacement = {
  destination: Destination;
  mapAction: 'new' | 'replace' | 'library';
  title: string;
  gridSize: number;
  show: boolean;
};

const mimeTypes = ['image/png', 'image/jpeg', 'image/webp'];
const categories: Record<Destination, CampaignAsset['category']> = {
  map: 'MAP', token: 'TOKEN', decoration: 'DECORATION', illustration: 'OTHER', library: 'OTHER',
};

export function AddTableImage({ ru, sceneTitle, board, activeScene, close, upload, place }: {
  ru: boolean;
  sceneTitle?: string;
  board?: { width: number; height: number; gridSize: number };
  activeScene?: boolean;
  close: () => void;
  upload: (file: File, category: CampaignAsset['category']) => Promise<UploadedTableImage>;
  place: (asset: UploadedTableImage, request: ImagePlacement) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [file, setFile] = useState<File>();
  const [size, setSize] = useState<{width:number; height:number}>();
  const [preview, setPreview] = useState('');
  const [placement, setPlacement] = useState<ImagePlacement>({
    destination: 'map', mapAction: 'new', title: '', gridSize: 48, show: false,
  });
  const [saved, setSaved] = useState<UploadedTableImage>();
  const [progress, setProgress] = useState<'upload' | 'place'>();
  const [error, setError] = useState('');
  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function choose(candidate?: File) {
    if (!candidate || progress || saved) return;
    setError('');
    if (!mimeTypes.includes(candidate.type)) {
      setError(ru ? 'Выберите изображение PNG, JPEG или WebP.' : 'Choose a PNG, JPEG or WebP image.');
      return;
    }
    setSize(undefined);
    setFile(candidate);
    setPlacement(value => ({ ...value, title: candidate.name.replace(/\.[^.]+$/, '').slice(0, 80) }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || progress) return;
    setError('');
    try {
      setProgress(saved ? 'place' : 'upload');
      const asset = saved ?? await upload(file, categories[placement.destination]);
      setSaved(asset);
      setProgress('place');
      await place(asset, placement);
      close();
    } catch (reason) {
      const code = (reason as Error).message;
      setError(code === 'IMAGE_INVALID'
        ? (ru ? 'Сервер не смог прочитать изображение. Выберите другой файл.' : 'The server could not read this image. Choose a different file.')
        : code === 'CONFLICT'
          ? (ru ? 'Сцена изменилась во время загрузки. Повторите сохранение.' : 'The scene changed during upload. Retry saving.')
          : (ru ? 'Действие прервалось. Повторите попытку.' : 'The action was interrupted. Try again.'));
    } finally { setProgress(undefined); }
  }

  const title = ru ? 'Добавить изображение' : 'Add image';
  const map = placement.destination === 'map';
  return <dialog ref={dialog} className="dialog-card first-image-dialog" aria-label={title} onCancel={event => {
    event.preventDefault();
    if (!progress) close();
  }}>
    <form onSubmit={submit}>
      <h2>{title}</h2>
      <div className="first-image-drop" onDragOver={event => event.preventDefault()} onDrop={event => {
        event.preventDefault();
        choose(event.dataTransfer.files[0]);
      }}>
        {preview && <img key={preview} onLoad={({currentTarget}) => setSize({width:currentTarget.naturalWidth, height:currentTarget.naturalHeight})} src={preview} alt={ru ? 'Предпросмотр изображения' : 'Image preview'} />}
        <label>{ru ? 'Выберите или перетащите файл' : 'Choose or drop a file'}
          <input type="file" accept={mimeTypes.join(',')} disabled={Boolean(progress || saved)}
            onChange={event => { choose(event.target.files?.[0]); event.target.value = ''; }} />
        </label>
        {file && <small>{file.name}</small>}
      </div>
      {file && <fieldset disabled={Boolean(progress || saved)}>
        <label>{ru ? 'Назначение' : 'Use this image for'}<select value={placement.destination}
          onChange={event => setPlacement(value => ({ ...value, destination: event.target.value as Destination }))}>
          <option value="map">{ru ? 'Игровая карта' : 'Game map'}</option>
          <option value="token" disabled={!sceneTitle}>{ru ? 'Токен' : 'Token'}</option>
          <option value="decoration" disabled={!sceneTitle}>{ru ? 'Декорация' : 'Decoration'}</option>
          <option value="illustration" disabled={!sceneTitle}>{ru ? 'Иллюстрация для игроков' : 'Illustration for players'}</option>
          <option value="library">{ru ? 'Личный библиотечный ресурс' : 'Private library image'}</option>
        </select></label>
        {map && <label>{ru ? 'Куда добавить карту' : 'Add map to'}<select value={placement.mapAction}
          onChange={event => setPlacement(value => ({ ...value, mapAction: event.target.value as ImagePlacement['mapAction'] }))}>
          <option value="new">{ru ? 'Создать новую сцену' : 'Create a new scene'}</option>
          {sceneTitle && <option value="replace">{ru ? 'Заменить фон' : 'Replace background'} · {sceneTitle}</option>}
          <option value="library">{ru ? 'Сохранить в библиотеку' : 'Save to library'}</option>
        </select></label>}
        {map && placement.mapAction === 'replace' && board && <p role="status">
          {ru ? 'Сцена и сетка сохранятся' : 'Scene and grid stay at'} · {board.width} × {board.height} px · {board.gridSize} px/{ru ? 'клетка' : 'cell'}.
          {size && size.width * board.height !== size.height * board.width && <strong className="first-image-warning">
            {size.width} × {size.height} px · {ru ? 'Фон растянется до границ сцены. Чтобы сохранить пропорции, выберите «Создать новую сцену».' : 'The image will stretch to fit. Choose “Create a new scene” to keep its proportions.'}
          </strong>}
        </p>}
        {map && placement.mapAction === 'replace' && activeScene &&
          <p>{ru ? 'Эта сцена уже назначена игрокам. Доступный им фон обновится сразу.' : 'This scene is already assigned. Its visible background updates immediately.'}</p>}
        {map && placement.mapAction === 'new' && <>
          <label>{ru ? 'Название сцены' : 'Scene name'}<input value={placement.title} required maxLength={80}
            onChange={event => setPlacement(value => ({ ...value, title: event.target.value }))} /></label>
          <details><summary>{ru ? 'Настроить сетку' : 'Grid settings'}</summary>
            <label>{ru ? 'Размер клетки, пиксели' : 'Cell size, pixels'}<input type="number" min={16} max={128} required value={placement.gridSize}
              onChange={event => setPlacement(value => ({ ...value, gridSize: Number(event.target.value) }))} /></label>
          </details>
          <label className="first-image-check"><input type="checkbox" checked={placement.show}
            onChange={event => setPlacement(value => ({ ...value, show: event.target.checked }))} />
            {ru ? 'Сразу показать игрокам' : 'Show to players now'}</label>
        </>}
        {placement.destination === 'illustration' && <p>{ru ? 'Нажмите «Показать иллюстрацию», чтобы положить её на карту.' : 'Choose “Show illustration” to place it on the map.'}</p>}
      </fieldset>}
      {progress && <p role="status"><progress /> {progress === 'upload'
        ? (ru ? 'Загружаем изображение…' : 'Uploading image…')
        : (ru ? 'Сохраняем назначение…' : 'Saving image placement…')}</p>}
      {error && <p role="alert">{error}</p>}
      <div className="dialog-actions">
        <button type="button" className="button secondary" onClick={close} disabled={Boolean(progress)}>{ru ? 'Закрыть' : 'Close'}</button>
        <button className="button primary" disabled={!file || Boolean(progress)}>
          {error ? (ru ? 'Повторить' : 'Retry') : (ru ? 'Добавить' : 'Add')}
        </button>
      </div>
    </form>
  </dialog>;
}
