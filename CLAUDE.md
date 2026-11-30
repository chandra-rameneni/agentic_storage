# Self-storage operations platform

These are repository instructions for executing *Agentic SaaS for Storage Operators: Build Plan*, draft v1. Identify the earliest unfinished phase relevant to the current request. Keep unresolved product decisions visible and use synthetic data where possible.

## Mandatory planning and approval

For every request that would change the project, complete this workflow before writing or editing any files, including code, tests, configuration, documentation, and plan files.

1. **Load all three skills.** Invoke Ponytail, Karpathy Guidelines, and the relevant Superpowers planning skills in the current session. Use Ponytail to trace the affected workflow and find the smallest complete change. Use Karpathy Guidelines to surface assumptions, keep the scope surgical, and define verifiable outcomes. Use Superpowers to investigate, design, and sequence the work. If any required skill is unavailable in Claude Code, say which one is missing in chat and pause. Apply this chat-only approval workflow if a skill calls for saving a plan or starting implementation earlier.
2. **Verify the plan with read-only checks.** Restate the requested outcome and inspect the relevant files, entry points, callers, tests, and current behavior. Verify material claims against repository evidence or authoritative documentation. For authentication or authorization changes, trace identity, access scope, and enforcement through the actual entry point. Label unresolved assumptions and ask about ambiguities that could change the outcome. Avoid expanding the scope to adjacent work.
3. **Share the full plan in the current chat.** State the expected behavior and scope, what you verified, the proposed steps and likely files or components affected, and the checks that will prove each requested outcome. Call out consequential tradeoffs and unresolved decisions. Scale the detail to the task and keep the plan in chat.
4. **Wait for explicit approval of that plan in chat.** The original task request, silence, and approval of a previous plan do not grant approval. Until the user approves the current plan, restrict work to read-only investigation and chat. Begin implementation only after approval. If new evidence requires a material change to scope, behavior, or approach, share the revised plan in chat and wait for fresh approval.
5. **Implement and verify the approved scope.** Run the agreed checks through the normal entry points where feasible. Report the observed results and any remaining gaps in chat.

## Product scope

- Build Model B. Claude is the first operator interface and orchestrates work via a hosted, authenticated MCP server. The backend and Postgres are the system of record and enforce authorization, approvals, and audit.
- Size the pilot for one US corporation, three facilities, roughly 300 units, and 150 tenants. Use at least two synthetic organizations for isolation testing.
- Deliver read-only reporting, greenfield onboarding, and CSV migration. Add reminder drafts, approved sends, and approval-gated rate proposals in Phase 4.
- Keep billing calculations, payment processing, card data, stored payment migration, autopay, gate integrations, e-signature, live Edge integration, additional assistants, and 60-facility rollout outside v1. Invoices, ledger entries, and payments are records of activity.
- Limit v1 web UI to login and consent, secure upload with progress and validation results, and bulk review and approval. Open these pages from assistant-provided links. Defer payment entry and document signing with their underlying features. Leave dashboards and navigation menus out of v1.
- Keep bulk data in the backend. Use database filters, aggregation, sorting, and counts. Return small structured responses, short exception lists, and secure review links. For example, occupancy across three facilities should return three facility summaries.

## Phase 0 decisions

- Confirm the pilot customer and source system, target operator and first job, current workflow and pain points, pilot states, budget, team, and security review owner. Obtain a synthetic or anonymized sample export and inventory its formats and fields. Confirm business rules for grace periods, fees, rates, liens, communication preferences, and disputed accounts. Require state-specific legal review before relying on those rules in the pilot.
- Treat Claude-first, US operation, CSV availability, subscription-funded assistant usage, and free or low-cost hosting as planning assumptions. Verify current Claude remote MCP authentication, tool and prompt support, and attachment behavior using official documentation before implementing dependent integrations. Use secure upload links as the baseline file path. Verify hosting limits, inactivity policies, backups, and actual assistant usage costs before selecting services.
- Record stack and hosting choices once there is evidence to support them. Prefer Postgres with row-level security, a small backend and MCP surface, background jobs, and a minimal web UI. Account for domain, transactional email, and any SMS costs. Reassess hosting before taking real data or expanding scale.

