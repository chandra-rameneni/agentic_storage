import type { Pool } from 'pg';
import { readAsOperator } from './occupancy.ts';
import { pageSize, queryFacilityUnits, unitStatuses, type UnitStatus } from './facilities.ts';

export function getFacilityStatus(pool: Pool, operator: string, facilityId: string) {
  return readAsOperator(pool, operator, async (db) => {
    const { rows: [facility] } = await db.query<{ facility_id: string; name: string }>(
      'SELECT id AS facility_id, name FROM occupancy.facilities WHERE id = $1', [facilityId],
    );
    if (!facility) return { facility: null };
    const { rows } = await db.query<{ status: UnitStatus; count: number }>(
      'SELECT status, count(*)::int AS count FROM occupancy.units WHERE facility_id = $1 GROUP BY status',
      [facilityId],
    );
    const totals = Object.fromEntries(unitStatuses.map(([status]) => [
      status, rows.find(row => row.status === status)?.count ?? 0,
    ]));
    return { facility: { ...facility, total_units: rows.reduce((sum, row) => sum + row.count, 0), ...totals } };
  });
}

export function listVacantUnits(pool: Pool, operator: string, facilityId: string, page: number) {
  return readAsOperator(pool, operator, async (db) => {
    const { rows: [facility] } = await db.query<{ facility_id: string; name: string }>(
      'SELECT id AS facility_id, name FROM occupancy.facilities WHERE id = $1', [facilityId],
    );
    if (!facility) return { facility: null, units: [], page, next_page: null };
    const limit = 50;
    const { rows } = await db.query<{ unit_number: string; unit_type: string | null }>(`
      SELECT unit.unit_number, unit_type.name AS unit_type
      FROM occupancy.units AS unit
      LEFT JOIN occupancy.unit_types AS unit_type ON unit_type.facility_id = unit.facility_id
        AND unit_type.id = unit.unit_type_id
      WHERE unit.facility_id = $1 AND unit.status = 'vacant'
      ORDER BY unit.unit_number LIMIT $2 OFFSET $3
    `, [facilityId, limit + 1, (page - 1) * limit]);
    return { facility, units: rows.slice(0, limit), page, next_page: rows.length > limit ? page + 1 : null };
  });
}

export function getTenantLeaseSummary(pool: Pool, operator: string, facilityId: string, endingBy?: string) {
  return readAsOperator(pool, operator, async (db) => {
    const { rows: [facility] } = await db.query(`
      SELECT facility.id AS facility_id, facility.name,
        count(DISTINCT lease.tenant_id) FILTER (WHERE lease.status = 'active')::int AS active_tenants,
        count(lease.id) FILTER (WHERE lease.status = 'active')::int AS active_leases,
        count(lease.id) FILTER (WHERE lease.status = 'ended')::int AS ended_leases,
        CASE WHEN $2::date IS NOT NULL THEN count(lease.id) FILTER (
          WHERE lease.status = 'active' AND lease.ends_on <= $2::date
        )::int END AS active_leases_ending_by,
        to_char($2::date, 'YYYY-MM-DD') AS ending_by
      FROM occupancy.facilities AS facility
      LEFT JOIN occupancy.leases AS lease ON lease.facility_id = facility.id
      WHERE facility.id = $1
      GROUP BY facility.id, facility.name
    `, [facilityId, endingBy ?? null]);
    return { facility: facility ?? null };
  });
}


export function listFacilityUnits(pool: Pool, operator: string, facilityId: string, page: number, status?: UnitStatus) {
  return readAsOperator(pool, operator, async db => {
    const { rows: [facility] } = await db.query<{ facility_id: string; name: string }>(
      'SELECT id AS facility_id, name FROM occupancy.facilities WHERE id = $1', [facilityId],
    );
    if (!facility) return { facility: null };
    const { rows } = await queryFacilityUnits(db, facilityId, status, page);
    return { facility, units: rows.slice(0, pageSize), page, next_page: rows.length > pageSize ? page + 1 : null };
  });
}
