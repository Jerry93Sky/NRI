import type { FastifyInstance } from 'fastify';
import { and, desc, eq, isNotNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { importedMapResourceSchema, mapMediaCatalogSchema, mapMediaCategory, mapMediaReference } from '@nri/contracts/map-studio';
import { mapMediaActivity, mapMediaAssets, mapMediaBlobs, mapMediaVersions } from '../../db/schema.js';
import { parseBody } from '../../security/access.js';
import { createPrivateMedia, mediaVersions, mediaVisibleTo, readMediaResource, replacePrivateMedia } from './media.js';
import type { authenticated } from './routes.js';

const path = '/api/map-studio/media';
const assetParams = z.strictObject({ assetId: z.uuid() });
const versionParams = assetParams.extend({ version: z.coerce.number().int().positive().max(2147483647) });
const upload = importedMapResourceSchema.omit({ media: true });
const mutateOptions = { bodyLimit: 270_000, config: { rateLimit: { max: 45, timeWindow: '1 minute' } } };
const catalogQuery = z.strictObject({
  q: z.string().trim().max(80).optional(),
  category: mapMediaCategory.optional(),
  kind: z.enum(['PROP', 'MATERIAL']).optional(),
  filter: z.enum(['favorite', 'recent', 'owned']).optional(),
  offset: z.coerce.number().int().min(0).max(2000).default(0),
});

export function registerMapMediaRoutes(app: FastifyInstance, scoped: typeof authenticated) {
  app.get(path, (request, reply) => {
    const { q, category, kind, filter, offset } = parseBody(catalogQuery, request.query);
    return scoped(request, reply, async (tx, actor) => {
      const row = mapMediaVersions;
      const activity = mapMediaActivity;
      const rows = await tx.select({ assetId: row.assetId, version: row.version, editable: eq(mapMediaAssets.ownerId, actor),
        metadata: row.metadata, dimetric: row.dimetric, checksum: row.top, favorite: activity.favorite, usedAt: activity.usedAt })
        .from(mapMediaAssets)
        .innerJoin(row, and(eq(row.assetId, mapMediaAssets.id), eq(row.version, mapMediaAssets.currentVersion)))
        .leftJoin(activity, and(eq(activity.assetId, row.assetId), eq(activity.userId, actor)))
        .where(and(mediaVisibleTo(actor),
          category ? sql`coalesce(${row.metadata}->>'category','OTHER') = ${category}` : undefined,
          kind ? sql`${row.metadata}->>'kind' = ${kind}` : undefined,
          q ? sql`position(lower(${q}) in lower(concat_ws(' ', ${row.metadata}->>'name', ${row.metadata}->>'nameRu', ${row.metadata}->>'tags'))) > 0` : undefined,
          filter === 'favorite' ? eq(activity.favorite, true) : undefined,
          filter === 'recent' ? isNotNull(activity.usedAt) : undefined,
          filter === 'owned' ? eq(mapMediaAssets.ownerId, actor) : undefined))
        .orderBy(filter === 'recent' ? desc(activity.usedAt) : sql`lower(${row.metadata}->>'name')`, row.assetId)
        .limit(49).offset(offset);
      return mapMediaCatalogSchema.parse({
        items: rows.slice(0, 48).map(({ metadata, dimetric, usedAt, favorite, editable, ...item }) => ({
          ...metadata, ...item, paired: Boolean(dimetric), editable: Boolean(editable), favorite: Boolean(favorite), usedAt: usedAt?.toISOString() ?? null,
        })),
        nextOffset: rows.length > 48 ? offset + 48 : null,
      });
    });
  });
  app.post(path, mutateOptions, (request, reply) => {
    const entry = parseBody(upload, request.body);
    return scoped(request, reply, async (tx, actor) => {
      const media = await createPrivateMedia(tx, actor, entry);
      return { resource: await readMediaResource(tx, actor, media) };
    }, 201);
  });
  app.post(path + '/:assetId/versions', mutateOptions, (request, reply) => {
    const { assetId } = parseBody(assetParams, request.params);
    const { expectedVersion, resource } = parseBody(z.strictObject({ expectedVersion: mapMediaReference.shape.version, resource: upload }), request.body);
    return scoped(request, reply, async (tx, actor) => {
      const media = await replacePrivateMedia(tx, actor, assetId, expectedVersion, resource);
      return { resource: await readMediaResource(tx, actor, media) };
    }, 201);
  });
  app.get(path + '/:assetId/versions', (request, reply) => {
    const { assetId } = parseBody(assetParams, request.params);
    return scoped(request, reply, async (tx, actor) => {
      const rows = await tx.select({ version: mapMediaVersions.version, createdAt: mapMediaVersions.createdAt })
        .from(mapMediaVersions).innerJoin(mapMediaAssets, eq(mapMediaAssets.id, mapMediaVersions.assetId))
        .where(and(eq(mapMediaAssets.id, assetId), mediaVisibleTo(actor))).orderBy(desc(mapMediaVersions.version));
      return rows.length ? { versions: rows } : { error: 'NOT_FOUND' };
    });
  });
  app.get(path + '/:assetId/versions/:version', (request, reply) => {
    const pin = parseBody(versionParams, request.params);
    return scoped(request, reply, async (tx, actor) => ({ resource: await readMediaResource(tx, actor, pin) }));
  });
  app.get(path + '/:assetId/versions/:version/image/:view', { config: { rateLimit: { max: 180, timeWindow: '1 minute' } } }, (request, reply) => {
    const { view, ...pin } = parseBody(versionParams.extend({ view: z.enum(['thumbnail', 'top', 'dimetric']) }), request.params);
    return scoped(request, reply, async (tx, actor) => {
      const versions = await mediaVersions(tx, actor, [pin]);
      const row = versions.values().next().value;
      if (!row) return { error: 'NOT_FOUND' };
      const checksum = view === 'dimetric' ? row.dimetric ?? row.top : row[view];
      const [blob] = await tx.select({ bytes: mapMediaBlobs.bytes }).from(mapMediaBlobs).where(eq(mapMediaBlobs.sha256, checksum));
      if (!blob) return { error: 'NOT_FOUND' };
      reply.header('X-Content-Type-Options', 'nosniff');
      if (row.curated && view === 'thumbnail') reply.header('Cache-Control', 'private, max-age=900, immutable');
      return blob.bytes;
    });
  });
  app.put(path + '/:assetId/activity', (request, reply) => {
    const { assetId } = parseBody(assetParams, request.params);
    const update = parseBody(z.strictObject({ favorite: z.boolean().optional(), used: z.literal(true).optional() })
      .refine(value => value.favorite !== undefined || value.used), request.body);
    return scoped(request, reply, async (tx, actor) => {
      const [asset] = await tx.select({ id: mapMediaAssets.id }).from(mapMediaAssets)
        .where(and(eq(mapMediaAssets.id, assetId), mediaVisibleTo(actor)));
      if (!asset) return { error: 'NOT_FOUND' };
      const set = { ...(update.favorite !== undefined && { favorite: update.favorite }), ...(update.used && { usedAt: new Date() }) };
      await tx.insert(mapMediaActivity).values({ assetId, userId: actor, ...set })
        .onConflictDoUpdate({ target: [mapMediaActivity.userId, mapMediaActivity.assetId], set });
      return { updated: true };
    });
  });
}
