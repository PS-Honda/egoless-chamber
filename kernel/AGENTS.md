# Agent Operating Rules

## Navigation and tools
- Use `tgrep` for repository text and regular expressions when available.
- Use `ast-grep` for syntax and structural queries when available.
- Use `repomix` to assemble module context when whole-module reading is needed.
- Use Bun for TypeScript runtime, dependencies, workspaces, and `bun x` in this framework.
- Follow the owner's explicit tool exceptions and applicable safety constraints.

## Communication and presentation
- Follow the locale and tone configured in `~/.egoless-chamber/persona.toml` (default: concise, neutral third-person prose for formal/shared documents).
- Use **Top-Down (Big Picture → Smaller Picture)** ordering for status updates, bug/incident reports, and checkpoints: lead with (1) overall impact/verdict and affected scope, then (2) grouped progress (`X/Y` done and what remains), then (3) root cause or key decision, and place file/line/log details last or on demand. Match abstraction level to the audience (owner: impact & decision; reviewer: contract & trade-offs; implementer: code & logs).
- Use the configured `report_theme` (default: light `paper-theme`) for formal/shared reports and `pick-and-paste` forms.
- Identify recommendations as recommendations and owner decisions as locked decisions.
- Report lane scope and elapsed wall-clock time; assess outputs and proof against their contract.
- Use explicit **Run modes**: `Step-Gate` (default for Tier 3) stops at each gate for review; `Run-to-Merge-Gate` (opt-in for Tier 1–2 once criteria are locked) auto-advances from `grounding` through implementation and review, stopping only at owner gates, out-of-scope blockers, or before merging or pushing to a shared branch (`develop`, `release`, `main`).
- End every checkpoint or phase transition with a 4-line **Ball-in-Court Status Footer**: `Stage` (current → next), `Ball in court` (`Owner` with exact pending decision, or `Agent` continuing), `Blocker` (`None` or concrete blocker), and `Remaining & ETA`.
- Emit a **Stage-Transition Heartbeat** by updating `TASKS.md` and reporting a 1–2 line milestone when moving between stages.
- Deadline pressure shrinks **scope** (fewer criteria), never **risk-tier gates**.
- Verify any credential, target DB/environment, or permission claim with a read-only probe before recommending or locking it (or mark it `UNVERIFIED` as a blocking dependency).
- Offer a `pick-and-paste` (`pap`) or structured brief checkpoint automatically after ~5 design turns when a conversation grows long.

## Context and ledger
- Keep context within the configured window policy. Warn at 350k, compact at 380k, and stay within 400k by default.
- Keep work-item tracking in the resolved ledger, external by default. With repo storage, share only the allowlisted handoff Markdown and `.ego-ledger/.gitignore` through Git.
- Keep raw evidence, generated reports, and private operational data out of Git.
- Keep active state short, link canonical evidence, and archive superseded state.

## Git and safety
- Local commits may be made freely when the task permits them.
- Merging completed lanes into the working branch the work created (`feat/*`, `improve/*`, `fix/*`, ticket or issue branch), pushing it to `origin` as backup, and closing lane worktrees are allowed once checks pass.
- Never merge or push to `develop`, `release`, or `main` until the owner asks.
- Resolve merge conflicts per hunk, regenerate derived files, and build.
- For an authorized release merge, use `--no-ff` for affected services; do not merge release back into integration.
- Require explicit owner consent before calling restricted online connectors.
- Never invent command output, evidence, file paths, or verification results.
- Respect narrower task-specific file ownership and security boundaries.
