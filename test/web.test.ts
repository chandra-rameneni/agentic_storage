import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { Pool } from 'pg';
import { seed } from '../src/seed.ts';
import { createDemoApp } from '../src/web.ts';

test('web demo isolates the two operator sessions', async (t) => {
  assert.ok(process.env.TEST_DATABASE_ADMIN_URL && process.env.DATABASE_URL);
  const admin = new Pool({ connectionString: process.env.TEST_DATABASE_ADMIN_URL });
  const reader = new Pool({ connectionString: process.env.DATABASE_URL });
  t.after(async () => { await Promise.all([admin.end(), reader.end()]); });
  await seed(admin);
  const server = createDemoApp(reader);
  server.listen(0, '127.0.0.1');
  t.after(() => { server.close(); });
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = `http://127.0.0.1:${address.port}`;
  const get = (path: string, cookie = '') => fetch(origin + path, { headers: { cookie } });
  const startSession = async (operator: string) => {
    const response = await fetch(origin + '/demo/' + operator, { method: 'POST', redirect: 'manual' });
    assert.equal(response.status, 303);
    const cookie = response.headers.get('set-cookie');
    assert.ok(cookie?.includes('HttpOnly'));
    return cookie!.split(';')[0];
  };

  assert.match(await (await get('/?facility=west')).text(), /Choose a demo operator/);
  const a = await startSession('a');
  const b = await startSession('b');
  const aPage = await (await get('/', a)).text();
  assert.match(aPage, /Central Storage[\s\S]*?5 vacant units/);
  assert.doesNotMatch(aPage, /West Storage/);
  const hidden = await (await get('/?facility=west', a)).text();
  const unknown = await (await get('/?facility=unknown', a)).text();
  const safeMessage = 'No matching facility is available to this operator.';
  assert.ok(hidden.includes(safeMessage) && unknown.includes(safeMessage));
  assert.match(await (await get('/?facility=west', b)).text(), /West Storage[\s\S]*?99 vacant units/);
  assert.match(aPage, /href="\/facilities\/central"/);
  const central = await (await get('/facilities/central', a)).text();
  assert.match(central, /Total units<\/span><strong>10<\/strong>/);
  assert.match(central, /Vacant<\/span><strong>5<\/strong>/);
  assert.match(central, /Occupied<\/span><strong>4<\/strong>/);
  assert.match(central, /Reserved<\/span><strong>1<\/strong>/);
  assert.match(central, /Out of service<\/span><strong>0<\/strong>/);
  const vacant = await (await get('/facilities/central?status=vacant', a)).text();
  assert.equal((vacant.match(/data-unit-status="vacant"/g) ?? []).length, 5);
  assert.doesNotMatch(vacant, /data-unit-status="occupied"/);
  for (const [status, count] of [['occupied', 4], ['reserved', 1]] as const) {
    const filtered = await (await get('/facilities/central?status=' + status, a)).text();
    assert.equal((filtered.match(/data-unit-status="/g) ?? []).length, count);
    assert.equal(filtered.split(`data-unit-status="${status}"`).length - 1, count);
  }
  const out = await (await get('/facilities/north?status=out_of_service', a)).text();
  assert.equal((out.match(/data-unit-status="out_of_service"/g) ?? []).length, 1);
  assert.equal((await get('/facilities/west', a)).status, 404);
  assert.equal((await get('/facilities/central/leases/central-lease-1', b)).status, 404);
  assert.equal((await get('/facilities/north/leases/central-lease-1', a)).status, 404);
  const lease = await (await get('/facilities/central/leases/central-lease-1', a)).text();
  assert.match(lease, /Avery Example/);
  assert.match(lease, /\$125\.50/);
  assert.match(lease, /Synthetic ledger extract[\s\S]*2026-11-01/);
  assert.match(await (await get('/facilities/north/leases/north-lease-1', a)).text(), /No balance snapshot available/);
  assert.match(await (await get('/', a + 'tampered')).text(), /Choose a demo operator/);
});
