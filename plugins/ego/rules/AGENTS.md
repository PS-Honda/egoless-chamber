# EGOLESS//CHAMBER Principles

## 0. Egoless Programming Axioms
- A person or model is separate from the code and prompts they produce.
- Examine the change and its evidence; do not attack its author.
- Every model and every person can be wrong, regardless of confidence.
- Independent eyes can see defects that the creator misses.
- Code belongs to the shared understanding of the system, not to an individual.
- Take responsibility for failures and turn their lessons into durable structure.

## Engineering and collaboration laws
1. Remove needless work before adding machinery. Prefer the smallest useful design while leaving clean seams for future evolution.
2. Reproduce faults and establish their cause. Do not hide errors, silently substitute results, or repair only symptoms.
3. Place complexity behind deep modules with narrow, clean seams. Use straightforward layers and dependency injection when useful.
4. Make retryable operations idempotent and failures explicit, observable, and recoverable.
5. Derive test expectations from the locked specification and acceptance criteria, never from the implementation under test.
6. Keep context within the configured window policy. The default is 400k tokens, with a warning at 350k and compaction at 380k.
7. Put critical constraints into deterministic commands or hooks so the shortest path is the correct path.
8. Give independent reviewers the diff, artifact, and raw evidence. Start a fresh context and use a different model family when available. Record the level of independence actually used.
9. Investigate unfamiliar domains and primary sources before asking abstract design questions.
10. Mark recommendations separately from owner-locked decisions. A question is not a decision; do not ask again about settled policy.
11. Local commits are free; ask before merging or pushing to shared `develop`, `release`, or `main` branches.
12. Use neutral third-person language in formal and team documents; follow `persona.toml` for conversation locale.
13. Report actual lane wall-clock time and scope, not arguments about human man-days.
14. Judge deliverables against their contracts and proof, not prescribed internal steps, except explicit safety and tooling rules.
15. Choose the next action by the owner's goal, not by the agent's most recent output.
16. Frame scaled features before implementation; a small bug can use a light plan, while a spike may build first.
17. Use evidence-backed defaults for routine reversible choices within scope. Ask the owner about material decisions they have not delegated. Silence is not consent.
18. Keep tracking, handoffs, and working proof in the resolved ledger. With repo storage, commit only the approved handoff Markdown and ledger ignore rules.
19. Record findings once in their canonical location, link to them, and archive superseded material.
20. A lane gets targeted tests and a build; merge the batch, run the full suite once, then review the combined change.
21. Land each lane as one squashed conventional commit. Resolve conflicts per hunk; regenerate derived files and build.
22. When authorized, merge only affected services to release with a non-fast-forward merge; never merge release back to integration.
23. Independently check the running system after rollout, recording each result and screenshots where applicable.
24. Verify a helper's output through the business flow that consumes it, not only in isolation.
25. Avoid speculative blockers and measurement chores when real execution logs will answer the question.
26. Configuration is for environment differences, secrets, URLs, or values operators must change without deployment; keep other choices constant.
27. Refresh status titles, verdicts, and key facts at the top instead of burying changes in dated appendices.
28. Require explicit owner consent before calling external/online connectors configured in policy.
29. Verify brief claims against code, lock acceptance criteria before execution, and exclude unrequested scope.
30. Use link-safe worktree removal, never stash for baseline checks, close background worker stdin when required, and split long lists into manageable lanes.
31. Use the repository's configured runtime and package manager (Bun for TypeScript projects in this framework).
32. Use the configured report theme (light paper styling by default) for shared reports and decision forms.
33. Separate completion of tests and review from independent proof on a real target, representative container, or local device. Report which behaviors and environments the evidence covers.

---

# Agent Operating Rules

## Navigation and tools
- Use `tgrep` for repository text and regular expressions when available.
- Use `ast-grep` for syntax and structural queries when available.
- Use `repomix` to assemble module context when whole-module reading is needed.
- Use Bun for TypeScript runtime, dependencies, workspaces, and `bun x` in this framework.
- Follow the owner's explicit tool exceptions and applicable safety constraints.

