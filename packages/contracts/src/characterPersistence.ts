import { z } from 'zod';
import {
  characterDiagnosticSchema, characterFieldIdSchema, characterLimits, characterPackagePinSchema, characterSheetFormSchema, characterStateSchema,
} from '@nri/contracts/characters';
import { sheetImageSchema, sheetProfileContentSchema } from '@nri/contracts/sheet-profile';
import { dndLevelOneCreationSchema } from '@nri/contracts/dnd-level-one';
import { dndAbilitySchema, dndLevelOnePackageVersions } from '@nri/contracts/dnd';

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
export const updateCharacterSheetSchema = z.strictObject({
  expectedRevision: revision, name: name.optional(),
  values: values.refine((fields) => Object.keys(fields).length <= characterLimits.fields).optional(),
}).refine(({ name, values }) => name !== undefined || (values !== undefined && Object.keys(values).length > 0));
export const setCharacterOwnerSchema = z.strictObject({ expectedRevision: revision, ownerUserId: characterIdSchema.nullable() });
export const setCharacterArchiveSchema = z.strictObject({ expectedRevision: revision, archived: z.boolean() });
export const bindTokenCharacterSchema = z.strictObject({ expectedTokenVersion: revision, characterId: characterIdSchema.nullable() });
export const adjustLinkedCharacterResourceSchema = z.strictObject({
  expectedCharacterId: characterIdSchema, expectedRevision: revision, fieldId: characterFieldIdSchema,
  delta: z.union([z.literal(-1), z.literal(1)]),
});

export const characterTemplateCardSchema = z.strictObject({
  id: characterIdSchema, name, pin: characterPackagePinSchema, ...stamps,
  archivedAt: date.nullable().optional(),
  portrait: sheetImageSchema.optional(),
  classId: z.string().max(48).optional(),
  level: z.number().int().min(1).max(20).optional(),
});
export const characterTemplateViewSchema = characterTemplateCardSchema.extend({
  ...characterStateSchema.shape, derived: z.record(z.string(), z.number()).optional(),
});
export const characterTemplateCollectionQuerySchema = characterPageQuerySchema.extend({
  archived: z.enum(['yes', 'no']).optional(),
  search: z.string().trim().max(80).refine(databaseText).optional(),
  edition: z.enum(['2014', '2024', 'other']).optional(),
});
export const setTemplateArchiveSchema = z.strictObject({ expectedRevision: revision, archived: z.boolean() });
export const copyTemplateSchema = z.strictObject({ expectedRevision: revision });

const draftChoice = z.union([z.string().max(500).refine(databaseText), z.int().min(-100).max(100),
  z.array(z.string().max(80).refine(databaseText)).max(40)]);
export const characterDraftContentSchema = z.strictObject({
  name: z.string().max(80).refine(databaseText),
  edition: z.enum(['2014', '2024']).nullable(),
  packageVersion: z.enum(dndLevelOnePackageVersions).optional(),
  step: z.int().min(0).max(13),
  choices: z.record(z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,40}$/), draftChoice)
    .refine(fields => Object.keys(fields).length <= 48),
  profile: sheetProfileContentSchema,
});
export const characterAbilityRollSchema = z.array(z.array(z.int().min(1).max(6)).length(4)).length(6);
export type CharacterAbilityRoll = z.infer<typeof characterAbilityRollSchema>;
export function characterAbilityRollTotals(packet: CharacterAbilityRoll) {
  return packet.map(dice => dice.reduce((sum, die) => sum + die, 0) - Math.min(...dice));
}
const characterDraftCardSchema = z.strictObject({ id: characterIdSchema, revision, updatedAt: date,
  name: characterDraftContentSchema.shape.name, edition: characterDraftContentSchema.shape.edition });
const characterDraftViewSchema = characterDraftCardSchema.extend({ content: characterDraftContentSchema,
  abilityRoll: characterAbilityRollSchema.optional() });
export const updateCharacterDraftSchema = z.strictObject({ expectedRevision: revision, content: characterDraftContentSchema });
export const finishCharacterDraftSchema = z.strictObject({ expectedRevision: revision });
export const characterDraftResponses = {
  list: z.strictObject({ items: z.array(characterDraftCardSchema).max(50) }),
  draft: characterDraftViewSchema,
};
export type CharacterDraft = z.infer<typeof characterDraftViewSchema>;
export type CharacterDraftContent = z.infer<typeof characterDraftContentSchema>;

