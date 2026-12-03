# Storage Ops roadmap

## Expected outcome

Deliver one agentic SaaS product for self-storage operators. The **browser app** is where staff sign in, create and manage facilities and units, view tenants and leases, manage staff access, and upload, review, reconcile, and publish CSV imports. The **ChatGPT plugin** uses our MCP server to answer plain-English questions about the same records. The backend and PostgreSQL enforce organization, facility, and role permissions for both interfaces.

Build and test the core workflows in the browser first. Bring the plugin back into milestone testing once the corresponding browser workflows are usable. Start the plugin with read-only reporting. Actions such as reminders and rate suggestions follow after the read-only pilot, with human approval where required.

The initial pilot target is one storage company with three facilities, roughly 300 units and 150 tenants. Develop with synthetic data and local or free services. Obtain approval before incurring costs, changing scope or sequence, or taking on a new deployment commitment. Use real records only after pilot readiness checks pass.

Payment processing, card storage, billing and late-fee calculation, gate access, e-signatures, and live integrations with legacy storage systems are outside the first release. Imported invoices, payments, and balances are operational records.

## How to track this roadmap

- Before a stage, read this checklist, identify the next open item and its prerequisites, and share the stage-specific walkthrough and checks in chat. Proceed within the agreed roadmap without a separate approval at each stage.
- Keep this file current at each checkpoint. Mark an item complete only after observing its expected result. Record the evidence, the test or screen used, and any remaining gap. Leave partially verified items unchecked.
- After an interruption, compare this checklist, the approved chat plan, and the workspace before resuming. Bring any proposed material change in scope or order back to the user for approval.
- Run setup and verification on the user's behalf where possible. Guide the user through browser workflows and keep any personal sign-in steps focused.

## Current checkpoint

The browser occupancy demo works for both synthetic operators. ChatGPT called the hosted-through-tunnel MCP tool successfully as Operator A. Operator B's database access passed locally. The live call under a **confirmed** Operator B sign-in is still open.

**Current build milestone:** Stage 3 company setup is verified locally on synthetic data with no new spend. Stage 1 live browser checks passed for A and B. The linked North-only manager passed local integration checks and still needs a live sign-in at the user's convenience. Live acceptance of a new staff invitation is also open. Stage 4 MCP reporting is implemented and verified locally. Live plugin verification continues in Stage 4. CSV migration is deferred to pilot preparation. Synthetic MCP verification can proceed without CSV.

## Stage 0 · Discovery and prototype

- [x] Confirm the product combines a browser operations app with a ChatGPT plugin over MCP.
- [x] Create deterministic synthetic fixtures for two organizations, four facilities, 130 units, and two operators.
- [x] Verify local PostgreSQL and MCP vacancy counts and organization isolation. A sees Central 5, North 2, South 1, and receives no West data. B sees West 99. Requests without valid authentication are rejected.
- [x] Verify the standalone browser demo for both operators, including the user-facing message for a facility outside A's access.
- [x] Verify a live ChatGPT vacancy report and a restricted West lookup as A through the MCP tunnel.
- [ ] Confirm the pilot operator, first source system, representative export fields, and status definitions. Record open questions about states, business rules, and security review ownership.

Evidence: [fixture](fixtures/occupancy.json), [MCP integration test](test/occupancy.test.ts), [browser integration test](test/web.test.ts), and observed browser and ChatGPT demo results. The browser currently uses demo sessions. The live B check belongs to Stage 6.

## Stage 1 · Browser sign-in and access

- [x] Add real browser sign-in and sign-out. Verified with live Auth0 Operator A sign-in and a direct facility URL after sign-out, which returned the sign-in screen.
- [x] Map verified identities to server-side organization memberships, roles, and facility assignments. Verified through the local browser-route integration test with signed test identities.
- [ ] Verify from the browser that A and B see their own organizations, a facility manager sees only assigned facilities, and a copied link outside their access returns no facility data.
- [x] Present clear messages for expired sessions and unavailable facilities while giving equivalent responses for unknown and out-of-scope facility IDs. Verified in the HTML returned by the signed-in browser routes.

