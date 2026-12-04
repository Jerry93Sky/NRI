import { expect, type Page, type APIResponse } from '@playwright/test';
import { io } from 'socket.io-client';
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import type { PublicToken } from '@nri/contracts';
import type { PlayerDoor } from '@nri/contracts/player-doors';

const proofOrigin = 'https://127.0.0.1:35445';
const headers = () => ({ 'Idempotency-Key': randomUUID() });
async function body<T>(req: Promise<APIResponse>, status = 200): Promise<T> {
  const r = await req;
  expect(r.status(), new URL(r.url()).pathname).toBe(status);
  return r.json();
}
type Sheet = { sheet: { character: { id: string; revision: number; values: { embers: number } } } };
async function connect(page: Page, campaignId: string) {
  const cookie = (await page.context().cookies(proofOrigin)).find(c => c.name === 'nri_session');
  if (!cookie) throw new Error('Review session missing');
  const ws = io(proofOrigin, { transports: ['websocket'], autoConnect: false, reconnection: false,
    extraHeaders: { cookie: cookie.name + '=' + cookie.value, origin: proofOrigin } });
  await new Promise<void>((ok, fail) => { ws.once('connect', ok); ws.once('connect_error', fail); ws.connect(); });
  expect((await ws.timeout(6500).emitWithAck('campaign:join', campaignId)).ok).toBe(true);
  return ws;
}

