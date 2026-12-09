import { mapThumbnail } from './background.js';
import { cosmeticSceneChanges, scenePropAppearance } from '@nri/contracts/map-scene-changes';
import { hydrateMapDocument, MapMediaFault, storeMapDocument } from './media.js';
import { registerMapMediaRoutes } from './mediaRoutes.js';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { archiveMapSchema, storedMapDocumentSchema, mapLimits, publishMapSchema, saveMapSchema, type MapDocument, type StoredMapDocument } from '@nri/contracts/map-studio';
import { cookieName } from '../../config/runtime.js';
import { isDeepStrictEqual } from 'node:util';
import { db } from '../../db/index.js';
import { auditEvents, mapProjects, mapPublications, mapRevisions, memberships, campaigns, scenes, sceneObjects, sceneLayers } from '../../db/schema.js';
import { digest, parseBody } from '../../security/access.js';
import { commandSessionIsActive, lockCommandSession, lockCampaignSceneActor, type Transaction } from '../../security/commandAccess.js';
import { publishMapToScene } from './publication.js';

const library = '/api/map-studio/projects';
const docBody = { bodyLimit: mapLimits.documentBytes, config: { rateLimit: { max: 60, timeWindow: '1 minute' } } };
const pathId = z.strictObject({ id: z.uuid() });
const pathRevision = pathId.extend({ revision: z.coerce.number().int().min(1).max(2147483646) });
const projectFields = { id: mapProjects.id, title: mapProjects.title, revision: mapProjects.revision,
  archivedAt: mapProjects.archivedAt, updatedAt: mapProjects.updatedAt };
const status = { UNAUTHENTICATED: 401, FORBIDDEN: 403, NOT_FOUND: 404, CONFLICT: 409, SCENE_ART_LIMIT: 413, INVALID_BUILDING_LEVELS: 422, PROJECT_LIMIT: 409, RENDER_BUSY: 503, MEDIA_LIMIT: 409, INVALID_MEDIA: 422 } as const;
type Failure = { error: keyof typeof status };
type Authenticated<T> = (tx: Transaction, actorId: string) => Promise<T | Failure>;
class SessionExpired extends Error {}

export async function authenticated<T>(request: FastifyRequest, reply: FastifyReply, action: Authenticated<T>, success = 200) {
  const cookie = request.cookies[cookieName];
  if (!cookie) return reply.code(401).send({ error: 'UNAUTHENTICATED' });
  const result = await db.transaction(async tx => {
    const tokenHash = digest(cookie);
    const actor = await lockCommandSession(tx, tokenHash);
    if (!actor) return { error: 'UNAUTHENTICATED' } as const;
    const value = await action(tx, actor.userId);
    if (!await commandSessionIsActive(tx, tokenHash)) {
      // The session may expire while waiting on a database lock.
      throw new SessionExpired();
    }
    return value;
  }).catch(error => {
    if (error instanceof MapMediaFault) return { error: error.code };
    if (error instanceof SessionExpired) return { error: 'UNAUTHENTICATED' } as const;
    throw error;
  });
  if (result && typeof result === 'object' && 'error' in result)
    return reply.header('Cache-Control', 'private, no-store').code(status[result.error as keyof typeof status]).send(result);
  if (Buffer.isBuffer(result)) reply.type('image/webp');
  if (!reply.hasHeader('Cache-Control')) reply.header('Cache-Control', 'private, no-store');
  return reply.code(success).send(result);
}

async function getProject(tx: Transaction, actorId: string, id: string, write = false) {
  const [project] = await tx.select(projectFields).from(mapProjects)
    .where(and(eq(mapProjects.id, id), eq(mapProjects.ownerId, actorId))).for(write ? 'update' : 'share').limit(1);
  return project;
}

async function getDocument(tx: Transaction, actorId: string, id: string, revision: number) {
  const [snapshot] = await tx.select({ document: mapRevisions.document }).from(mapRevisions)
    .where(and(eq(mapRevisions.projectId, id), eq(mapRevisions.revision, revision))).limit(1);
  return snapshot && hydrateMapDocument(tx, actorId, snapshot.document);
}

async function createProject(tx: Transaction, ownerId: string, document: StoredMapDocument) {
  // Serialize project allocations per author without locking the author's login row for writes.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('map-library:' || ${ownerId}, 0))`);
  const [{ count } = { count: 0 }] = await tx.select({ count: sql<number>`count(*)::int` }).from(mapProjects).where(eq(mapProjects.ownerId, ownerId));
  if (count >= mapLimits.projects) return { error: 'PROJECT_LIMIT' } as const;
  const [project] = await tx.insert(mapProjects).values({ ownerId, title: document.title }).returning(projectFields);
  if (!project) throw new Error('Map project insert returned no row');
  const { pinned, rendered } = await storeMapDocument(tx, ownerId, document);
  await tx.insert(mapRevisions).values({ projectId: project.id, revision: project.revision, document: pinned });
  return { project: { ...project, document: rendered } };
}

