import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Pool } from 'pg';
import { escape } from './web-details.ts';
import { SetupInputError } from './setup.ts';
import { readForm } from './web-setup.ts';

type Organization = { id: string; name: string };
type State = {
  organizations: Organization[];
  facilities: Array<Organization & { organization_id: string }>;
  staff: Array<{ email: string; organization_id: string; role: string; operator_id: string | null; facility_id: string | null; expires_at: string }>;
  assignments: Array<{ operator_id: string; organization_id: string; facility_id: string }>;
  audit: Array<{ action: string; occurred_at: string; organization_id: string; facility_id: string | null; target: string | null }>;
};

export async function isPlatformAdmin(pool: Pool, operator: string) {
  const { rows: [row] } = await pool.query<{ allowed: boolean }>(
    'SELECT occupancy.is_platform_admin($1) AS allowed', [operator],
  );
  return row.allowed;
}

export async function handleAdmin(pool: Pool, operator: string, request: IncomingMessage, response: ServerResponse,
  page: (content: string) => string, publicOrigin?: string) {
  const origin = publicOrigin ?? `http://${request.headers.host}`;
  const html = (status: number, content: string) => response.writeHead(status).end(page(content));
  if (!await isPlatformAdmin(pool, operator)) {
    html(404, '<h1>Page unavailable</h1>');
    return;
  }
  if (request.method === 'POST') {
    if (request.headers['sec-fetch-site'] === 'cross-site'
      || request.headers.origin !== origin) {
      html(403, '<h1>Request rejected</h1>');
      return;
    }
    try {
      const form = await readForm(request);
      const { rows: [row] } = await pool.query<{ code: string | null }>(
        'SELECT occupancy.platform_change($1,$2,$3,$4,$5,$6) AS code',
        [operator, form.get('action') ?? '', form.get('organization') || null, form.get('facility') || null,
          form.get('value')?.trim() ?? '', form.get('role') ?? ''],
      );
      if (row.code) {
        const link = `/invite?code=${encodeURIComponent(row.code)}`;
        response.setHeader('Referrer-Policy', 'no-referrer');
        html(200, `<h1>Invitation ready</h1><p>Copy this link and share it with the invited person. They must sign in with the email you entered.</p>
<p><a href="${link}">${escape(origin + link)}</a></p><a href="/admin">Back to Platform admin</a>`);
      } else {
        response.writeHead(303, { Location: '/admin' }).end();
      }
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === '42501') html(404, '<h1>Page unavailable</h1>');
      else if (code === '22023' || code === '23505' || error instanceof SetupInputError) {
        html(400, '<h1>Could not save the change</h1><p>Check the details and whether an invitation already exists.</p><a href="/admin">Back to Platform admin</a>');
      } else throw error;
    }
    return;
  }
  const { rows: [row] } = await pool.query<{ state: State }>(
    'SELECT occupancy.platform_state($1) AS state', [operator],
  );
  const { organizations, facilities, staff, assignments, audit } = row.state;
  const option = (id: string, label: string) => `<option value="${escape(id)}">${escape(label)}</option>`;
  const name = (id: string) => organizations.find(org => org.id === id)?.name ?? id;
  const facilityName = (id: string | null) => facilities.find(f => f.id === id)?.name ?? 'All facilities';
  const orgSelect = `<label>Organization<select name="organization" required>${organizations.map(o => option(o.id, o.name)).join('')}</select></label>`;
  const facilitySelect = `<label>Facility<select name="facility"><option value="">All facilities (owners only)</option>${facilities.map(f => option(f.id, name(f.organization_id) + ' / ' + f.name)).join('')}</select></label>`;
  const staffSelect = `<label>Accepted facility operator<select name="value" required>${staff.filter(s => s.operator_id && s.facility_id).map(s => option(s.operator_id!, name(s.organization_id) + ' / ' + s.email)).join('')}</select></label>`;
  const form = (action: string, fields: string, button: string) =>
    `<form class="setup-fields" method="post" action="/admin"><input type="hidden" name="action" value="${action}">${fields}<div><button>${button}</button></div></form>`;
  const field = (label: string, type = 'text', length = 100) =>
    `<label>${label}<input name="value" type="${type}" required maxlength="${length}"></label>`;
  const list = (items: string[]) => items.length ? '<ul>' + items.map(item => '<li>' + escape(item) + '</li>').join('') + '</ul>' : '<p>No records yet.</p>';
  const section = (title: string, body: string) => `<section class="panel setup-section"><h2>${title}</h2>${body}</section>`;
  html(200, '<a class="back" href="/">Back to Overview</a><h1>Platform admin</h1>' +
    section('Organizations', list(organizations.map(o => o.name)) + form('organization', field('Organization name'), 'Create organization')) +
    section('Facilities', list(facilities.map(f => name(f.organization_id) + ' / ' + f.name)) +
      form('facility', orgSelect + field('Facility name'), 'Create facility')) +
    section('Owners and operators', list(staff.map(s => `${name(s.organization_id)} / ${s.email} / ${s.role === 'owner' ? 'Owner' : s.role === 'facility_manager' ? 'Facility manager' : 'Read-only'} / ${s.operator_id ? 'Accepted' : Date.parse(s.expires_at) <= Date.now() ? 'Expired' : 'Invitation pending'}`)) +
      form('invite', orgSelect + facilitySelect + field('Email', 'email', 254) +
        '<label>Role<select name="role"><option value="owner">Organization owner</option><option value="facility_manager">Facility operator</option></select></label>', 'Create invitation')) +
    section('Facility assignments', list(assignments.map(a => `${name(a.organization_id)} / ${facilityName(a.facility_id)} / ${staff.find(s => s.organization_id === a.organization_id && s.operator_id === a.operator_id)?.email ?? a.operator_id}`)) +
      form('assign', orgSelect + facilitySelect + staffSelect, 'Assign facility') +
      form('revoke', orgSelect + facilitySelect + staffSelect, 'Revoke facility')) +
    section('Recent admin changes', list(audit.map(a => `${a.occurred_at} · ${a.action} · ${name(a.organization_id)}`))));
}
