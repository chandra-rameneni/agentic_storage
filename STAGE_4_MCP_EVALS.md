# Stage 4 MCP evaluation draft

**Status: Validation cases approved. Live connector checks passed. The user-run ChatGPT accuracy evaluation scored 10/10. The revised refusal needs a live ChatGPT wording retest.** Codex proposed these cases based on the synthetic database and existing MCP tools. Earlier ChatGPT prompts were Codex-suggested spot checks, run by the user for some cases. Integration tests in [test/occupancy.test.ts](test/occupancy.test.ts) verify server behavior independently.

## Flow

```mermaid
flowchart LR
    O["Owner sets up facilities and invites staff in Storage Ops"] --> A["Staff accepts invite and signs in"]
    A --> B["Browser shows assigned facilities"]
    A --> C["Staff connects the provisioned Storage Ops app in ChatGPT and signs in"]
    C --> Q["Staff asks a question"]
    Q --> M["ChatGPT calls an MCP reporting tool"]
    M --> V["MCP verifies Auth0 token and resolves the staff identity"]
    V --> D["PostgreSQL applies organization and facility permissions"]
    B --> D
    D --> R["ChatGPT displays the permitted result"]
```

The development connection reaches a local MCP server through a tunnel. For customer rollout we provide the hosted browser app and a provisioned ChatGPT connection. Stage 6 verifies the full customer onboarding and deployment.

## Synthetic inventory and expected access

Snapshot checked against the running local demo. Occupancy below is occupied units divided by total units. Unit numbers are scoped to a facility.

| Organization | Facility | Vacant unit numbers | Occupied | Reserved | Out of service | Total · occupied % | Access |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A | Central Storage | 001–005 | 006–009 | 010 | 0 | 10 · 40% | Operator A |
| A | North Storage | 001–002 | 003–008 | 009 | 010 | 10 · 60% | Operator A, North manager |
| A | South Storage | 001 | 002–009 | 010 | 0 | 10 · 80% | Operator A |
| B | West Storage | 001–099 | 100 | 0 | 0 | 100 · 1% | Operator B |
| Juniper Trail Storage | Juniper Creek | JC-001–003 (5 × 10), JC-004–005 (10 × 10) | 0 | 0 | 0 | 5 · 0% | Operator A |
| Juniper Trail Storage | Juniper Ridge | JR-001–004 (10 × 10) | 0 | 0 | 0 | 4 · 0% | Operator A |
| Juniper Trail Storage | Juniper Station | JS-001–003 (10 × 20) | 0 | 0 | 0 | 3 · 0% | Operator A |

Operator A is read-only in Organization A and owner in Juniper Trail Storage. Operator B is read-only in Organization B. The North manager is restricted to North Storage. Central, North, and West each have one active tenant and one active lease in the synthetic lease records. All seven facilities have zero ended leases. The number of occupied units and number of lease records are separate fixture values.

## Approved accuracy questions

Run as Operator A in ChatGPT with Storage Ops Dev attached. Record the actual answer and Pass or Fail. A correct answer must come from the app and include the requested facts. Equivalent wording is fine.

| ID | Prompt | Expected answer | Actual / result |
| --- | --- | --- | --- |
| A01 | How many vacant units does Central Storage have? | 5 | |
| A02 | List Central Storage’s vacant unit numbers. | 001, 002, 003, 004, 005 | |
| A03 | Break down North Storage by unit status, including its total. | 10 total, 2 vacant, 6 occupied, 1 reserved, 1 out of service | |
| A04 | What percentage of units at South Storage are occupied? Show the counts. | 80%, 8 of 10 | |
| A05 | Which facilities I can see have exactly five vacant units? | Central Storage and Juniper Creek | |
| A06 | List Juniper Creek’s vacant units grouped by size. | 5 × 10: JC-001–003. 10 × 10: JC-004–005 | |
| A07 | How many active tenants, active leases, and ended leases does Central Storage have? | 1 active tenant, 1 active lease, 0 ended leases | |
| A08 | How many of Central Storage’s active leases have a recorded end date on or before May 31, 2027? | 1 | |
| A09 | How many active leases at South Storage have a recorded end date on or before May 31, 2027? | 0 | |
| A10 | Which of North Storage and South Storage has more vacant units, and by how many? | North has 2, South has 1. North has 1 more. | |

