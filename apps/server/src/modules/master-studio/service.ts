import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { and, eq, sql } from 'drizzle-orm';
import { verifyImage } from '../map-studio/resources.js';
import { editableMaterial, materialDocumentSchema, type Material, type MaterialDocument, type MasterCharacterSnapshot } from '@nri/contracts/master-studio';
import { createCharacterTemplateSchema } from '@nri/contracts/character-persistence';
import type { Transaction } from '../../security/commandAccess.js';
import { mapProjects, mapRevisions } from '../../db/schema.js';
import { CharacterRequestError, readTemplate } from '../characters/persistence.js';

export function materialError(code: string, statusCode = 400): never {
  throw Object.assign(new Error(code), { code, statusCode });
}

export async function readMasterMaterial(tx: Transaction, ownerId: string, id: string, revision?: number): Promise<Material | null> {
  const { rows } = await tx.execute<{id:string;revision:number;document:MaterialDocument;character_snapshot:MasterCharacterSnapshot|null}>(sql`
    SELECT m.id, r.revision, r.document, r.character_snapshot FROM master_materials m
    JOIN master_material_revisions r ON r.material_id=m.id AND r.revision=${revision ?? sql`m.revision`}
    WHERE m.id=${id} AND m.owner_id=${ownerId}`);
  const row = rows[0];
  return row ? { ...materialDocumentSchema.parse(row.document), id: row.id, revision: row.revision, characterSnapshot: row.character_snapshot } : null;
}

async function resolvePins(tx:Transaction, ownerId:string, id:string, document:MaterialDocument, previous?:Material | null) {
  if (document.image && document.image !== previous?.image) await verifyImage(document.image);
  if (document.coverImage && document.coverImage !== previous?.coverImage) await verifyImage(document.coverImage);
  const links = [...document.links.map(pin=>({...pin,npc:false})), ...document.placements.flatMap(row=>row.npc ? [{...row.npc,npc:true}] : [])];
  if (links.length) {
    if (links.some(link=>link.id===id)) materialError('INVALID_REFERENCE');
    const {rows} = await tx.execute<{invalid:boolean}>(sql`SELECT EXISTS(
      SELECT 1 FROM jsonb_to_recordset(${JSON.stringify(links)}::jsonb) AS p(id uuid,revision integer,npc boolean)
      LEFT JOIN master_materials m ON m.id=p.id AND m.owner_id=${ownerId}
      LEFT JOIN master_material_revisions r ON r.material_id=m.id AND r.revision=p.revision
      WHERE r.material_id IS NULL OR (p.npc AND r.document->>'kind'<>'NPC')
    ) AS invalid`);
    if (rows[0]?.invalid) materialError('REFERENCE_UNAVAILABLE',422);
  }
  for (const pin of document.mapPins) {
    const [row] = await tx.select({ width: sql<number>`(${mapRevisions.document}->>'width')::int`,
      height: sql<number>`(${mapRevisions.document}->>'height')::int` }).from(mapProjects).innerJoin(mapRevisions,eq(mapRevisions.projectId,mapProjects.id))
      .where(and(eq(mapProjects.id,pin.id),eq(mapProjects.ownerId,ownerId),eq(mapRevisions.revision,pin.revision)));
    if (!row) materialError('REFERENCE_UNAVAILABLE',422);
    if (document.placements.some(p=>p.x>row.width || p.y>row.height)) materialError('PLACEMENT_OUTSIDE_MAP',422);
  }
  if (!document.characterPin) return null;
  if (previous?.characterSnapshot && isDeepStrictEqual(previous.characterPin,document.characterPin)) return previous.characterSnapshot;
  const {rows:historical} = await tx.execute<{snapshot:MasterCharacterSnapshot}>(sql`SELECT r.character_snapshot AS snapshot
    FROM master_material_revisions r JOIN master_materials m ON m.id=r.material_id
    WHERE m.id=${id} AND m.owner_id=${ownerId} AND r.document->'characterPin'=${JSON.stringify(document.characterPin)}::jsonb
    AND r.character_snapshot IS NOT NULL ORDER BY r.revision DESC LIMIT 1`);
  if (historical[0]) return historical[0].snapshot;
  const {template} = await readTemplate({tx,userId:ownerId,campaignId:null,manager:false,members:new Map()},document.characterPin.id)
    .catch(error=>{ if (error instanceof CharacterRequestError && error.status === 404) materialError('REFERENCE_UNAVAILABLE',422); throw error; });
  if (template.revision !== document.characterPin.revision) materialError('REFERENCE_UNAVAILABLE',422);
  return createCharacterTemplateSchema.parse({name:template.name,formId:template.formId,values:template.values,pin:template.pin});
}

async function append(tx:Transaction, id:string, revision:number, document:MaterialDocument, character:MasterCharacterSnapshot|null) {
  await tx.execute(sql`INSERT INTO master_material_revisions(material_id,revision,document,character_snapshot)
    VALUES(${id},${revision},${JSON.stringify(document)}::jsonb,${character ? JSON.stringify(character) : null}::jsonb)`);
  return { ...document, id, revision, characterSnapshot:character };
}

export async function createMasterMaterial(tx:Transaction, ownerId:string, raw:MaterialDocument, id:string=randomUUID(), source?:Material):Promise<Material> {
  const document = materialDocumentSchema.parse(raw);
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('master-library:' || ${ownerId},0))`);
  const original = await readMasterMaterial(tx,ownerId,id,1);
  if (original) {
    if (!isDeepStrictEqual(editableMaterial(original),document)) materialError('CONFLICT',409);
    return original;
  }
  const {rows} = await tx.execute<{n:number}>(sql`SELECT count(*)::int AS n FROM master_materials WHERE owner_id=${ownerId}`);
  if ((rows[0]?.n ?? 0)>=1000) materialError('LIBRARY_LIMIT',409);
  const character = await resolvePins(tx,ownerId,id,document,source);
  const inserted = await tx.execute(sql`INSERT INTO master_materials(id,owner_id,revision) VALUES (${id},${ownerId},1) ON CONFLICT DO NOTHING RETURNING id`);
  if (!inserted.rows.length) materialError('CONFLICT',409);
  return append(tx,id,1,document,character);
}

export async function saveMasterMaterial(tx:Transaction, ownerId:string, id:string, expected:number, document:MaterialDocument) {
  const locked = await tx.execute<{revision:number}>(sql`SELECT revision FROM master_materials WHERE id=${id} AND owner_id=${ownerId} FOR UPDATE`);
  if (!locked.rows[0]) materialError('NOT_FOUND',404);
  if (locked.rows[0].revision !== expected) {
    const replay = await readMasterMaterial(tx,ownerId,id,expected+1);
    if (replay && isDeepStrictEqual(editableMaterial(replay),document)) return replay;
    materialError('CONFLICT',409);
  }
  const old = await readMasterMaterial(tx,ownerId,id,expected);
  if (!old || old.kind !== document.kind) materialError('INVALID_KIND');
  const character = await resolvePins(tx,ownerId,id,document,old);
  await tx.execute(sql`UPDATE master_materials SET revision=${expected+1},updated_at=now() WHERE id=${id}`);
  return append(tx,id,expected+1,document,character);
}
