import { useEffect, useRef, useState } from 'react';

const types = ['image/jpeg', 'image/png', 'image/webp'];
const side = 256;
function crop(source: ImageBitmap, zoom: number, x: number, y: number) {
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw Error('IMAGE_UNAVAILABLE');
  const size = Math.min(source.width, source.height) / zoom;
  const left = (source.width - size) * (x + 100) / 200;
  const top = (source.height - size) * (y + 100) / 200;
  ctx.drawImage(source, left, top, size, size, 0, 0, side, side);
  return canvas.toDataURL('image/webp', .8);
}

export function CharacterImageEditor({ portrait, tokenImage, ru, disabled, onChange }: {
  portrait: string | null; tokenImage?: string | null | undefined; ru: boolean; disabled?: boolean;
  onChange: (images: { portrait: string | null; tokenImage: string | null }) => void;
}) {
  const [source, setSource] = useState<{ bitmap: ImageBitmap; target: 'portrait' | 'tokenImage' } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [x, setX] = useState(0);
  const [y, setY] = useState(0);
  const [error, setError] = useState('');
  const upload = useRef(0);
  useEffect(() => () => { upload.current++; }, []);
  useEffect(() => () => source?.bitmap.close(), [source]);
  const t = (r: string, e: string) => ru ? r : e;

  async function pick(file: File | undefined, target: 'portrait' | 'tokenImage') {
    if (!file || disabled) return;
    const attempt = ++upload.current;
    setError('');
    try {
      if (!types.includes(file.type) || file.size > 8 * 1024 * 1024) throw Error('FILE_FORMAT');
      const bitmap = await createImageBitmap(file);
      if (attempt !== upload.current) { bitmap.close(); return; }
      if (bitmap.width * bitmap.height > 32_000_000) { bitmap.close(); throw Error('IMAGE_SIZE'); }
      setZoom(1); setX(0); setY(0);
      setSource({ bitmap, target });
    } catch { if (attempt === upload.current) setError(t('Выберите PNG, JPEG или WebP до 8 МБ и 32 мегапикселей.', 'Choose PNG, JPEG or WebP up to 8 MB and 32 megapixels.')); }
  }

  function apply(image: string | null, target: 'portrait' | 'tokenImage') {
    onChange({ portrait, tokenImage: tokenImage ?? null, [target]: image });
    setSource(null);
  }

  const preview = source && crop(source.bitmap, zoom, x, y);
  return <div className="character-image-editor">
    {error && <p role="alert" className="form-error">{error}</p>}
    <div className="character-image-picks">
      {(['portrait', 'tokenImage'] as const).map(target => {
        const label = target === 'portrait' ? t('Портрет персонажа', 'Character portrait') : t('Изображение токена', 'Token image');
        const image = target === 'portrait' ? portrait : tokenImage;
        return <div key={target} className="character-image-target" onDragOver={event => event.preventDefault()} onDrop={event => {
          event.preventDefault(); void pick(event.dataTransfer.files[0], target);
        }}>
          <label>{label}<input type="file" accept={types.join(',')} disabled={disabled} onChange={event => {
            void pick(event.target.files?.[0], target); event.target.value = '';
          }} /></label>
          {image && <><img src={image} alt={label} /><button type="button" className="quiet-button" disabled={disabled}
            onClick={() => apply(null, target)}>{target === 'portrait' ? t('Убрать портрет', 'Remove portrait') : t('Убрать токен', 'Remove token image')}</button></>}
          {target === 'tokenImage' && portrait && <button type="button" className="quiet-button" disabled={disabled}
            onClick={() => apply(portrait, 'tokenImage')}>{t('Создать токен из портрета', 'Use portrait for token')}</button>}
        </div>;
      })}
    </div>
    {source && preview && <section className="character-image-crop" aria-label={t('Обрезка изображения', 'Image crop')}>
      <img src={preview} alt={t('Предпросмотр обрезки', 'Crop preview')} />
      <div>
        <label>{t('Масштаб', 'Zoom')}<input type="range" min={1} max={3} step={.05} value={zoom} onChange={e => setZoom(e.currentTarget.valueAsNumber)} /></label>
        <label>{t('По горизонтали', 'Horizontal position')}<input type="range" min={-100} max={100} value={x} onChange={e => setX(e.currentTarget.valueAsNumber)} /></label>
        <label>{t('По вертикали', 'Vertical position')}<input type="range" min={-100} max={100} value={y} onChange={e => setY(e.currentTarget.valueAsNumber)} /></label>
        <button type="button" className="button primary" disabled={disabled} onClick={() => apply(preview, source.target)}>{t('Применить обрезку', 'Apply crop')}</button>
        <button type="button" className="quiet-button" onClick={() => setSource(null)}>{t('Отмена', 'Cancel')}</button>
      </div>
    </section>}
  </div>;
}
