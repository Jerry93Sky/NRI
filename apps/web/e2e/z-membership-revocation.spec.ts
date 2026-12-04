import { expect, test, type Page } from '@playwright/test';
import { io, type Socket } from 'socket.io-client';

const socketTimeout = 10_000;

async function requestJson(page: Page, path: string, method = 'GET', body?: unknown) {
  return page.evaluate(async ({ path, method, body }) => {
    const response = await fetch(path, {
      method,
      credentials: 'include',
      signal: AbortSignal.timeout(10_000),
      ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' } }),
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: response.status === 204 ? null : await response.json() };
  }, { path, method, body });
}

async function register(page: Page, name: string, email: string, invite?: string) {
  const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:4175';
  await page.goto(invite ? `${baseURL}/?invite=${encodeURIComponent(invite)}` : baseURL);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByLabel('Display name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('e2e-test-password-24');
  await page.getByRole('button', { name: 'Create account', exact: true }).first().click();
}

async function connectSocket(page: Page, webBase: string, label: string): Promise<Socket> {
  const cookies = await page.context().cookies(webBase);
  const cookie = cookies.map(({ name, value }) => `${name}=${value}`).join('; ');
  const socket = io(webBase, {
    autoConnect: false, transports: ['websocket'], reconnection: false,
    timeout: socketTimeout, extraHeaders: { cookie, origin: webBase },
  });
  try {
    await new Promise<void>((resolve, reject) => {
      // The transport can connect while the application handshake is still pending.
      const deadline = setTimeout(() => reject(new Error(label + ' Socket.IO handshake timed out')), socketTimeout);
      socket.once('connect', () => { clearTimeout(deadline); resolve(); });
      socket.once('connect_error', (error) => {
        clearTimeout(deadline);
        reject(new Error(label + ' Socket.IO handshake failed', { cause: error }));
      });
      socket.connect();
    });
    return socket;
  } catch (error) {
    socket.disconnect();
    throw error;
  }
}

type Ack = { ok?: boolean; error?: string };

async function checkedAck(socket: Socket, event: string, payload: unknown, label: string): Promise<Ack> {
  try {
    return await socket.timeout(socketTimeout).emitWithAck(event, payload) as Ack;
  } catch (cause) {
    throw new Error(label + ' did not receive ACK for ' + event, { cause });
  }
}

async function joinCampaign(socket: Socket, campaignId: string, label: string) {
  expect(await checkedAck(socket, 'campaign:join', campaignId, label), label + ' joins campaign')
    .toMatchObject({ ok: true });
}

function sendChat(socket: Socket, campaignId: string, body: string, label: string) {
  return checkedAck(socket, 'chat:send', { campaignId, clientMessageId: crypto.randomUUID(), body }, label);
}

test('membership removal revokes every open Player socket and stops campaign events', async ({ browser, baseURL }) => {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const webBase = process.env.PLAYWRIGHT_BASE_URL ?? String(baseURL);
  const gmContext = await browser.newContext({ locale: 'en-US' });
  const playerContext = await browser.newContext({ locale: 'en-US' });
  const secondPlayerContext = await browser.newContext({ locale: 'en-US' });
  const gmPage = await gmContext.newPage();
  const playerPage = await playerContext.newPage();
  const secondPlayerPage = await secondPlayerContext.newPage();
  let gmSocket: Socket | undefined;
  let playerSocket: Socket | undefined;
  let secondPlayerSocket: Socket | undefined;
  let holdRemovalReconciliation = false;
  let releaseRemovalReconciliation = () => {};
  const blockedRemovalReconciliations = new Set<Page>();
  const removalReconciliationRelease = new Promise<void>((resolve) => { releaseRemovalReconciliation = resolve; });
  try {
    await register(gmPage, 'Revocation Guide', `revoke-gm-${suffix}@example.test`);
    await expect(gmPage.getByRole('heading', { name: 'Your campaigns' })).toBeVisible();
    const campaignResponse = await requestJson(gmPage, '/api/campaigns', 'POST', { title: `Revocation ${suffix}`, description: '' });
    expect(campaignResponse.status).toBe(201);
    const campaignId = (campaignResponse.body as { campaign: { id: string } }).campaign.id;
    const invitationResponse = await requestJson(gmPage, '/api/invitations', 'POST', { campaignId });
    expect(invitationResponse.status).toBe(201);
    const invitation = (invitationResponse.body as { invitation: string }).invitation;
    const playerEmail = `revoke-player-${suffix}@example.test`;
    const password = 'e2e-test-password-24';
    await register(playerPage, 'Revoked Player', playerEmail, invitation);
    await expect(playerPage.getByRole('heading', { name: `Revocation ${suffix}` })).toBeVisible();
    await playerPage.getByRole('button', { name: 'Open table', exact: false }).click();
    const player = (await requestJson(playerPage, '/api/auth/me')).body as { user: { id: string } };

    await secondPlayerPage.goto(webBase);
    const login = await requestJson(secondPlayerPage, '/api/auth/login', 'POST', { email: playerEmail, password });
    expect(login.status).toBe(200);
    await secondPlayerPage.reload();
    await expect(secondPlayerPage.getByRole('heading', { name: 'Your campaigns' })).toBeVisible();
    await secondPlayerPage.getByRole('button', { name: new RegExp(`Revocation ${suffix}`) }).click();
    await expect(secondPlayerPage.getByRole('heading', { name: `Revocation ${suffix}` })).toBeVisible();
    await secondPlayerPage.getByRole('button', { name: 'Open table', exact: false }).click();

    gmSocket = await connectSocket(gmPage, webBase, 'GM');
    playerSocket = await connectSocket(playerPage, webBase, 'Player session 1');
    secondPlayerSocket = await connectSocket(secondPlayerPage, webBase, 'Player session 2');
    await Promise.all([
      joinCampaign(gmSocket, campaignId, 'GM'),
      joinCampaign(playerSocket, campaignId, 'Player session 1'),
      joinCampaign(secondPlayerSocket, campaignId, 'Player session 2'),
    ]);
    await Promise.all([
      expect(playerPage.locator('.live-status')).toHaveText('Live'),
      expect(secondPlayerPage.locator('.live-status')).toHaveText('Live'),
    ]);
    for (const page of [playerPage, secondPlayerPage]) {
      await page.route('**/api/campaigns', async (route) => {
        if (holdRemovalReconciliation && route.request().method() === 'GET') {
          blockedRemovalReconciliations.add(page);
          await removalReconciliationRelease;
        }
        await route.continue();
      });
    }
    const playerEvents: Array<{ body: string }> = [];
    const secondPlayerEvents: Array<{ body: string }> = [];
    const removals: Array<{ campaignId: string; userId: string }> = [];
    const secondRemovals: Array<{ campaignId: string; userId: string }> = [];
    playerSocket.on('chat:message', (event: { body: string }) => playerEvents.push(event));
    secondPlayerSocket.on('chat:message', (event: { body: string }) => secondPlayerEvents.push(event));
    playerSocket.on('membership:removed', (event: { campaignId: string; userId: string }) => removals.push(event));
    secondPlayerSocket.on('membership:removed', (event: { campaignId: string; userId: string }) => secondRemovals.push(event));

    const beforeRemoval = `Before removal ${suffix}`;
    expect((await sendChat(gmSocket, campaignId, beforeRemoval, 'GM before removal')).ok).toBe(true);
    await expect.poll(() => playerEvents.some((event) => event.body === beforeRemoval)).toBe(true);
    await expect.poll(() => secondPlayerEvents.some((event) => event.body === beforeRemoval)).toBe(true);

    holdRemovalReconciliation = true;
    expect((await requestJson(gmPage, `/api/campaigns/${campaignId}/members/${player.user.id}`, 'DELETE')).status).toBe(204);
    await expect.poll(() => removals.length, { message: 'Player socket 1 receives removal' }).toBe(1);
    await expect.poll(() => secondRemovals.length, { message: 'Player socket 2 receives removal' }).toBe(1);
    await expect.poll(() => ({
      playerSession1: blockedRemovalReconciliations.has(playerPage),
      playerSession2: blockedRemovalReconciliations.has(secondPlayerPage),
    }), { message: 'Both Player pages request membership reconciliation after removal', timeout: 10_000 })
      .toEqual({ playerSession1: true, playerSession2: true });
    expect(removals[0]).toEqual({ campaignId, userId: player.user.id });
    expect(secondRemovals[0]).toEqual({ campaignId, userId: player.user.id });

    const afterRemoval = `After removal ${suffix}`;
    expect((await sendChat(gmSocket, campaignId, afterRemoval, 'GM after removal')).ok).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(playerEvents.some((event) => event.body === afterRemoval)).toBe(false);
    expect(secondPlayerEvents.some((event) => event.body === afterRemoval)).toBe(false);
    expect(await sendChat(playerSocket, campaignId, 'This message must be denied', 'Removed Player socket 1')).toMatchObject({ error: 'FORBIDDEN' });
    expect(await sendChat(secondPlayerSocket, campaignId, 'This message must also be denied', 'Removed Player socket 2')).toMatchObject({ error: 'FORBIDDEN' });

    const rejoinInvite = await requestJson(gmPage, '/api/invitations', 'POST', { campaignId });
    expect(rejoinInvite.status).toBe(201);
    expect((await requestJson(playerPage, `/api/invitations/${(rejoinInvite.body as { invitation: string }).invitation}/accept`, 'POST')).status).toBe(200);
    holdRemovalReconciliation = false;
    releaseRemovalReconciliation();
    await expect(playerPage.getByRole('heading', { name: `Revocation ${suffix}` })).toBeVisible();
    await expect(secondPlayerPage.getByRole('heading', { name: `Revocation ${suffix}` })).toBeVisible();
    const afterRejoin = `After rejoin ${suffix}`;
    expect((await sendChat(gmSocket, campaignId, afterRejoin, 'GM after rejoin')).ok).toBe(true);
    await expect.poll(() => playerPage.locator('body').innerText()).toContain(afterRejoin);
    await expect.poll(() => secondPlayerPage.locator('body').innerText()).toContain(afterRejoin);
  } finally {
    holdRemovalReconciliation = false;
    releaseRemovalReconciliation();
    gmSocket?.disconnect();
    playerSocket?.disconnect();
    secondPlayerSocket?.disconnect();
    await Promise.all([gmContext.close(), playerContext.close(), secondPlayerContext.close()]);
  }
});
