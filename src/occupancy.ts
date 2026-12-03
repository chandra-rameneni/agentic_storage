import type { Pool, PoolClient } from 'pg';

type FacilityVacancy = { facility_id: string; name: string; vacant_units: number };

export async function readAsOperator<T>(pool: Pool, operator: string, read: (db: PoolClient) => Promise<T>) {
  const db = await pool.connect();
  let reusable = false;
  try {
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await db.query('SET LOCAL row_security = on');
    const { rows: [role] } = await db.query(
      'SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user',
    );
    if (role?.rolname !== 'occupancy_reader' || role.rolsuper || role.rolbypassrls) {
      throw new Error('Occupancy queries require the restricted database role.');
    }
    // A transaction-local identity prevents access scope carrying over to the next pooled request.
    await db.query("SELECT set_config('occupancy.operator_id', $1, true)", [operator]);
    const result = await read(db);
    await db.query('COMMIT');
    reusable = true;
    return result;
  } finally {
    db.release(!reusable);
  }
}

export function getOccupancy(pool: Pool, operator: string, facility_id?: string) {
  return readAsOperator(pool, operator, async (db) => {
    const { rows } = await db.query<FacilityVacancy>(`
      SELECT f.id AS facility_id, f.name, count(u.unit_number)::int AS vacant_units
      FROM occupancy.facilities AS f
      LEFT JOIN occupancy.units AS u ON u.facility_id = f.id AND u.status = 'vacant'
      WHERE $1::text IS NULL OR f.id = $1
      GROUP BY f.id, f.name
      ORDER BY vacant_units DESC, f.id
      LIMIT 50
    `, [facility_id ?? null]);
    return rows;
  });
}

export function getFacilityOverview(pool: Pool, operator: string, facilityId?: string) {
  return readAsOperator(pool, operator, async db => {
    const { rows } = await db.query<FacilityVacancy & {
      organization_id: string; owner_organization_name: string | null;
      total: number; occupied: number; reserved: number; out_of_service: number;
    }>(`
      SELECT f.id AS facility_id, f.name, f.organization_id, o.name AS owner_organization_name,
        count(u.unit_number)::int AS total,
        count(*) FILTER (WHERE u.status = 'vacant')::int AS vacant_units,
        count(*) FILTER (WHERE u.status = 'occupied')::int AS occupied,
        count(*) FILTER (WHERE u.status = 'reserved')::int AS reserved,
        count(*) FILTER (WHERE u.status = 'out_of_service')::int AS out_of_service
      FROM occupancy.facilities AS f
      LEFT JOIN occupancy.organizations AS o ON o.id = f.organization_id
      LEFT JOIN occupancy.units AS u ON u.facility_id = f.id
      WHERE $1::text IS NULL OR f.id = $1
      GROUP BY f.id, o.name
      ORDER BY vacant_units DESC, f.id
    `, [facilityId ?? null]);
    return rows;
  });
}
