import type { Pool } from 'pg';
import { readAsOperator } from './occupancy.ts';

export function listOwnedOrganizations(pool: Pool, operator: string) {
  return readAsOperator(pool, operator, async db => {
    const result = await db.query<{ id: string; name: string }>(
      'SELECT id, name FROM occupancy.organizations ORDER BY name, id',
    );
    return result.rows;
  });
}

export function exportOrganization(pool: Pool, operator: string, id: string) {
  return readAsOperator(pool, operator, async db => {
    const { rows: [organization] } = await db.query<{ id: string; name: string }>(
      'SELECT id, name FROM occupancy.organizations WHERE id = $1', [id],
    );
    if (!organization) return undefined;

    const { rows: facilities } = await db.query(
      'SELECT id, organization_id, name FROM occupancy.facilities WHERE organization_id = $1 ORDER BY id', [id],
    );
    const { rows: unitTypes } = await db.query(`
      SELECT t.facility_id, t.id, t.name FROM occupancy.unit_types t
      JOIN occupancy.facilities f ON f.id = t.facility_id
      WHERE f.organization_id = $1 ORDER BY t.facility_id, t.id
    `, [id]);
    const { rows: units } = await db.query(`
      SELECT u.facility_id, u.unit_number, u.unit_type_id, u.status FROM occupancy.units u
      JOIN occupancy.facilities f ON f.id = u.facility_id
      WHERE f.organization_id = $1 ORDER BY u.facility_id, u.unit_number
    `, [id]);
    const { rows: tenants } = await db.query(
      'SELECT id, organization_id, name FROM occupancy.tenants WHERE organization_id = $1 ORDER BY id', [id],
    );
    const { rows: leases } = await db.query(`
      SELECT id, organization_id, facility_id, tenant_id, unit_number, status,
        starts_on::text, ends_on::text, balance_cents, balance_source, balance_as_of::text
      FROM occupancy.leases WHERE organization_id = $1 ORDER BY facility_id, id
    `, [id]);
    return { version: 1, organization, facilities, unit_types: unitTypes, units, tenants, leases };
  });
}
