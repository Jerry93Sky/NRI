import assert from 'node:assert/strict';

// Only share the same synthetic participant's session within one sequential run.
// No storageState files, login retries or changes to the server's IP limiter.
export const labOrigin = process.env.NRI_LAB_CLONE !== '1' ? 'http://127.0.0.1:35513'
  : process.argv[2] === '--portraits' ? 'http://127.0.0.1:35623' : 'http://127.0.0.1:35613';
const sessions = new Map();
export async function signIn(page, origin, { email, password }) {
  assert.equal(origin, labOrigin);
  assert.ok(email.endsWith('@example.test'));
  const session = sessions.get(email);
  if (session) {
    await page.context().addCookies(session);
    return 'resume';
  }
  const response = await page.request.post(origin + '/api/auth/login', {
    data: { email, password },
    headers: { Origin: origin },
  });
  assert.ok(response.ok(), 'lab sign-in ' + response.status());
  sessions.set(email, await page.context().cookies());
  return 'login';
}
