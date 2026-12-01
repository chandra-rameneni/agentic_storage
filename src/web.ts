import { staffOperatorId } from './oauth.ts';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';
import { createRemoteJWKSet } from 'jose';
import { createWebAuth } from './web-auth.ts';
import { getFacilityOverview } from './occupancy.ts';
import { getFacility, getLease, unitStatuses } from './facilities.ts';
import { escape, facilityLink, facilityPage, leasePage } from './web-details.ts';
import { acceptSetupInvite, canStartSetup, hasSetupMembership } from './setup.ts';
import { exportOrganization, listOwnedOrganizations } from './organization-export.ts';
import { handleAdmin, isPlatformAdmin } from './web-admin.ts';
import { handleSetup } from './web-setup.ts';

const css = readFileSync(new URL('./web.css', import.meta.url), 'utf8');
const operators = { a: 'operator-a', b: 'operator-b' } as const;
type DemoOperator = keyof typeof operators;
function page(content: string) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Storage Ops | Facility occupancy</title><link rel="stylesheet" href="/styles.css"></head>
<body><header><div class="frame header"><a class="brand" href="/"><span class="mark" aria-hidden="true">▥</span> Storage Ops</a>
<span class="muted">Demo · Synthetic data</span></div></header>
<main class="frame">${content}</main></body></html>`;
}

export function createDemoApp(pool: Pool, setupPool?: Pool, inviteOrigin?: string) {
  return createWebApp(pool, undefined, setupPool, inviteOrigin);
}

export function createWebApp(pool: Pool, auth?: ReturnType<typeof createWebAuth>, setupPool?: Pool, inviteOrigin?: string, publicOrigin?: string) {
  const secret = randomBytes(32);
  const sign = (session: string) => createHmac('sha256', secret).update(session).digest('hex');

  return createServer(async (request, response) => {
    const port = request.socket.localPort;
    const allowedHost = publicOrigin ? request.headers.host === new URL(publicOrigin).host
      : request.headers.host === `127.0.0.1:${port}` || request.headers.host === `localhost:${port}`;
    if (!allowedHost) {
      response.writeHead(400).end();
      return;
    }
    const url = new URL(request.url ?? '/', 'http://localhost');
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'same-origin');
    response.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");

    try {
      if (auth && await auth.handle(request, response, url)) return;
    } catch {
      response.writeHead(503).end('Sign-in is temporarily unavailable.');
      return;
    }

    const demo = /^\/demo\/(a|b)$/.exec(url.pathname)?.[1] as DemoOperator | undefined;
    if (!auth && request.method === 'POST' && demo) {
      const origin = request.headers.origin;
      if (request.headers['sec-fetch-site'] === 'cross-site'
        || (origin && origin !== `http://${request.headers.host}`)) {
        response.writeHead(403).end();
        return;
      }
      const session = `${demo}.${Date.now() + 3600000}`;
      response.writeHead(303, {
        Location: '/', 'Set-Cookie': `storage_demo=${session}.${sign(session)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=3600`,
      }).end();
      return;
    }

    if (request.method === 'GET' && url.pathname === '/styles.css') {
      response.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8' }).end(css);
      return;
    }

    const detail = /^\/facilities\/([^/]{1,300})(?:\/leases\/([^/]{1,300}))?$/.exec(url.pathname);
    const exportRoute = /^\/organizations\/([^/]{1,300})\/export$/.exec(url.pathname);
    const adminRoute = auth && setupPool && url.pathname === '/admin';
    const chatGuide = url.pathname === '/connect-chatgpt';
    const setupRoute = setupPool && (url.pathname === '/setup' || url.pathname.startsWith('/setup/'));
    if (!(adminRoute && (request.method === 'GET' || request.method === 'POST')) && !setupRoute && (request.method !== 'GET' || (url.pathname !== '/' && !detail && !chatGuide && !exportRoute))) {
      response.writeHead(404).end();
      return;
    }

    const cookie = /(?:^|;\s*)storage_demo=((a|b)\.(\d{13}))\.([a-f0-9]{64})(?:;|$)/.exec(request.headers.cookie ?? '');
    const actor = cookie && Number(cookie[3]) > Date.now()
      && timingSafeEqual(Buffer.from(cookie[4], 'hex'), Buffer.from(sign(cookie[1]), 'hex'))
      ? cookie[2] as DemoOperator : undefined;
    const identity = await (auth ? auth.identity(request) : Promise.resolve(actor && {
      operator: operators[actor], label: `Operator ${actor.toUpperCase()} · Organization ${actor.toUpperCase()}`,
    })).catch(() => null);
    if (identity === null) {
      response.writeHead(503).end('Sign-in is temporarily unavailable.');
      return;
    }
    const switcher = auth ? '<form method="post" action="/logout"><button>Sign out</button></form>' : `<div class="actions"><form method="post" action="/demo/a"><button ${actor === 'a' ? 'disabled' : ''}>Try as Operator A</button></form>
<form method="post" action="/demo/b"><button ${actor === 'b' ? 'disabled' : ''}>Try as Operator B</button></form></div>`;

    response.setHeader('Content-Type', 'text/html; charset=utf-8');
    if (setupRoute && !identity && request.method !== 'GET') {
      response.writeHead(401).end(page('<p>Sign in to continue.</p><a href="/">Return to Storage Ops</a>'));
      return;
    }
    if (adminRoute && !identity && request.method === 'POST') {
      response.writeHead(404).end(page('<h1>Page unavailable</h1>'));
      return;
    }
    if (!identity && auth) {
      const notice = url.searchParams.get('signin') === 'failed'
        ? '<p role="alert">Sign-in could not be completed. Try again with an authorized account.</p>'
        : auth.hasSessionCookie(request) ? '<p role="status">Your session expired. Sign in again.</p>' : '';
      response.end(page(`<section class="welcome"><p class="eyebrow">Facility occupancy</p>
<h1>Sign in to Storage Ops</h1><p>Use your storage account to view the facilities you manage.</p>
${notice}<a class="sign-in" href="/login">Sign in</a></section>`));
      return;
    }
    if (!identity) {
      response.end(page(`<section class="welcome"><p class="eyebrow">Facility occupancy</p><h1>Choose a demo operator</h1>
<p>See how the dashboard changes with each operator’s facility access.</p>${switcher}</section>`));
      return;
    }

    try {
      if (adminRoute) {
        await handleAdmin(setupPool, identity.operator, request, response, page, publicOrigin);
        return;
      }
      if (exportRoute) {
        let id: string;
        try {
          id = decodeURIComponent(exportRoute[1]);
        } catch {
          response.writeHead(404).end(page('<h1>Export unavailable</h1>'));
          return;
        }
        const data = await exportOrganization(pool, identity.operator, id);
        if (!data) {
          response.writeHead(404).end(page('<h1>Export unavailable</h1>'));
          return;
        }
        response.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': 'attachment; filename="storage-ops-export.json"',
        }).end(JSON.stringify(data));
        return;
      }
      if (chatGuide) {
        const [facility] = await getFacilityOverview(pool, identity.operator);
        const firstQuestion = facility
          ? `<p>For your first question, try “How many vacant units are at ${escape(facility.name)}?”</p>`
          : '<p>Ask your organization owner to assign you a facility before connecting.</p>';
        response.end(page(`<a class="back" href="/">Back to Overview</a>
<section class="intro"><div><p class="eyebrow">${escape(identity.label)}</p><h1>Connect to ChatGPT</h1></div></section>
<section class="panel setup-section"><h2>Get your first answer</h2>
<ol><li>Open the Storage Ops app provided by your organization in ChatGPT. For this pilot, it is named Storage Ops Dev.</li>
<li>Connect with the same Storage Ops account you use here.</li>
<li>Ask about a facility you can see in Storage Ops.</li></ol>
${firstQuestion}</section>
<section class="panel setup-section"><h2>Need help?</h2>
<p>If the app is missing or you can't sign in, contact the person who invited you to Storage Ops.</p></section>`));
        return;
      }
      if (setupRoute) {
        if (!await handleSetup({
          pool: setupPool, request, response, url, operator: identity.operator, renderPage: page, inviteOrigin: publicOrigin ?? inviteOrigin, publicOrigin,
        })) {
          response.writeHead(404).end(page('<p>Page unavailable.</p><a href="/">Return to Storage Ops</a>'));
        }
        return;
      }
      if (detail) {
        let facilityId: string;
        let leaseId: string | undefined;
        try {
          facilityId = decodeURIComponent(detail[1]);
          leaseId = detail[2] ? decodeURIComponent(detail[2]) : undefined;
        } catch {
          response.writeHead(404).end(page('<p>Page unavailable.</p>'));
          return;
        }
        const pageNumber = (key: string) => {
          const value = url.searchParams.get(key) ?? '';
          return /^[1-9]\d{0,5}$/.test(value) ? Number(value) : 1;
        };
        const status = unitStatuses.find(([key]) => key === url.searchParams.get('status'))?.[0];
        const unitPage = pageNumber('unit_page');
        const leaseIndex = pageNumber('lease_page');
        let content: string | undefined;
        if (leaseId) {
          const lease = await getLease(pool, identity.operator, facilityId, leaseId);
          if (lease) content = leasePage(lease, facilityId, identity.label, switcher);
        } else {
          const facility = await getFacility(pool, identity.operator, facilityId, status, unitPage, leaseIndex);
          if (facility) content = facilityPage(facility, url, status, unitPage, leaseIndex, identity.label, switcher);
        }
        if (!content) {
          response.writeHead(404).end(page('<a class="back" href="/">All facilities</a><h1>Page unavailable</h1><p>No matching record is available to this operator.</p>'));
          return;
        }
        response.end(page(content));
        return;
      }

      const filter = url.searchParams.get('facility')?.trim().toLowerCase() || undefined;
      const rows = filter && filter.length > 100 ? [] : await getFacilityOverview(pool, identity.operator, filter);
      const highest = rows[0];
      const adminLink = auth && setupPool && await isPlatformAdmin(setupPool, identity.operator)
        ? '<a href="/admin">Platform admin</a>' : '';
      const ownedOrganizations = await listOwnedOrganizations(pool, identity.operator);
      const exportLinks = ownedOrganizations.map(org =>
        `<a href="/organizations/${encodeURIComponent(org.id)}/export">Export ${escape(org.name)}</a>`).join('');
      const totals = rows.reduce((sum, row) => ({
        units: sum.units + row.total,
        occupied: sum.occupied + row.occupied,
        vacant: sum.vacant + row.vacant_units,
        reserved: sum.reserved + row.reserved,
        outOfService: sum.outOfService + row.out_of_service,
      }), { units: 0, occupied: 0, vacant: 0, reserved: 0, outOfService: 0 });
      const occupancy = (occupied: number, total: number) =>
        total ? `${new Intl.NumberFormat('en', { maximumFractionDigits: 1 }).format(100 * occupied / total)}%` : '—';
      const exceptions = rows.filter(row => row.out_of_service > 0);
      const setupLink = setupPool && await canStartSetup(setupPool, identity.operator)
        ? '<a class="sign-in" href="/setup">Set up a company</a>' : '';
      const listing = rows.map((row) => `<tr><th scope="row"><a href="${facilityLink(row.facility_id)}">${escape(row.name)}</a><small>${escape(row.facility_id)}</small></th>
<td>${occupancy(row.occupied, row.total)} <small>${row.occupied} of ${row.total}</small></td><td>${row.vacant_units}</td></tr>`).join('');
      response.end(page(`<section class="intro"><div><p class="eyebrow">${escape(identity.label)}</p>
<h1>Overview</h1><p class="muted">${highest && filter ? escape(highest.name) : 'All authorized facilities'}</p></div><div class="actions">${setupLink}${adminLink}${exportLinks}<a href="/connect-chatgpt">Connect to ChatGPT</a>${switcher}</div></section>
${highest ? `<section class="stats" aria-label="Unit status totals">
<div><span>Occupied</span><strong>${occupancy(totals.occupied, totals.units)}</strong><small>${totals.occupied} of ${totals.units} units</small></div>
<div><span>Vacant</span><strong>${totals.vacant}</strong></div>
<div><span>Reserved</span><strong>${totals.reserved}</strong></div>
<div><span>Out of service</span><strong>${totals.outOfService}</strong></div>
</section>` : ''}
${exceptions.length ? `<section class="panel setup-section"><h2>Needs attention</h2><ul>${exceptions.map(row =>
  `<li><a href="${facilityLink(row.facility_id)}?status=out_of_service">${escape(row.name)}</a> · ${row.out_of_service} out of service</li>`).join('')}</ul></section>` : ''}
${highest ? `<section class="highlight"><div><p>${filter ? 'Facility result' : 'Highest vacancy'}</p><h2>${escape(highest.name)}</h2></div>
<strong>${highest.vacant_units} vacant units</strong></section>` : ''}
<section class="panel"><div class="panel-head"><h2>Vacancy by facility</h2>
<form method="get" action="/" class="lookup"><label for="facility">Facility ID</label><input id="facility" name="facility" maxlength="100"
value="${escape(filter?.slice(0, 100) ?? '')}" placeholder="e.g. west"><button>Look up</button>${filter ? '<a href="/">Clear</a>' : ''}</form></div>
${listing ? `<table><thead><tr><th scope="col">Facility</th><th scope="col">Occupied</th><th scope="col">Vacant units</th></tr></thead><tbody>${listing}</tbody></table>`
: '<p class="empty" role="status">No matching facility is available to this operator.</p>'}</section>`));
    } catch {
      response.writeHead(503).end(page('<p class="empty">Occupancy is temporarily unavailable. Try again shortly.</p>'));
    }
  });
}