export function readDndDraftCreation({ choices, edition, packageVersion }: CharacterDraftContent) {
  const scoreChoice = (ability: string) => choices[choices.method === 'rolled' ? 'rolled-' + ability : ability];
  return dndLevelOneCreationSchema.safeParse({
    edition, packageVersion, classId: choices.classId, originId: choices.originId, backgroundId: choices.backgroundId,
    abilityAllocation: {
      method: choices.method,
      scores: Object.fromEntries(dndAbilitySchema.options.map(ability => [ability, scoreChoice(ability)])),
    },
    ...(edition === '2024' && { abilityIncreases: Object.fromEntries(dndAbilitySchema.options.map(ability => [ability, choices['increase-' + ability] ?? 0])) }),
    classSkills: choices.classSkills ?? [], expertise: choices.expertise,
    speciesSkill: choices.speciesSkill, speciesCantrip: choices.speciesCantrip,
    cantrips: choices.cantrips, spellbook: choices.spellbook, preparedSpells: choices.preparedSpells,
    languages: choices.languages,
    equipment: choices.equipment, classFeature: choices.classFeature,
  });
}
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
  ...characterStateSchema.shape, pin: characterPackagePinSchema, derived: z.record(z.string(), z.number()),
  originTemplateId: characterIdSchema.nullable(), admissionId: characterIdSchema.nullable(),
});
const page = <T extends z.ZodType>(item: T) => z.strictObject({ items: z.array(item), nextCursor: characterIdSchema.nullable() });
const characterSheetViewSchema = z.strictObject({ character: characterViewSchema, form: characterSheetFormSchema, canEditName: z.boolean() });
export const characterPersistenceResponses = {
  starters: z.strictObject({ items: z.array(z.strictObject({
    label: name, pin: characterPackagePinSchema, form: characterSheetFormSchema, values,
  })) }),
  template: z.strictObject({ template: characterTemplateViewSchema }),
  templates: page(characterTemplateCardSchema),
  rulesLock: z.strictObject({ rulesLock: campaignRulesLockViewSchema.nullable() }),
  admission: z.strictObject({ admission: characterAdmissionViewSchema }),
  admissions: page(characterAdmissionCardSchema),
  character: z.strictObject({ character: characterViewSchema }),
  sheet: characterSheetViewSchema,
  tokenCharacter: z.strictObject({ tokenVersion: revision, linked: z.boolean(), sheet: characterSheetViewSchema.nullable() }),
  characters: page(characterCardSchema),
};

export const characterPersistenceErrorSchema = z.strictObject({
  error: z.enum(['INVALID_REQUEST', 'UNAUTHENTICATED', 'NOT_FOUND', 'FORBIDDEN', 'REVISION_CONFLICT',
    'INVALID_TRANSITION', 'RULESET_LOCKED', 'RULESET_MISMATCH', 'RULESET_REQUIRED', 'IDEMPOTENCY_CONFLICT',
    'RESULT_UNAVAILABLE', 'PAYLOAD_TOO_LARGE', 'INVALID_CHARACTER_STATE', 'INVALID_PACKAGE_PIN',
    'PINNED_PACKAGE_UNAVAILABLE', 'INVALID_OWNER', 'PENDING_ADMISSION_EXISTS', 'RESOURCE_LIMIT']),
  diagnostics: z.array(characterDiagnosticSchema).max(16).optional(),
});
export type CharacterPersistenceError = z.infer<typeof characterPersistenceErrorSchema>;
export type CharacterView = z.infer<typeof characterViewSchema>;
export type CharacterSheetView = z.infer<typeof characterPersistenceResponses.sheet>;
export type UpdateCharacterSheet = z.infer<typeof updateCharacterSheetSchema>;
export type CharacterStarter = z.infer<typeof characterPersistenceResponses.starters>['items'][number];
export type BindTokenCharacter = z.infer<typeof bindTokenCharacterSchema>;
export type AdjustLinkedCharacterResource = z.infer<typeof adjustLinkedCharacterResourceSchema>;
