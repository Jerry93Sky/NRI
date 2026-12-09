import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { importedMapResourceSchema } from '@nri/contracts/map-studio';
import { db } from '../../db/index.js';
import { mapMediaAssets, mapMediaVersions } from '../../db/schema.js';
import { insertMediaVersion } from './media.js';

const root = new URL('../../../assets/map-media/', import.meta.url);
const file = z.strictObject({ file: z.string().regex(/^[a-z0-9-]+\.(?:top|dimetric)\.webp$/), sha256: z.string().regex(/^[0-9a-f]{64}$/) });
const manifest = z.array(importedMapResourceSchema.omit({ top: true, dimetric: true, media: true }).extend({
  version: z.int().positive(),
  files: z.strictObject({ top: file, dimetric: file.optional() }),
})).max(400);
async function openVariant(variant: z.infer<typeof file>) {
  const bytes = await readFile(new URL(variant.file, root));
  if (createHash('sha256').update(bytes).digest('hex') !== variant.sha256) throw new Error('Built-in Map Studio media checksum mismatch');
  return 'data:image/webp;base64,' + bytes.toString('base64');
}

export async function seedMapMedia() {
  const definitions = manifest.parse(JSON.parse(await readFile(new URL('index.json', root), 'utf8')));
  await db.transaction(async tx => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('map-media:everdoor-catalog', 0))`);
    for (const { version, files, ...definition } of definitions) {
      const [asset] = await tx.select().from(mapMediaAssets).where(eq(mapMediaAssets.id, definition.id));
      if (asset && asset.ownerId !== null) throw new Error('Built-in Map Studio media ID already used');
      const [existing] = await tx.select().from(mapMediaVersions).where(and(eq(mapMediaVersions.assetId, definition.id), eq(mapMediaVersions.version, version)));
      if (existing) {
        const { id: _id, ...metadata } = definition;
        if (existing.top !== files.top.sha256 || existing.dimetric !== (files.dimetric?.sha256 ?? null) ||
            !isDeepStrictEqual(existing.metadata, metadata))
          throw new Error('Existing built-in media version must remain immutable');
        continue;
      }
      const resource = importedMapResourceSchema.parse({ ...definition, top: await openVariant(files.top),
        ...(files.dimetric && { dimetric: await openVariant(files.dimetric) }) });
      if (!asset) await tx.insert(mapMediaAssets).values({ id: definition.id, currentVersion: version });
      await insertMediaVersion(tx, definition.id, version, resource);
      if (asset && asset.currentVersion < version) await tx.update(mapMediaAssets).set({ currentVersion: version }).where(eq(mapMediaAssets.id, asset.id));
    }
  });
}
