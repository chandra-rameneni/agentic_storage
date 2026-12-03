import { createServer as createHttpServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { Pool } from 'pg';
import { z } from 'zod';
import { createRemoteJWKSet } from 'jose';
import { createOAuthIdentity, occupancyScope } from './oauth.ts';
import { getFacilityStatus, listVacantUnits, listFacilityUnits, getTenantLeaseSummary } from './mcp-reports.ts';
import { storageHomeHtml, storageHomeUri } from './storage-home.ts';
import { unitStatuses } from './facilities.ts';
import { getFacilityOverview, getOccupancy, readAsOperator } from './occupancy.ts';

export function hasReportingMembership(pool: Pool, operator: string) {
  return readAsOperator(pool, operator, async db => {
    const { rowCount } = await db.query('SELECT 1 FROM occupancy.memberships WHERE operator_id = $1 LIMIT 1', [operator]);
    return rowCount === 1;
  });
}

export const metadataPath = '/.well-known/oauth-protected-resource/mcp';

export function createServer(
  pool: Pool,
  authenticate: (token: string) => Promise<string | undefined>,
  protectedResource?: ReturnType<typeof createOAuthIdentity>['protectedResource'],
  publicOrigin?: string,
) {
  return createHttpServer(async (request, response) => {
    if (protectedResource && request.method === 'GET' && request.url === metadataPath) {
      response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(protectedResource));
      return;
    }
    if (request.url !== '/mcp') {
      response.writeHead(404).end();
      return;
    }

    const token = /^Bearer ([^\s]+)$/i.exec(request.headers.authorization ?? '')?.[1];
    const operator = token ? await authenticate(token) : undefined;
    if (!operator) {
      // The tunnel fetches metadata from the loopback listener, then rewrites the URL for ChatGPT.
      const challenge = protectedResource
        ? `Bearer resource_metadata="${publicOrigin ?? `http://127.0.0.1:${request.socket.localPort}`}${metadataPath}", scope="${occupancyScope}"`
        : 'Bearer';
      response.writeHead(401, { 'WWW-Authenticate': challenge }).end();
      return;
    }

    const noFacilityResponse = "I can't provide that information.";
    const noFacilityInstructions = `If a facility lookup returns "${noFacilityResponse}", reply with that sentence only. Never name the facility, speculate about its existence or access, or show raw tool results.`;
    const replyStyle = 'Use plain conversational English. Answer the question first. For a simple count, use one short sentence, such as “Central has 5 vacant units.” Use tables only when they help the operator compare records. Leave out tool names and raw outputs unless requested.';
    const responseInstructions = noFacilityInstructions + ' ' + replyStyle;
    const mcp = new McpServer({ name: 'storage-occupancy', version: '1.0.0' }, {
      instructions: responseInstructions,
    });
    const transport = new StreamableHTTPServerTransport({ enableJsonResponse: true });
    const facilityId = z.string().min(1).max(100);
    const readOnly = {
      annotations: { readOnlyHint: true, openWorldHint: false },
      ...(protectedResource && {
        _meta: { securitySchemes: [{ type: 'oauth2', scopes: [occupancyScope] }] },
      }),
    };
    const report = async (load: () => Promise<Record<string, unknown>>, specificFacility = true) => {
      try {
        const result = await load();
        const missing = specificFacility && (result.facility === null
          || (Array.isArray(result.facilities) && result.facilities.length === 0));
        const message = missing ? noFacilityResponse : JSON.stringify(result);
        return { structuredContent: result, content: [{ type: 'text' as const, text: message }] };
      } catch {
        return { isError: true, content: [{ type: 'text' as const, text: 'Storage report unavailable.' }] };
      }
    };
    mcp.registerTool('get_occupancy_summary', {
      ...readOnly,
      description: 'List authorized facilities by vacancy count, highest first.' + ' ' + responseInstructions,
      inputSchema: { facility_id: facilityId.optional() },
    }, ({ facility_id }) => report(async () => ({ facilities: await getOccupancy(pool, operator, facility_id) }), facility_id !== undefined));
    mcp.registerTool('get_facility_status', {
      ...readOnly,
      description: 'Get total units and unit counts by status for one authorized facility.' + ' ' + responseInstructions,
      inputSchema: { facility_id: facilityId },
    }, ({ facility_id }) => report(() => getFacilityStatus(pool, operator, facility_id)));
    mcp.registerTool('list_vacant_units', {
      ...readOnly,
      description: 'List vacant unit numbers and types for one authorized facility, 50 per page. Follow next_page to continue.' + ' ' + responseInstructions,
      inputSchema: { facility_id: facilityId, page: z.number().int().min(1).max(100000).default(1) },
    }, ({ facility_id, page }) => report(() => listVacantUnits(pool, operator, facility_id, page)));
    mcp.registerTool('get_tenant_lease_summary', {
      ...readOnly,
      description: 'Count active tenants and active or ended leases for one authorized facility. Optionally count active leases with recorded end dates on or before ending_by.' + ' ' + responseInstructions,
      inputSchema: { facility_id: facilityId, ending_by: z.iso.date().optional() },
    }, ({ facility_id, ending_by }) => report(() => getTenantLeaseSummary(pool, operator, facility_id, ending_by)));

    const mimeType = 'text/html;profile=mcp-app';
    mcp.registerResource('Storage Ops Home', storageHomeUri, { mimeType }, async () => ({
      contents: [{
        uri: storageHomeUri, mimeType, text: storageHomeHtml,
        _meta: {
          'openai/ui': { preferredDisplayMode: 'fullscreen', availableDisplayModes: ['inline', 'fullscreen'] },
          ui: { csp: { resourceDomains: ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'] } },
          'openai/widgetCSP': { resource_domains: ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'] },
        },
      }],
    }));
    mcp.registerTool('open_storage_ops', {
      ...readOnly,
      title: 'Storage Ops',
      description: 'Open Storage Ops Home and list facilities available to the signed-in operator.',
      inputSchema: {},
      _meta: {
        ...readOnly._meta,
        ui: { resourceUri: storageHomeUri },
        'openai/ui': { entrypoints: [{ type: 'global' }] },
      },
    }, () => report(async () => {
      const overview = await getFacilityOverview(pool, operator);
      const portfolios = new Map<string, {
        name: string; facilities: Array<{ name: string; facility_id: string; total: number; occupied: number; vacant_units: number }>;
      }>();
      const facilities = overview.map(({ facility_id, name, organization_id, owner_organization_name, total, occupied, vacant_units }) => {
        if (owner_organization_name) {
          const portfolio = portfolios.get(organization_id) ?? { name: owner_organization_name, facilities: [] };
          portfolio.facilities.push({ facility_id, name, total, occupied, vacant_units });
          portfolios.set(organization_id, portfolio);
        }
        return { facility_id, name };
      });
      const owned = [...portfolios.values()];
      for (const portfolio of owned) portfolio.facilities.sort((a, b) => a.name.localeCompare(b.name));
      return { facilities, ...(owned.length && { portfolios: owned }) };
    }, false));
    mcp.registerTool('list_facility_units', {
      ...readOnly,
      description: 'List units at an authorized facility, with optional status filtering and paging. ' + responseInstructions,
      inputSchema: {
        facility_id: facilityId,
        page: z.number().int().min(1).max(100000).default(1),
        status: z.enum(unitStatuses.map(([status]) => status)).optional(),
      },
    }, ({ facility_id, page, status }) => report(() => listFacilityUnits(pool, operator, facility_id, page, status)));

    try {
      await mcp.connect(transport);
      await transport.handleRequest(request, response);
    } catch {
      if (!response.headersSent) response.writeHead(500);
      response.end();
    } finally {
      await mcp.close();
    }
  });
}

export function createConfiguredMcp(pool: Pool, publicOrigin?: string) {
  const {
    OAUTH_ISSUER, OAUTH_RESOURCE, OAUTH_OPERATOR_A_SUBJECT, OAUTH_OPERATOR_B_SUBJECT, OAUTH_MANAGER_SUBJECT,
  } = process.env;
  if (!OAUTH_ISSUER || !OAUTH_RESOURCE || !OAUTH_OPERATOR_A_SUBJECT
    || !OAUTH_OPERATOR_B_SUBJECT || OAUTH_OPERATOR_A_SUBJECT === OAUTH_OPERATOR_B_SUBJECT) {
    throw new Error('Set the database URL, OAuth issuer, MCP resource URL, and distinct test account subjects.');
  }
  const issuer = new URL(OAUTH_ISSUER);
  const resource = new URL(OAUTH_RESOURCE);
  if (issuer.protocol !== 'https:' || resource.protocol !== 'https:' || resource.hash
    || resource.username || resource.password) {
    throw new Error('Configure an HTTPS issuer and a valid HTTPS OAuth resource identifier.');
  }
  const operatorsBySubject = new Map([
    [OAUTH_OPERATOR_A_SUBJECT, 'operator-a'], [OAUTH_OPERATOR_B_SUBJECT, 'operator-b'],
  ]);
  if (OAUTH_MANAGER_SUBJECT) {
    if (operatorsBySubject.has(OAUTH_MANAGER_SUBJECT)) throw new Error('Use a distinct manager subject.');
    operatorsBySubject.set(OAUTH_MANAGER_SUBJECT, 'manager-north');
  }
  const oauth = createOAuthIdentity({
    issuer: OAUTH_ISSUER,
    resource: OAUTH_RESOURCE,
    keys: createRemoteJWKSet(new URL('/.well-known/jwks.json', issuer)),
    operatorsBySubject,
    resolveStaff: operator => hasReportingMembership(pool, operator),
  });
  if (publicOrigin && resource.href !== publicOrigin + '/mcp') {
    throw new Error('The hosted OAuth resource must match the public MCP URL.');
  }
  return createServer(pool, oauth.authenticate, oauth.protectedResource, publicOrigin);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL to the restricted database connection.');
  createConfiguredMcp(new Pool({ connectionString: process.env.DATABASE_URL })).listen(8787, '127.0.0.1', () => console.log('Local MCP endpoint: http://127.0.0.1:8787/mcp'));
}
