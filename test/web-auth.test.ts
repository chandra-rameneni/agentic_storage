import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { Pool } from 'pg';
import { seed } from '../src/seed.ts';
import { createWebApp } from '../src/web.ts';
import { createWebAuth } from '../src/web-auth.ts';

test('browser sign-in enforces organization and facility access and invalidates logout', async (t) => {
  assert.ok(process.env.TEST_DATABASE_ADMIN_URL && process.env.DATABASE_URL);
  const admin = new Pool({ connectionString: process.env.TEST_DATABASE_ADMIN_URL });
  const reader = new Pool({ connectionString: process.env.DATABASE_URL });
  t.after(async () => { await Promise.all([admin.end(), reader.end()]); });
  await seed(admin);

  const issuer = new URL('https://auth.example.test/');
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const clientId = 'browser-test-client';
  const issuedCodes = new Map<string, URL>();
  const invitationCodes = new Set(['1'.repeat(64)]);
  let invitedAccount = false;
  const auth = createWebAuth({
    issuer, clientId, redirectUri: 'http://127.0.0.1:8791/auth/callback',
    keys: createLocalJWKSet({ keys: [await exportJWK(publicKey)] }),
    identities: new Map([
      ['a', { operator: 'operator-a', label: 'Operator A' }],
      ['b', { operator: 'operator-b', label: 'Operator B' }],
      ['manager', { operator: 'manager-north', label: 'North manager' }],
    ]),
    resolveIdentity: async ({ subject, verifiedEmail, inviteCode, known }) => {
      if (!inviteCode) {
        return known ?? (subject === 'invitee' && invitedAccount
          ? { operator: 'manager-north', label: 'Invited manager' } : undefined);
      }
      if (subject !== 'invitee' || verifiedEmail !== 'invitee@example.test' || !invitationCodes.delete(inviteCode)) {
        return undefined;
      }
      invitedAccount = true;
      return { operator: 'manager-north', label: 'Invited manager' };
    },
    fetchToken: async (input, options) => {
      assert.equal(String(input), issuer.href + 'oauth/token');
      assert.ok(options?.body instanceof URLSearchParams);
      const code = options.body.get('code')!;
      const accepted = issuedCodes.get(code);
      issuedCodes.delete(code);
      assert.ok(accepted);
      assert.equal(createHash('sha256').update(options.body.get('code_verifier')!).digest('base64url'),
        accepted.searchParams.get('code_challenge'));
      return Response.json({ id_token: await new SignJWT({
        nonce: accepted.searchParams.get('nonce'),
        ...(code === 'invitee' ? { email: 'invitee@example.test', email_verified: true } : {}),
      })
        .setProtectedHeader({ alg: 'RS256' }).setIssuer(issuer.href).setAudience(clientId)
        .setSubject(code).setIssuedAt().setExpirationTime('5m').sign(privateKey) });
    },
  });
  const server = createWebApp(reader, auth);
  server.listen(0, '127.0.0.1');
  t.after(() => { server.close(); });
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}`;
  const get = (path: string, cookie = '') => fetch(base + path, { redirect: 'manual', headers: { cookie } });
  const signedOut = await (await get('/?facility=west')).text();
  assert.match(signedOut, /Sign in to Storage Ops/);
  assert.doesNotMatch(signedOut, /West Storage/);
  assert.match(await (await get('/connect-chatgpt')).text(), /Sign in to Storage Ops/);
  assert.equal((await fetch(base + '/demo/a', { method: 'POST', redirect: 'manual' })).status, 404);

  async function login(subject: string, validState = true, inviteCode?: string) {
    const start = await get(inviteCode ? '/invite?code=' + inviteCode : '/login');
    const location = new URL(start.headers.get('location')!);
    assert.equal(location.origin, issuer.origin);
    assert.equal(location.searchParams.get('prompt'), 'login');
    assert.equal(location.searchParams.get('scope'), inviteCode ? 'openid email' : 'openid');
    if (inviteCode) assert.ok(!location.href.includes(inviteCode));
    const attempt = start.headers.getSetCookie()[0].split(';')[0];
    const state = validState ? location.searchParams.get('state') : 'wrong';
    issuedCodes.set(subject, location);
    const callback = '/auth/callback?' + new URLSearchParams({ code: subject, state: state! });
    const response = await get(callback, attempt);
    assert.equal((await get(callback, attempt)).headers.get('location'), '/?signin=failed');
    return response;
  }
  assert.equal((await login('a', false)).headers.get('location'), '/?signin=failed');
  assert.equal((await login('unlinked')).headers.get('location'), '/?signin=failed');
  assert.equal((await login('invitee')).headers.get('location'), '/?signin=failed');
  assert.equal((await login('unlinked', true, '1'.repeat(64))).headers.get('location'), '/?signin=failed');
  assert.equal((await login('invitee', true, '1'.repeat(64))).headers.get('location'), '/');
  assert.equal((await login('invitee', true, '1'.repeat(64))).headers.get('location'), '/?signin=failed');
  assert.equal((await login('invitee')).headers.get('location'), '/');
  const session = async (operator: string) => {
    const response = await login(operator);
    assert.equal(response.headers.get('location'), '/');
    return response.headers.getSetCookie().find(x => x.startsWith('storage_session='))!.split(';')[0];
  };
  const a = await session('a');
  const b = await session('b');
  const manager = await session('manager');
  const aPage = await (await get('/', a)).text();
  assert.match(aPage, /Occupied<\/span><strong>60%<\/strong><small>18 of 30 units/);
  assert.match(aPage, /Needs attention[\s\S]*?North Storage/);
  assert.match(aPage, /Central Storage[\s\S]*?5 vacant units/);
  assert.doesNotMatch(aPage, /West Storage/);
  assert.match(await (await get('/?facility=west', b)).text(), /West Storage[\s\S]*?99 vacant units/);
  for (const facility of ['west', 'central', 'unknown']) {
    assert.match(await (await get('/?facility=' + facility, manager)).text(), /No matching facility is available to this operator/);
  }
  const managerPage = await (await get('/', manager)).text();
  assert.match(managerPage, /Occupied<\/span><strong>60%<\/strong><small>6 of 10 units/);
  assert.match(managerPage, /North Storage[\s\S]*?2 vacant units/);
  assert.doesNotMatch(managerPage, /Central Storage|South Storage|West Storage/);
  assert.match(managerPage, /href="\/connect-chatgpt"/);
  const guide = await (await get('/connect-chatgpt', manager)).text();
  assert.match(guide, /How many vacant units are at North Storage/);
  assert.doesNotMatch(guide, /Central Storage|South Storage|West Storage/);
  assert.equal((await get('/organizations/org-a/export', manager)).status, 404);
  assert.equal((await get('/facilities/central', manager)).status, 404);
  assert.equal((await get('/facilities/central/leases/central-lease-1', manager)).status, 404);
  assert.match(await (await get('/facilities/north/leases/north-lease-1', manager)).text(), /Morgan Example/);
  assert.equal((await fetch(base + '/logout', { method: 'POST', headers: { cookie: a }, redirect: 'manual' })).status, 303);
  assert.match(await (await get('/', a)).text(), /Sign in to Storage Ops/);
  const later = Date.now() + 3600001;
  const clock = t.mock.method(Date, 'now', () => later);
  try {
    assert.match(await (await get('/', b)).text(), /Your session expired. Sign in again./);
  } finally {
    clock.mock.restore();
  }
});
