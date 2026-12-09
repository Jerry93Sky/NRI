import { createHash } from 'node:crypto';
import { and, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import sharp from 'sharp';
import { importedMapResourceSchema, mapDocumentSchema, pinMapDocument, type ImportedMapResource, type StoredMapDocument } from '@nri/contracts/map-studio';
import { mapMediaBlobs, mapMediaAssets, mapMediaVersions, type MapMediaMetadata } from '../../db/schema.js';
import type { Transaction } from '../../security/commandAccess.js';
import { verifyImage } from './resources.js';

const assetLimit = 400;
const versionLimit = 30;
const prefix = 'data:image/webp;base64,';
const dataUrl = (bytes: Buffer) => prefix + bytes.toString('base64');
const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
export const mediaVisibleTo = (actor: string) => or(isNull(mapMediaAssets.ownerId), eq(mapMediaAssets.ownerId, actor));
type Pin = NonNullable<ImportedMapResource['media']>;
type Version = typeof mapMediaVersions.$inferSelect;
type ReadableVersion = Version & { curated: boolean };
type Entry = NonNullable<StoredMapDocument['resources']>[number];

export class MapMediaFault extends Error {
  constructor(public readonly code: 'NOT_FOUND' | 'CONFLICT' | 'MEDIA_LIMIT' | 'INVALID_MEDIA') { super(code); }
}

export async function insertMediaVersion(tx: Transaction, assetId: string, version: number, entry: ImportedMapResource) {
  await verifyImage(entry.top);
  if (entry.dimetric) await verifyImage(entry.dimetric);
  const bytes = Buffer.from(entry.top.slice(prefix.length), 'base64');
  const dimetric = entry.dimetric ? Buffer.from(entry.dimetric.slice(prefix.length), 'base64') : undefined;
  const thumbnail = await sharp(bytes).resize(144, 144, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 76 }).toBuffer();
  const top = digest(bytes);
  const side = dimetric ? digest(dimetric) : null;
  const thumb = digest(thumbnail);
  // Sort blob keys before insertion so parallel uploads of overlapping variants acquire locks consistently.
  const blobs = new Map<string, Buffer>([[top, bytes], [thumb, thumbnail], ...(side && dimetric ? [[side, dimetric] as const] : [])]);
  await tx.insert(mapMediaBlobs).values([...blobs.keys()].sort().map(sha256 => ({ sha256, bytes: blobs.get(sha256)! }))).onConflictDoNothing();
  const { id: _id, media: _media, top: _top, dimetric: _side, ...metadata } = entry;
  await tx.insert(mapMediaVersions).values({ assetId, version, metadata, top, dimetric: side, thumbnail: thumb });
}

function fingerprint(entry: ImportedMapResource) {
  const { media: _media, top, dimetric, ...metadata } = entry;
  return digest(Buffer.from(JSON.stringify([metadata, top, dimetric])));
}