export function createConfiguredWeb(pool: Pool, setupPool?: Pool, publicOrigin?: string) {
  const { WEB_OAUTH_ISSUER, WEB_OAUTH_CLIENT_ID, OAUTH_OPERATOR_A_SUBJECT, OAUTH_OPERATOR_B_SUBJECT,
    WEB_MANAGER_SUBJECT } = process.env;
  if (!WEB_OAUTH_ISSUER || !WEB_OAUTH_CLIENT_ID || !OAUTH_OPERATOR_A_SUBJECT || !OAUTH_OPERATOR_B_SUBJECT
    || OAUTH_OPERATOR_A_SUBJECT === OAUTH_OPERATOR_B_SUBJECT
    || (WEB_MANAGER_SUBJECT && [OAUTH_OPERATOR_A_SUBJECT, OAUTH_OPERATOR_B_SUBJECT].includes(WEB_MANAGER_SUBJECT))) {
    throw new Error('Set the browser OAuth issuer, client ID, and distinct operator subjects.');
  }
  const issuer = new URL(WEB_OAUTH_ISSUER);
  if (issuer.protocol !== 'https:' || issuer.username || issuer.password || issuer.pathname !== '/'
    || issuer.search || issuer.hash) throw new Error('Expected an HTTPS Auth0 issuer origin.');
  const identities = new Map([
    [OAUTH_OPERATOR_A_SUBJECT, { operator: 'operator-a', label: 'Operator A · Organization A' }],
    [OAUTH_OPERATOR_B_SUBJECT, { operator: 'operator-b', label: 'Operator B · Organization B' }],
  ]);
  if (WEB_MANAGER_SUBJECT) identities.set(WEB_MANAGER_SUBJECT, { operator: 'manager-north', label: 'North Storage manager' });
  const auth = createWebAuth({
    issuer, clientId: WEB_OAUTH_CLIENT_ID, statePool: setupPool, redirectUri: (publicOrigin ?? 'http://127.0.0.1:8791') + '/auth/callback',
    keys: createRemoteJWKSet(new URL('/.well-known/jwks.json', issuer)), identities,
    resolveIdentity: setupPool ? async ({ subject, known, verifiedEmail, inviteCode }) => {
      const identity = known ?? { operator: staffOperatorId(issuer, subject), label: 'Storage operator' };
      if (inviteCode) {
        if (!verifiedEmail || !await acceptSetupInvite(setupPool, identity.operator, verifiedEmail, inviteCode)) {
          return undefined;
        }
        return identity;
      }
      if (await isPlatformAdmin(setupPool, identity.operator)) {
        return { operator: identity.operator, label: 'Platform administrator' };
      }
      return known || await hasSetupMembership(setupPool, identity.operator) ? identity : undefined;
    } : undefined,
  });
  return createWebApp(pool, auth, setupPool, undefined, publicOrigin);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { STORAGE_DEMO, DATABASE_URL, SETUP_DATABASE_URL } = process.env;
  if (!DATABASE_URL) throw new Error('Set DATABASE_URL to the restricted database connection.');
  const pool = new Pool({ connectionString: DATABASE_URL });
  const setupPool = SETUP_DATABASE_URL ? new Pool({ connectionString: SETUP_DATABASE_URL }) : undefined;
  if (STORAGE_DEMO === '1') {
    createDemoApp(pool, setupPool, 'http://127.0.0.1:8791').listen(8790, '127.0.0.1',
      () => console.log('Storage Ops demo: http://127.0.0.1:8790/'));
  } else {
    createConfiguredWeb(pool, setupPool).listen(8791, '127.0.0.1',
      () => console.log('Storage Ops sign-in: http://127.0.0.1:8791/'));
  }
}
