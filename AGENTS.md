# Codex project instructions

For every request that would change this project, complete the following workflow before writing any project files, including code, tests, configuration, documentation, and plan files.

1. **Load all three skills in Codex.** Use Ponytail to find the smallest complete change, Karpathy Guidelines to surface assumptions and define verifiable outcomes, and the relevant Superpowers skills to investigate and plan. If any required skill cannot be loaded, name it in chat and pause. Keep the roadmap and the in-chat build walkthrough aligned.
2. **Investigate read-only.** Use the user's original *Agentic SaaS for Storage Operators Build Plan* and subsequent decisions in chat as product context. Confirm the current phase and inspect affected entry points, callers, and tests. Verify key assumptions against the repository or authoritative documentation. For authentication or authorization changes, trace identity and access checks through the normal entry point.
3. **Share the full plan in the current chat.** State the requested outcome, proposed changes, affected components, and unresolved decisions. Give each requirement a check with an expected result and organize implementation into verifiable milestones. Keep the plan in chat.
4. **Proceed within the agreed roadmap.** The user authorized implementation without separate approvals for each stage. Continue after sharing the stage walkthrough. Bring material scope, sequence, or approach changes back for approval and keep the no-cost constraint.

## Stay on track during implementation

- Read [ROADMAP.md](ROADMAP.md) before planning or resuming a build stage. Update its checklist at each milestone with verified results and any remaining gaps.
- Use the approved chat plan as the baseline. At each milestone, compare the actual diff and check results with the approved requirements. Record completed work, evidence, decision rationale where it matters, and the next step in a short chat checkpoint. Keep unrelated changes out of the diff.
- After a context reset, interruption, or handoff, recover the approved plan and latest checkpoint. Inspect the actual workspace and reconcile completed, partial, and pending work before editing. If the approved plan cannot be recovered, pause and confirm it with the user in chat.
- At completion, account for each approved requirement with an observed result or an explicit gap. Run the agreed checks through the normal entry points where feasible. Name any checks that could not run and give the reason.

## Teach as you build

- At each meaningful milestone, explain the relevant code or design in chat. Show how it works through the real entry point, why the important choices were made, and how the user can verify the behavior. Use a concrete example and point to the relevant code or test where useful.
- Treat verified behavior and the walkthrough as part of the deliverable. Explain consequential tradeoffs, edge cases, and what the checks demonstrate.

## Write in everyday English

- Answer the question first. Use short sentences, ordinary words, and natural contractions. Write as you would speak to a colleague or an operator.
- Give a simple question a simple answer. Use tables and headings when they help someone compare information or act. Leave tool names, raw responses, and process details out unless the reader asks for them.
- When a facility lookup returns no visible record, use only “I can't provide that information.” Use the same reply for restricted and unknown facilities.
