# {{item}}

## Risk tier

<!-- Select one before locking:
- Tier 1: isolated, reversible change with clear checks.
- Tier 2: multi-component or nontrivial integration; requires integration suite + post-batch pressuring review.
- Tier 3: auth/permissions, secrets/sensitive data, data integrity/migrations, irreversible or broad architectural impact; requires fresh-context pre-lock contract review + post-batch review + independent proof. -->

## Goal and scope

<!-- Describe the outcome, included behavior, exclusions, and dependencies. State why code is needed rather than deleting code, configuring, or reusing an existing flow. -->

## Behavior and interfaces

<!-- Record the main flow, failure behavior, data and integration contracts. For multi-step, stateful, or cross-component flows, add a small diagram or link the flow in DDD.md. Triage missed real-use cases as Support, Block at seam (name the seam), or Skip. -->

## Acceptance criteria

<!-- Add one list entry per locked criterion. Use a stable ID such as AC-1 followed by a colon and the observable outcome. For a compound criterion, add a nested bullet for each required check. -->

## Decisions and constraints

<!-- Link owner decisions, boundaries, and unresolved questions. -->
