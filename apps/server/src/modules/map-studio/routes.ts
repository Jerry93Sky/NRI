import { and, desc, eq, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { archiveMapSchema, mapDocumentSchema, mapLimits, publishMapSchema, saveMapSchema, type MapDocument } from '@nri/contracts/map-studio';
import { cookieName } from '../../config/runtime.js';
import { db } from '../../db/index.js';
import { mapProjects, mapRevisions } from '../../db/schema.js';
import { digest, parseBody } from '../../security/access.js';
import { commandSessionIsActive, lockCommandSession, type Transaction } from '../../security/commandAccess.js';
import { publishMapToScene } from './publication.js';

const library = '/api/map-studio/projects';
const docBody = { bodyLimit: mapLimits.documentBytes, config: { rateLimit: { max: 60, timeWindow: '1 minute' } } };
const pathId = z.strictObject({ id: z.uuid() });
const pathRevision = pathId.extend({ revision: z.coerce.number().int().min(1).max(2147483646) });
const projectFields = { id: mapProjects.id, title: mapProjects.title, revision: mapProjects.revision,
  archivedAt: mapProjects.archivedAt, updatedAt: mapProjects.updatedAt };
const status = { UNAUTHENTICATED: 401, FORBIDDEN: 403, NOT_FOUND: 404, CONFLICT: 409, PROJECT_LIMIT: 409, RENDER_BUSY: 503 } as const;
type Failure = { error: keyof typeof status };
type Authenticated<T> = (tx: Transaction, actorId: string) => Promise<T | Failure>;
class SessionExpired extends Error {}

async function authenticated<T>(request: FastifyRequest, reply: FastifyReply, action: Authenticated<T>, success = 200) {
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
    if (error instanceof SessionExpired) return { error: 'UNAUTHENTICATED' } as const;
    throw error;
  });
  if (result && typeof result === 'object' && 'error' in result) return reply.code(status[result.error as keyof typeof status]).send(result);
  reply.header('Cache-Control', 'private, no-store');
  return reply.code(success).send(result);
}

async function getProject(tx: Transaction, actorId: string, id: string, write = false) {
  const [project] = await tx.select(projectFields).from(mapProjects)
    .where(and(eq(mapProjects.id, id), eq(mapProjects.ownerId, actorId))).for(write ? 'update' : 'share').limit(1);
  return project;
}

async function getDocument(tx: Transaction, id: string, revision: number) {
  const [snapshot] = await tx.select({ document: mapRevisions.document }).from(mapRevisions)
    .where(and(eq(mapRevisions.projectId, id), eq(mapRevisions.revision, revision))).limit(1);
  return snapshot?.document;
}

async function createProject(tx: Transaction, ownerId: string, document: MapDocument) {
  // Serialize project allocations per author without locking the author's login row for writes.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('map-library:' || ${ownerId}, 0))`);
  const [{ count } = { count: 0 }] = await tx.select({ count: sql<number>`count(*)::int` }).from(mapProjects).where(eq(mapProjects.ownerId, ownerId));
  if (count >= mapLimits.projects) return { error: 'PROJECT_LIMIT' } as const;
  const [project] = await tx.insert(mapProjects).values({ ownerId, title: document.title }).returning(projectFields);
  if (!project) throw new Error('Map project insert returned no row');
  await tx.insert(mapRevisions).values({ projectId: project.id, revision: project.revision, document });
  return { project: { ...project, document } };
}

async function writeRevision(tx: Transaction, id: string, current: number, document: MapDocument, archivedAt: Date | null) {
  const revision = current + 1;
  const [project] = await tx.update(mapProjects).set({ revision, title: document.title, archivedAt, updatedAt: new Date() })
    .where(eq(mapProjects.id, id)).returning(projectFields);
  if (!project) throw new Error('Map project update returned no row');
  await tx.insert(mapRevisions).values({ projectId: id, revision, document });
  return { project: { ...project, document } };
}

export function registerMapStudioRoutes(app: FastifyInstance) {
  app.get(library, async (request, reply) => authenticated(request, reply, async (tx, actorId) => ({
    projects: await tx.select(projectFields).from(mapProjects).where(eq(mapProjects.ownerId, actorId)).orderBy(desc(mapProjects.updatedAt)),
  })));
  app.post(library, docBody, async (request, reply) => {
    const document = parseBody(mapDocumentSchema, request.body);
    return authenticated(request, reply, (tx, actorId) => createProject(tx, actorId, document), 201);
  });
  app.get(library + '/:id', async (request, reply) => {
    const { id } = parseBody(pathId, request.params);
    return authenticated(request, reply, async (tx, actorId) => {
      const project = await getProject(tx, actorId, id);
      if (!project) return { error: 'NOT_FOUND' };
      const document = await getDocument(tx, id, project.revision);
      if (!document) return { error: 'NOT_FOUND' };
      return { project: { ...project, document } };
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
      const document = await getDocument(tx, id, revision);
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
      return writeRevision(tx, id, revision, document, null);
    });
  });
  app.put(library + '/:id/archive', async (request, reply) => {
    const { id } = parseBody(pathId, request.params);
    const { revision, archived } = parseBody(archiveMapSchema, request.body);
    return authenticated(request, reply, async (tx, actorId) => {
      const project = await getProject(tx, actorId, id, true);
      if (!project) return { error: 'NOT_FOUND' };
      if (project.revision !== revision) return { error: 'CONFLICT' };
      const document = await getDocument(tx, id, revision);
      if (!document) return { error: 'NOT_FOUND' };
      if (Boolean(project.archivedAt) === archived) return { project: { ...project, document } };
      return writeRevision(tx, id, revision, document, archived ? new Date() : null);
    });
  });
  app.post(library + '/:id/copy', async (request, reply) => {
    const { id } = parseBody(pathId, request.params);
    return authenticated(request, reply, async (tx, actorId) => {
      const project = await getProject(tx, actorId, id);
      if (!project) return { error: 'NOT_FOUND' };
      const document = await getDocument(tx, id, project.revision);
      if (!document) return { error: 'NOT_FOUND' };
      return createProject(tx, actorId, { ...document, title: document.title.slice(0, 73) + ' (copy)' });
    }, 201);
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
