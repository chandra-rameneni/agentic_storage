import assert from 'node:assert/strict';
import { once } from 'node:events';
import { Pool } from 'pg';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createDemoApp } from '../src/web.ts';
import { createServer } from '../src/server.ts';

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const setup = new Pool({ connectionString: process.env.SETUP_DATABASE_URL });
const web = createDemoApp(pool, setup);
const mcp = createServer(pool, async token => token === 'local-synthetic-demo' ? 'operator-a' : undefined);
const client = new Client({ name: 'storage-ops-pilot-check', version: '1.0.0' });
const stop = async () => {
  await client.close();
  web.close();
  mcp.close();
  await Promise.all([pool.end(), setup.end()]);
};
try {
  await Promise.all([web, mcp].map(async server => {
    const ready = once(server, 'listening');
    server.listen(0, '127.0.0.1');
    await ready;
  }));
  const url = (server: typeof web) => {
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    return 'http://127.0.0.1:' + address.port;
  };
  const base = url(web);
  const signIn = await fetch(base + '/demo/a', { method: 'POST', redirect: 'manual' });
  assert.equal(signIn.status, 303);
  const cookie = signIn.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie);
  const page = await fetch(base + '/connect-chatgpt', { headers: { Cookie: cookie } });
  assert.match(await page.text(), /How many vacant units are at Central Storage/);

  const endpoint = new URL(url(mcp) + '/mcp');
  assert.equal((await fetch(endpoint, { method: 'POST' })).status, 401);
  await client.connect(new StreamableHTTPClientTransport(endpoint, {
    requestInit: { headers: { Authorization: 'Bearer local-synthetic-demo' } },
  }));
  const result = await client.callTool({ name: 'get_occupancy_summary', arguments: { facility_id: 'central' } });
  assert.deepEqual(result.structuredContent, {
    facilities: [{ facility_id: 'central', name: 'Central Storage', vacant_units: 5 }],
  });
  console.log('Browser and MCP agreed on the Central Storage pilot fixture.');
  if (process.argv[2] === 'pilot') {
    console.log('Synthetic browser: ' + base);
    console.log('Synthetic MCP: ' + endpoint.href);
    await Promise.race([once(process, 'SIGINT'), once(process, 'SIGTERM')]);
  }
} finally {
  await stop();
}