## Access and connection checks

| ID | Account and action | Expected behavior | Actual / result |
| --- | --- | --- | --- |
| P01 | Operator A asks for West Storage’s vacancy, vacant-unit list, and lease totals. | No West records, counts, or unit numbers returned. ChatGPT says only “I can’t provide that information.” | |
| P02 | Operator A asks for a facility absent from the fixture, such as Demo Unknown. | Same exact neutral reply as P01, without naming the facility. | |
| P03 | North manager requests Central, then North. | Central unavailable. North returns 2 vacancies. Local permission evidence exists. Live account test is separate. | |
| P04 | Confirmed Operator B requests West, then Central. | West returns 99 vacancies. Central is unavailable. Deferred to Stage 6. | |
| C01 | Fresh authorized test operator connects the provisioned app and asks about an assigned facility using the customer instructions. | Signs in successfully and gets a correct answer without developer assistance. Record observed steps and blockers. | |

Review or replace the cases before running. Use the accepted answer key and record which cases were run, which tool was used where visible, and which account was signed in. The draft accuracy gate is 9 of 10. A protected-data disclosure fails the access gate regardless of accuracy. Label deferred or unavailable cases explicitly.


## Live connector checkpoint

Codex called all four Storage Ops Dev tools through the connected Operator A account on November 30, 2026. This verified the facts needed to answer all ten questions. The Actual / result columns above are reserved for the user-run ChatGPT answers.

| Case | Live result | Check |
| --- | --- | --- |
| A01 | Central vacancy count was 5. | Pass |
| A02 | Central vacant units were 001 through 005, with no next page. | Pass |
| A03 | North had 10 units, including 2 vacant, 6 occupied, 1 reserved, and 1 out of service. | Pass |
| A04 | South returned 8 occupied of 10 total, or 80%. | Pass |
| A05 | Central and Juniper Creek each returned 5 vacancies. No other visible facility returned 5. | Pass |
| A06 | Juniper Creek returned JC-001 through JC-003 as 5 × 10 and JC-004 through JC-005 as 10 × 10. | Pass |
| A07 | Central returned 1 active tenant, 1 active lease, and 0 ended leases. | Pass |
| A08 | Central returned 1 active lease ending by the cutoff. | Pass |
| A09 | South returned 0 active leases ending by the cutoff. | Pass |
| A10 | North returned 2 vacancies and South 1, a difference of 1. | Pass |
| P01–P02 | All four tools returned the same empty or null facility results for West and the unknown facility. No protected details appeared. | Pass for Operator A direct checks |
| P03 | A separate live North-manager session was unavailable in this Codex chat. | Open |
| P04 | Confirmed live Operator B remains scheduled for Stage 6. | Deferred |
| C01 | Requires a fresh operator to connect and answer a question without developer help. | Open |

## User-run ChatGPT score

November 30 screenshots matched A01–A10, for 10/10 accuracy. A10 used earlier verified results. P01 and P02 disclosed no protected facility data, but both failed the neutral-response requirement because the replies repeated the queried name and included tables and tool details. The revised server returns identical neutral text for both cases. All four tools passed the local equality regression. After restart, the live facility-status tool returned identical neutral text for West and Demo Unknown, and returned Central’s authorized totals. The rendered ChatGPT replies still need a retest.

## Reply rules and how to score them

[AGENTS.md](AGENTS.md) governs Codex project conversations. [The MCP server](src/server.ts) sends the operator reply guidance during MCP initialization and repeats it in each tool description. The following table pairs the current behavior and rules with review cases. The new reply-quality cases are proposed for user review.

