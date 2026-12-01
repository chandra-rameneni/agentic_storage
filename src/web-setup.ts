import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Pool } from 'pg';
import {
  canStartSetup, getSetupDraft, publishSetup, saveSetupDraft, setupDraftRevision,
  SetupConflictError, SetupInputError, type SetupDraft,
} from './setup.ts';
import { escape } from './web-details.ts';

const facilityLimit = 3;
const typeLimit = 3;
const staffLimit = 10;
const bodyLimit = 128 * 1024;
const emptyDraft: SetupDraft = { name: '', facilities: [], staff: [] };

type SetupRequest = {
  pool: Pool;
  request: IncomingMessage;
  response: ServerResponse;
  url: URL;
  operator: string;
  renderPage: (content: string) => string;
  inviteOrigin?: string;
  publicOrigin?: string;
};

function draftForm(draft: SetupDraft, error?: string) {
  const facilities = Array.from({ length: facilityLimit }, (_, i) => {
    const facility = draft.facilities[i];
    const types = Array.from({ length: typeLimit }, (_, j) => {
      const type = facility?.unitTypes[j];
      return `<div class="setup-fields"><label>Unit type name<input name="type_${i}_${j}" value="${escape(type?.name ?? '')}" maxlength="100" placeholder="e.g. 10 × 10"></label>
<label>Unit numbers<textarea name="units_${i}_${j}" rows="3" maxlength="24000" placeholder="001, 002, 003">${escape(type?.units.join('\n') ?? '')}</textarea></label></div>`;
    }).join('');
    return `<details class="setup-disclosure"${i === 0 || facility ? ' open' : ''}><summary>Facility ${i + 1}</summary>
<div class="setup-fields"><label>Facility name<input name="facility_${i}" value="${escape(facility?.name ?? '')}" maxlength="100"></label>${types}</div></details>`;
  }).join('');
  const staff = Array.from({ length: staffLimit }, (_, i) => {
    const invite = draft.staff[i];
    const facilityOptions = Array.from({ length: facilityLimit }, (_, j) =>
      `<option value="${j}"${invite?.facilityIndex === j ? ' selected' : ''}>Facility ${j + 1}</option>`,
    ).join('');
    return `<details class="setup-disclosure"${invite ? ' open' : ''}><summary>Staff invitation ${i + 1}</summary>
<div class="setup-fields"><label>Email<input type="email" name="staff_email_${i}" maxlength="254" value="${escape(invite?.email ?? '')}"></label>
<label>Role<select name="staff_role_${i}"><option value="read_only">Read-only</option><option value="facility_manager"${invite?.role === 'facility_manager' ? ' selected' : ''}>Facility manager</option></select></label>
<label>Facility access<select name="staff_facility_${i}"><option value="">All facilities</option>${facilityOptions}</select></label></div></details>`;
  }).join('');
  return `<a class="back" href="/">All facilities</a><h1>Set up your company</h1>
${error ? `<p class="panel setup-section" role="alert">${escape(error)}</p>` : ''}
<form method="post" action="/setup/draft">
<section class="panel setup-section"><h2>Company</h2><label>Company name<input name="organization" value="${escape(draft.name)}" maxlength="100" required></label></section>
<section class="panel setup-section"><h2>Facilities and units</h2><p>Add at least one facility and one unit type. Enter unit numbers separated by commas or new lines.</p>${facilities}</section>
<section class="panel setup-section"><h2>Staff access</h2><p>Optional. Facility managers need one facility. Read-only staff can see one facility or all facilities.</p>${staff}</section>
<div class="setup-actions"><button>Save draft and review</button></div></form>`;
}

function review(draft: SetupDraft) {
  const facilities = draft.facilities.map(facility => `<div class="setup-disclosure"><h3>${escape(facility.name)}</h3>
<ul>${facility.unitTypes.map(type => `<li><strong>${escape(type.name)}</strong><p>${type.units.length} units: ${escape(type.units.join(', '))}</p></li>`).join('')}</ul></div>`).join('');
  const staff = draft.staff.map(invite => `<li>${escape(invite.email)} · ${invite.role === 'facility_manager' ? 'Facility manager' : 'Read-only'} ·
${invite.facilityIndex === null ? 'All facilities' : escape(draft.facilities[invite.facilityIndex].name)}</li>`).join('');
  return `<a class="back" href="/setup">Edit setup</a><h1>Review company setup</h1><p>Check the facilities, units, and staff access before publishing.</p>
<section class="panel setup-section"><h2>${escape(draft.name)}</h2>${facilities}</section>
<section class="panel setup-section"><h2>Staff invitations</h2>${staff ? `<ul>${staff}</ul>` : '<p>No staff invitations.</p>'}</section>
<form method="post" action="/setup/publish" class="setup-actions"><input type="hidden" name="revision" value="${escape(setupDraftRevision(draft))}"><button>Publish setup</button></form>`;
}

export async function readForm(request: IncomingMessage): Promise<URLSearchParams> {
  if (request.headers['content-type']?.split(';')[0] !== 'application/x-www-form-urlencoded') {
    throw new SetupInputError('Submit the setup form from this page.');
  }
  if (Number(request.headers['content-length']) > bodyLimit) throw new SetupInputError('The setup form is too large.');
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > bodyLimit) throw new SetupInputError('The setup form is too large.');
    chunks.push(chunk);
  }
  return new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
}

