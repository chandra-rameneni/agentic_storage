import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { Pool } from 'pg';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { createOAuthIdentity, occupancyScope, staffOperatorId } from '../src/oauth.ts';
import { seed } from '../src/seed.ts';
import { createServer, hasReportingMembership } from '../src/server.ts';

test('seed and MCP responses respect organization boundaries', async (t) => {
  assert.ok(process.env.TEST_DATABASE_ADMIN_URL && process.env.DATABASE_URL,
    'Run scripts/test-local.sh or configure an isolated synthetic test database.');
  const admin = new Pool({ connectionString: process.env.TEST_DATABASE_ADMIN_URL });
  const reader = new Pool({ connectionString: process.env.DATABASE_URL });
  t.after(async () => { await Promise.all([admin.end(), reader.end()]); });

  await seed(admin);
  await seed(admin);
  const counts = await admin.query(`SELECT
    (SELECT count(*) FROM occupancy.organizations)::int AS organizations,
    (SELECT count(*) FROM occupancy.facilities)::int AS facilities,
    (SELECT count(*) FROM occupancy.units)::int AS units,
    (SELECT count(*) FROM occupancy.memberships)::int AS memberships`);
  assert.deepEqual(counts.rows, [{ organizations: 2, facilities: 4, units: 130, memberships: 3 }]);
  assert.deepEqual((await reader.query('SELECT * FROM occupancy.units')).rows, []);

  const issuer = 'https://signin.example.test/';
  const invitedOperator = staffOperatorId(new URL(issuer), 'invited-staff');
  await admin.query("INSERT INTO occupancy.memberships (operator_id, organization_id, role, access_scope) SELECT $1, organization_id, role, access_scope FROM occupancy.memberships WHERE operator_id = 'operator-b'", [invitedOperator]);
  const resource = 'https://storage.example.test/mcp';
  const { privateKey, publicKey } = await generateKeyPair('RS256');
  const oauth = createOAuthIdentity({
    issuer, resource,
    keys: createLocalJWKSet({ keys: [await exportJWK(publicKey)] }),
    operatorsBySubject: new Map([['account-a', 'operator-a'], ['account-manager', 'manager-north']]),
    resolveStaff: operator => hasReportingMembership(reader, operator),
  });
  const server = createServer(reader, oauth.authenticate, oauth.protectedResource);
  server.listen(0, '127.0.0.1');
  t.after(() => { server.close(); });
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const url = new URL(`http://127.0.0.1:${address.port}/mcp`);

  async function connect(subject: string) {
    const token = await new SignJWT({ scope: occupancyScope }).setProtectedHeader({ alg: 'RS256' })
      .setIssuer(issuer).setAudience(resource).setSubject(subject).setExpirationTime('5m').sign(privateKey);
    const client = new Client({ name: 'occupancy-test', version: '1.0.0' });
    t.after(() => client.close());
    await client.connect(new StreamableHTTPClientTransport(url, {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }));
    return client;
  }

  const a = await connect('account-a');
  const b = await connect('invited-staff');
  const manager = await connect('account-manager');
  await assert.rejects(connect('uninvited-staff'), { code: 401 });
  const invoke = async (client: Client, args = {}, tool = 'get_occupancy_summary') => {
    const result = await client.callTool({ name: tool, arguments: args });
    assert.equal(result.isError, undefined);
    return result.structuredContent;
  };

  assert.deepEqual((await a.listTools()).tools.map(({ name }) => name), [
    'get_occupancy_summary', 'get_facility_status', 'list_vacant_units', 'get_tenant_lease_summary', 'open_storage_ops', 'list_facility_units',
  ]);
  assert.deepEqual(await invoke(a, { facility_id: 'central' }, 'get_facility_status'), {
    facility: { facility_id: 'central', name: 'Central Storage', total_units: 10, vacant: 5, occupied: 4, reserved: 1, out_of_service: 0 },
  });
  assert.deepEqual(await invoke(a, { facility_id: 'central' }, 'list_vacant_units'), {
    facility: { facility_id: 'central', name: 'Central Storage' },
    page: 1, next_page: null,
    units: ['001', '002', '003', '004', '005'].map(unit_number => ({ unit_number, unit_type: null })),
  });
  const westPage = await invoke(b, { facility_id: 'west' }, 'list_vacant_units') as { units: unknown[]; next_page: number };
  assert.equal(westPage.units.length, 50);
  assert.equal(westPage.next_page, 2);
  const westLast = await invoke(b, { facility_id: 'west', page: 2 }, 'list_vacant_units') as { units: unknown[]; next_page: null };
  assert.equal(westLast.units.length, 49);
  assert.equal(westLast.next_page, null);
  const centralLeases = await invoke(a, { facility_id: 'central', ending_by: '2027-05-31' }, 'get_tenant_lease_summary');
  assert.deepEqual(centralLeases, { facility: {
    facility_id: 'central', name: 'Central Storage', active_tenants: 1,
    active_leases: 1, ended_leases: 0, active_leases_ending_by: 1, ending_by: '2027-05-31',
  } });
  assert.doesNotMatch(JSON.stringify(centralLeases), /Avery Example/);
  for (const tool of ['get_facility_status', 'list_vacant_units', 'get_tenant_lease_summary']) {
    const hidden = await invoke(a, { facility_id: 'west' }, tool);
    assert.deepEqual(hidden, await invoke(a, { facility_id: 'unknown' }, tool));
    assert.deepEqual(hidden, await invoke(manager, { facility_id: 'central' }, tool));
    assert.notDeepEqual(hidden, await invoke(manager, { facility_id: 'north' }, tool));
  }
  assert.deepEqual(await invoke(a), { facilities: [
    { facility_id: 'central', name: 'Central Storage', vacant_units: 5 },
    { facility_id: 'north', name: 'North Storage', vacant_units: 2 },
    { facility_id: 'south', name: 'South Storage', vacant_units: 1 },
  ] });
  assert.deepEqual(await invoke(a, { facility_id: 'west' }), { facilities: [] });
  assert.deepEqual(await invoke(b), { facilities: [
    { facility_id: 'west', name: 'West Storage', vacant_units: 99 },
  ] });
  assert.deepEqual(await invoke(a, { facility_id: 'west' }), { facilities: [] });

  const home = (await a.listTools()).tools.find(tool => tool.name === 'open_storage_ops');
  assert.deepEqual(home?._meta?.['openai/ui'], { entrypoints: [{ type: 'global' }] });
  const resourceUri = 'ui://storage-ops/home.html';
  const widget = await a.readResource({ uri: resourceUri });
  const [html] = widget.contents;
  assert.ok(html && 'text' in html);
  assert.match(html.text, /Facility comparison/);
  assert.match(html.text, /Lato/);
  for (const label of ['Active tenants', 'Pending to collect', 'Tenants to follow up', 'Units to clean']) {
    assert.ok(html.text.includes(label), label);
  }
  assert.match(html.text, /facility\.occupied, facility\.total/);
  assert.match(html.text, /picker\.value = facility\.facility_id;\s*show\('dashboard'\)/);
  assert.match(html.text, /Manage units/);
  const inventory = await invoke(a, { facility_id: 'central' }, 'list_facility_units');
  assert.ok(inventory && typeof inventory === 'object' && 'units' in inventory && Array.isArray(inventory.units));
  assert.equal(inventory.units.length, 10);
  assert.deepEqual(await invoke(manager, {}, 'open_storage_ops'), {
    facilities: [{ facility_id: 'north', name: 'North Storage' }],
  });
  const filtered = await invoke(a, { facility_id: 'central', status: 'vacant' }, 'list_facility_units');
  assert.ok(filtered && typeof filtered === 'object' && 'units' in filtered && Array.isArray(filtered.units));
  assert.deepEqual(filtered.units.map(unit => unit.unit_number), ['001', '002', '003', '004', '005']);

  const refusal = "I can't provide that information.";
  assert.ok(a.getInstructions()?.includes(refusal));
  assert.ok(a.getInstructions()?.includes("Use plain conversational English."));
  for (const { name, description } of (await a.listTools()).tools) {
    if (name === 'open_storage_ops') continue;
    assert.ok(description?.includes(refusal));
    const lookup = (facility_id: string) => a.callTool({ name, arguments: { facility_id } });
    const restricted = await lookup('west');
    const unknown = await lookup('unknown');
    assert.deepEqual(restricted, unknown);
    assert.deepEqual(restricted.content, [{ type: 'text', text: refusal }]);
    const allowed = await lookup('central');
    assert.notDeepEqual(allowed.content, restricted.content);
  }

  await admin.query(`
    INSERT INTO occupancy.organizations (id, name) VALUES ('nest-corp', 'Nest Corp');
    INSERT INTO occupancy.facilities (id, organization_id, name) VALUES
      ('hyderabad', 'nest-corp', 'Hyderabad'), ('warangal', 'nest-corp', 'Warangal'),
      ('khammam', 'nest-corp', 'Khammam');
    INSERT INTO occupancy.memberships (operator_id, organization_id, role, access_scope) VALUES
      ('operator-a', 'nest-corp', 'owner', 'organization'),
      ('${invitedOperator}', 'nest-corp', 'read_only', 'facility');
    INSERT INTO occupancy.facility_assignments (operator_id, organization_id, facility_id) VALUES ('${invitedOperator}', 'nest-corp', 'hyderabad');
    DELETE FROM occupancy.memberships WHERE operator_id = '${invitedOperator}' AND organization_id = 'org-b';
  `);
  assert.deepEqual(await invoke(b, {}, 'open_storage_ops'), {
    facilities: [{ facility_id: 'hyderabad', name: 'Hyderabad' }],
  });
  const ownerHome = await invoke(a, {}, 'open_storage_ops');
  assert.ok(ownerHome && typeof ownerHome === 'object' && 'portfolios' in ownerHome);
  assert.deepEqual(ownerHome.portfolios, [{
    name: 'Nest Corp',
    facilities: ['Hyderabad', 'Khammam', 'Warangal'].map(name => ({
      name, facility_id: name.toLowerCase(), total: 0, occupied: 0, vacant_units: 0,
    })),
  }]);
  for (const facility_id of ['warangal', 'khammam']) {
    const result = await b.callTool({ name: 'get_facility_status', arguments: { facility_id } });
    assert.deepEqual(result.content, [{ type: 'text', text: refusal }]);
  }

  const unauthenticatedHeaders: HeadersInit[] = [{}, { Authorization: 'Bearer invalid' }];
  for (const headers of unauthenticatedHeaders) {
    const response = await fetch(url, { method: 'POST', headers });
    assert.equal(response.status, 401);
  }
});
