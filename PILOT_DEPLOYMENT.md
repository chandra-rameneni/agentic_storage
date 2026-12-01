# Storage Ops pilot deployment

## Local synthetic rehearsal

Use the installed PostgreSQL tools and Node.js dependencies. Run `PG_BIN=/opt/homebrew/opt/postgresql@17/bin bash scripts/test-local.sh pilot` on this Mac. Use `pilot-check` to run the same checks and exit. The launcher creates a private temporary PostgreSQL cluster, seeds it, performs a backup and restore check, and starts the browser and MCP on loopback ports. The browser demo uses synthetic accounts and the MCP endpoint uses a synthetic token for automated checks. Use only synthetic data. Ctrl+C stops the processes and removes the temporary cluster.

Use **Storage Ops Dev** for the existing authenticated ChatGPT rehearsal. **Storage Tunnel Test** is the earlier echo test. The local launcher runs a separate MCP check and leaves the existing tunnel and OAuth connection in place.

## Organization export

Sign in as an organization owner and choose **Export** beside the organization name on Overview. The versioned JSON download contains facility, unit type, unit, tenant and lease records, including recorded lease balances. Invitation codes, authentication state and operator credentials are outside this export. Use the database backup workflow for disaster recovery. Browser integration tests cover the export and access restrictions. Hosted validation remains part of the combined pilot rehearsal.

## Initialize hosted PostgreSQL

Run `npm run migrate` once with the PostgreSQL deployment account and its `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGSSLMODE`, and password available to that process. The command uses the shared migration history and creates the restricted roles if missing. It leaves demo records out. Configure passwords and login for the restricted roles separately, and keep the migration credential out of Vercel runtime settings.

## Vercel deployment preparation

Target one HTTPS origin on Vercel, with browser routes under that origin and one Streamable HTTP MCP endpoint at `/mcp`. Keep the protected resource metadata path at `/.well-known/oauth-protected-resource/mcp`. Use a hosted PostgreSQL database with a private migration credential, a restricted reader credential, and a restricted setup credential.

| Configuration | Hosted value |
| --- | --- |
| Browser origin and OAuth callback | Set a canonical HTTPS origin. Register its exact `/auth/callback` URL in Auth0. Use that origin for host validation, sign-out origin checks and staff invitation links. |
| `WEB_OAUTH_ISSUER`, `WEB_OAUTH_CLIENT_ID` | Auth0 issuer and browser OAuth client ID for the environment. |
| `OAUTH_ISSUER`, `OAUTH_RESOURCE` | Auth0 issuer and hosted HTTPS MCP audience. Register that audience in Auth0 and match it in the connector metadata and token validation. |
| `DATABASE_URL`, `SETUP_DATABASE_URL` | Use distinct TLS PostgreSQL connections for reporting and setup. Run migrations separately with the database deployment credential. |
| Operator identity | The current launcher requires distinct `OAUTH_OPERATOR_A_SUBJECT` and `OAUTH_OPERATOR_B_SUBJECT` for the synthetic rehearsal. Use a provisioned owner and verified staff invitations for onboarding. |

Migration 007 adds shared PostgreSQL state for OAuth attempts and revocable browser sessions. The browser uses it when the setup database connection is configured. Local tests used two independent app instances to verify callback consumption and logout. HTTPS callbacks use secure cookies. Verify these behaviors against the hosted origin before the pilot. Vercel detects the root `server.ts` with the Node preset. It routes browser pages and the MCP endpoint on one origin. Set `PUBLIC_ORIGIN` to the exact HTTPS origin that invitees will use, and set `OAUTH_RESOURCE` to that origin plus `/mcp`. The server includes the public metadata URL in the auth challenge. Local entry-point checks passed. Verify discovery and a real signed-in tool call on the deployed URL. Configure a pooled database connection and an idle connection strategy for the chosen Vercel runtime.

