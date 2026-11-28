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
- Record the environment, revision, commands, results, and limitations.
- Never fabricate a result or label an unrun check as passed.
- Keep working evidence in the external context ledger.

## Completed

- Run targeted checks for the lane and its required build.
- Where applicable demonstrate that an AC-derived test fails before the fix and passes after it.
- Record the actual before and after evidence or explain why it was unavailable.
- Integrate the batch where the owner has authorized integration.
- Run the full suite once after batch integration.
- Complete the combined standards/spec and security `pressuring` review.
- Resolve actionable findings or explicitly record their disposition.
- Mark `Completed` only after the applicable gates are satisfied.
- A blocked integration or required check leaves this stage incomplete.

## Independent proof

- Run `ego ship-check` independently against the delivered revision.
- Exercise the actual flow using a local container and headless browser or API smoke check as applicable.
- Use the real environment when available and appropriate.
- Verify that helper or tool output works through the business flow that consumes it.
- Use acceptance criteria to select observable assertions.
- Capture raw outputs and screenshots when they provide relevant evidence.
- Record per-item PASS, FAIL, or blocked with a reason.
- After rollout arrange a separate read-only real app or API check.
- Do not claim the real system was tested when only a container was exercised.

## Classification

- Use `REAL-PROVEN` when independent proof passes on the real target system.
- Use `LOCAL-CONTAINER-PROVEN` when independent proof passes on a representative local container.
- Use `TEST-ONLY (blocked by external credentials)` when external credentials block system proof and only tests passed.
- Name any other blocker explicitly without mislabeling it as missing credentials.
- Record failures and untested criteria separately from these successful proof labels.
- Mark `Proven` only for the scope supported by a successful real or container proof.
- Do not upgrade test-only evidence to Proven.
- Do not assume `ego ship-check` exists or succeeded: capture actual output.

## Delivery report

- Use `templates/delivery-report/report.template.html` for a read-only milestone report.
- List work tasks and their outcomes.
- Map business goals and acceptance criteria to proof classifications.
- Link evidence artifacts with environment and revision.
- Record living specification updates or outstanding sync work.
- Refresh the report title, verdict, and key facts at the top on update.
- Use the configured `report_theme` (light paper styling by default), neutral third-person language, and no CDN.
- Keep private proof artifacts out of shared product repositories.
- Link the canonical evidence rather than duplicating findings.
- Hand the milestone to `condensed` for specification reconciliation.
