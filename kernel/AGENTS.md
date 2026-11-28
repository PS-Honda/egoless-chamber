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
- Keep the context window at or below the configured policy limit (default 450k tokens; warn at 400k, auto-compact at 420k).
- Keep work-item tracking outside shared repositories at `~/.egoless-chamber/workspaces/<repo>/` (or the `workspace_root` in `persona.toml`).
- Never commit AI tracking, handoff, or proof artifacts to a shared product repository.
- Keep active state short, link canonical evidence, and archive superseded state.

## Git and safety
- Local commits may be made freely when the task permits them.
- Never merge or push to `develop`, `release`, or `main` until the owner asks.
- Resolve merge conflicts per hunk, regenerate derived files, and build.
- For an authorized release merge, use `--no-ff` for affected services; do not merge release back into integration.
- Require explicit owner consent before calling restricted online connectors.
- Never invent command output, evidence, file paths, or verification results.
- Respect narrower task-specific file ownership and security boundaries.
