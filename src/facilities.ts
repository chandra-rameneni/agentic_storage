import type { Pool, PoolClient } from 'pg';
import { readAsOperator } from './occupancy.ts';

export const unitStatuses = [
  ['vacant', 'Vacant'], ['occupied', 'Occupied'],
  ['reserved', 'Reserved'], ['out_of_service', 'Out of service'],
] as const;
export type UnitStatus = typeof unitStatuses[number][0];
export const pageSize = 50;

type LeaseRow = { id: string; unit_number: string; tenant_name: string; status: 'active' | 'ended' };

export function queryFacilityUnits(db: PoolClient, facilityId: string, status: UnitStatus | undefined, unitPage: number) {
  return db.query<{ unit_number: string; status: UnitStatus; type_name: string | null }>(`
      SELECT unit.unit_number, unit.status, unit_type.name AS type_name
      FROM occupancy.units AS unit
      LEFT JOIN occupancy.unit_types AS unit_type ON unit_type.facility_id = unit.facility_id
        AND unit_type.id = unit.unit_type_id
      WHERE unit.facility_id = $1 AND ($2::text IS NULL OR unit.status = $2)
      ORDER BY unit.unit_number LIMIT $3 OFFSET $4
  `, [facilityId, status ?? null, pageSize + 1, (unitPage - 1) * pageSize]);
}

export function getFacility(pool: Pool, operator: string, facilityId: string, status: UnitStatus | undefined,
  unitPage: number, leasePage: number) {
  return readAsOperator(pool, operator, async (db) => {
    const { rows: [facility] } = await db.query<{ name: string }>(
      'SELECT name FROM occupancy.facilities WHERE id = $1', [facilityId],
    );
    if (!facility) return undefined;

    const { rows: counts } = await db.query<{ status: UnitStatus; total: number }>(
      'SELECT status, count(*)::int AS total FROM occupancy.units WHERE facility_id = $1 GROUP BY status', [facilityId],
    );
    const { rows: units } = await queryFacilityUnits(db, facilityId, status, unitPage);
    const { rows: leases } = await db.query<LeaseRow>(`
      SELECT lease.id, lease.unit_number, lease.status, tenant.name AS tenant_name
      FROM occupancy.leases AS lease
      JOIN occupancy.tenants AS tenant ON tenant.organization_id = lease.organization_id AND tenant.id = lease.tenant_id
      WHERE lease.facility_id = $1
      ORDER BY lease.starts_on DESC, lease.id LIMIT $2 OFFSET $3
    `, [facilityId, pageSize + 1, (leasePage - 1) * pageSize]);
    return { facility, counts, units, leases };
  });
}

export function getLease(pool: Pool, operator: string, facilityId: string, leaseId: string) {
  return readAsOperator(pool, operator, async (db) => {
    const { rows: [lease] } = await db.query<LeaseRow & {
      facility_name: string; starts_on: string; ends_on: string | null;
      balance_cents: number | null; balance_source: string | null; balance_as_of: string | null;
    }>(`
      SELECT lease.id, lease.unit_number, lease.status, tenant.name AS tenant_name, facility.name AS facility_name,
        to_char(lease.starts_on, 'YYYY-MM-DD') AS starts_on, to_char(lease.ends_on, 'YYYY-MM-DD') AS ends_on,
        lease.balance_cents, lease.balance_source, to_char(lease.balance_as_of, 'YYYY-MM-DD') AS balance_as_of
      FROM occupancy.leases AS lease
      JOIN occupancy.tenants AS tenant ON tenant.organization_id = lease.organization_id AND tenant.id = lease.tenant_id
      JOIN occupancy.facilities AS facility ON facility.id = lease.facility_id
      WHERE lease.facility_id = $1 AND lease.id = $2
    `, [facilityId, leaseId]);
    return lease;
  });
}
