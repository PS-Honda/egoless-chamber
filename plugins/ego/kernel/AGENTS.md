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