export async function createPrivateMedia(tx: Transaction, actor: string, entry: ImportedMapResource,
  options: { inline?: boolean; migratingSavedArtwork?: boolean } = {}): Promise<Pin> {
  const key = fingerprint(entry);
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('map-media:' || ${actor}, 0))`);
  const [existing] = await tx.select().from(mapMediaAssets).where(options.inline
    ? and(eq(mapMediaAssets.ownerId, actor), eq(mapMediaAssets.legacyKey, key)) : eq(mapMediaAssets.id, entry.id));
  if (existing) {
    if (existing.ownerId !== actor || existing.legacyKey !== key) throw new MapMediaFault('CONFLICT');
    return { assetId: existing.id, version: 1 };
  }
  const [total] = await tx.select({ count: sql<number>`count(*)::int` }).from(mapMediaAssets).where(eq(mapMediaAssets.ownerId, actor));
  if (!options.migratingSavedArtwork && (total?.count ?? 0) >= assetLimit) throw new MapMediaFault('MEDIA_LIMIT');
  const [asset] = await tx.insert(mapMediaAssets).values({ ownerId: actor, legacyKey: key, ...(!options.inline && { id: entry.id }) })
    .onConflictDoNothing().returning();
  if (!asset) throw new MapMediaFault('CONFLICT');
  await insertMediaVersion(tx, asset.id, 1, entry);
  return { assetId: asset.id, version: 1 };
}

export async function replacePrivateMedia(tx: Transaction, actor: string, assetId: string, expected: number, entry: ImportedMapResource): Promise<Pin> {
  const [asset] = await tx.select().from(mapMediaAssets)
    .where(and(eq(mapMediaAssets.id, assetId), eq(mapMediaAssets.ownerId, actor))).for('update');
  if (!asset) throw new MapMediaFault('NOT_FOUND');
  if (asset.currentVersion !== expected) throw new MapMediaFault('CONFLICT');
  if (expected >= versionLimit) throw new MapMediaFault('MEDIA_LIMIT');
  const [current] = await tx.select({ metadata: mapMediaVersions.metadata }).from(mapMediaVersions)
    .where(and(eq(mapMediaVersions.assetId, assetId), eq(mapMediaVersions.version, expected)));
  if (entry.kind !== current?.metadata.kind) throw new MapMediaFault('INVALID_MEDIA');
  const version = expected + 1;
  await insertMediaVersion(tx, assetId, version, entry);
  await tx.update(mapMediaAssets).set({ currentVersion: version }).where(eq(mapMediaAssets.id, assetId));
  return { assetId, version };
}

const keyOf = ({ assetId, version }: Pin) => assetId + '/' + version;

export async function mediaVersions(tx: Transaction, actor: string, pins: Pin[]) {
  if (!pins.length) return new Map<string, ReadableVersion>();
  const pairs = [...new Map(pins.map(pin => [keyOf(pin), pin])).values()];
  const rows = await tx.select({ version: mapMediaVersions, ownerId: mapMediaAssets.ownerId }).from(mapMediaVersions)
    .innerJoin(mapMediaAssets, eq(mapMediaAssets.id, mapMediaVersions.assetId))
    .where(and(mediaVisibleTo(actor), or(...pairs.map(pin => and(
      eq(mapMediaVersions.assetId, pin.assetId), eq(mapMediaVersions.version, pin.version))))));
  return new Map(rows.map(({ version, ownerId }) => [keyOf(version), { ...version, curated: ownerId === null }]));
}

async function mediaBytes(tx: Transaction, versions: Iterable<Version>) {
  const keys = [...new Set([...versions].flatMap(v => v.dimetric ? [v.top, v.dimetric] : [v.top]))];
  if (!keys.length) return new Map<string, Buffer>();
  return new Map((await tx.select().from(mapMediaBlobs).where(inArray(mapMediaBlobs.sha256, keys))).map(x => [x.sha256, x.bytes]));
}

function hydrated(entry: Pick<Entry, 'id' | 'kind'>, version: Version, bytes: Map<string, Buffer>) {
  const top = bytes.get(version.top);
  const dimetric = version.dimetric ? bytes.get(version.dimetric) : undefined;
  if (!top || (version.dimetric && !dimetric)) throw new MapMediaFault('NOT_FOUND');
  if (version.metadata.kind !== entry.kind) throw new MapMediaFault('INVALID_MEDIA');
  return importedMapResourceSchema.parse({ ...version.metadata, id: entry.id, media: { assetId: version.assetId, version: version.version },
    top: dataUrl(top), ...(dimetric && { dimetric: dataUrl(dimetric) }) });
}

export async function readMediaResource(tx: Transaction, actor: string, pin: Pin) {
  const versions = await mediaVersions(tx, actor, [pin]);
  const version = versions.get(keyOf(pin));
  if (!version) throw new MapMediaFault('NOT_FOUND');
  return hydrated({ id: pin.assetId, kind: version.metadata.kind }, version, await mediaBytes(tx, [version]));
}

export async function hydrateMapDocument(tx: Transaction, actor: string, document: StoredMapDocument) {
  const pins = document.resources?.flatMap(entry => entry.media ? [entry.media] : []) ?? [];
  const versions = await mediaVersions(tx, actor, pins);
  const bytes = await mediaBytes(tx, versions.values());
  const resources = document.resources?.map(entry => {
    if ('top' in entry) return entry;
    const version = versions.get(keyOf(entry.media));
    if (!version) throw new MapMediaFault('NOT_FOUND');
    return hydrated(entry, version, bytes);
  });
  return mapDocumentSchema.parse({ ...document, ...(resources && { resources }) });
}

export async function storeMapDocument(tx: Transaction, actor: string, document: StoredMapDocument, previous?: StoredMapDocument) {
  const savedPictures = new Set(previous?.resources?.flatMap(entry => 'top' in entry ? [fingerprint(entry)] : []));
  const pins = document.resources?.flatMap(entry => entry.media ? [entry.media] : []) ?? [];
  const existing = await mediaVersions(tx, actor, pins);
  const resources: Entry[] = [];
  for (const entry of document.resources ?? []) {
    const version = entry.media && existing.get(keyOf(entry.media));
    if (version) {
      if (version.metadata.kind !== entry.kind) throw new MapMediaFault('INVALID_MEDIA');
      if (!('top' in entry) || (version.top === digest(Buffer.from(entry.top.slice(prefix.length), 'base64')) &&
          version.dimetric === (entry.dimetric ? digest(Buffer.from(entry.dimetric.slice(prefix.length), 'base64')) : null))) {
        resources.push({ id: entry.id, kind: entry.kind, media: { assetId: version.assetId, version: version.version } });
        continue;
      }
    }
    if (!('top' in entry)) throw new MapMediaFault('NOT_FOUND');
    const media = await createPrivateMedia(tx, actor, entry, { inline: true, migratingSavedArtwork: savedPictures.has(fingerprint(entry)) });
    resources.push({ id: entry.id, kind: entry.kind, media });
  }
  const pinned: StoredMapDocument = { ...document, ...(document.resources && { resources }) };
  const rendered = await hydrateMapDocument(tx, actor, pinned);
  return { pinned: pinMapDocument(rendered), rendered };
}

export type { MapMediaMetadata };
