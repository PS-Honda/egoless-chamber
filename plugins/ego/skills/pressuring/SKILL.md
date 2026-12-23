---
name: pressuring
description: Review a proposed contract or delivered change in an independent context without author bias.
---

# pressuring

## Select review scope

- Use the risk gates in `kernel/DELEGATION.md`. Tier 1 closes with targeted and repo checks (no `pressuring` unless required). Tier 2 gets one focused post-batch review at `medium` effort. Tier 3 gets a fresh pre-lock check plus a broader `high`/`max` post-batch review of affected risk boundaries.
- **Stateless Judge authority:** An orchestrator cannot self-override a `changes requested` blocker. Fix the issue and recheck the affected scope with new raw evidence, or escalate the trade-off to the owner. Enforce Tier 2/3 verdicts with `ego item gate <slug> --review`.
- A micro-audit after each lane or round reviews only that round's diff with moderate effort, so the final review stays small. Record it like any other review.
- Resolve `ego route blind_review --json` and pin a suitable bound reviewer. For Tier 2, start with focused scope and moderate effort where the harness supports it, even if the route suggests maximum effort. Use deeper effort for Tier 3 or a named unresolved risk that needs it. Check the actual model and effort when available and record material escalation.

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
- Expose contradictions and unverified claims in the proposed boundaries, including negative claims ("no callers", "unused", "owned by repo X") and unprobed external infra-boundary assumptions (LB/TLS/ingress/DNS/redirects) — require runtime evidence or an explicit `UNVERIFIED` tag.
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
- Check for real-use cases the spec missed that have no blocker at a flow seam, and for downstream handling that duplicates what an upstream blocker already guarantees.
- Check test proportion: seam blockers and branches are covered, and three or more cases with the same arrange-act-assert shape are a data-driven test.
- Use concrete locations (`path:Lstart-Lend`), severity (`must-fix`, `should-fix`, `nice-to-have`), trigger, smallest fix, impact, and evidence for each actionable finding; check that generated outputs match their sources.
- Block on evidence that the diff violates an agreed criterion or required gate, introduces or worsens material harm, or newly exposes an existing issue on the changed path. Block when a required check lacks evidence and release depends on it. Record unchanged legacy debt as a follow-up unless an applicable gate requires remediation. State impact and evidence before requesting a fix.
- Do not infer correctness from the author claiming success.

## Post-batch specification axis

- Compare observable behavior with locked acceptance criteria only.
- Trace each criterion to the delivered artifact and relevant raw evidence.
- Check test expectations against the specification, not implementation details.
- Check that tests would fail for the original defect and cover important error paths, boundaries, and retries.
- Identify missing paths, contradictory behavior, and unsupported claims (especially code-only negative claims about callers/usage lacking runtime proof or `UNVERIFIED` tag).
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
- After each Tier 2–3 post-batch review, record the current results with `ego item review <slug> --summary-file <json>` for the resolved item. Use a temporary JSON file with `pr` (`approved`, `changes requested`, or `not assessed`), `security` (`no findings`, `changes requested`, or `not assessed`), and string arrays `reviewed`, `open`, and `evidence`. Add an optional `findings` array of `{path, severity, summary, startLine?, endLine?, evidence?, status?}` (`severity`: `must-fix`, `should-fix`, `nice-to-have`; `status`: `open`, `fixed`, `intended`, `false-positive`, default `open`) to keep line-anchored findings in the report without opening a PR. Keep rejected findings with `intended` or `false-positive` so later rounds do not repeat them without a new concrete case. Include only current refs, open blocker or decision IDs, and evidence links. Use empty arrays for no open IDs or evidence. Qualify refs by repo for cross-repo scope or link the pinned diff list for a large batch.
- The command replaces the item's `## PR & Security Review` section. Keep prior rounds and detailed findings in PR threads or item evidence. If the command fails, report the failure and leave the report for retry.
- State missing evidence and remaining limits explicitly.
- Do not call work Proven; independent runtime proof belongs to `crystallized`.

## Present the results

- Start with the smallest view that makes the findings and next decisions clear. Use compact Markdown for a short review, a before/after view for changed behavior, or an option comparison for a tradeoff. Use an optional matrix when shared axes such as findings by repo, scenario, or release make differences easier to scan. Link all views to the same reviewed refs and evidence.
- Keep original priority, latest verified status, and a short impact reason visible as separate facts. Mark a status unverified if evidence for the latest head is missing. Within a priority, surface open items before resolved ones.
- When using `pick-and-paste`, keep matrix cell labels short, omit unaffected cells, and put evidence details in the expansion. Link answers only to open decisions. Record settled decisions in `decided`. A read-only matrix can have empty `sections` and `items`. Use audience-specific wording, `meta.locale`, and `meta.labels` as appropriate.
