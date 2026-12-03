import assert from 'node:assert/strict';
import type { ConnectionOptions } from 'node:tls';
import { test } from 'node:test';
import { Client } from 'pg';
import { hostedPoolConfig } from '../src/hosted-db.ts';

test('hosted Supabase connections verify TLS using the Supabase CA', () => {
  const url = 'postgresql://setup:example@aws-1-ap-southeast-2.pooler.supabase.com:5432/postgres?sslmode=verify-full';
  const client = new Client(hostedPoolConfig(url, 'SETUP_DATABASE_URL'));
  assert.equal(client.host, 'aws-1-ap-southeast-2.pooler.supabase.com');
  const tls = client.ssl as boolean | ConnectionOptions;
  assert.ok(tls && typeof tls === 'object');
  assert.equal(tls.rejectUnauthorized, true);
  assert.match(String(tls.ca), /BEGIN CERTIFICATE/);
});

test('reports a malformed database setting without exposing its value', () => {
  assert.throws(() => hostedPoolConfig('bad example value', 'SETUP_DATABASE_URL'), {
    message: 'SETUP_DATABASE_URL must be a PostgreSQL connection URL.',
  });
});
