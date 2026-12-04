import { mapDocumentSchema, mapLimits, type MapDocument } from '@nri/contracts/map-studio';

async function checksum(document: MapDocument) {
  const bytes = new TextEncoder().encode(JSON.stringify(document));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, value => value.toString(16).padStart(2, '0')).join('');
}

export async function encodeMapProject(document: MapDocument) {
  const normalized = mapDocumentSchema.parse(document);
  return JSON.stringify({ container: 'everdoor.map', version: 1, sha256: await checksum(normalized), document: normalized });
}

export async function decodeMapProject(file: File): Promise<MapDocument> {
  if (file.size > mapLimits.documentBytes + 1024) throw new Error('MAP_SIZE');
  const raw: unknown = JSON.parse(await file.text());
  if (!raw || typeof raw !== 'object') throw new Error('FORMAT');
  if (!('container' in raw)) return mapDocumentSchema.parse(raw);
  if (raw.container !== 'everdoor.map' || !('version' in raw) || raw.version !== 1 ||
      !('sha256' in raw) || !('document' in raw)) throw new Error('FORMAT');
  const document = mapDocumentSchema.parse(raw.document);
  if (await checksum(document) !== raw.sha256) throw new Error('CHECKSUM');
  return document;
}
