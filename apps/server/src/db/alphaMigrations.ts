import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Pool } from 'pg';
import { z } from 'zod';

const journal = z.object({ entries: z.array(z.object({
  idx: z.number().int().nonnegative(),
  when: z.number().int().positive(),
  tag: z.string().regex(/^\d{4}_[a-z0-9_]+$/),
})).min(1) });
const digest = (source: string) => createHash('sha256').update(source).digest('hex');
const gameBranch = new Set([
  '0048_dnd_concentration', '0049_dnd_inspiration', '0050_end_inactive_concentration',
  '0051_character_level_history', '0052_campaign_rules_migrations', '0053_advancement_drafts',
  '0054_campaign_tabletop_mode',
]);

export async function migrateAlpha(pool: Pool, folder: string) {
  const { entries } = journal.parse(JSON.parse(await readFile(join(folder, 'meta/_journal.json'), 'utf8')));
  if (entries.some((entry, index) => entry.idx !== index || index > 0 && entry.when <= entries[index - 1]!.when) ||
    new Set(entries.map(entry => entry.tag)).size !== entries.length) {
    throw new Error('Migration journal must contain unique files and strictly ordered timestamps');
  }
  const migrations = await Promise.all(entries.map(async entry => {
    const source = (await readFile(join(folder, entry.tag + '.sql'), 'utf8')).replace(/\r\n/g, '\n');
    return { ...entry, source, hash: digest(source), windowsHash: digest(source.replace(/\n/g, '\r\n')) };
  }));
  const db = await pool.connect();
  let appliedCount = 0;
  try {
    await db.query('BEGIN');
    await db.query("SELECT pg_advisory_xact_lock(hashtext('everdoor.migrations'), 0)");
    await db.query('CREATE SCHEMA IF NOT EXISTS drizzle');
    await db.query(`CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (
      id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint
    )`);
    const applied = await db.query<{ created_at: string | null; hash: string }>(
      'SELECT created_at, hash FROM drizzle.__drizzle_migrations ORDER BY created_at');
    const known = new Map(migrations.map(row => [String(row.when), row]));
    const seen = new Set<number>();
    for (const row of applied.rows) {
      const expected = row.created_at === null ? undefined : known.get(row.created_at);
      if (!expected || seen.has(expected.when) || (row.hash !== expected.hash && row.hash !== expected.windowsHash)) {
        throw new Error('Unrecognized migration history at timestamp ' + (row.created_at ?? 'missing'));
      }
      seen.add(expected.when);
    }
    const newest = Math.max(0, ...seen);
    const missing = migrations.filter(migration => !seen.has(migration.when));
    for (const migration of missing) {
      // Only the known game-branch migrations can be absent below a Map Studio receipt.
      // An unexpected gap may represent an incomplete restore and needs investigation.
      if (migration.when < newest && !gameBranch.has(migration.tag)) {
        throw new Error('Unexpected gap in migration history at ' + migration.tag);
      }
    }
    for (const migration of missing) {
      for (const statement of migration.source.split('--> statement-breakpoint')) {
        if (statement.trim()) await db.query(statement);
      }
      await db.query('INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ($1, $2)', [migration.hash, migration.when]);
      appliedCount++;
    }
    await db.query('COMMIT');
    return { applied: appliedCount, total: migrations.length };
  } catch (error) {
    await db.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    db.release();
  }
}