No deployment was made. Vercel Hobby is limited to personal, non-commercial use. Confirm an eligible plan and the cost of both hosting and PostgreSQL before a customer pilot. [Vercel Hobby terms](https://vercel.com/docs/plans/hobby) · [Vercel database pooling guidance](https://vercel.com/docs/functions/functions-api-reference/vercel-functions-package#database-connection-pool-management)


## Product identity and rollout sequence

Use **Storage Ops** as both the product name and the customer-facing ChatGPT app name. The [logo](STORAGE_OPS_LOGO.png) and [interactive flow](STORAGE_OPS_FLOW.html) are ready for review. The development connection is **Storage Ops Dev**. **Storage Tunnel Test** is the old echo app. The screenshot also shows **design-unslop**, which is separate from this project.

1. Finish the platform-admin workspace and access checks. The platform administrator provisions organizations, facilities, owners and operator assignments. Organization owners manage only their organization and operators see only assigned facilities.
2. Finish the hosted sign-in and request handlers described above. Once the user creates the Vercel account, provision an eligible project and hosted PostgreSQL, configure Auth0 and deploy with synthetic records.
3. Replace the development presentation with one app named **Storage Ops** and apply the logo. Verify sign-in and the occupancy lookup before retiring the old test connection. If the platform requires recreating the app to change its endpoint, validate the replacement privately before switching over.
4. Run the combined rehearsal from admin provisioning to the first ChatGPT answer. Check owner drill-down, facility assignments, access denials, export, backup and restore, and conversational reply quality. Keep real records out until the pilot checks and the hosting plan are approved.

## MVP completion checklist

The MVP is complete when a person you authorize can connect **Storage Ops** in ChatGPT and get an answer for an assigned facility without a developer or a laptop tunnel.

- [ ] Implement a signed-in super-admin dashboard for multiple organizations. Create facilities under the intended organization, invite its owner, and assign or remove facility operators. Log provisioning and access changes.
- [ ] Verify owners can open and export only their own organization and operators can see only assigned facilities. Test permissions in both the browser and MCP, including direct routes and access removal.
- [ ] Finish shared browser login state, secure HTTPS cookies, and the Vercel handlers for the browser and MCP. Connect a hosted PostgreSQL database, register the Auth0 callbacks and audience, and verify discovery and live access through the hosted MCP endpoint.
- [ ] Confirm how invited customers can obtain the ChatGPT app on their accounts or workspaces. Verify that a real invitee can find and connect it without development tooling. The Storage Ops invitation and the availability of the app in ChatGPT both need to work.
- [ ] Verify one customer-facing app called Storage Ops with the icon and the hosted endpoint. Retire Storage Tunnel Test and any superseded development connection once the replacement works.
- [ ] Run the combined synthetic rehearsal as super admin, owner, and two operators from different organizations. Check counts, readable replies, identical neutral refusals for restricted and unknown facilities, revoked access, export, and hosted backup restore.
- [ ] Complete security and support readiness before using real records. If the first customer needs a CSV migration, validate and reconcile that import with rollback before it goes live.

[Open the animated system flow](STORAGE_OPS_FLOW.html) or [jump to the super-admin dashboard preview](STAGE_7_ROLE_WORKSPACES.html#admin). The preview shows organization, facility, and access screens on synthetic data. The working local admin route is described below. Hosted sign-in and real administrator registration remain open.

## Platform admin

The real admin page is `/admin` in the Auth0-enabled browser app. The **Platform admin** link appears on Overview only for accounts registered as platform administrators. The synthetic demo sign-in cannot use the admin route.

Provision the first platform admin through the database deployment account after migration 006. Compute the operator ID as `staff-` followed by the SHA-256 hex digest of the normalized Auth0 issuer URL, a newline, and the exact Auth0 subject. Use the same issuer as the browser app. Register only that ID in `occupancy.platform_admins`. The setup and reporting database accounts must not be granted write access to this table. Existing seeded test identities use their mapped operator IDs and are not granted platform access.

The dashboard supports creating organizations and facilities, generating verified-email-bound owner and operator invitation links, and adding or revoking assignments for operators who have accepted an invitation. Share the generated invitation link directly with that person. The dashboard lists the latest provisioning changes, while PostgreSQL retains the full audit table. CSV imports, hosted sign-in, and the real administrator account still need pilot rollout work.
