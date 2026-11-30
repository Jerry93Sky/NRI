import { z } from 'zod';
import { characterDiagnosticSchema, characterPackagePinSchema, characterStateSchema } from '@nri/contracts/characters';

export const characterIdSchema = z.uuid().transform((value) => value.toLowerCase());
// PostgreSQL text and jsonb reject NUL and unpaired UTF-16 surrogates.
const databaseText = (value: string) => !/[\u0000\uD800-\uDFFF]/u.test(value);
const name = z.string().trim().min(1).max(80).refine(databaseText);
const values = characterStateSchema.shape.values.refine((fields) =>
  Object.values(fields).every((value) => typeof value !== 'string' || databaseText(value)));
const revision = z.number().int().min(1).max(2147483647);
const date = z.iso.datetime();
const sheet = characterStateSchema.safeExtend({ name, values });
const stamps = { revision, createdAt: date, updatedAt: date };

export const characterPageQuerySchema = z.strictObject({
  cursor: characterIdSchema.optional(),
  limit: z.string().regex(/^[1-9][0-9]{0,2}$/).transform(Number).pipe(z.number().max(100)).optional(),
});
export const createCharacterTemplateSchema = sheet.safeExtend({ pin: characterPackagePinSchema });
export const updateCharacterTemplateSchema = z.strictObject({
  expectedRevision: revision, name: name.optional(), values: values.optional(),
}).refine(({ name, values }) => name !== undefined || values !== undefined);
export const setCampaignRulesLockSchema = z.strictObject({ expectedRevision: revision.nullable(), pin: characterPackagePinSchema });
export const createCharacterAdmissionSchema = z.strictObject({ templateId: characterIdSchema, expectedTemplateRevision: revision });
export const decideCharacterAdmissionSchema = z.strictObject({
  expectedRevision: revision, decision: z.enum(['APPROVE', 'REJECT', 'CANCEL']),
});
export const createNpcSchema = sheet;
export const setCharacterOwnerSchema = z.strictObject({ expectedRevision: revision, ownerUserId: characterIdSchema.nullable() });
export const setCharacterArchiveSchema = z.strictObject({ expectedRevision: revision, archived: z.boolean() });

export const characterTemplateCardSchema = z.strictObject({ id: characterIdSchema, name, pin: characterPackagePinSchema, ...stamps });
export const characterTemplateViewSchema = characterTemplateCardSchema.extend(characterStateSchema.shape);
export const campaignRulesLockViewSchema = z.strictObject({
  campaignId: characterIdSchema, pin: characterPackagePinSchema, setByUserId: characterIdSchema, ...stamps,
});
export const characterAdmissionCardSchema = z.strictObject({
  id: characterIdSchema, campaignId: characterIdSchema, applicantUserId: characterIdSchema,
  originTemplateId: characterIdSchema, originTemplateRevision: revision, name,
  pin: characterPackagePinSchema, status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED']), ...stamps,
  decidedAt: date.nullable(), decidedByUserId: characterIdSchema.nullable(),
  decisionReason: z.enum(['APPROVED', 'REJECTED', 'APPLICANT_CANCELLED', 'MEMBERSHIP_REVOKED']).nullable(),
  characterId: characterIdSchema.optional(),
});
export const characterAdmissionViewSchema = characterAdmissionCardSchema.extend(characterStateSchema.shape);
export const characterCardSchema = z.strictObject({
  id: characterIdSchema, campaignId: characterIdSchema, name, kind: z.enum(['PC', 'NPC']),
  ownerUserId: characterIdSchema.nullable(), archivedAt: date.nullable(), ...stamps,
});
export const characterViewSchema = characterCardSchema.extend({
  ...characterStateSchema.shape, pin: characterPackagePinSchema, derived: z.record(z.string(), z.number().int()),
  originTemplateId: characterIdSchema.nullable(), admissionId: characterIdSchema.nullable(),
});
const page = <T extends z.ZodType>(item: T) => z.strictObject({ items: z.array(item), nextCursor: characterIdSchema.nullable() });
export const characterPersistenceResponses = {
  template: z.strictObject({ template: characterTemplateViewSchema }),
  templates: page(characterTemplateCardSchema),
  rulesLock: z.strictObject({ rulesLock: campaignRulesLockViewSchema.nullable() }),
  admission: z.strictObject({ admission: characterAdmissionViewSchema }),
  admissions: page(characterAdmissionCardSchema),
  character: z.strictObject({ character: characterViewSchema }),
  characters: page(characterCardSchema),
};

export const characterPersistenceErrorSchema = z.strictObject({
  error: z.enum(['INVALID_REQUEST', 'UNAUTHENTICATED', 'NOT_FOUND', 'FORBIDDEN', 'REVISION_CONFLICT',
    'INVALID_TRANSITION', 'RULESET_LOCKED', 'RULESET_MISMATCH', 'RULESET_REQUIRED', 'IDEMPOTENCY_CONFLICT',
    'RESULT_UNAVAILABLE', 'PAYLOAD_TOO_LARGE', 'INVALID_CHARACTER_STATE', 'INVALID_PACKAGE_PIN',
    'PINNED_PACKAGE_UNAVAILABLE', 'INVALID_OWNER', 'PENDING_ADMISSION_EXISTS']),
  diagnostics: z.array(characterDiagnosticSchema).max(16).optional(),
});
export type CharacterPersistenceError = z.infer<typeof characterPersistenceErrorSchema>;
