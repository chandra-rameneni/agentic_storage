import { createServer } from 'node:http';
import { Pool } from 'pg';
import { hostedPoolConfig } from './src/hosted-db.ts';
import { createConfiguredMcp, metadataPath } from './src/server.ts';
import { createConfiguredWeb } from './src/web.ts';

const { PUBLIC_ORIGIN, DATABASE_URL, SETUP_DATABASE_URL } = process.env;
if (!PUBLIC_ORIGIN || !DATABASE_URL || !SETUP_DATABASE_URL) {
  throw new Error('Configure PUBLIC_ORIGIN, DATABASE_URL, and SETUP_DATABASE_URL.');
}
const origin = new URL(PUBLIC_ORIGIN);
if (origin.protocol !== 'https:' || origin.pathname !== '/' || origin.search || origin.hash
  || origin.username || origin.password) {
  throw new Error('PUBLIC_ORIGIN must be the canonical HTTPS origin.');
}

const reader = new Pool(hostedPoolConfig(DATABASE_URL, 'DATABASE_URL'));
const setup = new Pool(hostedPoolConfig(SETUP_DATABASE_URL, 'SETUP_DATABASE_URL'));
const browser = createConfiguredWeb(reader, setup, origin.origin);
const mcp = createConfiguredMcp(reader, origin.origin);

const server = createServer((request, response) => {
  if (request.headers.host !== origin.host) {
    response.writeHead(400).end();
    return;
  }
  const path = request.url?.split('?', 1)[0];
  const backend = path === '/mcp' || path === metadataPath ? mcp : browser;
  backend.emit('request', request, response);
});
server.listen(Number(process.env.PORT ?? 3000));
