# Build or reuse

Use before locking a spec and again when `grounding` slices work. Goal: under-engineer on a solid base. The normal flow and the branches a typical person would take must work; everything else is sealed at a seam, not handled everywhere.

## Decision ladder

Stop at the first rung that fully solves the need.

1. **Necessity:** What happens if nothing is built? Can the need be met by deleting code, changing config, using an existing flow, or changing a process or document?
2. **Existing code:** Search the repo on two axes and record the hits.
   - Functional match: a helper, component, or pattern that does a similar job.
   - Domain match: the same business rule, entity, or flow already implemented elsewhere.
3. **Standard library or platform feature.**
4. **Already-installed dependency** (`package.json`, `*.csproj`, `pyproject.toml`, lockfiles).
5. **New dependency**, only if the fitness check below passes. Never add one to save a few clear lines.
6. **Minimal new code** that satisfies the locked criteria.

## Dependency fitness

Judge activity and patch cadence against the nature of the feature. Infrequent releases are not a defect on their own.

| Feature nature | What to expect |
| --- | --- |
| Stable, bounded utility (math, pure formatting, self-contained algorithm) | Wide adoption, stable API, no open critical advisories. Few patches is normal. |
| Security, protocol, or runtime-bound (auth, crypto, HTTP, ORM, web framework, cloud or OS SDK) | Active maintenance, fast advisory fixes, support for the current runtime. |

Also check license, transitive dependency weight, and how many maintainers keep it alive. Verify with the registry or repository, not memory.

## Margin and edge cases: triage by seam

Target the cases the spec, BRD, or its author missed in real use, not every case in a textbook. Sort each into one bucket.

| Bucket | Meaning | Action |
| --- | --- | --- |
| Support | Normal flow and the branches an ordinary person takes | Build and test. |
| Block at seam | Realistic, could corrupt data or confuse a person, but a full fallback is not worth it | Add one explicit fail-fast guard at the upstream seam (entry point, precondition, state transition) with a clear message or state. Downstream code stays small. |
| Skip | Hypothetical, or already sealed by an upstream blocker | Note it in one line so reviewers do not raise it again. |

Chain blockers along the flow so each seam closes its own cases. Downstream code then needs no duplicate defensive handling. Name the seam that owns each blocked case in the spec or lane brief.

## Unit test proportion

- Test: branching logic and invariants, state transitions, flow-seam blockers, parsers, money or security rules, boundary, error and retry paths, and bug regressions. Derive expectations from the locked criteria.
- Skip a dedicated test for pass-through wiring that types or an integration test already cover.
- Collapse into a data-driven dataset (`test.each`, `[Theory]`, `pytest.mark.parametrize`) when three or more cases share the same arrange-act-assert shape and differ only in input, expected result, or label. Keep separate tests when setup, mocks, or the behavior path differ.

## Alternative proposal

If this analysis shows the change is unnecessary, a smaller or reused path exists, or an upstream blocker is better than downstream handling, send the lead or planner a short proposal: option, reason, effect on criteria and risk. Do not change locked scope silently.
