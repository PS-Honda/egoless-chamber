---
name: crystallized
description: Separate tested completion from independent system proof and produce a traceable delivery report.
---

# crystallized

## Two stages

- Use `Completed` and `Proven` as separate delivery states.
- Do not equate passing tests with proof of the running business flow.
- Carry the owner-locked acceptance criteria into each stage.
- Derive the test oracle from the specification and criteria, never from code.
- Use observable outcomes instead of implementation-shaped expectations.
- For each executed check, record the expected and observed result, environment, tested revision or build ID, command or run ID, raw output, and limitations.
- Never fabricate a result or label an unrun check as passed.
- Link existing CI and test evidence when it covers the criteria. For ledger-tracked work, put newly collected raw evidence in the ledger outside Git and keep findings, checks, revisions, and accessible links in `REPORT.md`.
- Preserve the item's `## PR & Security Review` section when updating delivery results.

## Completed

- Run targeted checks for the lane and any required build.
- Verify through the applicable Test Pyramid layers for the risk tier (static → unit → integration/E2E → property-based for parsers/invariants, plus formal/TLA+ for Tier 3 critical state machines), keeping check output deterministic and expected-vs-actual.
- Where applicable demonstrate that an AC-derived test fails before the fix and passes after it.
- Record the actual before and after evidence or explain why it was unavailable.
- Integrate the batch where the owner has authorized integration.
- Apply the delivery gates for the selected risk tier in `kernel/DELEGATION.md`. Tier 1 can complete with targeted and required repository checks. For Tier 2–3, use the integration and pinned review evidence already recorded for the same revision. Recheck affected scope when it changes.
- Resolve actionable findings or explicitly record their disposition.
- Mark `Completed` only after the applicable gates are satisfied.
- A blocked integration or required check leaves this stage incomplete.

## Independent proof

- Use an independent operator to exercise the delivered revision and inspect the resulting evidence. Use `ego ship-check` to reconcile locked criteria, validate file references, and render the result.
- Treat imported `proof-report.json` as self-declared. Verify the underlying run and check that the cited output supports the criterion before declaring it proven.
- Use the `proof_env` configured during `ego setup` (`local-container`, `local-device`, `staging`, or `custom`) as a starting recommendation. Match the requested proof scope and use an authorized target. Prepare independent checks while release decisions are open, and keep checks that depend on release pending.
- Exercise the actual flow using a local container, mobile emulator/simulator/physical device (`local-device`), headless browser, API smoke check, or real/staging environment as applicable.
- Verify that helper or tool output works through the business flow that consumes it.
- Use acceptance criteria to select observable assertions.
- Lock compound criteria as a parent bullet with nested required check bullets in `SPEC.md`. A simple criterion is itself the required check.
- Count a criterion as proven only when every required check passes at the claimed scope. Record each check in `proof-report.json` with its plain SPEC text, result, and raw evidence files from the tested revision. A blocked, missing, or unverified check leaves the criterion incomplete.
- Capture raw outputs and screenshots when they provide relevant evidence.
- Record per-item PASS, FAIL, or blocked with a reason.
- After rollout arrange a separate read-only real app or API check. Record the deployed revision and per-criterion result.
- For measured impact or rollout regression claims, lock a baseline or control, metric, threshold, observation window, and follow-up owner. Record the observed result and route regressions to `coring`.
- Do not claim the real system was tested when only a container or local device was exercised.

## Classification

- Use `REAL-PROVEN` when independent proof passes on the real target system.
- Use `LOCAL-CONTAINER-PROVEN` when independent proof passes on a representative local container.
- Use `LOCAL-DEVICE-PROVEN` when independent proof passes on a local mobile device, emulator, or simulator.
- Use `TEST-ONLY (blocked by external credentials)` when external credentials block system proof and only tests passed.
- Name any other blocker explicitly without mislabeling it as missing credentials.
- Record failures and untested criteria separately from these successful proof labels.
- Mark `Proven` for the scope supported by a successful real-target, container, or device proof.
- Do not upgrade test-only evidence to Proven.
- Do not assume `ego ship-check` exists or succeeded: capture actual output.

## Delivery report

- For small completion reports, use a short entry in the tracked `REPORT.md` or the existing issue or PR. Put the verdict first and link criteria, results, limits, and the checked revision. Use `ego ship-check` for independent proof and share its generated read-only Delivery Report or Evidence page when a browser view helps the audience. Use `--locale th` or `--locale en` as needed.
- In milestone reports, map business goals and criteria to proof classifications, link canonical evidence with environment and revision, and record outstanding specification updates. Keep private proof out of Git and hand the milestone to `condensed` for reconciliation.
