import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, gt, inArray } from 'drizzle-orm';
import { compileRuleset, parseRuleDraft, type RuleResult, type RulesetDefinition } from '@nri/contracts/rules';
import type { CharacterPackagePin } from '@nri/contracts/characters';
import { rulesetProjects as projects, rulesetVersions as versions } from '../../db/schema.js';
import { mutate, type Context } from '../characters/persistence.js';
import { publishedPin, RulesFault } from './packages.js';

export function checked<T>(result: RuleResult<T>, code = 'INVALID_RULESET'): T {
  if (!result.ok) throw new RulesFault(422, code, result.diagnostics);
  return result.value;
}
type Project = typeof projects.$inferSelect;
function assertRevision(row: Project, revision: number) {
  if (row.revision !== revision) throw new RulesFault(409, 'REVISION_CONFLICT');
}
async function project(ctx: Context, id: string, lock = false) {
  const q = ctx.tx
    .select()
    .from(projects)
    .where(and(eq(projects.ownerId, ctx.userId), eq(projects.id, id)));
  const [row] = await (lock ? q.for('update') : q);
  if (!row) throw new RulesFault(404, 'NOT_FOUND');
  return row;
}
const versionColumns = {
  projectId: versions.projectId,
  version: versions.version,
  digest: versions.digest,
  publishedAt: versions.publishedAt,
};
function card(row: Project, history: { version: string; digest: string; publishedAt: Date }[]) {
  const d = row.definition;
  return {
    id: row.id,
    packageId: d.packageId,
    name: d.name,
    revision: row.revision,
    archived: row.archived,
    updatedAt: row.updatedAt.toISOString(),
    validated: compileRuleset(d).ok,
    importedFrom: row.importedFrom,
    author: d.author,
    language: d.language,
    license: d.license,
    formCount: d.forms.length,
    actionCount: d.actions.length,
    versions: history.map((v) => ({
      pin: {
        packageId: row.packageId,
        version: v.version,
        formatVersion: 2 as const,
        semanticsVersion: 2 as const,
        digest: v.digest,
      },
      publishedAt: v.publishedAt.toISOString(),
    })),
  };
}
export async function listRulesets(ctx: Context, cursor?: string) {
  const rows = await ctx.tx
    .select()
    .from(projects)
    .where(and(eq(projects.ownerId, ctx.userId), cursor ? gt(projects.id, cursor) : undefined))
    .orderBy(asc(projects.id))
    .limit(101);
  const batch = rows.slice(0, 100);
  const history = batch.length
    ? await ctx.tx
        .select(versionColumns)
        .from(versions)
        .where(
          inArray(
            versions.projectId,
            batch.map((p) => p.id),
          ),
        )
        .orderBy(desc(versions.publishedAt))
    : [];
  return {
    items: batch.map((r) =>
      card(
        r,
        history.filter((v) => v.projectId === r.id),
      ),
    ),
    nextCursor: rows.length > 100 ? batch[99]!.id : null,
  };
}
export async function detail(ctx: Context, id: string) {
  const row = await project(ctx, id);
  const history = await ctx.tx
    .select(versionColumns)
    .from(versions)
    .where(eq(versions.projectId, id))
    .orderBy(desc(versions.publishedAt));
  return { ruleset: { ...card(row, history), definition: row.definition } };
}
export async function createProject(ctx: Context, key: string, raw: unknown, importPin?: CharacterPackagePin) {
  const def = importPin ? checked(compileRuleset(raw)) : checked(parseRuleDraft(raw));
  if (importPin) {
    const actual = publishedPin(def);
    if (
      actual.packageId !== importPin.packageId ||
      actual.version !== importPin.version ||
      actual.formatVersion !== importPin.formatVersion ||
      actual.semanticsVersion !== importPin.semanticsVersion ||
      actual.digest !== importPin.digest
    )
      throw new RulesFault(422, 'DIGEST_MISMATCH');
  }
  return mutate(
    ctx,
    key,
    importPin ? 'ruleset.import' : 'ruleset.create',
    { definition: def, importPin: importPin ?? null },
    201,
    async () => {
      // Imported content is a private editable fork. Its verified source digest is preserved separately.
      const definition = importPin ? { ...def, packageId: 'homebrew.p' + randomUUID().replaceAll('-', '') } : def;
      if (definition.packageId.startsWith('everdoor.')) throw new RulesFault(422, 'RESERVED_PACKAGE');
      const [row] = await ctx.tx
        .insert(projects)
        .values({ ownerId: ctx.userId, packageId: definition.packageId, definition, importedFrom: importPin ?? null })
        .onConflictDoNothing()
        .returning();
      if (!row) throw new RulesFault(409, 'PACKAGE_ID_IN_USE');
      return { id: row.id, data: await detail(ctx, row.id) };
    },
    (id) => detail(ctx, id),
  );
}
export function updateProject(
  ctx: Context,
  key: string,
  id: string,
  input: { expectedRevision: number; definition?: unknown; archived?: boolean | undefined },
) {
  const def = input.definition !== undefined ? checked(parseRuleDraft(input.definition)) : undefined;
  return mutate(
    ctx,
    key,
    'ruleset.edit',
    { id, ...input },
    200,
    async () => {
      const row = await project(ctx, id, true);
      assertRevision(row, input.expectedRevision);
      if (def && (row.archived || def.packageId !== row.packageId)) throw new RulesFault(409, 'INVALID_TRANSITION');
      await ctx.tx
        .update(projects)
        .set({
          ...(def && { definition: def }),
          ...(input.archived !== undefined && { archived: input.archived }),
          revision: row.revision + 1,
          updatedAt: new Date(),
        })
        .where(eq(projects.id, id));
      return { id, data: await detail(ctx, id) };
    },
    (r) => detail(ctx, r),
  );
}
export async function exportVersion(ctx: Context, id: string, version: string) {
  await project(ctx, id);
  const [row] = await ctx.tx
    .select()
    .from(versions)
    .where(and(eq(versions.projectId, id), eq(versions.version, version)));
  if (!row) throw new RulesFault(404, 'NOT_FOUND');
  return { pin: publishedPin(row.definition), definition: row.definition };
}
export function publishProject(ctx: Context, key: string, id: string, expectedRevision: number) {
  async function published(id: string, version: string | undefined) {
    if (!version) throw new RulesFault(409, 'RESULT_UNAVAILABLE');
    return { ...(await detail(ctx, id)), pin: (await exportVersion(ctx, id, version)).pin };
  }
  return mutate(
    ctx,
    key,
    'ruleset.publish',
    { id, expectedRevision },
    201,
    async () => {
      const row = await project(ctx, id, true);
      assertRevision(row, expectedRevision);
      if (row.archived) throw new RulesFault(409, 'INVALID_TRANSITION');
      const definition = checked(compileRuleset(row.definition));
      const pin = publishedPin(definition);
      const [version] = await ctx.tx
        .insert(versions)
        .values({ projectId: id, version: pin.version, digest: pin.digest, definition })
        .onConflictDoNothing()
        .returning({ version: versions.version });
      if (!version) throw new RulesFault(409, 'VERSION_COLLISION');
      await ctx.tx
        .update(projects)
        .set({ revision: row.revision + 1, updatedAt: new Date() })
        .where(eq(projects.id, id));
      return { id, receiptRef: pin.version, data: { ...(await detail(ctx, id)), pin } };
    },
    published,
  );
}