Evidence: [browser sign-in integration test](test/web-auth.test.ts), [facility access migration](migrations/002_facility_access.sql), and existing OAuth, MCP, and demo regression tests. The local browser-route test covers A, B, the North-only manager, sign-out, and inaccessible facilities. In the live browser, A saw Central 5, North 2, and South 1. Opening West directly returned the unavailable message. After sign-out, the same URL showed the sign-in screen. In the live browser, B saw only West Storage with 99 vacancies. The North-only manager passed locally with a simulated identity and still requires a live browser sign-in. No upgrade or purchase was made.

## Stage 2 · Daily operations screens

- [x] Show portfolio vacancy summaries and facility details. Central reports 10 total units, with 5 vacant, 4 occupied, 1 reserved, and 0 out of service.
- [x] List units and filter by status. The browser displayed exactly units 001–005 after filtering Central to Vacant. Automated checks cover all four statuses, including North's out-of-service unit.
- [x] Show tenant and lease records within the operator's access. Avery Example's synthetic balance showed $125.50, its ledger source, and its date. A lease without snapshot data displayed the unavailable state.
- [x] Verify reporting through normal browser screens against synthetic records with known answers. The direct West facility link was unavailable to demo A. Signed-in route tests also reject other organizations' lease links and Central links for the North manager.

Evidence: [browser route tests](test/web.test.ts), [signed-in browser route tests](test/web-auth.test.ts), and interactive browser checks for the dashboard, facility details, unit filter, tenant lease, and blocked link. TypeScript and all four integration tests passed, including the existing MCP and OAuth regressions.

## Stage 3 · Organization and facility setup

- [x] Let an authorized owner create an organization, facilities, unit types, and units. Verified by publishing Pioneer Storage in an isolated browser database and checking the persisted records.
- [x] Let the owner invite staff and assign organization roles and facility access. The preview shows the intended scope and publishing produces links. Integration tests verify one-time acceptance with the matching verified email, a facility-only manager and reader, and an organization-wide reader.
- [x] Review setup before it becomes active and verify repeat submissions do not duplicate records. Browser review and publication worked. Tests also rejected stale review and verified concurrent publication produced a single organization.
- [x] Walk through creating a three-facility test company from the browser. All three facilities appeared for the owner and stayed hidden from Operator B. Integration tests verified manager and read-only access and denied setup writes by both roles.
- [ ] Verify staff invitation acceptance through a live Auth0 sign-in with a verified test email. The signed-identity and database checks passed locally. Invitation links are local to the test app and are copied manually.

Evidence: [company setup integration test](test/setup.test.ts), [sign-in and invitation callback test](test/web-auth.test.ts), and interactive browser review, publish, and account checks. TypeScript and all five integration tests passed.

Local working example: Juniper Trail Storage is published in the running synthetic demo. Its three facilities are Juniper Creek (5 units), Juniper Ridge (4), and Juniper Station (3). The owner dashboard showed all 12 units, and Operator B's dashboard revealed no Juniper facilities.

## Stage 4 · ChatGPT plugin and read-only questions

