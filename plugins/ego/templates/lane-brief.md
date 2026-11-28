# Lane Brief: <scope>

## Goal and boundaries
- Owner goal: <observable outcome>
- Risk tier: <1 | 2 | 3>; pre-implementation `pressuring` check: <result or N/A>
- Owned paths: <verified paths>
- Forbidden paths and unrequested extras: <explicit exclusions>
- Baseline revision and worktree: <verified values>

## Verified facts
| Claim: path, type, limit, or existing behavior | Code location and verification |
| --- | --- |
| <claim> | <path:line and observation> |

## Locked acceptance criteria
1. <observable criterion and spec source>
2. <observable criterion and spec source>

## Execution and checks
- Implement only the owned scope; do not add unrequested features or refactors.
- Tests derive their expected results from the locked criteria, not the implementation.
- Targeted fail-to-pass check: <command and baseline method, or reason unavailable>
- Targeted tests and build: <commands>
- Worktree safety: inspect baseline without stash; remove any symlinks/junctions safely before `git worktree remove --force`.
- Commit policy: <one squashed conventional commit if authorized; otherwise no commit>

## REPORT.md evidence format
- Scope and revision: <paths and commit/tree>
- Acceptance criteria: <criterion → result → evidence>
- Commands: <exact command → PASS/FAIL/NOT RUN and relevant output or reason>
- Changes: <concise description>
- Risks, blockers, and deviations: <facts or none>
- Lane wall-clock time: <start, end, elapsed, and time zone>
