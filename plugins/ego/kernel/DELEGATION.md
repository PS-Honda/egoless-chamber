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
- Use ephemeral worktrees. On Windows or when symlinks/junctions exist, remove linked directories safely without deleting their targets before `git worktree remove --force`.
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
