import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { z } from 'zod';

const name = z.string().trim().min(1).max(100);
const email = z.string().trim().toLowerCase().max(254).email();
const setupSchema = z.object({
  name,
  facilities: z.array(z.object({
    name,
    unitTypes: z.array(z.object({ name, units: z.array(z.string().trim().min(1).max(40)).min(1).max(300) })).min(1).max(3),
  })).min(1).max(3),
  staff: z.array(z.object({
    email, role: z.enum(['facility_manager', 'read_only']), facilityIndex: z.number().int().nonnegative().nullable(),
  })).max(10),
});

export type SetupDraft = z.infer<typeof setupSchema>;
type PublishedSetup = { organizationId: string; staffInvites: { email: string; code: string }[] };

export class SetupInputError extends Error {}
export class SetupConflictError extends Error {}

function validateDraft(input: unknown): SetupDraft {
  const parsed = setupSchema.safeParse(input);
  if (!parsed.success) throw new SetupInputError('Enter a company name, valid facilities and units, and valid staff email addresses.');
  const draft = parsed.data;
  const unique = (values: string[]) => new Set(values.map(value => value.toLowerCase())).size === values.length;
  if (!unique(draft.facilities.map(facility => facility.name))) throw new SetupInputError('Facility names must be unique.');
  for (const facility of draft.facilities) {
    if (!unique(facility.unitTypes.map(type => type.name))) {
      throw new SetupInputError('Unit type names must be unique within each facility.');
    }
    const units = facility.unitTypes.flatMap(type => type.units);
    if (units.length > 300 || !unique(units)) {
      throw new SetupInputError('Use up to 300 unique unit numbers per facility.');
    }
  }
  if (!unique(draft.staff.map(staff => staff.email))) throw new SetupInputError('Each staff email can be invited once.');
  for (const staff of draft.staff) {
    if (staff.facilityIndex === null ? staff.role === 'facility_manager' : staff.facilityIndex >= draft.facilities.length) {
      throw new SetupInputError('Each manager needs a facility. Select an existing facility for facility-level access.');
    }
  }
  return draft;
}

export function setupDraftRevision(draft: SetupDraft) {
  return createHash('sha256').update(JSON.stringify(validateDraft(draft))).digest('hex');
}

export async function canStartSetup(pool: Pool, operator: string) {
  const { rows: [row] } = await pool.query<{ allowed: boolean }>(
    'SELECT occupancy.can_start_setup($1) AS allowed', [operator],
  );
  return row.allowed;
}

export async function hasSetupMembership(pool: Pool, operator: string) {
  const { rows: [row] } = await pool.query<{ allowed: boolean }>(
    'SELECT occupancy.has_setup_membership($1) AS allowed', [operator],
  );
  return row.allowed;
}

export async function getSetupDraft(pool: Pool, operator: string) {
  const { rows: [row] } = await pool.query<{ draft: SetupDraft | null }>(
    'SELECT occupancy.get_setup_draft($1) AS draft', [operator],
  );
  return row.draft ?? undefined;
}

export async function saveSetupDraft(pool: Pool, operator: string, input: SetupDraft) {
  const draft = validateDraft(input);
  try {
    await pool.query('SELECT occupancy.save_setup_draft($1, $2::jsonb, $3)',
      [operator, JSON.stringify(draft), setupDraftRevision(draft)]);
  } catch (error) {
    if ((error as { code?: string }).code === '55000') throw new SetupConflictError('This setup was already published.');
    throw error;
  }
}

export async function publishSetup(pool: Pool, operator: string, expectedRevision?: string) {
  try {
    const { rows: [row] } = await pool.query<{ result: PublishedSetup | null }>(
      'SELECT occupancy.publish_setup($1, $2) AS result', [operator, expectedRevision ?? null],
    );
    return row.result ?? undefined;
  } catch (error) {
    if ((error as { code?: string }).code === '55000') throw new SetupConflictError('The draft changed. Review it again.');
    throw error;
  }
}

export async function acceptSetupInvite(pool: Pool, operator: string, verifiedEmail: string, code: string) {
  const normalized = email.safeParse(verifiedEmail);
  if (!normalized.success || !/^[a-f0-9]{64}$/.test(code)) return false;
  const { rows: [row] } = await pool.query<{ accepted: boolean }>(
    'SELECT occupancy.accept_setup_invite($1, $2, $3) AS accepted', [operator, normalized.data, code],
  );
  return row.accepted;
}
