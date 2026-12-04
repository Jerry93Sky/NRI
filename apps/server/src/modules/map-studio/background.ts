import { renderMapSvg } from '@nri/contracts/map-art';
import type { MapDocument } from '@nri/contracts/map-studio';

async function rasterize(document: MapDocument, preview: boolean) {
  const sharp = (await import('sharp')).default;
  const source = renderMapSvg(document, preview ? { projection: document.projection, studio:true, lighting:true, standalone:true } :
    { projection: 'TOP_DOWN', props: false });
  // librsvg builds vary in embedded WebP support. Normalize only images in the public floor.
  const imagePattern = /data:image\/webp;base64,[A-Za-z0-9+/]+=*/g;
  const replacements = new Map<string, string>();
  for (const [image] of source.matchAll(imagePattern)) {
    if (replacements.has(image)) continue;
    const data = Buffer.from(image.slice(image.indexOf(',') + 1), 'base64');
    const png = await sharp(data, { limitInputPixels: 512 ** 2 }).png().toBuffer();
    replacements.set(image, 'data:image/png;base64,' + png.toString('base64'));
  }
  const svg = source.replace(imagePattern, matched => replacements.get(matched)!);
  const raster = sharp(Buffer.from(svg), { density: preview ? 18 : 72, limitInputPixels: 4096 ** 2 });
  if (preview) raster.resize({width:192,height:120,fit:'contain',background:'#242622'});
  return raster.webp({ quality: preview ? 72 : 87 }).toBuffer();
}

export const renderMapBackground = (document: MapDocument) => rasterize(document, false);
const thumbnails = new Map<string, Buffer>();
export async function mapThumbnail(key: string, document: MapDocument) {
  const cached = thumbnails.get(key);
  if (cached) return cached;
  const bytes = await rasterize(document, true);
  if (thumbnails.size >= 96) thumbnails.delete(thumbnails.keys().next().value!);
  thumbnails.set(key, bytes);
  return bytes;
}
