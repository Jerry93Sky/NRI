import { boolean, check, customType, doublePrecision, foreignKey, index, integer, jsonb, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import type { CharacterPackagePin, CharacterState } from '@nri/contracts/characters';
import type { DndAdvancementRecord } from '@nri/contracts/dnd-progression';
import type { RulesetDefinition } from '@nri/contracts/rules';
import type { ObstacleFields, SceneLighting } from '@nri/contracts/geometry';
import type { ImportedMapResource, StoredMapDocument, MapProjection, MapSceneAppearance } from '@nri/contracts/map-studio';
import { defaultCampaignDoor, type CampaignDoor } from '@nri/contracts/campaign-doors';
import type { TabletopMode } from '@nri/contracts';

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(), email: varchar('email', { length: 254 }).notNull().unique(),
  passwordHash: text('password_hash').notNull(), displayName: varchar('display_name', { length: 48 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
export const sessions = pgTable('user_sessions', {
  tokenHash: text('token_hash').primaryKey(), userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(), createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('sessions_user_idx').on(t.userId), index('sessions_expiry_idx').on(t.expiresAt)]);
export const campaigns = pgTable('campaigns', {
  id: uuid('id').defaultRandom().primaryKey(), ownerId: uuid('owner_id').notNull().references(() => users.id),
  title: varchar('title', { length: 80 }).notNull(), description: varchar('description', { length: 500 }).notNull().default(''),
  playersCanDraw: boolean('players_can_draw').notNull().default(false),
  tabletopMode: varchar('tabletop_mode', { length: 8 }).$type<TabletopMode>(),
  lobbyVersion: integer('lobby_version').notNull().default(1),
  lobbyPlaying: boolean('lobby_playing').notNull().default(false),
  lobbySceneFirst: boolean('lobby_scene_first').notNull().default(true),
  doorSettings: jsonb('door_settings').$type<CampaignDoor>().notNull().default(defaultCampaignDoor),
  doorVersion: integer('door_version').notNull().default(1),
  archivedAt: timestamp('archived_at', { withTimezone: true }), createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('campaigns_owner_idx').on(t.ownerId),
  check('campaigns_tabletop_mode_check', sql`${t.tabletopMode} IN ('SIMPLE', 'DYNAMIC')`)]);
export const memberships = pgTable('campaign_memberships', {
  campaignId: uuid('campaign_id').notNull().references(() => campaigns.id, { onDelete: 'cascade' }), userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  role: varchar('role', { length: 16 }).notNull(), joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
  lobbyReady: boolean('lobby_ready').notNull().default(false),
}, (t) => [primaryKey({ columns: [t.campaignId, t.userId] }), index('membership_user_idx').on(t.userId)]);
export const invitations = pgTable('campaign_invitations', {
  id: uuid('id').defaultRandom().primaryKey(), campaignId: uuid('campaign_id').notNull().references(() => campaigns.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(), creatorId: uuid('creator_id').notNull().references(() => users.id),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(), revokedAt: timestamp('revoked_at', { withTimezone: true }),
  acceptedAt: timestamp('accepted_at', { withTimezone: true }), uses: integer('uses').notNull().default(0), maxUses: integer('max_uses').notNull().default(7),
}, (t) => [index('invitations_campaign_idx').on(t.campaignId)]);
export const assetFolders = pgTable('campaign_asset_folders', {
  id: uuid('id').defaultRandom().primaryKey(), campaignId: uuid('campaign_id').notNull().references(() => campaigns.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 48 }).notNull(), createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex('asset_folders_campaign_name_idx').on(t.campaignId, t.name), index('asset_folders_campaign_idx').on(t.campaignId)]);
export const assets = pgTable('assets', {
  id: uuid('id').defaultRandom().primaryKey(), campaignId: uuid('campaign_id').notNull().references(() => campaigns.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 120 }).notNull().default('Untitled image'), category: varchar('category', { length: 16 }).notNull().default('OTHER'),
  folderId: uuid('folder_id').references(() => assetFolders.id, { onDelete: 'set null' }),
  storageKey: varchar('storage_key', { length: 80 }).notNull().unique(), mediaType: varchar('media_type', { length: 32 }).notNull(),
  size: integer('size').notNull(), checksum: varchar('checksum', { length: 64 }).notNull(), uploaderId: uuid('uploader_id').notNull().references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('assets_campaign_idx').on(t.campaignId)]);
export const scenes = pgTable('scenes', {
  id: uuid('id').defaultRandom().primaryKey(), campaignId: uuid('campaign_id').notNull().references(() => campaigns.id, { onDelete: 'cascade' }),
  title: varchar('title', { length: 80 }).notNull(), backgroundAssetId: uuid('background_asset_id').references(() => assets.id, { onDelete: 'restrict' }), gridSize: integer('grid_size').notNull().default(48), width: integer('width').notNull().default(2048), height: integer('height').notNull().default(2048),
  gridColor: varchar('grid_color', { length: 7 }).notNull().default('#44453e'), gridOpacity: doublePrecision('grid_opacity').notNull().default(0.38), gridOffsetX: doublePrecision('grid_offset_x').notNull().default(0), gridOffsetY: doublePrecision('grid_offset_y').notNull().default(0), gridEnabled: boolean('grid_enabled').notNull().default(true), snapToGrid: boolean('snap_to_grid').notNull().default(true), unitsPerCell: doublePrecision('units_per_cell').notNull().default(5), unitLabel: varchar('unit_label', { length: 24 }).notNull().default('ft'),
  sortOrder: integer('sort_order').notNull().default(0), isActive: boolean('is_active').notNull().default(false), published: boolean('published').notNull().default(false), cameraX: doublePrecision('camera_x').notNull().default(0), cameraY: doublePrecision('camera_y').notNull().default(0), cameraZoom: doublePrecision('camera_zoom').notNull().default(1),
  archivedAt: timestamp('archived_at', { withTimezone: true }), version: integer('version').notNull().default(1),
  projection: varchar('projection', { length: 16 }).$type<MapProjection>().notNull().default('TOP_DOWN'),
}, (t) => [index('scenes_campaign_idx').on(t.campaignId), uniqueIndex('scenes_one_active_per_campaign_idx').on(t.campaignId).where(sql`${t.isActive} = true`),
  check('scenes_projection_check', sql`${t.projection} IN ('TOP_DOWN', 'DIMETRIC')`)]);

export const mapProjects = pgTable('map_projects', {
  id: uuid('id').defaultRandom().primaryKey(),
  ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  title: varchar('title', { length: 80 }).notNull(),
  revision: integer('revision').notNull().default(1),
  archivedAt: timestamp('archived_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('map_projects_owner_updated_idx').on(t.ownerId, t.updatedAt)]);

export const mapRevisions = pgTable('map_revisions', {
  projectId: uuid('project_id').notNull().references(() => mapProjects.id, { onDelete: 'cascade' }),
  revision: integer('revision').notNull(),
  document: jsonb('document').$type<StoredMapDocument>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.projectId, t.revision] })]);

export const mapPublications = pgTable('map_publications', {
  sceneId: uuid('scene_id').primaryKey().references(() => scenes.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull(),
  revision: integer('revision').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [foreignKey({ name: 'map_publications_revision_fk', columns: [t.projectId, t.revision], foreignColumns: [mapRevisions.projectId, mapRevisions.revision] }).onDelete('cascade'),
  index('map_publications_project_idx').on(t.projectId, t.revision)]);
export const sceneGeometry = pgTable('scene_geometry', {
  sceneId: uuid('scene_id').primaryKey().references(() => scenes.id, { onDelete: 'cascade' }),
  revision: integer('revision').notNull().default(0),
  tacticalVisibilityEnabled: boolean('tactical_visibility_enabled').notNull().default(false),
  backgroundMapPublic: boolean('background_map_public').notNull().default(false),
  obstacleMovementEnabled: boolean('obstacle_movement_enabled').notNull().default(false),
  lighting: jsonb('lighting').$type<SceneLighting>().notNull().default(sql`'{"ambient":"DAY","lights":[]}'::jsonb`),
}, (t) => [check('scene_geometry_revision_check', sql`${t.revision} >= 0`)]);
const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' });

export const mapMediaBlobs = pgTable('map_media_blobs', {
  sha256: text('sha256').primaryKey(), bytes: bytea('bytes').notNull(),
});
export const mapMediaAssets = pgTable('map_media_assets', {
  id: uuid('id').defaultRandom().primaryKey(),
  ownerId: uuid('owner_id').references(() => users.id, { onDelete: 'cascade' }),
  currentVersion: integer('current_version').notNull().default(1),
  legacyKey: text('legacy_key'),
});
export type MapMediaMetadata = Omit<ImportedMapResource, 'id' | 'media' | 'top' | 'dimetric'>;
export const mapMediaVersions = pgTable('map_media_versions', {
  assetId: uuid('asset_id').notNull().references(() => mapMediaAssets.id, { onDelete: 'cascade' }),
  version: integer('version').notNull(), metadata: jsonb('metadata').$type<MapMediaMetadata>().notNull(),
  top: text('top').notNull().references(() => mapMediaBlobs.sha256), dimetric: text('dimetric').references(() => mapMediaBlobs.sha256),
  thumbnail: text('thumbnail').notNull().references(() => mapMediaBlobs.sha256),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, table => [primaryKey({ columns: [table.assetId, table.version] })]);
export const mapMediaActivity = pgTable('map_media_activity', {
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  assetId: uuid('asset_id').notNull().references(() => mapMediaAssets.id, { onDelete: 'cascade' }),
  favorite: boolean('favorite').notNull().default(false), usedAt: timestamp('used_at', { withTimezone: true }),
}, table => [primaryKey({ columns: [table.userId, table.assetId] })]);
export const campaignDoorImages = pgTable('campaign_door_images', {
  campaignId: uuid('campaign_id').primaryKey().references(() => campaigns.id, { onDelete: 'cascade' }),
  image: bytea('image').notNull(),
});
export const sceneExploration = pgTable('scene_exploration', {
  sceneId: uuid('scene_id').notNull().references(() => scenes.id, { onDelete: 'cascade' }),
  campaignId: uuid('campaign_id').notNull(),
  userId: uuid('user_id').notNull(),
  layoutKey: varchar('layout_key', { length: 96 }).notNull(),
  explored: bytea('explored').notNull(),
}, (t) => [
  primaryKey({ columns: [t.sceneId, t.userId] }),
  foreignKey({ name: 'scene_exploration_membership_fk', columns: [t.campaignId, t.userId],
    foreignColumns: [memberships.campaignId, memberships.userId] }).onDelete('cascade'),
  index('scene_exploration_membership_idx').on(t.campaignId, t.userId),
  check('scene_exploration_mask_size_check', sql`octet_length(${t.explored}) BETWEEN 1 AND 512`),
]);
export const sceneObstacles = pgTable('scene_obstacles', {
  id: uuid('id').defaultRandom().primaryKey(),
  sceneId: uuid('scene_id').notNull().references(() => scenes.id, { onDelete: 'cascade' }),
  startX: integer('start_x').notNull(), startY: integer('start_y').notNull(),
  endX: integer('end_x').notNull(), endY: integer('end_y').notNull(),
  kind: varchar('kind', { length: 16 }).$type<ObstacleFields['kind']>().notNull(),
  doorState: varchar('door_state', { length: 16 }).$type<NonNullable<ObstacleFields['doorState']>>(),
  visibility: varchar('visibility', { length: 16 }).$type<ObstacleFields['visibility']>().notNull(),
  blocksMovement: boolean('blocks_movement').notNull(), blocksVision: boolean('blocks_vision').notNull(),
  version: integer('version').notNull().default(1),
}, (t) => [
  index('scene_obstacles_scene_idx').on(t.sceneId, t.id),
  check('scene_obstacles_position_check', sql`${t.startX} BETWEEN 0 AND 16384000 AND ${t.startY} BETWEEN 0 AND 16384000 AND ${t.endX} BETWEEN 0 AND 16384000 AND ${t.endY} BETWEEN 0 AND 16384000 AND (${t.startX} <> ${t.endX} OR ${t.startY} <> ${t.endY})`),
  check('scene_obstacles_kind_check', sql`(${t.kind} = 'DOOR' AND ${t.doorState} IS NOT NULL AND ${t.doorState} IN ('OPEN', 'CLOSED', 'LOCKED')) OR (${t.kind} IN ('WALL', 'WINDOW') AND ${t.doorState} IS NULL)`),
  check('scene_obstacles_visibility_check', sql`${t.visibility} IN ('STANDARD', 'SECRET')`),
  check('scene_obstacles_version_check', sql`${t.version} > 0`),
]);
export type GeometryHistoryEntry = { changes: { before: typeof sceneObstacles.$inferSelect | null;
  after: typeof sceneObstacles.$inferSelect | null }[] } | { lighting: { before: SceneLighting; after: SceneLighting } };
export const sceneGeometryHistory = pgTable('scene_geometry_history', {
  sceneId: uuid('scene_id').notNull().references(() => scenes.id, { onDelete: 'cascade' }),
  campaignId: uuid('campaign_id').notNull(), userId: uuid('user_id').notNull(),
  revision: integer('revision').notNull(), cursor: integer('cursor').notNull(),
  entries: jsonb('entries').$type<GeometryHistoryEntry[]>().notNull(),
}, (t) => [
  primaryKey({ columns: [t.sceneId, t.userId] }),
  foreignKey({ name: 'scene_geometry_history_membership_fk', columns: [t.campaignId, t.userId],
    foreignColumns: [memberships.campaignId, memberships.userId] }).onDelete('cascade'),
  index('scene_geometry_history_membership_idx').on(t.campaignId, t.userId),
  check('scene_geometry_history_cursor_check', sql`${t.revision} >= 0 AND ${t.cursor} BETWEEN 0 AND jsonb_array_length(${t.entries}) AND jsonb_array_length(${t.entries}) <= 50`),
]);
export const sceneLayers = pgTable('scene_layers', {
  id: uuid('id').defaultRandom().primaryKey(), sceneId: uuid('scene_id').notNull().references(() => scenes.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 48 }).notNull(), kind: varchar('kind', { length: 16 }).notNull(), sortOrder: integer('sort_order').notNull().default(0),
  visibleToPlayers: boolean('visible_to_players').notNull().default(true), locked: boolean('locked').notNull().default(false), version: integer('version').notNull().default(1),
}, (t) => [index('scene_layers_scene_idx').on(t.sceneId), index('scene_layers_scene_kind_idx').on(t.sceneId, t.kind), check('scene_layers_kind_check', sql`${t.kind} IN ('BACKGROUND', 'OBJECTS', 'TOKENS', 'GM', 'CUSTOM')`)]);
export const sceneObjects = pgTable('scene_objects', {
  id: uuid('id').defaultRandom().primaryKey(), sceneId: uuid('scene_id').notNull().references(() => scenes.id, { onDelete: 'cascade' }), layerId: uuid('layer_id').notNull().references(() => sceneLayers.id, { onDelete: 'restrict' }),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  kind: varchar('kind', { length: 16 }).notNull(), x: doublePrecision('x').notNull(), y: doublePrecision('y').notNull(), width: doublePrecision('width').notNull().default(64), height: doublePrecision('height').notNull().default(64),
  rotation: doublePrecision('rotation').notNull().default(0), opacity: doublePrecision('opacity').notNull().default(1), zIndex: integer('z_index').notNull().default(0),
  assetId: uuid('asset_id').references(() => assets.id, { onDelete: 'restrict' }), color: varchar('color', { length: 7 }), strokeWidth: doublePrecision('stroke_width'), points: jsonb('points').$type<Array<{ x: number; y: number }>>(), text: varchar('text', { length: 500 }),
  visible: boolean('visible').notNull().default(true), locked: boolean('locked').notNull().default(false),
  mapAppearance: jsonb('map_appearance').$type<MapSceneAppearance>(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }), version: integer('version').notNull().default(1),
}, (t) => [index('scene_objects_scene_layer_z_idx').on(t.sceneId, t.layerId, t.zIndex), index('scene_objects_creator_idx').on(t.createdBy), check('scene_objects_kind_check', sql`${t.kind} IN ('IMAGE', 'LINE', 'FREEHAND', 'RECTANGLE', 'ELLIPSE', 'TEXT')`), check('scene_objects_dimensions_check', sql`${t.width} > 0 AND ${t.height} > 0 AND ${t.opacity} BETWEEN 0 AND 1 AND ${t.rotation} BETWEEN -360000 AND 360000`)]);
export const tokens = pgTable('tokens', {
  id: uuid('id').defaultRandom().primaryKey(), sceneId: uuid('scene_id').notNull().references(() => scenes.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 48 }).notNull(), x: doublePrecision('x').notNull(), y: doublePrecision('y').notNull(), color: varchar('color', { length: 7 }).notNull(), imageAssetId: uuid('image_asset_id').references(() => assets.id, { onDelete: 'set null' }),
  width: doublePrecision('width').notNull().default(1), height: doublePrecision('height').notNull().default(1), rotation: doublePrecision('rotation').notNull().default(0), opacity: doublePrecision('opacity').notNull().default(1),
  borderColor: varchar('border_color', { length: 7 }).notNull().default('#e8d7c3'), zIndex: integer('z_index').notNull().default(0), locked: boolean('locked').notNull().default(false), marker: varchar('marker',{length:24}).notNull().default(''), auraRadius: doublePrecision('aura_radius').notNull().default(0), showName: boolean('show_name').notNull().default(true),
  resources: jsonb('resources').$type<[{ label: string; current: number; maximum: number; visible: boolean }, { label: string; current: number; maximum: number; visible: boolean }]>().notNull().default(sql`'[ {"label":"Resource 1","current":0,"maximum":0,"visible":false}, {"label":"Resource 2","current":0,"maximum":0,"visible":false} ]'::jsonb`),
  gmNote: text('gm_note').notNull().default(''), ownerNote: text('owner_note').notNull().default(''),
  characterId: uuid('character_id').references(() => characters.id, { onDelete: 'set null' }),
  manualCharacter: boolean('manual_character').notNull().default(false),
  hidden: boolean('hidden').notNull().default(false), visionRadius: doublePrecision('vision_radius').notNull().default(0), ownerUserId: uuid('owner_user_id').references(() => users.id, { onDelete: 'set null' }), deletedAt: timestamp('deleted_at', { withTimezone: true }), version: integer('version').notNull().default(1),
}, (t) => [index('tokens_scene_idx').on(t.sceneId), index('tokens_owner_idx').on(t.ownerUserId),
  index('tokens_character_idx').on(t.characterId).where(sql`${t.characterId} IS NOT NULL`),
  check('tokens_dimensions_check', sql`${t.width} BETWEEN 0.25 AND 100 AND ${t.height} BETWEEN 0.25 AND 100 AND ${t.opacity} BETWEEN 0 AND 1 AND ${t.rotation} BETWEEN -360000 AND 360000`), check('tokens_vision_radius_check', sql`${t.visionRadius} BETWEEN 0 AND 64`), check('tokens_resources_check', sql`jsonb_typeof(${t.resources}) = 'array' AND jsonb_array_length(${t.resources}) = 2 AND (${t.resources}->0->>'current')::integer BETWEEN 0 AND (${t.resources}->0->>'maximum')::integer AND (${t.resources}->1->>'current')::integer BETWEEN 0 AND (${t.resources}->1->>'maximum')::integer`)]);
export const tokenStealth = pgTable('token_stealth', {
  tokenId: uuid('token_id').primaryKey().references(()=>tokens.id,{onDelete:'cascade'}),
  sceneId: uuid('scene_id').notNull().references(()=>scenes.id,{onDelete:'cascade'}),
  version:integer('version').notNull().default(1),
  data:jsonb('data').$type<{
    owner:string|null; character:string|null; watch?:boolean; bearing?:number;
    roll?:number; total?:number; spotted?:string[]; ready?:string;
  }>().notNull(),
},t=>[index('token_stealth_scene_idx').on(t.sceneId)]);
export const sceneBuildingLevels = pgTable('scene_building_levels', {
  sceneId: uuid('scene_id').primaryKey().references(() => scenes.id, { onDelete: 'cascade' }),
  rootSceneId: uuid('root_scene_id').notNull().references(() => scenes.id, { onDelete: 'cascade' }),
  buildingLevelId: uuid('building_level_id').notNull(),
}, (t) => [uniqueIndex('scene_building_levels_root_scene_id_building_level_id_key').on(t.rootSceneId, t.buildingLevelId)]);
export const sceneStairConnections = pgTable('scene_stair_connections', {
  id: uuid('id').primaryKey().defaultRandom(),
  rootSceneId: uuid('root_scene_id').notNull().references(() => scenes.id, { onDelete: 'cascade' }),
  fromSceneId: uuid('from_scene_id').notNull().references(() => scenes.id, { onDelete: 'cascade' }),
  toSceneId: uuid('to_scene_id').notNull().references(() => scenes.id, { onDelete: 'cascade' }),
  fromX: doublePrecision('from_x').notNull(), fromY: doublePrecision('from_y').notNull(),
  toX: doublePrecision('to_x').notNull(), toY: doublePrecision('to_y').notNull(),
  radius: doublePrecision('radius').notNull(), direction: varchar('direction', { length: 4 }).$type<'BOTH' | 'UP' | 'DOWN'>().notNull(),
  open: boolean('open').notNull(),
}, (t) => [index('scene_stair_from_idx').on(t.fromSceneId), index('scene_stair_to_idx').on(t.toSceneId)]);
export const sceneLevelViewers = pgTable('scene_level_viewers', {
  campaignId: uuid('campaign_id').notNull().references(() => campaigns.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  sceneId: uuid('scene_id').notNull().references(() => sceneBuildingLevels.sceneId, { onDelete: 'cascade' }),
  tokenId: uuid('token_id').notNull().references(() => tokens.id, { onDelete: 'cascade' }),
}, (t) => [primaryKey({ columns: [t.campaignId, t.userId] })]);
export const messages = pgTable('chat_messages', {
  id: uuid('id').defaultRandom().primaryKey(), campaignId: uuid('campaign_id').notNull().references(() => campaigns.id, { onDelete: 'cascade' }),
  senderId: uuid('sender_id').notNull().references(() => users.id), recipientId: uuid('recipient_id').references(() => users.id), body: varchar('body', { length: 2000 }).notNull(),
  clientMessageId: uuid('client_message_id'), requestDigest: varchar('request_digest', { length: 64 }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('messages_campaign_time_idx').on(t.campaignId, t.createdAt), index('messages_recipient_idx').on(t.recipientId),
  uniqueIndex('messages_retry_scope_idx').on(t.campaignId, t.senderId, t.clientMessageId)]);
export const diceRolls = pgTable('dice_rolls', {
  id: uuid('id').defaultRandom().primaryKey(), campaignId: uuid('campaign_id').notNull().references(() => campaigns.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id), expression: varchar('expression', { length: 16 }).notNull(), result: integer('result').notNull(),
  requestId: uuid('request_id'), requestDigest: varchar('request_digest', { length: 64 }),
  detail: text('detail').notNull(), hidden: boolean('hidden').notNull().default(false), createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('dice_campaign_time_idx').on(t.campaignId, t.createdAt),
  uniqueIndex('dice_retry_scope_idx').on(t.campaignId, t.userId, t.requestId)]);
export const initiatives = pgTable('initiative_trackers', {
  id: uuid('id').defaultRandom().primaryKey(), campaignId: uuid('campaign_id').notNull().references(() => campaigns.id, { onDelete: 'cascade' }).unique(),
  sceneId: uuid('scene_id').references(() => scenes.id, { onDelete: 'set null' }),
  round: integer('round').notNull().default(1), activeIndex: integer('active_index').notNull().default(0), active: boolean('active').notNull().default(false), version: integer('version').notNull().default(1),
});
export const initiativeEntries = pgTable('initiative_entries', {
  economy: jsonb('economy').$type<import('@nri/contracts/rule-http').CombatBudget>(),
  economyRevision: integer('economy_revision').notNull().default(0),
  id: uuid('id').defaultRandom().primaryKey(), trackerId: uuid('tracker_id').notNull().references(() => initiatives.id, { onDelete: 'cascade' }),
  tokenId: uuid('token_id').references(() => tokens.id, { onDelete: 'cascade' }), label: varchar('label', { length: 64 }).notNull(), score: integer('score').notNull(), tieOrder: integer('tie_order').notNull().default(0), hidden: boolean('hidden').notNull().default(false),
}, (t) => [index('initiative_entries_tracker_idx').on(t.trackerId, t.score)]);
export const auditEvents = pgTable('audit_events', {
  id: uuid('id').defaultRandom().primaryKey(), campaignId: uuid('campaign_id').notNull().references(() => campaigns.id, { onDelete: 'cascade' }), actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
  action: varchar('action', { length: 64 }).notNull(), targetId: uuid('target_id'), detail: varchar('detail', { length: 500 }).notNull().default(''), createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('audit_campaign_time_idx').on(t.campaignId, t.createdAt)]);

const characterPinColumns = () => ({
  packageId: varchar('package_id', { length: 97 }).notNull(),
  version: varchar('package_version', { length: 32 }).notNull(),
  formatVersion: integer('format_version').notNull(),
  semanticsVersion: integer('semantics_version').notNull(),
  digest: varchar('digest', { length: 64 }).notNull(),
});

const characterRevisionColumns = () => ({
  revision: integer('revision').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

const characterSheetColumns = () => ({
  name: varchar('name', { length: 80 }).notNull(),
  formId: varchar('form_id', { length: 48 }).notNull(),
  values: jsonb('values').$type<CharacterState['values']>().notNull(),
});

export const characterTemplates = pgTable('character_templates', {
  id: uuid('id').defaultRandom().primaryKey(),
  ownerUserId: uuid('owner_user_id').notNull().references(() => users.id),
  ...characterPinColumns(),
  ...characterSheetColumns(),
  ...characterRevisionColumns(),
  archivedAt: timestamp('archived_at', { withTimezone: true }),
}, (t) => [
  index('character_templates_owner_idx').on(t.ownerUserId, t.id),
  check('character_templates_pin_check', sql`${t.formatVersion} > 0 AND ${t.semanticsVersion} > 0 AND ${t.digest} ~ '^[0-9a-f]{64}$'`),
  check('character_templates_state_check', sql`${t.revision} > 0 AND length(btrim(${t.name})) > 0 AND jsonb_typeof(${t.values}) = 'object'`),
]);

export const campaignRulesLocks = pgTable('campaign_rules_locks', {
  campaignId: uuid('campaign_id').primaryKey().references(() => campaigns.id, { onDelete: 'cascade' }),
  ...characterPinColumns(),
  setByUserId: uuid('set_by_user_id').notNull().references(() => users.id),
  ...characterRevisionColumns(),
}, (t) => [
  unique('campaign_rules_locks_exact_key').on(t.campaignId, t.packageId, t.version, t.formatVersion, t.semanticsVersion, t.digest),
  check('campaign_rules_locks_pin_check', sql`${t.revision} > 0 AND ${t.formatVersion} > 0 AND ${t.semanticsVersion} > 0 AND ${t.digest} ~ '^[0-9a-f]{64}$'`),
]);

export const characterAdmissions = pgTable('character_admissions', {
  id: uuid('id').defaultRandom().primaryKey(),
  campaignId: uuid('campaign_id').notNull().references(() => campaigns.id, { onDelete: 'cascade' }),
  applicantUserId: uuid('applicant_user_id').notNull().references(() => users.id),
  originTemplateId: uuid('origin_template_id').notNull().references(() => characterTemplates.id),
  originTemplateRevision: integer('origin_template_revision').notNull(),
  name: varchar('snapshot_name', { length: 80 }).notNull(),
  formId: varchar('form_id', { length: 48 }).notNull(),
  values: jsonb('snapshot_values').$type<CharacterState['values']>().notNull(),
  ...characterPinColumns(),
  ...characterRevisionColumns(),
  status: varchar('status', { length: 16, enum: ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'] }).notNull().default('PENDING'),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
  decidedByUserId: uuid('decided_by_user_id').references(() => users.id),
  decisionReason: varchar('decision_reason', { length: 32, enum: ['APPROVED', 'REJECTED', 'APPLICANT_CANCELLED', 'MEMBERSHIP_REVOKED'] }),
}, (t) => [
  unique('character_admissions_campaign_id_key').on(t.campaignId, t.id),
  uniqueIndex('character_admissions_pending_idx').on(t.campaignId, t.applicantUserId, t.originTemplateId).where(sql`${t.status} = 'PENDING'`),
  index('character_admissions_campaign_status_idx').on(t.campaignId, t.status, t.id),
  index('character_admissions_applicant_idx').on(t.campaignId, t.applicantUserId, t.id),
  check('character_admissions_pin_check', sql`${t.formatVersion} > 0 AND ${t.semanticsVersion} > 0 AND ${t.digest} ~ '^[0-9a-f]{64}$'`),
  check('character_admissions_state_check', sql`${t.revision} > 0 AND ${t.originTemplateRevision} > 0 AND length(btrim(${t.name})) > 0 AND jsonb_typeof(${t.values}) = 'object'`),
  check('character_admissions_decision_check', sql`
    (${t.status} = 'PENDING' AND ${t.decidedAt} IS NULL AND ${t.decidedByUserId} IS NULL AND ${t.decisionReason} IS NULL)
    OR (${t.decidedAt} IS NOT NULL AND ${t.decidedByUserId} IS NOT NULL AND ${t.decisionReason} IS NOT NULL AND
      ((${t.status} = 'APPROVED' AND ${t.decisionReason} = 'APPROVED') OR
       (${t.status} = 'REJECTED' AND ${t.decisionReason} = 'REJECTED') OR
       (${t.status} = 'CANCELLED' AND ${t.decisionReason} IN ('APPLICANT_CANCELLED', 'MEMBERSHIP_REVOKED'))))`),
]);


export const characters = pgTable('characters', {
  id: uuid('id').defaultRandom().primaryKey(),
  campaignId: uuid('campaign_id').notNull().references(() => campaigns.id, { onDelete: 'cascade' }),
  originTemplateId: uuid('origin_template_id').references(() => characterTemplates.id),
  admissionId: uuid('admission_id').unique(),
  kind: varchar('kind', { length: 3, enum: ['PC', 'NPC'] }).notNull(),
  ownerUserId: uuid('owner_user_id').references(() => users.id, { onDelete: 'set null' }),
  ...characterPinColumns(),
  ...characterSheetColumns(),
  ...characterRevisionColumns(),
  archivedAt: timestamp('archived_at', { withTimezone: true }),
  managedCampaignPinId: uuid('managed_campaign_pin_id').generatedAlwaysAs(sql`
    CASE WHEN package_id = 'everdoor.manual' AND package_version = '1.0.0' AND format_version = 1 AND semantics_version = 1
      AND digest = '1efc8f5c5a81e6c5b42062e2d4aa2563b8e424fc5668bc4a983bcbb25bcec4e9' AND admission_id IS NULL
    THEN NULL ELSE campaign_id END`),
}, (t) => [
  foreignKey({ name: 'characters_campaign_admission_fk', columns: [t.campaignId, t.admissionId],
    foreignColumns: [characterAdmissions.campaignId, characterAdmissions.id] }),
  foreignKey({ name: 'characters_campaign_exact_pin_fk',
    columns: [t.managedCampaignPinId, t.packageId, t.version, t.formatVersion, t.semanticsVersion, t.digest],
    foreignColumns: [campaignRulesLocks.campaignId, campaignRulesLocks.packageId, campaignRulesLocks.version,
      campaignRulesLocks.formatVersion, campaignRulesLocks.semanticsVersion, campaignRulesLocks.digest] }),
  index('characters_campaign_idx').on(t.campaignId, t.id),
  index('characters_owner_idx').on(t.campaignId, t.ownerUserId, t.id),
  check('characters_state_check', sql`${t.revision} > 0 AND length(btrim(${t.name})) > 0 AND jsonb_typeof(${t.values}) = 'object'`),
  check('characters_kind_check', sql`(${t.kind} = 'PC' AND ((${t.admissionId} IS NOT NULL AND ${t.originTemplateId} IS NOT NULL)
    OR (${t.packageId} = 'everdoor.manual' AND ${t.admissionId} IS NULL AND ${t.originTemplateId} IS NULL)))
    OR (${t.kind} = 'NPC' AND ${t.admissionId} IS NULL AND ${t.originTemplateId} IS NULL AND ${t.ownerUserId} IS NULL)`),
]);
export const rulesetProjects = pgTable('ruleset_projects', {
  id: uuid('id').primaryKey().defaultRandom(),
  ownerId: uuid('owner_id').notNull().references(() => users.id),
  packageId: varchar('package_id', { length: 97 }).notNull().unique(),
  importedFrom: jsonb('imported_from').$type<CharacterPackagePin>(),
  definition: jsonb('definition').$type<RulesetDefinition>().notNull(),
  revision: integer('revision').notNull().default(1),
  archived: boolean('archived').notNull().default(false),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, t => [index('ruleset_projects_owner_idx').on(t.ownerId, t.id)]);
export const rulesetVersions = pgTable('ruleset_versions', {
  projectId: uuid('project_id').notNull().references(() => rulesetProjects.id),
  version: varchar('version', { length: 32 }).notNull(),
  digest: varchar('digest', { length: 64 }).notNull(),
  definition: jsonb('definition').$type<RulesetDefinition>().notNull(),
  publishedAt: timestamp('published_at', { withTimezone: true }).notNull().defaultNow(),
}, t => [primaryKey({ columns: [t.projectId, t.version] })]);
export const rulePolicies = pgTable('rule_policies', {
  campaignId: uuid('campaign_id').primaryKey().references(() => campaigns.id, { onDelete: 'cascade' }),
  automatic: boolean('automatic').notNull(),
  difficulty: integer('difficulty').notNull(),
  revision: integer('revision').notNull(),
});
export const characterLevelHistory = pgTable('character_level_history', {
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  revision: integer('revision').notNull(),
  record: jsonb('record').$type<DndAdvancementRecord>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [primaryKey({ columns: [t.characterId, t.revision] })]);

export const ruleCharacterStates = pgTable('rule_character_states', {
  characterId: uuid('character_id').primaryKey().references(() => characters.id, { onDelete: 'cascade' }),
  states: jsonb('states').$type<string[]>().notNull(),
});
export const ruleRuns = pgTable('rule_runs', {
  id: uuid('id').primaryKey().defaultRandom(),
  characterId: uuid('character_id').notNull().references(() => characters.id),
  actorId: uuid('actor_id').notNull().references(() => users.id),
  targetId: uuid('target_id').references(() => characters.id),
  campaignId: uuid('campaign_id').notNull().references(() => campaigns.id, { onDelete: 'cascade' }),
  actionId: varchar('action_id',{ length:48 }).notNull(),
  status: varchar('status',{ length:16 }).$type<'pending'|'applied'|'calculated'>().notNull(),
  expectedRevision: integer('expected_revision').notNull(),
  targetRevision: integer('target_revision'),
  record: jsonb('record').$type<import('../modules/rulesets/actions.js').ActionRecord>().notNull(),
  createdAt: timestamp('created_at',{withTimezone:true}).notNull().defaultNow(),
}, t => [index('rule_runs_history_idx').on(t.campaignId,t.characterId,t.createdAt)]);
export const dndConcentration = pgTable('dnd_concentration', {
  characterId: uuid('character_id').primaryKey().references(() => characters.id, { onDelete: 'cascade' }),
  activationId: uuid('activation_id').notNull().references(() => ruleRuns.id, { onDelete: 'cascade' }),
  spellId: varchar('spell_id', { length: 48 }).notNull(),
});
export const dndConcentrationChecks = pgTable('dnd_concentration_checks', {
  damageRunId: uuid('damage_run_id').primaryKey().references(() => ruleRuns.id, { onDelete: 'cascade' }),
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  activationId: uuid('activation_id').notNull().references(() => ruleRuns.id, { onDelete: 'cascade' }),
  difficulty: integer('difficulty').notNull(),
  damage: integer('damage').notNull(),
  status: varchar('status', { length: 12 }).$type<'pending' | 'passed' | 'failed' | 'cancelled'>().notNull(),
  roll: integer('roll'),
  total: integer('total'),
}, t => [index('dnd_concentration_checks_character_idx').on(t.characterId, t.activationId, t.status)]);
export const dndInspiration = pgTable('dnd_inspiration', {
  characterId: uuid('character_id').primaryKey().references(() => characters.id, { onDelete: 'cascade' }),
});

export const sceneStudios = pgTable('scene_studios', {
  sceneId: uuid('scene_id').primaryKey().references(() => scenes.id, { onDelete: 'cascade' }),
  revision: integer('revision').notNull(),
  document: jsonb('document').notNull(),
});

export const sceneEnvironment = pgTable('scene_environment', {
  sceneId: uuid('scene_id').primaryKey().references(() => scenes.id, { onDelete: 'cascade' }),
  revision: integer('revision').notNull(),
  document: jsonb('document').notNull(),
});

export const characterLooks = pgTable('character_looks', {
  characterId: uuid('character_id').primaryKey().references(() => characters.id, {onDelete:'cascade'}),
  revision: integer('revision').notNull(),
  appearance: jsonb('appearance').notNull(),
});
