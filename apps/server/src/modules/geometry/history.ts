import { isDeepStrictEqual } from 'node:util';
import { and, eq, inArray } from 'drizzle-orm';
import { sceneGeometryScale, type GeometryHistoryState } from '@nri/contracts/geometry';
import { sceneGeometry, sceneGeometryHistory, sceneObstacles, type GeometryHistoryEntry } from '../../db/schema.js';
import type { Transaction } from '../../security/commandAccess.js';
import { lightingFitsScene, readSceneLighting } from './lightingState.js';

type HistoryScope = { sceneId: string; campaignId: string; userId: string };
type Obstacle = typeof sceneObstacles.$inferSelect;
const limit = 50;

function historyKey({ sceneId, userId }: HistoryScope) {
  return and(eq(sceneGeometryHistory.sceneId, sceneId), eq(sceneGeometryHistory.userId, userId));
}

async function loadHistory(tx: Transaction, scope: HistoryScope) {
  const [history] = await tx.select().from(sceneGeometryHistory).where(historyKey(scope));
  return history;
}

export async function readGeometryHistory(tx: Transaction, scope: HistoryScope, revision: number): Promise<GeometryHistoryState> {
  const history = await loadHistory(tx, scope);
  if (!history || history.revision !== revision) return { canUndo: false, canRedo: false, stale: Boolean(history) };
  return { canUndo: history.cursor > 0, canRedo: history.cursor < history.entries.length, stale: false };
}

export async function recordGeometryHistory(tx: Transaction, scope: HistoryScope, revision: number, entry: GeometryHistoryEntry) {
  const history = await loadHistory(tx, scope);
  const applied = history?.revision === revision ? history.entries.slice(0, history.cursor) : [];
  const entries = [...applied, entry].slice(-limit);
  const state = { revision: revision + 1, cursor: entries.length, entries };
  await tx.insert(sceneGeometryHistory).values({ ...scope, ...state }).onConflictDoUpdate({
    target: [sceneGeometryHistory.sceneId, sceneGeometryHistory.userId], set: state,
  });
}

function shape({ version: _version, ...obstacle }: Obstacle) { return obstacle; }

export async function applyGeometryHistory(tx: Transaction, scope: HistoryScope, revision: number,
  direction: 'undo' | 'redo', width: number, height: number) {
  const history = await loadHistory(tx, scope);
  if (history && history.revision !== revision) return { error: 'CONFLICT' } as const;
  const cursor = history?.cursor ?? 0;
  const entry = history?.entries[direction === 'undo' ? cursor - 1 : cursor];
  if (!entry) return { error: 'GEOMETRY_HISTORY_EMPTY' } as const;

  if ('lighting' in entry) {
    const { before, after } = entry.lighting;
    const [old, next] = direction === 'undo' ? [after, before] : [before, after];
    if (!isDeepStrictEqual(old, await readSceneLighting(tx, scope.sceneId))) return { error: 'CONFLICT' } as const;
    if (!lightingFitsScene(next, width, height)) return { error: 'GEOMETRY_OUT_OF_BOUNDS' } as const;
    await tx.update(sceneGeometry).set({ lighting: next }).where(eq(sceneGeometry.sceneId, scope.sceneId));
  } else {
    const error = await restoreObstacles(tx, scope, revision, direction, width, height, entry.changes);
    if (error) return { error } as const;
  }
  await tx.update(sceneGeometryHistory).set({ revision: revision + 1, cursor: cursor + (direction === 'undo' ? -1 : 1) })
    .where(historyKey(scope));
  return { changed: true } as const;
}

async function restoreObstacles(tx: Transaction, scope: HistoryScope, revision: number, direction: 'undo' | 'redo',
  width: number, height: number, changed: Extract<GeometryHistoryEntry, { changes: unknown }>['changes']) {
  const changes = changed.map(change => ({
    old: direction === 'undo' ? change.after : change.before,
    next: direction === 'undo' ? change.before : change.after,
    id: (change.before ?? change.after)!.id,
  }));
  const present = await tx.select().from(sceneObstacles)
    .where(and(eq(sceneObstacles.sceneId, scope.sceneId), inArray(sceneObstacles.id, changes.map(change => change.id))));
  const current = new Map(present.map(obstacle => [obstacle.id, obstacle]));
  for (const { id, old, next } of changes) {
    const live = current.get(id);
    if (old ? !live || !isDeepStrictEqual(shape(old), shape(live)) : live) return 'CONFLICT' as const;
    if (next && (next.startX > width * sceneGeometryScale || next.endX > width * sceneGeometryScale ||
      next.startY > height * sceneGeometryScale || next.endY > height * sceneGeometryScale)) {
      return 'GEOMETRY_OUT_OF_BOUNDS' as const;
    }
  }
  for (const { id, old, next } of changes) {
    const obstacle = and(eq(sceneObstacles.sceneId, scope.sceneId), eq(sceneObstacles.id, id));
    if (next) {
      const { id: _id, sceneId: _sceneId, ...fields } = next;
      // Creation and restoration reuse identity but never reuse a stale optimistic version.
      const version = Math.max(revision, current.get(id)?.version ?? 0, next.version, old?.version ?? 0) + 1;
      if (old) await tx.update(sceneObstacles).set({ ...fields, version }).where(obstacle);
      else await tx.insert(sceneObstacles).values({ ...fields, id, sceneId: scope.sceneId, version });
    } else await tx.delete(sceneObstacles).where(obstacle);
  }
}
