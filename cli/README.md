# Unified CLI (`ego`)

Run `bun run cli/ego.ts --help` (or `ego --help`). `bun run doctor`, `bun run sync:dry`, and `bun test` need no package installation.

- `doctor` reports harness/tool availability, `EGO_HOME`, and local context policy checks.
- `setup [--host <h>] [--available <h1,h2,...>] [--secondary <h>] [--models <json>] [--out <path>] [--dry-run] [--json]` discovers installed harnesses and local model configs and writes `~/.egoless-chamber/models.local.toml`.
- `sync [--target all|claude|codex|agy|kiro|grok|opencode] [--apply]` previews or applies skill links and policy changes.
- `mcp sync [--home dir] [--mcp-file path] [--profile core|work] [--apply]` validates and previews or applies MCP configuration with `.bak-ego` backups.
- `tierlist [--abstract]` and `route <scope> [--json]` show the 14 work scopes and harness routing hints.
- `workspace init <repo> [--root dir]` initializes an external ledger (default `~/.egoless-chamber/workspaces/`).
- `item new <feat|bug|improve|spike> <slug> [--repo name] [--root dir]` creates an item and compacts completed status entries.
- `memory list|audit|triage-html|apply|promote|sync` manages shared memory; `apply`, `promote`, and `sync` require `--apply` to mutate state.
- `ship-check <item> [--repo name] [--root dir] [--env local|staging] [--dry-run]` verifies relative, regular-file evidence containment inside the item folder and produces `DELIVERY-REPORT.md`, `DELIVERY-REPORT.html`, and bundled `paper-theme.css`.
- `build-plugin [--check]` builds or validates the zero-symlink multi-harness plugin bundle under `plugins/ego/`.
