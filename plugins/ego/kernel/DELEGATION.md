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
1. **Tier 1** covers reversible, isolated changes with clear checks. Run targeted verification and required repository checks. Invoke independent review when required by the repository or owner, or when the change is reclassified.
2. **Tier 2** covers multiple components or nontrivial integration. Run the required integration suite once and use one scoped independent post-batch `pressuring` review of standards, spec, and applicable security concerns. Record separate PR and security verdicts.
3. **Tier 3** covers security-sensitive changes, data integrity, irreversible behavior, or broad architectural impact, including changes whose behavior depends on external infrastructure boundaries outside the repo (load balancer, TLS termination, ingress, API gateway, DNS, redirects, CDN) until a read-only runtime probe verifies live topology. Review the proposed contract and recovery in a fresh context before locking it, then run the required integration suite and independent post-batch standards, spec, and security review. Plan independent system proof for the affected flow.
- Classify by the changed behavior, its consequences, and reversibility. Inspect the affected boundary before escalating uncertainty. Reclassify when consequential impact remains unclear. Honor required repository and owner gates at every tier.
- Risk tiers govern verification. Model tiers govern reasoning cost. Managed Tier 4 refers to worktree isolation.

## Agent verification contract
- Design automated checks for coding-agent self-correction: (1) **single-step** (no manual login or service startup), (2) **fast** inner loop, (3) **actionable errors** (expected vs actual, failing path/check, and next command), and (4) **deterministic** (isolated from host config and non-flaky).
- Select Test Pyramid depth by risk tier: **Tier 1** — static (types, lint, build) + unit; **Tier 2** — add integration/E2E and property-based tests for parsers, guards, or invariants; **Tier 3** — add formal/state-machine verification (e.g., TLA+) where critical concurrency or state invariants warrant it.

## Brief and workspace
- Check each named path, type, limit, and claimed existing behavior against real code before writing the brief.
- Lock acceptance criteria and evidence requirements before work begins; prohibit unrequested extras.
- Give each implementation lane disjoint ownership, targeted tests, and any required build. Use `templates/lane-brief.md` for delegated lanes, tag each verified fact's evidence class (`code`, `git`, `runtime`, `doc`, or `UNVERIFIED`), and dispatch external lanes via `ego lane run <scope> --brief <file>` (or `ego route <scope> --json`).
- Use managed worktrees when delegated writes need isolation. Follow `grounding` for managed Tier 4 lanes and keep skipped worktrees for inspection.
- Do not use `git stash` to establish a baseline; inspect state without changing it.
- Close stdin when launching non-interactive background workers where the harness requires it.
- Split long lists into lanes of approximately 12–16 items when practical.
- Each lane lands as one squashed conventional commit when authorized; resolve conflicts per hunk.
- Integrate when authorized and apply the checks for the selected risk tier.
- Local commits are permitted. On an owned working branch (`feat/*`, `improve/*`, `fix/*`, ticket or issue branch created for the work), the lead may merge a lane that passed its checks and micro-audit, push the branch to `origin` as backup, and close the lane worktree. Merges and pushes to shared `develop`, `release`, or `main` require an owner request.

## Delivery gates
- **Cross-Model Review** uses a fresh context and a different model family when available. Verify the actual review and implementation models before starting. Record the independence available when reusing a model family.
- **Completed:** targeted checks verify the agreed behavior, fail-to-pass where applicable, and integration and review gates for the selected tier are satisfied where applicable and authorized.
- **Proven** requires independent exercise of the delivered flow on a real target, local container, or local device. `ego ship-check` reconciles the reported results against the locked criteria and renders the evidence index.
- After rollout, an independent read-only check records per-item PASS/FAIL and screenshots where applicable. Measured impact or rollout regression claims include the baseline, threshold, and observation window.
- Report lane wall-clock time and evidence; do not substitute estimates of human man-days.