## Data and security invariants

- Model organizations and policies, staff and roles, facilities, unit types, units, tenants, leases, invoices, ledger entries, payment records, documents, import jobs, approval requests, and audit events. Support owner, regional manager, facility manager, and read-only roles. Units can be vacant, occupied, reserved, or out of service. Define organization and facility permissions explicitly before enabling affected tools.
- Give tenant-owned rows an organization ID, including job, approval, and audit records. Enforce same-organization references and row-level security using the database role the application actually runs as. Derive actor, role, organization, and facility scope from authenticated server-side identity and membership. Apply scope checks to tools, web routes, object access, and asynchronous jobs. Explicitly protect organization bootstrap, where no tenant membership exists yet.
- Enforce permissions, business rules, and approval gates in backend code. Human decisions must be attributable and scoped to a specific action and payload. Recheck permission, approval, current business state, and kill switches at execution. A specialist cannot approve its own work. Block reminders to disputed accounts and enforce tenant communication preferences.
- Use per-organization and global kill switches, least-privilege service identities, encryption at rest and in transit, managed secrets, and rate limits. Keep real customer data out of development until backups, access controls, and human security review are in place.
- Treat imported fields, email, notes, and other external text as data. Keep them from changing instructions or permissions. Validate output schemas and check personal data exposure and tone before sending external messages.
- Keep an immutable, access-controlled audit trail with actor, organization, action, inputs, outputs, approval decision and approver where applicable, outcome, and trace ID. Capture enough detail to reconstruct what happened while redacting secrets and minimizing personal data. Carry trace IDs through tools, background jobs, and approvals.
- Define retention, export, and deletion procedures. Preserve customer ownership and provide an exit process. Resolve how the retention policy applies to audit data before using real data.

## MCP tool contract

- Authenticate each tool call and authorize its operation and resource scope. Use narrow typed schemas and server-side validation. Return structured errors with a safe recovery step. Cap results, with 50 rows as an initial default for list tools. Include pagination and a total count for lists within the caller’s scope. Apply a server-side maximum even if callers supply a larger limit.
- Require an idempotency key on every write. Scope it to the actor, organization where applicable, and operation. Handle concurrent retries and prevent a key from being reused for a different payload. Use bounded retries and timeouts, and ensure a retry cannot duplicate a creation, publish, or send.
- Start with read tools. Expose confirmation and approval requirements in tool descriptions and results and enforce them on the server. Require explicit confirmation when collecting setup steps or mappings. Keep higher-risk actions pending until an authorized human approves the exact proposal.

| Area | Tools | Execution rules |
| --- | --- | --- |
| Reporting | `list_facilities`, `get_occupancy_summary(facility)`, `list_units(filters, limit)`, `get_tenant(id)`, `list_delinquent_tenants(facility, min_days, limit)`, `get_portfolio_report(metric, period)` | Read-only, scoped to authorized facilities and organization. Require permission for tenant details and return only fields needed for the task. |
| Setup | `create_organization`, `invite_user`, `create_facility`, `update_facility`, `define_unit_types`, `set_policies` | Owner-only organization creation and invitations, with a verified bootstrap path for the first owner. Enforce scoped permissions for facility writes. Show confirmation summaries before saving unit types and policies. |
| Import | `create_upload_link`, `get_import_report`, `propose_field_mapping`, `confirm_field_mapping`, `run_reconciliation`, `publish_import` | Use a secure one-time upload link. Require human mapping confirmation, reconcile staged data, and require approval to publish. Import report and reconciliation are read operations against staged data. |
| Phase 4 actions | `draft_reminder(tenant)`, `send_reminder(draft_id)`, `propose_rate_change(unit_type, new_rate)` | Drafting creates a draft only. Require approval to send or advance a rate proposal. Keep rate changes within the approved pilot workflow and enforce business rules at execution. |

## Operator workflows

### Greenfield onboarding