export async function playVisualJourney(owner: Page, west: Page, east: Page, campaignId: string, sceneId: string) {
  expect(new URL(owner.url()).origin).toBe(proofOrigin);
  const c = '/api/campaigns/' + campaignId, s = '/api/scenes/' + sceneId, geom = s + '/geometry';
  const tokens = () => body<PublicToken[]>(owner.request.get(s + '/tokens'));
  const all = await tokens(), scout = all.find(t => t.name === 'Keeper of the Steps')!;
  const side = scout.x < 20 ? 1 : -1;
  const boundary = scout.x + side * 2;
  // The fog renderer can reveal a source pixel only if its footprint fits inside a visible cell.
  const encoded = await owner.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 864;
    canvas.height = 480;
    const brush = canvas.getContext('2d')!;
    brush.fillStyle = '#b7a46d';
    brush.fillRect(0, 0, canvas.width, canvas.height);
    brush.fillStyle = '#6f988e';
    brush.fillRect(432, 0, 432, 480);
    return canvas.toDataURL('image/png').split(',')[1]!;
  });
  const png = Buffer.from(encoded, 'base64');
  const { asset } = await body<{ asset: { id: string } }>(owner.request.post(c + '/assets?category=MAP', {
    multipart: { files: { name: 'beacon.png', mimeType: 'image/png', buffer: png } },
  }), 201);
  const scene = (await body<{ id: string; version: number }[]>(owner.request.get(c + '/scenes'))).find(v => v.id === sceneId)!;
  const resized = await body<{ scene: { version: number } }>(owner.request.patch(s, {data: { width: 1728, height: 960, gridSize: 48, gridOpacity: .3, expectedVersion: scene.version }}));
  await body(owner.request.put(s + '/background', {data: { assetId: asset.id, expectedVersion: resized.scene.version }}));
  const obstacle = { visibility: 'STANDARD', blocksMovement: true, blocksVision: true };
  for (const [kind, y1, y2] of [['WALL',0,10],['DOOR',10,14],['WALL',14,20]] as const) {
    await body(owner.request.post(geom, {data: {...obstacle, kind, doorState: kind === 'DOOR' ? 'CLOSED' : null,
      start: { x: boundary * 48, y: y1 * 48 }, end: { x: boundary * 48, y: y2 * 48 } }}), 201);
  }
  const revision = async () => (await body<{ revision: number }>(owner.request.get(geom))).revision;
  await body(owner.request.patch(geom + '/visibility-policy', {data: {enabled:true, backgroundMapPublic:false, expectedRevision:await revision()}}));
  await body(owner.request.patch(geom + '/movement-policy', {data: {enabled:true, expectedRevision:await revision()}}));
  await body(owner.request.put(s + '/lighting', {data:{lighting:{ambient:'NIGHT', lights:[{id:randomUUID(),
    position:{x:scout.x*48,y:576}, radius:200, tint:'#dca269', intensity:.8}]}, expectedRevision:await revision()}}));
  async function fog(page: Page) {
    let digest = '';
    await expect(async () => { const r = await page.request.get(s + '/fog'); expect(r.status()).toBe(200);
      digest = createHash('sha256').update(await r.body()).digest('hex'); }).toPass({timeout:25000});
    return digest;
  }
  expect(await fog(west)).not.toBe(await fog(east));
  const views = await Promise.all([west,east].map(p => body<PublicToken[]>(p.request.get(s + '/tokens'))));
  expect(views[0]!.map(t=>t.id)).toContain(scout.id);
  expect(views[1]!.map(t=>t.id)).not.toContain(scout.id);
  // The next sequence produces authoritative invalidations in all three browser contexts.
  await new Promise(resolve => setTimeout(resolve, 61_000));
  const guide=await connect(owner,campaignId), player=await connect(west,campaignId);
  try {
    async function move(x:number) {const token=(await tokens()).find(t=>t.id===scout.id)!;
      return player.timeout(6500).emitWithAck('token:move',{tokenId:token.id,x,y:12,expectedVersion:token.version});}
    expect((await move(boundary-side)).ok).toBe(true);
    expect((await move(boundary+side)).error).toBe('MOVE_BLOCKED');
    const {doors}=await body<{doors:PlayerDoor[]}>(west.request.get(s+'/doors'));
    const door=doors.find(d=>d.state==='CLOSED' && d.tokenId===scout.id)!;
    expect((await west.request.patch(s+'/doors/'+door.id,{headers:headers(),data:{tokenId:scout.id,state:'OPEN',expectedVersion:door.version}})).status()).toBe(204);
    const before=await fog(west);
    expect((await move(boundary+side)).ok).toBe(true);
    expect(await fog(west)).not.toBe(before);
    const link=(id:string)=>c+'/tokens/'+id+'/character';
    const target=(await body<Sheet>(west.request.get(link(scout.id)))).sheet.character;
    const second=await body<{token:PublicToken}>(owner.request.post('/api/tokens',{data:{name:'Reserve placement',sceneId,x:4,y:3}}),201);
    await body(owner.request.patch(link(second.token.id),{headers:headers(),data:{expectedTokenVersion:second.token.version,characterId:target.id}}));
    const delta = target.values.embers > 0 ? -1 : 1;
    await body(west.request.post(link(scout.id)+'/resources/adjust',{headers:headers(),data:{fieldId:'embers',delta,expectedCharacterId:target.id,expectedRevision:target.revision}}));
    expect((await body<Sheet>(owner.request.get(link(second.token.id)))).sheet.character.values.embers).toBe(target.values.embers + delta);
    await body(owner.request.post(c+'/initiative/start',{data:{sceneId,entries:[{tokenId:scout.id,label:scout.name,score:8}]}}));
    for (const hidden of [false,true]) {
      const result=await guide.timeout(6500).emitWithAck('dice:roll',{campaignId,requestId:randomUUID(),expression:'1d20',hidden});
      expect(result.roll.hidden).toBe(hidden);
      expect(result.roll.result).toBeGreaterThan(0);
    }
  } finally {guide.disconnect();player.disconnect();}
}

export async function finishVisualJourney(owner: Page, west: Page, east: Page, campaignId: string, sceneId: string) {
  expect(new URL(owner.url()).origin).toBe(proofOrigin);
  const root='/api/campaigns/'+campaignId;
  const roster=await body<{displayName:string;userId:string}[]>(owner.request.get(root+'/members'));
  const removed=roster.find(m=>m.displayName==='Alpha East')!;
  expect((await owner.request.delete(root+'/members/'+removed.userId)).ok()).toBe(true);
  await expect(east.getByRole('heading',{name:'Your campaigns'})).toBeVisible();
  const state=async()=>Promise.all([root+'/initiative',root+'/characters','/api/scenes/'+sceneId+'/tokens'].map(path=>body(owner.request.get(path))));
  const before=await state();
  execFileSync('docker',['restart','nri-acceptance-product-review-api-1'],{timeout:60000,stdio:'pipe'});
  await expect(async()=>expect((await owner.request.get('/api/ready')).status()).toBe(200)).toPass({timeout:60000});
  await expect(west.locator('.live-status')).toHaveText('Live');
  expect(await state()).toEqual(before);
  execFileSync('pwsh',['-NoProfile','-File',resolve(process.cwd(),'../../scripts/restore-visual-journey.ps1'),'-CampaignId',campaignId],
    {timeout:300000,stdio:'inherit'});
}
