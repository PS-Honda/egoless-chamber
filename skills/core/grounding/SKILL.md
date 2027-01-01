---
name: grounding
description: Isolate, brief, and integrate bounded work using a context ledger.
---

# grounding

## Match the requested outcome

Use the requested outcome to decide which steps below apply.

- **Demonstration:** Show an example handoff and label hypothetical decisions. Use the supplied evidence, plus any live facts explicitly requested as read-only checks. Keep the example out of live tracking and delivery.
- **Planning:** Pin the inspected revision when available and deliver the handoff. Mark which tracks are ready for dispatch once authorized and which depend on decisions. Dispatch, product changes, and external updates require authorization for those actions.
- **Execution:** Start only the authorized slice once its criteria and gates are ready. Open or activate tracking only as needed for that work.

## Ledger

- Keep work-item state in the resolved workspace when the work needs a handoff or delivery tracking. For an isolated Tier 1 change, use the existing issue, PR, or item for the short plan and check results, or report inline when tracking is unnecessary. For tracked work across repos, use an explicitly selected external workspace and record each participating repo's revision, PR, and proof in the item.
- Allowed types are `feat`, `bug`, `improve`, and `spike`.
- Keep `STATUS.md` under 100 lines with current state and canonical links.
- With repo storage, keep handoff Markdown suitable for teammates. Keep raw evidence and generated reports out of Git.
- Isolate concurrent owners and lanes by work item.
- When tracked implementation starts in a worktree, run `ego item activate <slug>` to bind delivery evidence to the item, then run `ego item gate <slug>` before the first product file write outside the ledger (verifies `## Risk tier`, `TASKS.md`, active binding, and Tier 3 pre-lock review). Use `--repo <name>` for a one-time workspace override. Run `ego item deactivate` when that work ends.
- Deadline pressure shrinks **scope** (fewer criteria), never **gates**.
- In `Run-to-Merge-Gate` mode (Tier 1–2 opt-in; `Step-Gate` remains default for Tier 3), auto-advance across stages with `TASKS.md` Stage-Transition Heartbeat updates until an owner gate, blocker, or completion before merging or pushing to a shared branch (`develop`, `release`, `main`). End every checkpoint or phase transition with the 4-line Ball-in-Court Status Footer (`Stage`, `Ball in court`, `Blocker`, `Remaining & ETA`). Verify credentials/DB/permissions with a read-only probe before locking, and offer a `pap`/brief checkpoint after ~5 design turns.
- Record locked scope and acceptance criteria before dispatch.
- Link findings once rather than copying them into several documents.
- Check the project mode with `ego tracker status <item>`. In local mode, keep the card and dated updates in the ledger. In Jira mode, link an existing issue or preview a separately written issue for the project.
- For a Jira comment, write a short update with the outcome, what the team can verify, and any next action. Preview the exact text and destination before an authorized write.

## Prepare slices

- Plan around each slice's criteria, dependencies, and risk tier. Mark criteria as proposed or approved. Return unresolved decisions to `ambient` and hold only the work that depends on them. An open release decision holds release while independent authorized fixes and proof preparation can continue.
- In the handoff, distinguish what source inspection verified, what work is planned or held, and what checks actually ran with results. Record the inspected revision or say when it is unknown, and give the dependency or approval that would unblock held work. List model routes as proposed until they are used.
- Verify named paths, types, limits, and existing behavior against code. Map work and integration order to the locked criteria and required evidence. Keep a short plan for isolated work. Use `TASKS.md` and a lane brief from the checkout or installed plugin for delegated work.
- When estimating, give a range for effort and cost and a separate elapsed-time range accounting for dependencies, waiting, and parallel work. State the basis, exclusions, and assumptions that could move the ranges. Use comparable actuals when available.
- Identify what can happen in parallel for research, test preparation, and implementation. Confirm disjoint file ownership before parallel edits. Assign one owner or sequence the edits when slices share files.
- Forbid unsolicited features, refactors, and other extras.
- Before slicing, run the prior-art check in [build or reuse](../ambient/references/build-or-reuse.md): necessity, existing code by function and by domain, platform feature, installed dependency. Approve a new dependency only after its fitness check.
- Name the upstream seam that blocks each margin case, so downstream lanes do not add duplicate defensive code.
- Tell lanes to test the normal flow, reachable branches, and seam blockers; skip pass-through wiring; and collapse three or more cases with the same arrange-act-assert shape into a data-driven test.
- Specify single-step, fast, deterministic check commands (no manual login/service start; isolated from host config) and match the Test Pyramid layer (static, unit, integration/E2E, property-based, or formal/TLA+ for Tier 3 critical state machines) to the slice's risk tier.
- Alternative proposal: when planning or a lane finds the change unnecessary, a smaller or reused path, or a better upstream blocker, send the lead a short proposal (option, reason, effect on criteria and risk). Do not change locked scope silently.
- After each lane or round, run a small `pressuring` micro-audit of that round's diff so the final review stays small. Small checked tasks get no model review each.
- Split long lists into roughly 12–16 items per lane.
- Give each lane targeted tests and any required build. Send small work (one or two files, an exact request, a check that a program can run) to `ego lane run code_cheap --brief <file> --check "<command>"`; a failed check gets one `code_standard` run. Send all else to `code_standard` or `code_complex`. Record why any escalation is needed.
- Apply the risk-based delivery gates in `kernel/DELEGATION.md`. Check the Tier 3 pre-implementation review before dispatch when applicable.

## Worktrees and delivery

- Use the current checkout for bounded work when ownership and safety allow it. When delegated writes need isolation, use `ego lane open <branch> --worktree <path>` from the parent branch.
- Inspect the baseline without using `git stash`.
- Leave managed worktrees containing symlinks or junctions for manual inspection when cleanup skips them.
- Close stdin when launching non-interactive background workers when required by the harness.
- Have the lane report commands, outcomes, evidence, and elapsed wall-clock time.
- Evaluate the output against its contract rather than policing private steps.
- Create one squashed conventional commit per lane when the task permits commits.
- Owned working branches (`feat/*`, `improve/*`, `fix/*`, or the ticket or issue branch the work created): when a lane passes its targeted checks and any micro-audit, the lead may merge it into that branch, push the branch to `origin` as backup, and close the lane worktree with `ego lane close`.
- Do not commit when a narrower owner instruction forbids it.
- Resolve integration conflicts per hunk according to ownership.
- Regenerate generated files from their source and build.
- Merge into a shared branch only when authorized.
- Run the applicable integration checks from the delegation contract once for the integrated batch. Invoke `pressuring` when the tier or repository requires it.
- Ask before merging or pushing to `develop`, `release`, or `main`.
- After the worker stops and its merged parent commit is pushed to `origin`, run `ego lane close <branch> --landed <commit>` from the parent checkout. Record the result and leave skipped lanes for inspection.
- For an authorized release merge use `--no-ff` for affected services.
- Never merge a release branch back into integration.

## Closeout

- Link test evidence and applicable review outcomes in the work item's record.
- Classify incomplete or blocked checks accurately.
- Pass the agreed criteria, tier, integrated revision, and applicable check and review evidence to `crystallized` when recording delivery or arranging independent proof.
- Run `condensed` after a milestone that changes living specifications or needs ledger reconciliation.
- Advance next by owner priority, not by the last lane completed.
- Do not publish private ledger content into shared repositories.
- Preserve unrelated work and honor the task-specific file boundary.
