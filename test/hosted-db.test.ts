import assert from 'node:assert/strict';
import type { ConnectionOptions } from 'node:tls';
import { test } from 'node:test';
import { Client } from 'pg';
import { hostedPoolConfig } from '../src/hosted-db.ts';

test('hosted Supabase connections verify TLS using the Supabase CA', () => {
  const url = 'postgresql://setup:example@aws-1-ap-southeast-2.pooler.supabase.com:5432/postgres?sslmode=verify-full';
  const client = new Client(hostedPoolConfig(url));
  assert.equal(client.host, 'aws-1-ap-southeast-2.pooler.supabase.com');
  const tls = client.ssl as boolean | ConnectionOptions;
  assert.ok(tls && typeof tls === 'object');
  assert.equal(tls.rejectUnauthorized, true);
  assert.match(String(tls.ca), /BEGIN CERTIFICATE/);
});
