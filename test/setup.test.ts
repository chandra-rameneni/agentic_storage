import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import { Pool } from 'pg';
import { getOccupancy } from '../src/occupancy.ts';
import { seed } from '../src/seed.ts';
import {
  acceptSetupInvite, canStartSetup, getSetupDraft, hasSetupMembership,
  publishSetup, saveSetupDraft, setupDraftRevision,
} from '../src/setup.ts';
import { createDemoApp } from '../src/web.ts';

test('an owner can review and publish a company once, then grant scoped access by invitation', async (t) => {
  const { TEST_DATABASE_ADMIN_URL, DATABASE_URL, SETUP_DATABASE_URL } = process.env;
  assert.ok(TEST_DATABASE_ADMIN_URL && DATABASE_URL && SETUP_DATABASE_URL);
  const clusterAdmin = new Pool({ connectionString: TEST_DATABASE_ADMIN_URL });
  const database = 'occupancy_setup_test_' + randomBytes(8).toString('hex');
  function inTestDatabase(connectionString: string) {
    const url = new URL(connectionString);
    url.pathname = '/' + database;
    return url.href;
  }
  await clusterAdmin.query(`CREATE DATABASE ${database}`);
  const admin = new Pool({ connectionString: inTestDatabase(TEST_DATABASE_ADMIN_URL) });
  const reader = new Pool({ connectionString: inTestDatabase(DATABASE_URL) });
  const setup = new Pool({ connectionString: inTestDatabase(SETUP_DATABASE_URL) });
  const server = createDemoApp(reader, setup);
  t.after(async () => {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    try {
      await Promise.all([admin.end(), reader.end(), setup.end()]);
      await clusterAdmin.query(`DROP DATABASE ${database}`);
    } finally {
      await clusterAdmin.end();
    }
  });
  await seed(admin);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = `http://127.0.0.1:${address.port}`;
  const get = (path: string, cookie = '') => fetch(origin + path, {
    redirect: 'manual', headers: { cookie },
  });
  const post = (path: string, cookie = '', body?: URLSearchParams, requestOrigin = origin) =>
    fetch(origin + path, { method: 'POST', redirect: 'manual', headers: { cookie, origin: requestOrigin }, body });
  const login = async (operator: 'a' | 'b') => {
    const response = await post('/demo/' + operator);
    assert.equal(response.status, 303);
    const cookie = response.headers.get('set-cookie');
    assert.ok(cookie?.startsWith('storage_demo='));
    return cookie!.split(';')[0];
  };

  const ownerCookie = await login('a');
  const readerCookie = await login('b');
  assert.equal(await canStartSetup(setup, 'operator-a'), true);
  assert.equal(await canStartSetup(setup, 'operator-b'), false);
  assert.equal(await canStartSetup(setup, 'manager-north'), false);
  assert.equal((await get('/setup', readerCookie)).status, 403);

  const draft = new URLSearchParams({
    organization: 'Pioneer Storage',
    facility_0: 'Pioneer North',
    type_0_0: 'Small', units_0_0: 'N-001, N-002',
    type_0_1: 'Large', units_0_1: 'N-003',
    facility_1: 'Pioneer Central',
    type_1_0: 'Standard', units_1_0: 'C-001',
    facility_2: 'Pioneer South',
    type_2_0: 'Covered', units_2_0: 'S-001',
    staff_email_0: 'manager@example.test', staff_role_0: 'facility_manager', staff_facility_0: '0',
    staff_email_1: 'reader@example.test', staff_role_1: 'read_only', staff_facility_1: '',
    staff_email_2: 'scoped@example.test', staff_role_2: 'read_only', staff_facility_2: '1',
  });
  assert.equal((await post('/setup/draft', readerCookie, draft)).status, 403);
  assert.equal((await post('/setup/draft', ownerCookie, draft, 'https://unrelated.example')).status, 403);
  assert.equal(await getSetupDraft(setup, 'operator-a'), undefined);

  const saved = await post('/setup/draft', ownerCookie, draft);
  assert.equal(saved.status, 303);
  assert.equal(saved.headers.get('location'), '/setup/review');
  const review = await get('/setup/review', ownerCookie);
  assert.equal(review.status, 200);
  assert.match(await review.text(), /Pioneer Storage[\s\S]*Pioneer North[\s\S]*Pioneer Central[\s\S]*Pioneer South/);
  assert.equal((await admin.query("SELECT 1 FROM occupancy.organizations WHERE name = 'Pioneer Storage'")).rowCount, 0);
  assert.doesNotMatch((await getOccupancy(reader, 'operator-a')).map(row => row.name).join(' '), /Pioneer/);

  const persisted = await getSetupDraft(setup, 'operator-a');
  assert.ok(persisted);
  assert.deepEqual(persisted.facilities[0].unitTypes, [
    { name: 'Small', units: ['N-001', 'N-002'] }, { name: 'Large', units: ['N-003'] },
  ]);
  const revision = setupDraftRevision(persisted);
  await assert.rejects(() => saveSetupDraft(setup, 'operator-b', persisted), { code: '42501' });
  await assert.rejects(() => publishSetup(setup, 'manager-north', revision), { code: '42501' });
  await assert.rejects(() => setup.query('SELECT * FROM occupancy.setup_drafts'), { code: '42501' });
  await assert.rejects(() => publishSetup(reader, 'operator-a', revision), { code: '42501' });
  await saveSetupDraft(setup, 'operator-a', { ...persisted, name: 'Pioneer Storage Updated' });
  const current = await getSetupDraft(setup, 'operator-a');
  assert.ok(current);
  await assert.rejects(() => publishSetup(setup, 'operator-a', revision));
  assert.equal((await admin.query("SELECT 1 FROM occupancy.organizations WHERE name LIKE 'Pioneer Storage%'")).rowCount, 0);
  const currentRevision = setupDraftRevision(current);
  const published = await Promise.all([
    publishSetup(setup, 'operator-a', currentRevision),
    publishSetup(setup, 'operator-a', currentRevision),
  ]);
  assert.equal(published.filter(Boolean).length, 2);
  const organizationId = published[0]!.organizationId;
  assert.equal(published[1]!.organizationId, organizationId);
  const invites = published.flatMap(result => result!.staffInvites);
  assert.equal(invites.length, 3);
  assert.equal(await canStartSetup(setup, 'operator-a'), false);
  const retry = await publishSetup(setup, 'operator-a', currentRevision);
  assert.equal(retry?.organizationId, organizationId);
  assert.deepEqual(retry.staffInvites, []);
  const orgCount = await admin.query("SELECT count(*)::int AS count FROM occupancy.organizations WHERE name = 'Pioneer Storage Updated'");
  assert.equal(orgCount.rows[0].count, 1);

  const createdFacilities = await admin.query(`
    SELECT facility.id, facility.name, count(unit.unit_number)::int AS units
    FROM occupancy.facilities AS facility
    LEFT JOIN occupancy.units AS unit ON unit.facility_id = facility.id
    WHERE facility.organization_id = $1
    GROUP BY facility.id, facility.name ORDER BY facility.name
  `, [organizationId]);
  assert.deepEqual(createdFacilities.rows.map(({ name, units }) => [name, units]),
    [['Pioneer Central', 1], ['Pioneer North', 3], ['Pioneer South', 1]]);
  const north = createdFacilities.rows[1].id;
  const central = createdFacilities.rows[0].id;
  const types = await admin.query(`
    SELECT type.name, count(unit.unit_number)::int AS units
    FROM occupancy.unit_types AS type JOIN occupancy.units AS unit
      ON unit.facility_id = type.facility_id AND unit.unit_type_id = type.id
    WHERE type.facility_id = $1 GROUP BY type.name ORDER BY type.name
  `, [north]);
  assert.deepEqual(types.rows, [{ name: 'Large', units: 1 }, { name: 'Small', units: 2 }]);
  const ownerMembership = await admin.query(
    'SELECT role, access_scope FROM occupancy.memberships WHERE operator_id = $1 AND organization_id = $2',
    ['operator-a', organizationId],
  );
  assert.deepEqual(ownerMembership.rows, [{ role: 'owner', access_scope: 'organization' }]);
  await admin.query(
    "INSERT INTO occupancy.tenants (id, organization_id, name) VALUES ('export-tenant', $1, 'Synthetic Export Tenant')",
    [organizationId],
  );
  const { rows: [exportUnit] } = await admin.query(
    'SELECT unit_number FROM occupancy.units WHERE facility_id = $1 ORDER BY unit_number LIMIT 1', [central],
  );
  await admin.query(`
    INSERT INTO occupancy.leases (id, organization_id, facility_id, tenant_id, unit_number, starts_on, status)
    VALUES ('export-lease', $1, $2, 'export-tenant', $3, '2026-11-01', 'active')
  `, [organizationId, central, exportUnit.unit_number]);
  const exportPath = '/organizations/' + encodeURIComponent(organizationId) + '/export';
  const overview = await (await get('/', ownerCookie)).text();
  assert.ok(overview.includes(exportPath));
  const exported = await get(exportPath, ownerCookie);
  assert.equal(exported.status, 200);
  assert.match(exported.headers.get('content-disposition') ?? '', /^attachment/);
  const snapshot = await exported.json();
  assert.equal(snapshot.organization.name, 'Pioneer Storage Updated');
  assert.deepEqual(snapshot.facilities.map((row: { name: string }) => row.name).sort(),
    ['Pioneer Central', 'Pioneer North', 'Pioneer South']);
  assert.equal(snapshot.units.length, 5);
  assert.equal(snapshot.version, 1);
  assert.deepEqual(snapshot.tenants, [{ id: 'export-tenant', organization_id: organizationId, name: 'Synthetic Export Tenant' }]);
  assert.equal(snapshot.leases.length, 1);
  assert.equal(snapshot.leases[0].tenant_id, 'export-tenant');
  assert.equal(snapshot.leases[0].starts_on, '2026-11-01');
  const denied = await get(exportPath, readerCookie);
  const unrelated = await get('/organizations/org-a/export', ownerCookie);
  const unknown = await get('/organizations/unknown/export', ownerCookie);
  assert.equal(denied.status, 404);
  assert.equal(unrelated.status, 404);
  assert.equal(unknown.status, 404);
  assert.equal(await denied.text(), await unknown.text());
  assert.doesNotMatch(await (await get(exportPath)).text(), /Pioneer Storage Updated/);

  const managerInvite = invites.find(invite => invite.email === 'manager@example.test');
  const readerInvite = invites.find(invite => invite.email === 'reader@example.test');
  const scopedInvite = invites.find(invite => invite.email === 'scoped@example.test');
  assert.ok(managerInvite && readerInvite && scopedInvite);
  assert.equal(await hasSetupMembership(setup, 'invited-manager'), false);
  assert.equal(await acceptSetupInvite(setup, 'invited-manager', 'wrong@example.test', managerInvite.code), false);
  assert.equal(await acceptSetupInvite(setup, 'invited-manager', managerInvite.email, randomBytes(32).toString('hex')), false);
  assert.equal(await acceptSetupInvite(setup, 'invited-manager', managerInvite.email.toUpperCase(), managerInvite.code), true);
  assert.equal(await acceptSetupInvite(setup, 'replay-operator', managerInvite.email, managerInvite.code), false);
  assert.equal(await hasSetupMembership(setup, 'invited-manager'), true);
  assert.equal(await acceptSetupInvite(setup, 'invited-reader', readerInvite.email, readerInvite.code), true);
  assert.equal(await acceptSetupInvite(setup, 'invited-scoped-reader', scopedInvite.email, scopedInvite.code), true);
  assert.equal(await canStartSetup(setup, 'invited-manager'), false);
  assert.equal(await canStartSetup(setup, 'invited-reader'), false);

  const managerFacilities = await getOccupancy(reader, 'invited-manager');
  assert.deepEqual(managerFacilities, [{ facility_id: north, name: 'Pioneer North', vacant_units: 3 }]);
  assert.deepEqual(await getOccupancy(reader, 'invited-manager', central), []);
  assert.deepEqual(await getOccupancy(reader, 'invited-manager', 'north'), []);
  assert.deepEqual((await getOccupancy(reader, 'invited-reader')).map(row => row.name).sort(),
    ['Pioneer Central', 'Pioneer North', 'Pioneer South']);
  assert.deepEqual((await getOccupancy(reader, 'invited-scoped-reader')).map(row => row.name), ['Pioneer Central']);
  await admin.query('DELETE FROM occupancy.facility_assignments WHERE operator_id = $1', ['invited-scoped-reader']);
  assert.deepEqual(await getOccupancy(reader, 'invited-scoped-reader'), []);
  assert.deepEqual(await getOccupancy(reader, 'operator-b', north), []);
  assert.deepEqual((await getOccupancy(reader, 'operator-a')).filter(row => row.name.startsWith('Pioneer')).map(row => row.name).sort(),
    ['Pioneer Central', 'Pioneer North', 'Pioneer South']);
});
