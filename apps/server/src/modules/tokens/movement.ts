import { inInn,roomWalls,upstairsFurniture,stairWell,innDoor,innFixtures,innTables } from '@nri/contracts/spatial';
import { playerSheetControl } from '../tokens/control.js';
import { innOccupants,crossesGap } from '../geometry/environment.js';
import { spatialDemoCampaignId } from '../../config/runtime.js';
import { noticeMovement } from '../initiative/stealth.js';
import { payMovement } from '../initiative/economy.js';
import { canMoveToken, idSchema, moveTokenSchema, tokenGroupPatchSchema, updateTokenGroupSchema } from '@nri/contracts';
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import type { z } from 'zod';
import { db } from '../../db/index.js';
import { auditEvents, scenes, tokens } from '../../db/schema.js';
import { publicToken } from '../../domain/projections.js';
import { isPlayerScene } from '../../domain/sceneLevels.js';
import { canReadSceneTokens } from '../../domain/sceneAccess.js';
import { movementBlockers, movementIsBlocked } from '../../domain/movementCollision.js';
import { commandSessionIsActive, lockCampaign, lockCampaignRoles, lockCommandSession } from '../../security/commandAccess.js';
import { readGeometrySettings, readMovementObstacles } from '../geometry/service.js';

type Projection = ReturnType<typeof publicToken>;
type TokenUpdate = { tokenId: string; expectedVersion: number; patch: z.infer<typeof tokenGroupPatchSchema> };

type Movement = { expectedGeometryRevision?: number | undefined } & (
  | { kind: 'single'; update: TokenUpdate; waypoints: Array<{x:number;y:number}>; joined: (campaignId: string) => boolean }
  | { kind: 'group'; sceneId: string; updates: TokenUpdate[] });

type Rejection = { error: 'INVALID' | 'UNAUTHENTICATED' | 'NOT_FOUND' | 'FORBIDDEN' | 'CONFLICT' | 'MOVE_BLOCKED' | 'COMBAT_DISTANCE' | 'COMBAT_NOT_TURN'; token?: Projection };
export type CommittedMovement = {
  kind: Movement['kind'];
  campaignId: string;
  sceneId: string;
  isActive: boolean;
  changes: { tokenId: string; wasHidden: boolean; hidden: boolean }[];
  projections: Projection[];
};

function singleMovement(payload:unknown,joined:(campaignId:string)=>boolean):Movement|undefined {
    const input = moveTokenSchema.safeParse(payload);
    if (!input.success) return;
    const { tokenId, expectedVersion, x, y, expectedGeometryRevision } = input.data;
    return { kind: 'single', update: { tokenId: tokenId.toLowerCase(), expectedVersion, patch: { x, y } }, waypoints: input.data.waypoints ?? [], joined, expectedGeometryRevision };
}

export function previewRoute(tokenHash:string,payload:unknown){
  return executeMovement(tokenHash,()=>singleMovement(payload,()=>true),true);
}

export function moveToken(tokenHash:string,payload:unknown,joined:(campaignId:string)=>boolean){
  return executeMovement(tokenHash,()=>singleMovement(payload,joined));
}

export async function updateTokenGroup(tokenHash: string, sceneId: string, payload: unknown) {
  return executeMovement(tokenHash, () => {
    const input = updateTokenGroupSchema.safeParse(payload);
    if (!idSchema.safeParse(sceneId).success || !input.success) return;
    const updates = input.data.updates.map((item) => ({ ...item, tokenId: item.tokenId.toLowerCase() }));
    if (new Set(updates.map(({ tokenId }) => tokenId)).size !== updates.length) return;
    return { kind: 'group', sceneId, updates, expectedGeometryRevision: input.data.expectedGeometryRevision };
  });
}

