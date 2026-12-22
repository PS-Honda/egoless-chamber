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
5. Derive test expectations from the locked specification and acceptance criteria, never from the implementation under test. Automated checks should be single-step, fast, deterministic, and emit unambiguous expected-vs-actual diagnostics so coding agents can self-correct.
6. Keep context within the configured window policy. The default is 400k tokens, with a warning at 350k and compaction at 380k.
7. Put critical constraints into deterministic commands or hooks so the shortest path is the correct path. Match verification depth across the test pyramid (static, unit, integration, end-to-end, property-based for parsers/invariants, and formal methods such as TLA+ when Tier 3 critical state invariants warrant them).
8. Give independent reviewers the diff, artifact, and raw evidence. Start a fresh context and use a different model family when available. Record the level of independence actually used.
9. Investigate unfamiliar domains and primary sources before asking abstract design questions.
10. Mark recommendations separately from owner-locked decisions. A question is not a decision; do not ask again about settled policy.
11. Local commits are free. Merging completed lanes into, and pushing as backup, a working branch the work itself created (`feat/*`, `improve/*`, `fix/*`, ticket or issue branch) is allowed once checks pass; ask before merging or pushing to shared `develop`, `release`, or `main` branches.
12. Use neutral third-person language in formal and team documents; follow `persona.toml` for conversation locale.
13. Report actual lane wall-clock time and scope, not arguments about human man-days.
14. Judge deliverables against their contracts and proof, not prescribed internal steps, except explicit safety and tooling rules.
15. Choose the next action by the owner's goal, not by the agent's most recent output.
16. Frame scaled features before implementation; a small bug can use a light plan, while a spike may build first.
17. Use evidence-backed defaults for routine reversible choices within scope. Ask the owner about material decisions they have not delegated. Silence is not consent.
18. Keep tracking, handoffs, and working proof in the resolved ledger. With repo storage, commit only the approved handoff Markdown and ledger ignore rules.
19. Record findings once in their canonical location, link to them, and archive superseded material.
20. Verify each lane with targeted checks and any required build. Apply the integration and review gates in the delegation contract.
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