function parseDraft(form: URLSearchParams): SetupDraft {
  const fields = (name: string) => form.get(name)?.trim() ?? '';
  const facilities: SetupDraft['facilities'] = [];
  const facilityIndexes = new Map<number, number>();
  const staff: SetupDraft['staff'] = [];
  for (let i = 0; i < facilityLimit; i++) {
    const name = fields(`facility_${i}`);
    const unitTypes: SetupDraft['facilities'][number]['unitTypes'] = [];
    for (let j = 0; j < typeLimit; j++) {
      const type = fields(`type_${i}_${j}`);
      const units = fields(`units_${i}_${j}`).split(/[,\r\n]/).map(value => value.trim()).filter(Boolean);
      if (type || units.length) unitTypes.push({ name: type, units });
    }
    if (name || unitTypes.length) {
      facilityIndexes.set(i, facilities.length);
      facilities.push({ name, unitTypes });
    }
  }
  for (let i = 0; i < staffLimit; i++) {
    const email = fields(`staff_email_${i}`).toLowerCase();
    if (!email) continue;
    const role = fields(`staff_role_${i}`);
    const facility = fields(`staff_facility_${i}`);
    if (role !== 'facility_manager' && role !== 'read_only') throw new SetupInputError('Choose a role for each staff invitation.');
    const index = facility === '' ? null : facilityIndexes.get(Number(facility));
    if (facility !== '' && (!/^[0-2]$/.test(facility) || index === undefined)) {
      throw new SetupInputError('Choose a facility you entered for each facility-specific invitation.');
    }
    if (role === 'facility_manager' && index === null) throw new SetupInputError('Choose a facility for each facility manager.');
    staff.push({ email, role, facilityIndex: index ?? null });
  }
  return { name: fields('organization'), facilities, staff };
}

export async function handleSetup({ pool, request, response, url, operator, renderPage, inviteOrigin, publicOrigin }: SetupRequest): Promise<boolean> {
  const path = url.pathname;
  const method = request.method;
  const edit = method === 'GET' && path === '/setup';
  const preview = method === 'GET' && path === '/setup/review';
  const save = method === 'POST' && path === '/setup/draft';
  const publish = method === 'POST' && path === '/setup/publish';
  if (!edit && !preview && !save && !publish) return false;

  const html = (status: number, content: string) => response.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Referrer-Policy': 'same-origin',
  }).end(renderPage(content));
  const redirect = (location: string) => response.writeHead(303, { Location: location }).end();
  const forbidden = () => html(403, '<h1>Company setup unavailable</h1><p>Company setup is available to authorized owners.</p><a href="/">Return to facilities</a>');
  const origin = request.headers.origin;
  if ((save || publish) && (request.headers['sec-fetch-site'] === 'cross-site'
    || (origin && origin !== (publicOrigin ?? `http://${request.headers.host}`)))) {
    html(403, '<h1>Setup request rejected</h1><p>Open company setup and try again.</p>');
    return true;
  }

  let draft: SetupDraft | undefined;
  try {
    if (!publish && !await canStartSetup(pool, operator)) {
      forbidden();
      return true;
    }
    if (save) {
      draft = parseDraft(await readForm(request));
      await saveSetupDraft(pool, operator, draft);
      redirect('/setup/review');
    } else if (publish) {
      const revision = (await readForm(request)).get('revision');
      if (!revision || !/^[a-f0-9]{64}$/.test(revision)) {
        throw new SetupConflictError('Review the draft again before publishing it.');
      }
      const result = await publishSetup(pool, operator, revision);
      if (!result) {
        html(409, '<h1>Setup already processed</h1><p>Check your facility list or review your current draft.</p><a href="/">Return to facilities</a>');
      } else {
        const invites = result.staffInvites.map(invite => {
          const href = '/invite?code=' + encodeURIComponent(invite.code);
          const origin = inviteOrigin ?? 'http://' + request.headers.host;
          return `<li><label>${escape(invite.email)}<input readonly value="${escape(origin + href)}"></label></li>`;
        }).join('');
        html(200, `<h1>Company setup published</h1>${invites ? `<section class="panel setup-section"><h2>Invitation links</h2>
<p>Copy each link now and share it privately with the intended staff member. The links are shown once.</p><ul>${invites}</ul></section>` : ''}
<p><a href="/">View facilities</a></p>`);
      }
    } else {
      draft = await getSetupDraft(pool, operator);
      if (preview && !draft) redirect('/setup');
      else html(200, preview && draft ? review(draft) : draftForm(draft ?? emptyDraft));
    }
  } catch (error) {
    if (error instanceof SetupInputError) html(400, draftForm(draft ?? emptyDraft, error.message));
    else if (error instanceof SetupConflictError) html(409, `<h1>Review setup again</h1><p>${escape(error.message)}</p><a href="/setup/review">Review setup</a>`);
    else if ((error as { code?: string })?.code === '42501') forbidden();
    else html(503, '<h1>Company setup is temporarily unavailable</h1><p>Try again shortly.</p><a href="/setup">Return to setup</a>');
  }
  return true;
}