type ParseMovement=()=>Movement|undefined;
function executeMovement(hash:string,parse:ParseMovement,preview:true):Promise<Rejection|{allowed:true}>;
function executeMovement(hash:string,parse:ParseMovement):Promise<Rejection|CommittedMovement>;
async function executeMovement(tokenHash:string,parse:ParseMovement,preview=false):Promise<Rejection|CommittedMovement|{allowed:true}> {
  return db.transaction(async (tx) => {
    const session = await lockCommandSession(tx, tokenHash);
    if (!session) return { error: 'UNAUTHENTICATED' };
    const movement = parse();
    if (!movement) return { error: 'INVALID' };

    // The lookup only locates immutable campaign and scene IDs. All mutable facts are read under locks.
    const [location] = movement.kind === 'single'
      ? await tx.select({ sceneId: scenes.id, campaignId: scenes.campaignId }).from(tokens)
        .innerJoin(scenes, eq(tokens.sceneId, scenes.id)).where(eq(tokens.id, movement.update.tokenId)).limit(1)
      : await tx.select({ sceneId: scenes.id, campaignId: scenes.campaignId }).from(scenes)
        .where(eq(scenes.id, movement.sceneId)).limit(1);
    const inaccessible = movement.kind === 'single' ? 'FORBIDDEN' : 'NOT_FOUND';
    if (!location) return { error: inaccessible };
    const { campaignId, sceneId } = location;
    if (movement.kind === 'single' && !movement.joined(campaignId)) return { error: 'FORBIDDEN' };
    if (!await lockCampaign(tx, campaignId)) return { error: inaccessible };

    const role = (await lockCampaignRoles(tx, campaignId, [session.userId])).get(session.userId);
    if (!role) return { error: inaccessible };
    const [scene] = await tx.select({ isActive: scenes.isActive, archivedAt: scenes.archivedAt, width: scenes.width,
      height: scenes.height, unitLabel:scenes.unitLabel, unitsPerCell:scenes.unitsPerCell, gridSize: scenes.gridSize }).from(scenes)
      .where(and(eq(scenes.id, sceneId), eq(scenes.campaignId, campaignId))).for('share').limit(1);
    const viewing = role === 'PLAYER' && scene ? await isPlayerScene(tx, { id: sceneId, campaignId }, session.userId) : scene?.isActive ?? false;
    if (!scene || !canReadSceneTokens(role, viewing, scene.archivedAt !== null)) {
      return { error: inaccessible };
    }
    if (role === 'PLAYER' && (preview || movement.kind === 'group' || movement.expectedGeometryRevision !== undefined)) return { error: 'FORBIDDEN' };

    const updates = movement.kind === 'single' ? [movement.update] : movement.updates;
    const rows = await tx.select().from(tokens)
      .where(and(eq(tokens.sceneId, sceneId), inArray(tokens.id, updates.map(({ tokenId }) => tokenId)), isNull(tokens.deletedAt)))
      .orderBy(asc(tokens.id)).for('no key update');
    if (rows.length !== updates.length) return { error: inaccessible };

    // The row lock prevents revocation. A session can still reach its expiry while another lock is held.
    if (!await commandSessionIsActive(tx, tokenHash)) return { error: 'UNAUTHENTICATED' };
    if (movement.kind === 'single' && !movement.joined(campaignId)) return { error: 'FORBIDDEN' };

    const byId = new Map(rows.map((row) => [row.id, row]));
    const changes = updates.map((update) => ({ ...update, previous: byId.get(update.tokenId)! }));
    for (const { previous, patch } of changes) {
      const moves = patch.x !== undefined || patch.y !== undefined;
      if (role === 'PLAYER' && !await playerSheetControl(tx,campaignId,previous.characterId,session.userId)) return { error: 'FORBIDDEN' };
      if (moves && (previous.locked || !canMoveToken(role, session.userId, previous.ownerUserId, previous.hidden))) {
        return { error: 'FORBIDDEN' };
      }
    }
    const stale = changes.find(({ previous, expectedVersion }) => previous.version !== expectedVersion);
    if (stale) {
      if (movement.kind === 'single') return { error: 'CONFLICT', token: publicToken(stale.previous, role !== 'PLAYER', session.userId) };
      return { error: 'CONFLICT' };
    }

    const routed=movement.kind==='single'&&movement.waypoints.length>0;
    const paths = changes.filter(({ previous, patch }) => routed || (patch.x ?? previous.x) !== previous.x || (patch.y ?? previous.y) !== previous.y);
    if (paths.length || movement.expectedGeometryRevision !== undefined) {
      // The shared scene lock pins policy, map dimensions and obstacles until the audited commit.
      const settings = await readGeometrySettings(tx, sceneId);
      if (movement.expectedGeometryRevision !== undefined && settings.revision !== movement.expectedGeometryRevision) {
        return { error: 'CONFLICT' };
      }
      const stays=campaignId===spatialDemoCampaignId&&paths.length?await innOccupants(tx,sceneId):undefined;
      if(stays){
        for(const {previous,patch} of paths){
          if(stays.seated[previous.id]!==undefined)return {error:'MOVE_BLOCKED'};
          if(!stays.upper.has(previous.id))continue;
          const route=[previous,...(movement.kind==='single'?movement.waypoints:[]),{x:patch.x??previous.x,y:patch.y??previous.y}];
          if(route.some(p=>!inInn(p)))return {error:'MOVE_BLOCKED'};
          const pixel=(x:number,y:number)=>({x:x*32,y:y*32});
          const walls=roomWalls.map(([x,y,a,b])=>({start:pixel(x,y),end:pixel(a,b)}));
          for(const {x,y,halfX:w,halfY:h} of upstairsFurniture){
            const corners=[pixel(x-w,y-h),pixel(x+w,y-h),pixel(x+w,y+h),pixel(x-w,y+h)];
            corners.forEach((start,i)=>walls.push({start,end:corners[(i+1)%4]!}));
          }
          const edges=movementBlockers(walls.map(w=>({...w,kind:'WALL',doorState:null,blocksMovement:true})));
          for(let i=1;i<route.length;i++){
            const a=route[i-1]!,b=route[i]!;
            if(movementIsBlocked({start:pixel(a.x,a.y),end:pixel(b.x,b.y)},scene,edges))return {error:'MOVE_BLOCKED'};
          }
        }
        for(const {previous,patch} of paths){
          if(stays.upper.has(previous.id))continue;
          if(crossesGap(stays.gaps,[previous,...(movement.kind==='single'?movement.waypoints:[]),
            {x:patch.x??previous.x,y:patch.y??previous.y}]))return {error:'MOVE_BLOCKED'};
        }
      }
      if (settings.obstacleMovementEnabled && paths.length) {
        const obstacles=await readMovementObstacles(tx, sceneId);
        const blockers = movementBlockers(obstacles);
        const furnishing: {x:number;y:number;halfX:number;halfY:number;edges:typeof blockers}[]=[];
        if(campaignId===spatialDemoCampaignId&&scene.gridSize===32&&scene.width===1920&&scene.height===1920&&obstacles.some(innDoor)){
          for(const {x,y,halfX:w,halfY:h} of [...Object.values(innFixtures),...innTables,stairWell]){
            const corners=[[-w,-h],[w,-h],[w,h],[-w,h]].map(([dx,dy])=>({x:(x+dx!)*32,y:(y+dy!)*32}));
            furnishing.push({x,y,halfX:w,halfY:h,edges:movementBlockers(corners.map((start,i)=>({kind:'WALL',blocksMovement:true,doorState:null,start,end:corners[(i+1)%4]!})))});
          }
        }
        for (const { previous, patch } of paths) {
          if(stays?.upper.has(previous.id))continue;
          let start = { x: previous.x * scene.gridSize, y: previous.y * scene.gridSize };
          const intermediate = movement.kind === 'single' ? movement.waypoints : [];
          for (const point of [...intermediate, { x: patch.x ?? previous.x, y: patch.y ?? previous.y }]) {
            const end = { x: point.x * scene.gridSize, y: point.y * scene.gridSize };
            if (movementIsBlocked({ start, end }, scene, blockers)) return { error: 'MOVE_BLOCKED' };
            // A legacy placement inside a newly furnished footprint can leave it.
            for(const f of furnishing){
              const contains=(p:typeof start)=>Math.abs(p.x/32-f.x)<f.halfX&&Math.abs(p.y/32-f.y)<f.halfY;
              if(contains(end)||(!contains(start)&&movementIsBlocked({start,end},scene,f.edges)))return {error:'MOVE_BLOCKED'};
            }
            start = end;
          }
        }
      }
    }

    const rejected=await payMovement(tx,campaignId,scene,paths,movement.kind==='single'?movement.waypoints:[],preview);
    if(rejected)return {error:rejected};
    if(preview)return {allowed:true};
    const updated = [];
    for (const { previous, patch, expectedVersion } of changes) {
      const [token] = await tx.update(tokens).set({ ...patch, version: expectedVersion + 1 }).where(and(
        eq(tokens.id, previous.id), eq(tokens.sceneId, sceneId), eq(tokens.version, expectedVersion), isNull(tokens.deletedAt),
      )).returning();
      if (!token) throw new Error('Locked token changed before movement was applied');
      updated.push({ previous, token });
    }
    if(paths.length)await noticeMovement(tx,sceneId,updated,movement.kind==='single'?movement.waypoints:[]);
    await tx.insert(auditEvents).values(updated.map(({ token }) => ({
      campaignId, actorId: session.userId, action: movement.kind === 'single' ? 'token.moved' : 'token.group_updated', targetId: token.id,
    })));
    return { kind: movement.kind, campaignId, sceneId, isActive: viewing,
      changes: updated.map(({ previous, token }) => ({ tokenId: token.id, wasHidden: previous.hidden, hidden: token.hidden })),
      projections: updated.map(({ token }) => publicToken(token, role !== 'PLAYER')) };
  }, { isolationLevel: 'read committed' });
}