- [x] Connect the browser-established organization and facility permission model to every pilot MCP reporting tool.
- [x] Build the read-only Storage Ops Home with a ChatGPT sidebar entry, authorized facility picker, dashboard and unit inventory. Local MCP integration verified the sidebar metadata, both tile labels, the North-only picker, Central unit counts and filtering, and identical restricted and unknown results.
- [x] Deploy the two-tile home and refresh the existing hosted plugin. Open plugin launched the workspace without a prompt. Operator B saw West Storage (99 vacant of 100), opened both views, filtered to the single occupied unit, and reached the second page.
- [x] Provision Nest Corp with Hyderabad, Warangal, and Khammam. Supabase verified Operator A owns all three and Operator B has Hyderabad-only access. The live plugin listed Hyderabad only for B.
- [x] Build the owner portfolio and facility drill-down. Local MCP tests verified the three Nest Corp rows for A, Hyderabad-only access for B, and neutral replies for Warangal and Khammam.
- [x] Apply the approved blue workspace styling, shared page canvas, white panels, and Home navigation to the plugin. Unit filter and paging are above the table. TypeScript and all seven local tests passed.
- [ ] Verify the deployed portfolio in ChatGPT as A, including opening all three facilities and returning Home. Verify the refreshed Hyderabad-only view as B. Review dependencies before retiring legacy entries.
- [ ] Verify a direct sidebar shortcut on the target ChatGPT surface and check pagination controls with pointer input. The live page two check used the keyboard because the ChatGPT overlay intercepted the pointer. Add and edit remain a later write milestone.
- [x] Implement the read-only tools for vacancy, available units, facility status, and tenant or lease reporting. Return only the relevant summaries and enforce read-only access.
- [x] User approved the [MCP evaluation cases and answer key](STAGE_4_MCP_EVALS.md).
- [x] Verify all ten expected outputs through the live connector and check that all four tools withhold restricted West records for Operator A.
- [x] Score the user-run ChatGPT accuracy evaluation against the answer key. All 10 answers matched.
- [ ] Verify that ChatGPT gives the same one-line neutral reply for restricted and unknown facilities after the server update. Local coverage passed for all four tools, and the live facility-status tool returned identical neutral text.
- [x] Add plain-English reply guidance to the project rules and MCP instructions. Local tests verified that the server includes the guidance and preserves the neutral refusal.
- [x] Document the [reply rules, message flow, and scoring framework](STAGE_4_MCP_EVALS.md#reply-rules-and-how-to-score-them).
- [ ] Review the proposed reply-quality cases R01–R04 with the user and score the visible ChatGPT replies separately from tool results.
- [x] Add signed-in ChatGPT connection guidance with a first question based on an authorized facility. Browser integration tests verified that the North manager receives North only and signed-out visitors see sign-in.
- [ ] Run the remaining customer-facing checks together in the [end-to-end rehearsal](STAGE_4_MCP_EVALS.md#one-end-to-end-rehearsal) when the pilot environment and accounts are ready.
- [ ] Have a test operator connect an already provisioned Storage Ops app, sign in with the authorized staff account, and answer a question about an assigned facility without developer assistance.

Evidence: [MCP integration tests](test/occupancy.test.ts) exercised all four tools over HTTP with signed test tokens. They verified organization and facility access, invited staff, unassigned identity rejection, counts, date filtering, and paging. The existing ChatGPT connection returned the Juniper facilities published from the browser and returned no West data on the same connection.

Live verification checkpoint: The connected ChatGPT vacancy tool matched all five direct checks (Central 5, North 2, South 1, West unavailable, and unknown facility unavailable). TypeScript and all five local integration tests passed on the same verification run. After the tool refresh, the user's ChatGPT screenshots showed Central's units 001 through 005 with no next page, 10 total units (5 vacant, 4 occupied, 1 reserved, 0 out of service), 1 active tenant, 1 active lease, and 0 ended leases. All values matched the fixture. The follow-up refusal wording check and self-service onboarding remain open in Stage 4. The confirmed live Operator B lookup is deferred to Stage 6.

## Stage 5 · CSV migration (deferred to pilot preparation)

Use synthetic records for Stage 4 and the initial onboarding rehearsal. Complete CSV reconciliation before a pilot that depends on imported records.

- [ ] Upload a CSV, map columns, validate records, and preview staged data before publication.
- [ ] Report invalid dates, duplicates, missing fields, orphaned leases, and other unsupported records with actionable messages.
- [ ] Reconcile unit, tenant, and active lease counts and outstanding balances to the cent. Block publication on any unresolved mismatch.
- [ ] Require approval to publish the reconciled version. Verify retries are safe and rollback works on a representative facility import.

## Stage 6 · Pilot readiness and rollout

The [MVP completion checklist](PILOT_DEPLOYMENT.md#mvp-completion-checklist) defines the combined acceptance run for invited operators and links to the architecture and super-admin preview.

- [x] Start the synthetic browser, database, and MCP from one command. Verify a browser session and authorized vacancy lookup.
- [x] Restore a temporary PostgreSQL backup and compare synthetic facility and unit rows.
- [x] Document the [Vercel deployment requirements and pilot setup](PILOT_DEPLOYMENT.md). Identify Storage Ops Dev as the reporting app and Storage Tunnel Test as the old echo app.
- [x] Prepare the Storage Ops product and plugin name, [256 px logo](STORAGE_OPS_LOGO.png), and [animated application walkthrough](STORAGE_OPS_FLOW.html).
- [ ] Keep one project connection in ChatGPT. Rename Storage Ops Dev to **Storage Ops**, apply the new icon, and remove **Storage Tunnel Test** after the removal target is approved. Verify the remaining app can sign in and run a report.
- [x] Implement and verify local platform-admin provisioning for manual organization and facility creation, owner and operator invitations, facility assignment and revocation, and audit history. Browser-route and database checks verified access boundaries.
- [ ] Register the real platform administrator in the hosted environment. Connect platform-admin CSV imports to the Stage 5 workflow and rehearse the live invitations.
- [x] Fix the TypeScript API compatibility issue shown in the first Vercel import. TypeScript 5.9.3 read the repo configuration and all five local integration tests passed. Hosted build verification remains open.
- [x] Store browser sign-in attempts and sessions in PostgreSQL when the setup connection is configured. Local tests passed across two independent browser app instances, including one-time callbacks and logout.
- [x] Add the root Vercel Node entry point for browser and MCP. Local HTTP checks passed for browser sign-in, stylesheet, canonical host, and the public MCP discovery URL.
- [x] Clear the reported npm dependency advisory. The audit reported zero vulnerabilities after updating the affected version in the lockfile.
- [x] Verify that the migration-only command creates the schema and runs twice without loading demo records.
- [x] Restore the Vercel landing page with Production settings. Verify the Supabase setup role can log in and read, insert, and delete sign-in state. Add the Supabase CA to the hosted connection configuration. Six local tests passed and the updated TLS connection reached PostgreSQL authentication.
- [ ] Configure and verify the deployment on Vercel with Supabase and Auth0, including live HTTPS discovery and sign-in.

- [ ] Verify a live ChatGPT connection with a confirmed Operator B sign-in. The same West lookup returns 99 vacancies for B and no facility data for A.
- [x] Verify the organization-owner export through the browser route on synthetic data. The JSON included facilities, unit types, units, tenants and leases. Viewer, manager, other-organization and signed-out checks passed.
- [ ] Verify audit history, hosted backup and restore, and incident support.
- [ ] Complete a security review and confirm the data-handling, compliance, and hosting decisions before using real records.
- [ ] Rehearse the full customer journey with synthetic data: owner sign-in, company and facility setup, staff invitation and acceptance, role-scoped browser access, and a first ChatGPT answer. Verify the deployment, connection instructions, and support handoff.
- [ ] Rehearse CSV import, reconciliation, and rollback alongside pilot preparation before migrating real records.
- [ ] Run one pilot facility in parallel with the legacy system. Reconcile and obtain sign-off before moving the remaining facilities.
- [ ] Confirm that the pilot operator can bring all three facilities live, give staff the right access, and use browser reporting and ChatGPT independently.

## Stage 7 · Operator experience redesign

- [x] Build the [Nest Corp dashboard preview](work/storage-ops-nest-corp-preview.html) from the supplied HTML. Scripted checks covered facility drill-down, Home, collections breakdown, and the Hyderabad-only operator view. The user approved the preview visually.
- [x] Integrate the sage and slate dashboard in the existing ChatGPT app. Organization owners get a live facility comparison and can open each facility dashboard. Facility operators land on their assigned dashboard. Type checking and all seven local tests passed.
- [x] Restore the approved preview layout in the ChatGPT dashboard, including Lato, the four-card strip, and aligned facility columns. Live tenant counts use the existing scoped report. Local type checking and all seven tests passed.
- [ ] Verify the deployed ChatGPT dashboard with the Nest Corp admin and Hyderabad-only operator accounts. Collections, follow-ups, and cleaning figures require verified data sources.

Use pilot feedback to redesign the browser app around the tasks owners, facility managers, and read-only staff perform. The browser remains the place to manage operational records. ChatGPT remains the place to ask questions through MCP.

### Role workspaces

| Role | Landing page | Navigation |
| --- | --- | --- |
| Organization owner | Organization-wide facility comparison, occupancy and exceptions. Open a facility into the same workspace the operator sees, with a return to the organization overview. | Overview and Import CSV for onboarding. Facility view uses the operational menu. |
| Facility operator | Assigned facility, unit status, bookings, prospects, active tenants, and payments due or unpaid today. Switch by name among assigned facilities. | Overview, Units, Tenants, Leads. Bookings and payment lists open from their overview counts. |
| Platform administrator | Provisioning workspace across organizations. Create or import organizations and facilities, designate owners, and assign operators to facilities. | Organizations, Facilities, Owners & access. |

- [x] Build a [clickable synthetic preview of the three role workspaces](STAGE_7_ROLE_WORKSPACES.html). Browser checks covered the owner's facility drill-down and return, operator unpaid filtering and facility switching, and demo organization creation.
- [ ] Integrate the owner and operator views with authenticated roles and facility-scoped records. Verify owner facility access and operator assignments through direct routes.
- [ ] Define booking, lead, and payment data sources and how to determine payments due today in each facility's timezone. Connect the corresponding lists once the sources exist.
- [ ] Implement platform administrator provisioning with server-side authorization and audit history. Integrate owner and platform administrator imports with the Stage 5 validation and publication workflow.

- [x] Produce an initial desk-research pass and expand it with published operator reports, product documentation, and page-by-page proposals. See [Stage 7 UX research and page proposals](STAGE_7_UX_RESEARCH.md).
- [ ] Observe current operator workflows and confirm which reported problems recur for our pilot roles. Verify the proposed fields and actions with operators.
- [ ] Compare documented patterns with pilot operator feedback. Ask operators where they would look for each task using a plain-text menu before testing the wireframes.
- [ ] Map current pages to the proposed menu. Identify which screens can be reused and what owners, managers, and read-only staff can see or do. Validate the page names and menu order with operators.
- [ ] Review desktop and narrow-screen wireframes in chat before implementing the redesign. Define loading, empty, error, and permission states, including what remains visible when a facility changes.
- [ ] Test the prototypes with representative operators. Ask them to switch facilities, find a vacant unit, look up a lease, review an import if authorized, and find ChatGPT help. Compare unassisted completion, wrong turns, and confusing labels with the current app, then retest after revisions.
- [ ] Implement the agreed navigation and views using existing data and permission rules. Verify that menus, search, facility options, and direct links honor organization and facility access for each role.
- [ ] Check keyboard navigation, visible focus, clear labels and errors, accessible tables, and narrow-screen usability against WCAG 2.2 AA. Verify the existing browser and MCP workflows through their normal entry points.

Approved visual direction: [Eight-screen operator preview](STAGE_7_OPERATOR_PREVIEW.html) and [Cubby-led benchmark and page specifications](STAGE_7_UX_RESEARCH.md). First browser milestone implemented: the signed-in Overview shows scoped occupancy and status totals, facility comparison, and an out-of-service link into the existing unit filter. The signed-in browser test verifies Operator A and North manager totals alongside existing Operator B access checks. TypeScript and all five local integration tests passed. Left navigation and the remaining page redesigns are still open.

Design Unslop checkpoint: [Revised Daily Operations preview](STAGE_7_UX_DIRECTIONS.html) opens directly into the operator workspace. Its sidebar has working routes for Overview, Facilities, Units, and Tenants & Leases. Browser verification confirmed that the Overview exception opens North Storage’s out-of-service unit 010 and that the return link opens Overview. The user’s earlier feedback identified the comparison controls and inactive sidebar as confusing. A further visual pass grouped the occupancy breakdown into one panel and gave the North exception its own clear action. The updated Overview and filtered unit link were checked in the browser. Operator validation and integration into the main browser app remain open.

## After the read-only pilot · Assisted actions

- [ ] Select the first repetitive job from pilot feedback, such as drafting reminders or proposing rates.
- [ ] Test suggestions in shadow mode. Require human approval before external sends or sensitive changes and record the outcome in the audit log.