async function writeRevision(tx: Transaction, ownerId: string, id: string, current: number, document: StoredMapDocument, archivedAt: Date | null) {
  const revision = current + 1;
  const [project] = await tx.update(mapProjects).set({ revision, title: document.title, archivedAt, updatedAt: new Date() })
    .where(eq(mapProjects.id, id)).returning(projectFields);
  if (!project) throw new Error('Map project update returned no row');
  const [previous] = await tx.select({ document: mapRevisions.document }).from(mapRevisions)
    .where(and(eq(mapRevisions.projectId, id), eq(mapRevisions.revision, current)));
  const { pinned, rendered } = await storeMapDocument(tx, ownerId, document, previous?.document);
  await tx.insert(mapRevisions).values({ projectId: id, revision, document: pinned });
  return { project: { ...project, document: rendered } };
}

export function registerMapStudioRoutes(app: FastifyInstance) {
  registerMapMediaRoutes(app, authenticated);
  app.get('/api/scenes/:id/map-source', async (request, reply) => {
    const { id } = parseBody(pathId, request.params);
    return authenticated(request, reply, async (tx, actorId) => {
      const actor = await lockCampaignSceneActor(tx, digest(request.cookies[cookieName]!), id, { sceneStrength: 'share' });
      if ('error' in actor) return actor;
      if (actor.role === 'PLAYER') return { error: 'FORBIDDEN' };
      const [source] = await tx.select({ projectId: mapProjects.id, ownerId: mapProjects.ownerId, archivedAt: mapProjects.archivedAt })
        .from(mapPublications).innerJoin(mapProjects, eq(mapProjects.id, mapPublications.projectId)).where(eq(mapPublications.sceneId, id));
      return { published: Boolean(source), editableProjectId: source?.ownerId === actorId && !source.archivedAt ? source.projectId : null };
    });
  });
  app.get('/api/map-studio/resources', async (request, reply) => authenticated(request, reply, async (tx, actorId) => {
    const found = await tx.execute(sql`
      select p.id as "projectId", p.title as "projectTitle", r.value->>'id' as id,
             coalesce(r.value->>'name', media.metadata->>'name') as name, r.value->>'kind' as kind
      from map_projects p join map_revisions v on v.project_id = p.id and v.revision = p.revision
      cross join lateral jsonb_array_elements(coalesce(v.document->'resources', '[]'::jsonb)) r(value)
      left join map_media_versions media on media.asset_id = (r.value->'media'->>'assetId')::uuid
        and media.version = (r.value->'media'->>'version')::integer
      where p.owner_id = ${actorId} and p.archived_at is null
      order by p.updated_at desc, p.id, r.value->>'name'
    `);
    return { resources: found.rows };
  }));
  app.get(library + '/:id/resources/:resourceId', async (request, reply) => {
    const { id, resourceId } = parseBody(pathId.extend({resourceId:z.uuid()}), request.params);
    return authenticated(request, reply, async (tx, actorId) => {
      const row = await getProject(tx, actorId, id);
      if (!row || row.archivedAt) return { error:'NOT_FOUND' };
      const doc = await getDocument(tx, actorId, id, row.revision);
      const resource = doc?.resources?.find(item=>item.id===resourceId);
      return resource ? { resource } : {error:'NOT_FOUND'};
    });
  });
  app.get(library, async (request, reply) => authenticated(request, reply, async (tx, actorId) => ({
    projects: await tx.select({ ...projectFields, library: sql<MapDocument['library']>`${mapRevisions.document}->'library'`,
      projection: sql<MapDocument['projection']>`${mapRevisions.document}->>'projection'` }).from(mapProjects)
      .innerJoin(mapRevisions, and(eq(mapRevisions.projectId, mapProjects.id), eq(mapRevisions.revision, mapProjects.revision)))
      .where(eq(mapProjects.ownerId, actorId)).orderBy(desc(mapProjects.updatedAt)),
  })));
  app.post(library, docBody, async (request, reply) => {
    const document = parseBody(storedMapDocumentSchema, request.body);
    return authenticated(request, reply, (tx, actorId) => createProject(tx, actorId, document), 201);
  });
  app.get(library + '/:id', async (request, reply) => {
    const { id } = parseBody(pathId, request.params);
    return authenticated(request, reply, async (tx, actorId) => {
      const project = await getProject(tx, actorId, id);
      if (!project) return { error: 'NOT_FOUND' };
      const document = await getDocument(tx, actorId, id, project.revision);
      if (!document) return { error: 'NOT_FOUND' };
      return { project: { ...project, document } };
    });
  });
  app.get(library + '/:id/thumbnail', async (request, reply) => {
    const { id } = parseBody(pathId, request.params);
    return authenticated(request, reply, async (tx, actorId) => {
      const row = await getProject(tx, actorId, id);
      if (!row) return { error:'NOT_FOUND' };
      const document = await getDocument(tx, actorId, id, row.revision);
      return document ? mapThumbnail(id + ':' + row.revision, document) : { error:'NOT_FOUND' };
    });
  });
  app.get(library + '/:id/revisions', async (request, reply) => {
    const { id } = parseBody(pathId, request.params);
    return authenticated(request, reply, async (tx, actorId) => {
      if (!await getProject(tx, actorId, id)) return { error: 'NOT_FOUND' };
      const revisions = await tx.select({ revision: mapRevisions.revision, createdAt: mapRevisions.createdAt }).from(mapRevisions)
        .where(eq(mapRevisions.projectId, id)).orderBy(desc(mapRevisions.revision)).limit(50);
      return { revisions };
    });
  });
  app.get(library + '/:id/revisions/:revision', async (request, reply) => {
    const { id, revision } = parseBody(pathRevision, request.params);
    return authenticated(request, reply, async (tx, actorId) => {
      if (!await getProject(tx, actorId, id)) return { error: 'NOT_FOUND' };
      const document = await getDocument(tx, actorId, id, revision);
      return document ? { document } : { error: 'NOT_FOUND' };
    });
  });
  app.put(library + '/:id', docBody, async (request, reply) => {
    const { id } = parseBody(pathId, request.params);
    const { revision, document } = parseBody(saveMapSchema, request.body);
    return authenticated(request, reply, async (tx, actorId) => {
      const project = await getProject(tx, actorId, id, true);
      if (!project || project.archivedAt) return { error: 'NOT_FOUND' };
      if (project.revision !== revision) return { error: 'CONFLICT' };
      return writeRevision(tx, actorId, id, revision, document, null);
    });
  });
  app.put(library + '/:id/archive', async (request, reply) => {
    const { id } = parseBody(pathId, request.params);
    const { revision, archived } = parseBody(archiveMapSchema, request.body);
    return authenticated(request, reply, async (tx, actorId) => {
      const project = await getProject(tx, actorId, id, true);
      if (!project) return { error: 'NOT_FOUND' };
      if (project.revision !== revision) return { error: 'CONFLICT' };
      const document = await getDocument(tx, actorId, id, revision);
      if (!document) return { error: 'NOT_FOUND' };
      if (Boolean(project.archivedAt) === archived) return { project: { ...project, document } };
      return writeRevision(tx, actorId, id, revision, document, archived ? new Date() : null);
    });
  });
  app.post(library + '/:id/copy', async (request, reply) => {
    const { id } = parseBody(pathId, request.params);
    return authenticated(request, reply, async (tx, actorId) => {
      const project = await getProject(tx, actorId, id);
      if (!project) return { error: 'NOT_FOUND' };
      const document = await getDocument(tx, actorId, id, project.revision);
      if (!document) return { error: 'NOT_FOUND' };
      return createProject(tx, actorId, { ...document, title: document.title.slice(0, 73) + ' (copy)' });
    }, 201);
  });
  app.get(library + '/:id/publications', async (request, reply) => {
    const { id } = parseBody(pathId, request.params);
    return authenticated(request, reply, async (tx, actorId) => {
      if (!await getProject(tx, actorId, id)) return { error: 'NOT_FOUND' };
      const rows = await tx.select({ sceneId: scenes.id, title: scenes.title, revision: mapPublications.revision,
        active: scenes.isActive, published: scenes.published, version: scenes.version }).from(mapPublications)
        .innerJoin(scenes, eq(scenes.id, mapPublications.sceneId)).innerJoin(campaigns, eq(campaigns.id, scenes.campaignId))
        .innerJoin(memberships, and(eq(memberships.campaignId, scenes.campaignId), eq(memberships.userId, actorId)))
        .where(and(eq(mapPublications.projectId, id), sql`${memberships.role} in ('OWNER','GM')`,
          sql`${scenes.archivedAt} is null and ${campaigns.archivedAt} is null`)).orderBy(desc(mapPublications.createdAt));
      return { rows };
    });
  });
  app.put(library + '/:id/publications/:sceneId', async (request, reply) => {
    const { id, sceneId } = parseBody(pathId.extend({ sceneId: z.uuid() }), request.params);
    const input = parseBody(z.strictObject({ from: z.int().positive(), to: z.int().positive(), version: z.int().positive() }), request.body);
    return authenticated(request, reply, async (tx, actorId) => {
      const actor = await lockCampaignSceneActor(tx, digest(request.cookies[cookieName]!), sceneId, { sceneStrength: 'update' });
      if ('error' in actor) return actor;
      if (actor.role === 'PLAYER') return { error: 'FORBIDDEN' };
      const project = await getProject(tx, actorId, id);
      if (!project || project.archivedAt) return { error: 'NOT_FOUND' };
      const [link] = await tx.select().from(mapPublications).where(and(eq(mapPublications.sceneId, sceneId), eq(mapPublications.projectId, id))).for('update');
      if (!link) return { error: 'NOT_FOUND' };
      if (link.revision === input.to) return { revision: input.to };
      if (input.to !== project.revision || input.from !== link.revision || input.version !== actor.scene.version || actor.scene.isActive || actor.scene.published) return { error: 'CONFLICT' };
      const before = await getDocument(tx, actorId, id, input.from), after = await getDocument(tx, actorId, id, input.to);
      if (!before || !after || actor.scene.title !== before.title) return { error: 'CONFLICT' };
      const edits = cosmeticSceneChanges(before, after);
      if (!edits) return { error: 'CONFLICT' };
      const objects = edits.length ? await tx.select().from(sceneObjects).where(eq(sceneObjects.sceneId, sceneId)).for('update') : [];
      const layers = edits.length ? await tx.select().from(sceneLayers).where(eq(sceneLayers.sceneId, sceneId)).for('share') : [];
      const updates = [];
      let imageBytes = objects.reduce((n, o) => n + (o.mapAppearance?.image?.length ?? 0), 0);
      for (const id of edits) {
        const previous = before.elements.find(e => e.id === id), next = after.elements.find(e => e.id === id);
        if (previous?.kind !== 'PROP' || next?.kind !== 'PROP') return { error: 'CONFLICT' };
        const layer = after.layers.find(l => l.id === next.layer)!;
        if (!layer.visible) continue;
        const matches = objects.filter(o => !o.deletedAt && o.mapAppearance?.sourceElementId === id);
        const object = matches[0];
        if (matches.length !== 1 || !object || layers.find(l => l.id === object.layerId)?.kind !== (layer.private || next.gmOnly ? 'GM' : 'OBJECTS') || !isDeepStrictEqual(object.mapAppearance,
          { ...scenePropAppearance(before, previous, actor.scene.projection), sourceElementId:id }) ||
          Math.abs(object.opacity - layer.opacity * (previous.opacity ?? 1)) > .000001) return { error: 'CONFLICT' };
        const appearance = { ...scenePropAppearance(after, next, actor.scene.projection), sourceElementId:id };
        imageBytes += (appearance.image?.length ?? 0) - (object.mapAppearance?.image?.length ?? 0);
        updates.push({id:object.id, appearance, opacity:layer.opacity * (next.opacity ?? 1)});
      }
      if (imageBytes > 384 * 1024) return { error:'SCENE_ART_LIMIT' };
      for (const change of updates) await tx.update(sceneObjects).set({mapAppearance:change.appearance,opacity:change.opacity,
        version:sql`${sceneObjects.version} + 1`}).where(eq(sceneObjects.id,change.id));
      await tx.update(scenes).set({ title: after.title, version: actor.scene.version + 1 }).where(eq(scenes.id, sceneId));
      await tx.update(mapPublications).set({ revision: input.to }).where(eq(mapPublications.sceneId, sceneId));
      await tx.insert(auditEvents).values({ campaignId: actor.scene.campaignId, actorId, action: 'scene.map_draft_updated', targetId: sceneId });
      return { revision: input.to };
    });
  });
  app.post(library + '/:id/publish', { config: { rateLimit: { max: 12, timeWindow: '1 minute' } } }, async (request, reply) => {
    const cookie = request.cookies[cookieName];
    if (!cookie) return reply.code(401).send({ error: 'UNAUTHENTICATED' });
    const { id } = parseBody(pathId, request.params);
    const input = parseBody(publishMapSchema, request.body);
    const result = await publishMapToScene(digest(cookie), id, input, () => request.log.error('Map publication cleanup requires review'));
    if ('error' in result) return reply.code(status[result.error]).send(result);
    return reply.code(result.replayed ? 200 : 201).send({ sceneId: result.sceneId });
  });
}
