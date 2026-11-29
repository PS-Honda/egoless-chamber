---
name: condensed
description: Reconcile living specifications and compact the external work ledger after delivery.
---

# condensed

## Start from evidence

- Run after a milestone or a material delivery change.
- Read the locked criteria, integrated change, and proof evidence.
- Distinguish demonstrated behavior from intended behavior.
- Record unmet criteria and unresolved decisions honestly.
- Do not infer approval from a question or silence.
- Keep recommendations separate from owner-locked decisions.
- Choose the next action from the owner goal.
- Keep private operational artifacts out of Git history.

## Living specification

- Update the DDD-Lite model to match established system behavior.
- Reconcile bounded contexts, domain language, and invariants.
- Update Tech Design for changed components, seams, and failure handling.
- Update the QA Baseline with behavior and boundaries supported by the specification.
- Trace acceptance criteria to tests and proof where available.
- Preserve important decisions and their rationale.
- Mark open gaps rather than writing intended behavior as established fact.
- Use neutral third-person language in formal and team documents.
- Cross-link the canonical documents instead of copying findings.
- Export stakeholder-ready content only when requested or appropriate.

## Rolling ledger

- Keep active work under `items/<type>-<slug>/` in the resolved ledger.
- Keep `STATUS.md` under 100 lines.
- Put current status, verdict, and key facts at the top.
- Link active scope, owners, decisions, and evidence from the status.
- Summarize completed material in `SUMMARY.md`.
- Move superseded private records into `archive/<YYYY-MM>/`. In repo storage, keep handoff history available through the shared summary and Git.
- Preserve links or a mapping so evidence remains discoverable.
- Do not discard unresolved decisions or audit evidence.
- Consolidate stale copies so readers find one canonical account.
- Keep concurrent owners and work items isolated.

## Cross-project Core Memory triage

- Review lessons for applicability beyond the current project.
- Promote only durable, general engineering rules to Core Memory.
- Keep project-specific and work-pack practices in their appropriate local context.
- Record the evidence and scope behind a candidate rule.
- Check for duplicates or conflict with existing policy.
- Never turn a recommendation into an owner decision without authorization.
- Encode repeatable safety constraints in deterministic structure when practical.
- Avoid speculative flags and process that does not serve an observed need.
- Follow applicable authorization and writable-path boundaries for memory changes.

## Finish

- Report which living specifications were updated.
- Link the canonical proof and any remaining blocked criteria.
- State whether ledger compaction or memory triage was performed.
- Do not claim a sync that was not done.
- Use the configured `report_theme` (light paper styling by default) for shared reports.
- Refresh title, verdict, and fact boxes when updating a status page.
- Keep archived material out of active reading paths.
- Make the next owner-priority action visible.
