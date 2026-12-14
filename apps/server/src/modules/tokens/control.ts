import { and, eq, isNull } from 'drizzle-orm';
import { characters } from '../../db/schema.js';
import type { Transaction } from '../../security/commandAccess.js';

// A token assignment alone cannot delegate an NPC or another player's sheet.
// Unlinked counters still use the table's ordinary token ownership rules.
export async function playerSheetControl(tx: Transaction, campaignId: string, characterId: string | null, userId: string) {
  if (!characterId) return true;
  const [pc] = await tx.select({ id: characters.id }).from(characters).where(and(
    eq(characters.id, characterId), eq(characters.campaignId, campaignId),
    eq(characters.kind, 'PC'), eq(characters.ownerUserId, userId), isNull(characters.archivedAt),
  )).limit(1);
  return Boolean(pc);
}