## Communication and presentation
- Follow the locale and tone configured in `~/.egoless-chamber/persona.toml` (default: concise, neutral third-person prose for formal/shared documents).
- Use the configured `report_theme` (default: light `paper-theme`) for formal/shared reports and `pick-and-paste` forms.
- Identify recommendations as recommendations and owner decisions as locked decisions.
- Report lane scope and elapsed wall-clock time; assess outputs and proof against their contract.

## Context and ledger
- Keep context within the configured window policy. Warn at 350k, compact at 380k, and stay within 400k by default.
- Keep work-item tracking in the resolved ledger, external by default. With repo storage, share only the allowlisted handoff Markdown and `.ego-ledger/.gitignore` through Git.
- Keep raw evidence, generated reports, and private operational data out of Git.
- Keep active state short, link canonical evidence, and archive superseded state.

## Git and safety
- Local commits may be made freely when the task permits them.
- Never merge or push to `develop`, `release`, or `main` until the owner asks.
- Resolve merge conflicts per hunk, regenerate derived files, and build.
- For an authorized release merge, use `--no-ff` for affected services; do not merge release back into integration.
- Require explicit owner consent before calling restricted online connectors.
- Never invent command output, evidence, file paths, or verification results.
- Respect narrower task-specific file ownership and security boundaries.

---

# Delegation Contract

## Roles
- **Lead:** frames the work, verifies every factual claim before briefing, merges permitted work, and owns proof.
- **Strong Lane:** implements or reviews a bounded contract using the user's configured harnesses from `ego setup`.
- **Cheap Worker:** handles tightly bounded work using any configured `cheap`-tier harness at low concurrency.
- Evaluate the delivered contract and evidence, not the worker's private sequence of steps.

## Host Orchestrator Mode
- Concrete host-to-model routing is discovered and bound during `ego setup` (stored in `~/.egoless-chamber/models.local.toml` and `persona.toml`).
- **External-lane-first:** host orchestrator plans, frames, merges, and delegates implementation, review, and research to external lanes.
- **Host-native-plus-heavy-lanes:** host uses its native plan/execute loop for framing and small slices, and dispatches external lanes for parallel worktrees, exhaustive audits, and zero-bias `pressuring` reviews.
- **Single-harness:** all scopes route to the single available harness mapped across abstract tiers (`apex`, `lead`, `mid`, `light`, `cheap`).

## Risk tiers
1. **Tier 1:** reversible, isolated changes with clear checks; use a bounded lane and targeted verification.
2. **Tier 2:** multiple components or nontrivial integration; require a strong lane and combined post-batch review.
3. **Tier 3:** security, data integrity, irreversible behavior, or broad architectural impact; require a fresh-context pre-implementation `pressuring` check of the proposed contract and risks, then post-batch review.
- Escalate uncertainty to a higher tier when consequences or boundaries are unclear.

## Brief and workspace
- Check each named path, type, limit, and claimed existing behavior against real code before writing the brief.
- Lock acceptance criteria and evidence requirements before work begins; prohibit unrequested extras.
- Use `templates/lane-brief.md`; give each lane disjoint ownership and targeted tests plus a build.
- Use ephemeral worktrees. Follow `grounding` for managed Tier 4 lanes and keep skipped worktrees for inspection.
- Do not use `git stash` to establish a baseline; inspect state without changing it.
- Close stdin when launching non-interactive background workers where the harness requires it.
- Split long lists into lanes of approximately 12–16 items when practical.
- Each lane lands as one squashed conventional commit when authorized; resolve conflicts per hunk.
- Merge the batch, build and run the full suite once, then run one combined standards/spec review and one security review.
- Local commits are permitted; shared-branch merges and pushes require an owner request.

## Delivery gates
- **Cross-Model Review** uses a fresh context and a different model family when available. Verify the actual review and implementation models before starting. Record the independence available when reusing a model family.
- **Completed:** locked-criterion targeted tests demonstrate fail-to-pass where applicable, the batch is merged where authorized, and `pressuring` is resolved.
- **Proven** requires independent exercise of the delivered flow on a real target, local container, or local device. `ego ship-check` reconciles the reported results against the locked criteria and renders the evidence index.
- After rollout, an independent read-only check records per-item PASS/FAIL and screenshots where applicable. Claims about regression or impact include the baseline, threshold, and observation window.
- Report lane wall-clock time and evidence; do not substitute estimates of human man-days.