1. Collect company, facilities, staff, unit mix, and policies through Claude.
2. Summarize each setup step for confirmation. Stage setup until the operator confirms the final summary.
3. Offer a spreadsheet template and secure upload link for batches of units. Validate in the backend and surface bounded, actionable errors.
4. Publish only after final operator confirmation. Verify that an operator can bring all three facilities live using Claude and secure links.

### CSV migration

1. Discover the source system and export options. Upload directly to the import pipeline through an expiring, one-time link scoped to the operator and import job.
2. Propose field mappings and obtain human confirmation before the dry run. Stage all changes and preserve the source export for reconciliation according to the retention policy.
3. Flag duplicate tenants, orphan leases, units without a type, negative balances, impossible dates, and missing contact details. Give the operator a short summary and a secure place to review the details.
4. Compare unit, tenant, and active lease counts and total outstanding balance against the source. Use exact monetary arithmetic and reconcile to the cent. Any mismatch blocks publish. Bind approval to the reconciled staging revision and invalidate it if relevant data changes.
5. Publish approved data safely and idempotently. Pilot one facility, run in parallel with the legacy system, and cut over facility by facility. Prepare and verify a rollback plan before cutover and preserve the legacy system through sign-off.

## Background work and autonomy

- In Phases 1 and 2, use Claude with tools and keep orchestration simple. From Phase 3, introduce focused specialists only where runtime, tool scope, or failure isolation justifies it. Candidate jobs are import mapping and validation, reconciliation, and portfolio report assembly. Keep bulk parsing, counts, balances, and reconciliation deterministic in the backend.
- Give each specialist explicit inputs, minimum permissions, a structured result contract, and step and time limits. Log handoffs with the trace ID. Cap any server-side model spend and measure cost per task.
- Roll out each job from answers and suggestions through shadow mode and then approved execution. Escalate uncertainty or conflicting data to a human. Show operators the proposed action, its rationale, and recovery options where available.

## Build sequence and completion gates

| Phase | Indicative timing | Deliverable and gate |
| --- | --- | --- |
| 0 | Weeks 1–2 | Confirm assumptions, source and pilot requirements, sample data, and platform decisions. |
| 1 | Weeks 3–6 | Implement core database, login, organization and facility authorization, and hosted read-only MCP. Validate Claude reporting against synthetic data and verify isolation across organizations. |
| 2 | Weeks 7–10 | Implement confirmed greenfield setup, the first evals, and a working three-facility onboarding prototype. |
| 3 | Weeks 11–16 | Deliver secure upload and review, staged CSV mapping, validation, reconciliation, approved publish, and cutover and rollback procedures. Exercise migration with representative exports. |
| 4 | Weeks 17–22 | Implement reminder drafts and approved sends, rate proposals, and bulk review. Run shadow mode with a human acting on proposals, compare results, and harden evals. |
| Rollout | After week 22 | Complete human security review, production hosting and backup readiness, and real-data readiness before customer rollout. Prepare the customer data one-pager and migration checklist before the first customer conversation. Plan scale separately. |

## Verification and pilot metrics

- Build 30–50 realistic evaluation questions and tasks with known answers. Cover reporting, onboarding, malformed imports, permissions, refusal behavior, and instruction-like text in uploaded fields. Validate all exposed tools for cross-organization isolation. Exercise facility and role restrictions, repeated and concurrent writes, stale approvals, blocked publish on reconciliation mismatch, and disputed-account send prevention.
- Rerun relevant engineering checks for each change and the evaluation set when tools, instructions, or models change. Report what ran, pass rates, and any verification still pending. During the pilot, review a sample of real conversations weekly under the applicable privacy controls and turn recurring failures into evals.
- Pilot acceptance requires all three facilities to go live using Claude and secure links, exact migration reconciliation before go-live, at least 90% correct answers on the question evaluation set, and zero cross-organization leaks in permission tests.
- Track time to first live facility, import success and first-pass reconciliation, eval pass rate, tool error rate and calls per task, approval and override rates, human escalation, wrong answers in conversation review, and operator satisfaction.
- Cover customer ownership and export, staged migration, isolation and audit, operator control, and export and deletion on exit in the customer-facing one-pager and migration checklist.
