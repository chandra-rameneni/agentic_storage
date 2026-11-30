import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { createOAuthIdentity } from '../src/oauth.ts';
import { createServer } from '../src/server.ts';
import { Pool } from 'pg';

test('OAuth accepts only valid tokens linked to an operator', async (t) => {
  const issuer = 'https://signin.example.test/';
  const resource = 'https://api.openai.com/v1/mcp/tunnel_demo';
  const { privateKey, publicKey } = await generateKeyPair('RS256');
  const { privateKey: foreignKey } = await generateKeyPair('RS256');
  const keys = createLocalJWKSet({ keys: [{ ...await exportJWK(publicKey), kid: 'test' }] });
  const oauth = createOAuthIdentity({
    issuer, resource, keys,
    operatorsBySubject: new Map([['account-a', 'operator-a'], ['account-b', 'operator-b']]),
  });
  async function sign({
    subject = 'account-a', audience = resource, tokenIssuer = issuer,
    expires = '5m', scope = 'occupancy:read', key = privateKey,
  } = {}) {
    return new SignJWT({ scope }).setProtectedHeader({ alg: 'RS256', kid: 'test' })
      .setIssuer(tokenIssuer).setAudience(audience).setSubject(subject)
      .setExpirationTime(expires).sign(key);
  }

  assert.equal(await oauth.authenticate(await sign()), 'operator-a');
  assert.equal(await oauth.authenticate(await sign({ subject: 'account-b' })), 'operator-b');
  for (const token of [
    await sign({ subject: 'unlinked' }),
    await sign({ audience: 'https://other.example.test/mcp' }),
    await sign({ tokenIssuer: 'https://other.example.test/' }),
    await sign({ expires: '-1m' }),
    await sign({ scope: 'profile' }),
    await sign({ key: foreignKey }),
    'old-test-token',
  ]) {
    assert.equal(await oauth.authenticate(token), undefined);
  }

  const pool = new Pool();
  const server = createServer(pool, oauth.authenticate, oauth.protectedResource);
  t.after(async () => { server.close(); await pool.end(); });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}`;
  const metadata = await fetch(base + '/.well-known/oauth-protected-resource/mcp');
  assert.equal(metadata.status, 200);
  assert.deepEqual(await metadata.json(), {
    resource, authorization_servers: [issuer], scopes_supported: ['occupancy:read'],
  });
  const denied = await fetch(base + '/mcp', {
    method: 'POST', headers: { Authorization: `Bearer ${await sign({ subject: 'unlinked' })}` },
  });
  assert.equal(denied.status, 401);
  assert.equal(denied.headers.get('www-authenticate'),
    `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource/mcp", scope="occupancy:read"`);
});
