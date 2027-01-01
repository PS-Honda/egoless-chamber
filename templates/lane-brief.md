# Lane Brief: <scope>

## Goal and boundaries
- Owner goal: <observable outcome>
- Risk tier: <1 | 2 | 3>; pre-implementation `pressuring` check: <result or N/A>
- Owned paths: <verified paths>
- Forbidden paths and unrequested extras: <explicit exclusions>
- Baseline revision and worktree: <verified values>
- Other places that show or store the same data: <screens, documents, history, exports, or none found and how it was searched>

## Verified facts
| Claim: path, type, limit, or existing behavior | Evidence class (`code` / `git` / `runtime` / `doc` / `UNVERIFIED`) | Code location and verification |
| --- | --- | --- |
| <claim> | <code | git | runtime | doc | UNVERIFIED> | <path:line and observation> |

Code-only negative claims about callers, live traffic, or repo ownership must be tagged `UNVERIFIED` until backed by `runtime` evidence. Record prior art (functional and domain matches, platform feature, installed dependency) and the upstream seam that blocks each margin case.

## Locked acceptance criteria
1. <observable criterion and spec source>
2. <observable criterion and spec source>

## Execution and checks
- Implement only the owned scope; do not add unrequested features or refactors.
- Tests derive their expected results from the locked criteria, not the implementation.
- Targeted fail-to-pass check: <command and baseline method, or reason unavailable>
- Targeted tests and build: <single-step, fast, deterministic commands — no manual login/service start; isolate from host config>
- Static & property checks (when applicable): <commands or N/A>
- Test normal flow, reachable branches, and seam blockers; skip pass-through wiring; collapse three or more cases with the same arrange-act-assert shape into a data-driven test.
- If a smaller, reused, or upstream-blocker path exists, send an alternative proposal to the lead instead of changing locked scope.
- Worktree safety: inspect baseline without stash; remove any symlinks/junctions safely before `git worktree remove --force`.
- Commit policy: <one squashed conventional commit if authorized; otherwise no commit>

## REPORT.md evidence format
- Scope and revision: <paths and commit/tree>
- Acceptance criteria: <criterion → result → evidence>
- Commands: <exact command → PASS/FAIL/NOT RUN and relevant output or reason>
- Changes: <concise description>
- Risks, blockers, and deviations: <facts or none>
- Alternative proposals: <proposal with criteria impact, or none>
- Lane wall-clock time: <start, end, elapsed, and time zone>