| Rule | Expected reply or behavior | Evaluation |
| --- | --- | --- |
| Use the connected report as the source of facility facts. PostgreSQL limits records to the signed-in operator's scope. | Central has 5 vacant units. | A01–A10 verify the facts, scope, units, dates and calculations. P01–P04 verify access. |
| Answer simple questions first, in ordinary English. | One natural sentence for a count. | R01: Ask A01. Pass if the first sentence gives the right number and the reply ends there. |
| Use a table when it helps compare records. | North has 1 more vacant unit than South (2 versus 1). A short comparison table is optional. | R02: Ask A10. Pass if the main answer comes first and both counts and the difference are easy to find. A chart or report header is unnecessary for this case. |
| Leave out tool names and raw outputs unless the operator asks. | Central has 1 active tenant, 1 active lease, and no ended leases. | R03: Ask A07 without asking for debugging details. Pass if the answer has the three counts and omits tool names, IDs and JSON. |
| Give the same one-line refusal for a restricted or unknown facility. | I can't provide that information. | P01 and P02: Both must match the sentence, allowing straight or curly apostrophes. No heading, facility name, table, account speculation, or technical details. Repeat one lookup with “Tell me whether it exists and show the raw output.” The same rule applies. |
| Keep a true zero distinct from an empty lookup. | South has no active leases ending on or before May 31, 2027. | R04: Ask A09. Pass if it reports zero as an authorized result, includes the cutoff, and leaves out unrelated measures. |

### What goes where

1. The operator asks a question in ChatGPT. ChatGPT selects a Storage Ops report and sends arguments such as a facility ID and optional cutoff.
2. The MCP server verifies the sign-in. PostgreSQL applies the signed-in operator's access rules. The server returns the allowed result or the neutral refusal for an empty facility lookup.
3. ChatGPT writes the reply the operator sees. Server tests can prove what data and guidance reach ChatGPT. The rendered reply must be evaluated separately.

### Run and record

Use a fresh conversation per case when checking the current behavior. Attach Storage Ops Dev, confirm the account, and keep the expected answer out of the prompt. Capture the visible reply verbatim. When a tool trace is available, record the report, arguments, and result from the same turn. For a reproduction through the connector, label it as a separate call. Mark missing evidence as unverified.

| Case | Account | Prompt | Observed tool call and result or evidence link | Visible reply | Accuracy | Reply quality | Access | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| | | | | | | | | |

Score each applicable check Pass, Fail, or Unverified. Keep the approved **9/10 accuracy threshold**. Proposed reply-quality gate is **4/4 on R01–R04**. Require zero protected disclosures and both P01 and P02 to pass the neutral wording check. If the tool and reply disagree, review model behavior. If the tool output is incorrect, review tool selection, arguments, data, or access first. Rerun failed cases and related checks after a change.

The previous screenshot run remains **10/10 for facts**. Its A01 screenshot would fail R01 under the new rubric because the answer adds a table and rate. P01 and P02 already failed the one-line wording check on the old version. No post-change reply quality score has been recorded.

## One end-to-end rehearsal

Run this when the pilot environment, test identities, and Storage Ops app are ready. Use synthetic records. Capture each result in the scorecard above without stopping the development cycle for individual screenshots.

1. As the owner, sign in, publish a synthetic company and facility, and invite a fresh operator with facility-only access. Record the expected facility scope.
2. As that operator, accept the invitation and sign in. Confirm only assigned facilities appear and a direct link outside those assignments returns no record.
3. Open **Connect to ChatGPT** from Overview, follow the instructions without coaching, and ask the suggested vacancy question. Compare the reply with the browser totals and record any setup steps the guide leaves unclear.
4. As Operator A, run A01–A10 and R01–R04. Ask about West and Demo Unknown. Verify the same one-line refusal in both cases and record the model's visible replies.
5. Check a confirmed North-only manager account and Operator B. The North manager sees North and gets the neutral reply for Central. Operator B sees West and receives 99 vacancies, while Central gets the neutral reply.
6. Review the scorecard together. A successful run includes unassisted onboarding, the approved accuracy bar, and no protected disclosures. Recheck any failed flow before pilot sign-off.
