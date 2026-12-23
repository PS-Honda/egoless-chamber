---
name: coring
description: Reproduce a failure and establish its cause before applying and verifying a focused repair.
---

# coring

## Establish the failure

- Capture the reported symptom and expected behavior.
- Locate the relevant acceptance criterion or observable contract.
- Inspect the environment and revision without changing the baseline.
- Build the smallest repeatable reproduction that reaches the failure.
- Record inputs, commands, actual output, and expected output.
- Separate observed facts from hypotheses.
- If reproduction is blocked, state the blocker and continue safe investigation.
- Do not claim an unobserved failure or invent output.

## Trace the execution

- Follow the actual path from entry point to failed boundary.
- Inspect relevant state changes and data transformations.
- Use targeted instrumentation or existing logs when needed.
- Compare competing hypotheses against observed timeline and artifacts; eliminate unsupported explanations before editing.
- Identify the earliest incorrect condition that explains the symptom.
- After two failed repair attempts on the same symptom, stop guessing: run `ego route stuck_escalate --json` and apply [causal inquiry](../ambient/references/causal-inquiry.md) with raw logs.
- Check the callers and constraints that make that condition possible.
- Prove why the observed failure follows from the cause.
- Avoid speculative measurement tasks when real execution can answer the question.
- Record decisive evidence in the tracked item or in the existing issue or PR for an isolated Tier 1 repair.

## Design the repair

- Choose the smallest change that corrects the demonstrated cause.
- Preserve clean seams and make failures explicit.
- Do not swallow errors or silently substitute a fallback.
- Do not patch only a downstream symptom.
- Avoid adding a speculative configuration switch.
- Account for retries, partial failure, and recovery when relevant.
- Check whether the same cause affects neighboring paths.
- Keep unrelated refactors and unrequested features out of scope.

## Verify

- Derive expected behavior from the specification or acceptance criteria.
- Where practical show a targeted regression check failing before the fix.
- Apply the fix and run the same check again.
- Run the relevant targeted tests and build.
- Exercise the consuming business flow when a helper or tool is involved.
- Capture actual commands and outcomes without embellishment.
- Distinguish a test pass from independent runtime proof.
- Escalate unresolved uncertainty instead of masking it.
- Use `pressuring` and `crystallized` where the delivery contract requires them.

## Communicate

- Lead status and incident updates top-down: affected scope/impact first, fixed vs. remaining progress count second, one-line root cause third, and reproduction/fix details last.
- Describe the symptom, root cause, and causal evidence.
- Explain why the repair addresses that cause.
- List meaningful checks and any remaining limitations.
- Report the affected scope rather than blaming an author.
- Record lessons as a durable structural change when justified.
- Update canonical state and link evidence once.
- Route milestone specification changes to `condensed`.
- Select subsequent work by the owner goal.
