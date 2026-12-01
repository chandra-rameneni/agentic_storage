import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';

export async function seed(pool: Pool) {
  const fixture = await readFile(new URL('../fixtures/occupancy.json', import.meta.url), 'utf8');
  const migrations = ['001_occupancy.sql', '002_facility_access.sql', '003_tenants_and_leases.sql', '004_organization_setup.sql', '005_owner_export.sql', '006_platform_admin.sql', '007_web_auth_state.sql'];
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query('SELECT pg_advisory_xact_lock(294157601)');
    await db.query('CREATE SCHEMA IF NOT EXISTS occupancy');
    await db.query('CREATE TABLE IF NOT EXISTS occupancy.migrations (version integer PRIMARY KEY)');
    for (const [index, file] of migrations.entries()) {
      const version = index + 1;
      const applied = await db.query('SELECT version FROM occupancy.migrations WHERE version = $1', [version]);
      if (!applied.rowCount) {
        const sql = await readFile(new URL('../migrations/' + file, import.meta.url), 'utf8');
        await db.query(sql);
        await db.query('INSERT INTO occupancy.migrations VALUES ($1)', [version]);
      }
    }
    await db.query(`
      INSERT INTO occupancy.organizations (id, name)
      SELECT id, name FROM jsonb_to_recordset($1::jsonb -> 'organizations') AS x(id text, name text)
      ON CONFLICT (id) DO UPDATE SET name = excluded.name
    `, [fixture]);
    await db.query(`
      INSERT INTO occupancy.memberships (operator_id, organization_id, role, access_scope)
      SELECT operator_id, organization_id, role,
        CASE WHEN role = 'facility_manager' THEN 'facility' ELSE 'organization' END
      FROM jsonb_to_recordset($1::jsonb -> 'memberships') AS x(operator_id text, organization_id text, role text)
      ON CONFLICT (operator_id, organization_id) DO UPDATE SET role = excluded.role, access_scope = excluded.access_scope
    `, [fixture]);
    await db.query(`
      INSERT INTO occupancy.facilities (id, organization_id, name)
      SELECT id, organization_id, name
      FROM jsonb_to_recordset($1::jsonb -> 'facilities') AS x(id text, organization_id text, name text)
      ON CONFLICT (id) DO UPDATE SET organization_id = excluded.organization_id, name = excluded.name
    `, [fixture]);
    await db.query(`
      INSERT INTO occupancy.facility_assignments (operator_id, organization_id, facility_id)
      SELECT operator_id, organization_id, facility_id
      FROM jsonb_to_recordset($1::jsonb -> 'facility_assignments')
        AS x(operator_id text, organization_id text, facility_id text)
      ON CONFLICT DO NOTHING
    `, [fixture]);
    await db.query(`
      INSERT INTO occupancy.units (facility_id, unit_number, status)
      SELECT facility_id, unit_number, status
      FROM jsonb_to_recordset($1::jsonb -> 'units') AS x(facility_id text, unit_number text, status text)
      ON CONFLICT (facility_id, unit_number) DO UPDATE SET status = excluded.status
    `, [fixture]);
    await db.query(`
      INSERT INTO occupancy.tenants (organization_id, id, name)
      SELECT organization_id, id, name
      FROM jsonb_to_recordset($1::jsonb -> 'tenants') AS x(organization_id text, id text, name text)
      ON CONFLICT (organization_id, id) DO UPDATE SET name = excluded.name
    `, [fixture]);
    await db.query(`
      INSERT INTO occupancy.leases (facility_id, id, organization_id, tenant_id, unit_number,
        starts_on, ends_on, status, balance_cents, balance_source, balance_as_of)
      SELECT facility_id, id, organization_id, tenant_id, unit_number,
        starts_on, ends_on, status, balance_cents, balance_source, balance_as_of
      FROM jsonb_to_recordset($1::jsonb -> 'leases')
        AS x(facility_id text, id text, organization_id text, tenant_id text, unit_number text,
          starts_on date, ends_on date, status text, balance_cents integer, balance_source text, balance_as_of date)
      ON CONFLICT (facility_id, id) DO UPDATE SET tenant_id = excluded.tenant_id,
        unit_number = excluded.unit_number, starts_on = excluded.starts_on, ends_on = excluded.ends_on,
        status = excluded.status, balance_cents = excluded.balance_cents,
        balance_source = excluded.balance_source, balance_as_of = excluded.balance_as_of
    `, [fixture]);
    await db.query("INSERT INTO occupancy.setup_eligible_operators VALUES ('operator-a') ON CONFLICT DO NOTHING");
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!process.env.TEST_DATABASE_ADMIN_URL) throw new Error('Set TEST_DATABASE_ADMIN_URL to a synthetic database.');
  const pool = new Pool({ connectionString: process.env.TEST_DATABASE_ADMIN_URL });
  try {
    await seed(pool);
  } finally {
    await pool.end();
  }
}
