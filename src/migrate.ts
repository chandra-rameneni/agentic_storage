import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Pool, type PoolClient } from 'pg';

const migrations = ['001_occupancy.sql', '002_facility_access.sql', '003_tenants_and_leases.sql', '004_organization_setup.sql', '005_owner_export.sql', '006_platform_admin.sql', '007_web_auth_state.sql'];

export async function applyMigrations(db: PoolClient) {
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
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!process.env.PGHOST || !process.env.PGUSER || !process.env.PGDATABASE) {
    throw new Error('Set PGHOST, PGUSER, and PGDATABASE for the migration connection.');
  }
  const pool = new Pool();
  const db = await pool.connect().catch(async error => {
    await pool.end();
    throw error;
  });
  try {
    await db.query('BEGIN');
    await db.query('SELECT pg_advisory_xact_lock(294157601)');
    await db.query(`DO $$
      BEGIN
        IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'occupancy_reader') THEN
          CREATE ROLE occupancy_reader NOLOGIN NOSUPERUSER NOBYPASSRLS;
        END IF;
      END
    $$`);
    await applyMigrations(db);
    await db.query('COMMIT');
    console.log('Storage Ops schema is up to date. No demo records were loaded.');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
    await pool.end();
  }
}
