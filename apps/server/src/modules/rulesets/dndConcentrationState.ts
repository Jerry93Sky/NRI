import { and, eq } from 'drizzle-orm';
import { dndConcentration, dndConcentrationChecks } from '../../db/schema.js';
import type { Transaction } from '../../security/commandAccess.js';

export async function endConcentration(tx: Transaction, characterId: string, activationId?: string) {
  const [ended] = await tx.delete(dndConcentration).where(and(eq(dndConcentration.characterId, characterId),
    activationId ? eq(dndConcentration.activationId, activationId) : undefined)).returning({ id: dndConcentration.activationId });
  if (!ended) return;
  await tx.update(dndConcentrationChecks).set({ status: 'cancelled' }).where(and(
    eq(dndConcentrationChecks.characterId, characterId), eq(dndConcentrationChecks.activationId, ended.id),
    eq(dndConcentrationChecks.status, 'pending'),
  ));
}
