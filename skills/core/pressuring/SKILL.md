---
name: pressuring
description: Review a proposed contract or delivered change in an independent context without author bias.
---

# pressuring

## Independence

- Start a fresh reviewer context with no implementation history.
- Keep developer logs, handoffs, author summaries, and implementation transcripts out of the reviewer context.
- Do not use the implementation author as the independent reviewer.
- Choose a different model family when available. Use a different harness or fresh session when needed and record the available level of independence. Verify the actual pair used for implementation and review, including any fallbacks.
- Keep identity and model preference out of the assessment.
- Judge evidence and contract outcomes, not private execution steps.
- Treat a missing input as a limit, not an invented fact.

## Pre-implementation Tier 3

- Run this check before implementation for Tier 3 work.
- Use the proposed contract and raw design artifacts as the review target.
- Identify security, data integrity, irreversible, and broad architectural risks.
- Check whether acceptance criteria cover observable outcomes.
- Expose contradictions and unverified claims in the proposed boundaries.
- Identify failure modes and unsafe recovery paths.
- Assess whether a smaller design can satisfy the same goal.
- Return findings before the implementation contract is locked.
- The owner resolves required decisions; a recommendation is not a decision.

## Post-batch standards axis

- Review the combined batch after integration and the required suite.
- Brief the fresh reviewer with exactly three inputs: the combined diff pinned by full base and head commit IDs for each reviewed changeset, the locked `SPEC.md`, and raw check outputs on those heads. Give the reviewer access to inspect the pinned source and applicable repository standards.
- Record the reviewed head with both verdicts. After a fix changes the head, recheck the affected scope using the updated pinned diff, locked spec, and raw evidence for the new head.
- Check applicable engineering and repository standards.
- Inspect boundaries, error handling, idempotence, and recovery.
- Look for silent fallback, hidden failures, and symptom-only repairs.
- Check changed comments and docs against behavior. Check whether new types enforce the invariants callers rely on.
- Check unnecessary flags, abstractions, and unrequested additions.
- Check that generated outputs have appropriate sources.
- Use concrete locations and evidence for each actionable finding.
- Do not infer correctness from the author claiming success.

## Post-batch specification axis

- Compare observable behavior with locked acceptance criteria only.
- Trace each criterion to the delivered artifact and relevant raw evidence.
- Check test expectations against the specification, not implementation details.
- Check that tests would fail for the original defect and cover important error paths, boundaries, and retries.
- Identify missing paths, contradictory behavior, and unsupported claims.
- Do not invent new scope or treat a question as a locked requirement.
- Record any criterion that cannot be assessed.
- Classify findings by impact and describe a reproducible trigger.
- Separate verified defects from uncertainty.

## Security and handoff

- Perform a security review of the combined diff.
- Inspect trust boundaries, access control, secrets, and data exposure as applicable.
- Trace changed data across files from external input to the authorization check and the operation it reaches.
- Check dangerous failure and recovery behavior.
- Report location, impact, evidence, and a concrete corrective direction.
- Avoid personal judgments and comments about the author.
- Return findings to the lead for resolution and recheck affected changes.
- Record a no-findings result only for the reviewed scope.
- For Tier 2–3, record separate PR and security verdicts with reviewed scope and any skipped checks.
- After each Tier 2–3 post-batch review, update the resolved ledger item's `REPORT.md` under `## PR & Security Review`. Add the section if missing and replace its contents each round. Keep the two latest verdicts, reviewed PR or commit range, open blocker or decision IDs, and evidence links. Use one report per item across repo layouts. Qualify refs by repo for cross-repo changes or link to the pinned diff list for a large batch. Keep detailed findings and prior rounds in PR threads or item evidence.
- State missing evidence and remaining limits explicitly.
- Do not call work Proven; independent runtime proof belongs to `crystallized`.
