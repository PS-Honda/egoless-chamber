---
name: grounding
description: Isolate, brief, and integrate bounded work using an external context ledger.
---

# grounding

## Ledger

- Create work-item state in the resolved external workspace. For work across repos, use an explicitly selected shared workspace and record each participating repo's revision, PR, and proof in the item.
- Allowed types are `feat`, `bug`, `improve`, and `spike`.
- Keep `STATUS.md` under 100 lines with current state and canonical links.
- Store AI tracking, handoffs, and proof outside shared product repositories.
- Never add shared-repository agent tracking directories.
- Isolate concurrent owners and lanes by work item.
- From each worktree, run `ego item activate <slug>` to give the Stop hook the correct ledger report. Use `--repo <name>` for a one-time workspace override. Run `ego item deactivate` after the lane closes.
- Record locked scope and acceptance criteria before dispatch.
- Link findings once rather than copying them into several documents.
- Check the project mode with `ego tracker status <item>`. In local mode, keep the card and dated updates in the ledger. In Jira mode, link an existing issue or preview a separately written issue for the project.
- For a Jira comment, write a short update with the outcome, what the team can verify, and any next action. Preview the exact text and destination before an authorized write.

## Prepare slices

- Inspect code before making a claim in a lane brief.
- Verify each named path, type, limit, and existing behavior.
- Use `templates/lane-brief.md` for each bounded contract. Resolve resource paths from the checkout or installed plugin root.
- Lock acceptance criteria and required evidence up front.
- Assign disjoint file ownership and identify forbidden paths.
- Forbid unsolicited features, refactors, and other extras.
- Split long lists into roughly 12–16 items per lane.
- Give each lane targeted tests and a build.
- Use the risk tiers and pre-implementation review in `kernel/DELEGATION.md`.

## Worktrees and delivery

- From its parent branch, create an ephemeral Tier 4 lane with `ego lane open <branch> --worktree <path>`.
- Inspect the baseline without using `git stash`.
- Leave managed worktrees containing symlinks or junctions for manual inspection when cleanup skips them.
- Close stdin when launching non-interactive background workers when required by the harness.
- Have the lane report commands, outcomes, evidence, and elapsed wall-clock time.
- Evaluate the output against its contract rather than policing private steps.
- Create one squashed conventional commit per lane when the task permits commits.
- Do not commit when a narrower owner instruction forbids it.
- Resolve integration conflicts per hunk according to ownership.
- Regenerate generated files from their source and build.
- Merge the batch only when authorized.
- Run the full suite once after batch integration.
- Run combined `pressuring` and security review after the batch.
- Ask before merging or pushing to `develop`, `release`, or `main`.
- After the worker stops and its merged parent commit is pushed to `origin`, run `ego lane close <branch> --landed <commit>` from the parent checkout. Record the result and leave skipped lanes for inspection.
- For an authorized release merge use `--no-ff` for affected services.
- Never merge a release branch back into integration.

## Closeout

- Link test evidence and review outcomes in the ledger.
- Classify incomplete or blocked checks accurately.
- Pass the integrated result to `crystallized`.
- Run `condensed` after the milestone.
- Advance next by owner priority, not by the last lane completed.
- Do not publish private ledger content into shared repositories.
- Preserve unrelated work and honor the task-specific file boundary.
