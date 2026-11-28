# Unified CLI (`ego`)

Run `bun run cli/ego.ts --help` (or `ego --help`). `bun run doctor`, `bun run sync:dry`, and `bun test` need no package installation.

- `doctor` reports harness/tool availability, `EGO_HOME`, and local context policy checks.
- `setup [--host <h>] [--available <h1,h2,...>] [--secondary <h>] [--proof-env local-container|local-device|staging|custom] [--models <json>] [--out <path>] [--dry-run] [--json]` discovers installed harnesses and local model configs, separates `blind_review` from `code_standard` across harnesses when possible, and writes `~/.egoless-chamber/models.local.toml`.
- `sync [--target all|claude|codex|agy|kiro|grok|opencode] [--apply]` previews or applies skill links and context policy.
- `mcp sync [--home dir] [--mcp-file path] [--profile core|work] [--apply]` validates the incoming MCP config and adds absent server names. Existing entries take precedence. Changed files receive `.bak-ego` backups.
- `tierlist [--abstract]` and `route <scope> [--json]` show the 14 work scopes and harness routing hints.
- `workspace init <repo> [--root dir]` initializes an external ledger (default `~/.egoless-chamber/workspaces/`).
- `item new <feat|bug|improve|spike> <slug> [--repo name] [--root dir]` creates an item and compacts completed status entries.
- `memory list|audit|triage-html|apply|promote|sync` manages shared memory; `apply`, `promote`, and `sync` require `--apply` to mutate state.
- `ship-check <item> [--repo name] [--root dir] [--env local|local-container|local-device|staging|real|custom] [--dry-run]` reconciles criteria against `SPEC.md` and validates cited evidence files. It produces `DELIVERY-REPORT.md`, `DELIVERY-REPORT.html`, and `paper-theme.css` with `self-declared` provenance. Expect exit 1 for failed or incomplete rows, exit 2 for errors, and no writes on a dry run.
- `build-plugin [--check]` builds or validates the zero-symlink multi-harness plugin bundle under `plugins/ego/`.
