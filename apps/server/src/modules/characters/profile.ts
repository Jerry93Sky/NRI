import type { FastifyInstance } from 'fastify';
import { sql } from 'drizzle-orm';
import sharp from 'sharp';
import { defaultSheetProfile, sheetImageSchema, sheetProfileSchema, type SheetProfileContent } from '@nri/contracts/sheet-profile';
import { campaignScope, fail, getCharacter, getTemplate, mutate, personalScope, type CampaignContext, type Context } from './persistence.js';
import { actor, command, param, parse } from './request.js';

const campaignPath = '/api/campaigns/:campaignId/characters/:id/profile';
const personalPath = '/api/character-templates/:id/profile';
const profileBodyLimit = 225_000;
const prefix = 'data:image/webp;base64,';

async function normalizeImage(image: string | null | undefined) {
  if (!image) return null;
  try {
    const bytes = Buffer.from(image.slice(prefix.length), 'base64');
    const decoder = sharp(bytes, { limitInputPixels: 512 * 512, failOn: 'error' });
    const info = await decoder.metadata();
    if (info.format !== 'webp' || !info.width || !info.height || info.width > 512 || info.height > 512 || (info.pages ?? 1) > 1) {
      fail(400, 'INVALID_REQUEST');
    }
    const normalized = await decoder.rotate().webp({ quality: 80 }).toBuffer();
    const checked = sheetImageSchema.safeParse(prefix + normalized.toString('base64'));
    if (checked.success) return checked.data;
  } catch {
    fail(400, 'INVALID_REQUEST');
  }
  fail(400, 'INVALID_REQUEST');
}

export async function normalizeProfile(content: SheetProfileContent, previous?: SheetProfileContent) {
  const [portrait, tokenImage] = await Promise.all([
    content.portrait === previous?.portrait ? previous.portrait : normalizeImage(content.portrait),
    content.tokenImage === previous?.tokenImage ? previous?.tokenImage ?? null : normalizeImage(content.tokenImage),
  ]);
  return { ...content, portrait, tokenImage };
}

function profileTable(personal: boolean) {
  return personal
    ? { table: sql`character_template_profiles`, foreignKey: sql`template_id` }
    : { table: sql`character_sheet_profiles`, foreignKey: sql`character_id` };
}

async function readProfile(ctx: Context, id: string, personal: boolean) {
  const { table, foreignKey } = profileTable(personal);
  const result = await ctx.tx.execute(sql`select biography, portrait, token_image as "tokenImage", columns, revision
    from ${table} where ${foreignKey}=${id}`);
  return sheetProfileSchema.parse(result.rows[0] ?? defaultSheetProfile);
}

export async function writeProfile(ctx: Context, id: string, personal: boolean, revision: number, input: SheetProfileContent) {
  const { table, foreignKey } = profileTable(personal);
  await ctx.tx.execute(sql`insert into ${table}(${foreignKey},revision,biography,portrait,token_image,columns)
    values(${id},${revision},${input.biography},${input.portrait},${input.tokenImage ?? null},${input.columns})
    on conflict(${foreignKey}) do update set revision=excluded.revision,biography=excluded.biography,
      portrait=excluded.portrait,token_image=excluded.token_image,columns=excluded.columns`);
  return readProfile(ctx, id, personal);
}

async function campaignAccess(ctx: CampaignContext, id: string) {
  const character = await getCharacter(ctx, id);
  if (!ctx.manager && character.ownerUserId !== ctx.userId) fail(403, 'FORBIDDEN');
  return character;
}

export function registerSheetProfile(app: FastifyInstance) {
  app.get(campaignPath, request => campaignScope(actor(request), param(request, 'campaignId'), false, async ctx => {
    const id = param(request, 'id');
    await campaignAccess(ctx, id);
    return readProfile(ctx, id, false);
  }));
  app.get(personalPath, request => personalScope(actor(request), async ctx => {
    const id = param(request, 'id');
    await getTemplate(ctx, id);
    return readProfile(ctx, id, true);
  }));
  function registerPatch(path: string, personal: boolean) {
    app.patch(path, { bodyLimit: profileBodyLimit }, async (request, reply) => {
      const { revision, ...content } = parse(sheetProfileSchema, request.body);
      const token = actor(request);
      const key = command(request);
      const id = param(request, 'id');
      const save = async (ctx: Context, loadCharacter: () => Promise<{ archivedAt: Date | null }>) => {
        const character = await loadCharacter();
        if (character.archivedAt) fail(409, 'INVALID_TRANSITION');
        return mutate(ctx, key, personal ? 'character.template.profile' : 'character.profile', { id, revision, content }, 200, async () => {
          const current = await readProfile(ctx, id, personal);
          if (current.revision !== revision || revision === 2147483647) fail(409, 'REVISION_CONFLICT');
          const normalized = {
            ...content,
            portrait: content.portrait === current.portrait ? current.portrait : await normalizeImage(content.portrait),
            tokenImage: content.tokenImage === undefined || content.tokenImage === current.tokenImage
              ? current.tokenImage : await normalizeImage(content.tokenImage),
          };
          return { id, data: await writeProfile(ctx, id, personal, revision + 1, normalized) };
        }, () => readProfile(ctx, id, personal));
      };
      const result = personal
        ? await personalScope(token, ctx => save(ctx, () => getTemplate(ctx, id, 'update')))
        : await campaignScope(token, param(request, 'campaignId'), true, ctx => save(ctx, () => campaignAccess(ctx, id)));
      return reply.code(result.status).send(result.data);
    });
  }
  registerPatch(campaignPath, false);
  registerPatch(personalPath, true);
}
