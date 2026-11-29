---
name: echo-chamber
description: Operate the ego CLI, discover harnesses and models, sync harnesses, and manage shared memory.
---

# Echo-Chamber operations

Use the CLI from the chamber checkout with Bun (`bun run cli/ego.ts --help`) or via the installed `ego` binary.
Keep credentials and personal settings in `~/.egoless-chamber/` or gitignored `*.local.*` files, outside version control.

## Inspect and sync

Run `ego doctor` (or `bun run doctor`) to inspect harness/tool availability and context limits.
Run `ego sync` to preview skill and policy changes; pass `--apply` only for an intended update.
Choose a harness with `--target claude|codex|agy|kiro|grok|opencode`, and use `--home <dir>` for an isolated home.
Skill links point back to the skills in this checkout; existing non-link skill directories are protected from replacement.

Run `ego mcp sync` to preview MCP configuration alone; pass `--apply` to write target configurations.
Use `--mcp-file <path>` for an explicit canonical JSON file, and `--profile core|work` to select matching and unprofiled servers.
The explicit MCP sync adds missing server names and preserves existing names and settings. Configuration writes keep a `.bak-ego` backup. Restart a harness session when its configuration changes.

## Setup and route work

Run `ego setup` to discover installed harnesses and local model configurations interactively.
For unattended setup, use `ego setup --host <h> --available <h1,h2,...>` (with `--secondary <h>`, `--models <json>`, `--out <path>`, `--dry-run`, or `--json` as needed).
Setup writes `~/.egoless-chamber/models.local.toml` by default.
Run `ego tierlist` to compare the 14 work scopes, or `ego route <scope> [--json]` for a route and CLI command hint.

## Manage memory

Run `ego memory list [--scope standard|project|inbox] [--untriaged] [--root <home>]` to inspect memory entries.
Run `ego memory audit [--root <home>]` to find index and metadata problems.
Run `ego memory triage-html --out <path>` to create a `pick-and-paste` triage form, then preview with `ego memory apply <answers.json>` and execute with `--apply`.
Run `ego memory promote <file> --topic <topic> [--apply]` to promote a memory to standard.
Run `ego memory sync --dir <path>` to preview Git sync; pass `--apply` to stage, commit, and push (refuses when unrelated staged changes exist in the index).

## Track, prove, and package

Run `ego workspace init` to initialize the selected ledger. Select repo-local storage explicitly with `ego workspace storage local`. Use `ego workspace init <name> [--root <dir>]` to initialize a named external ledger.
Run `ego item new <type> <slug> [--repo <repo>] [--root <dir>]` to create the item. Features get the full set of templates. Other work starts with Spec, Tasks, and QA. Run `ego item scaffold <slug>` to add missing templates later.
Run `ego tracker status <item>` to see whether the project uses the local ledger or Jira. Use `ego tracker create` for an authorized Jira issue and `ego tracker comment` for a separate update. Preview the title and details or comment text before using `--apply`.
Run `ego ship-check <item> [--repo <repo>] [--root <dir>] [--env local|local-container|local-device|staging|real|custom] [--locale en|th] [--dry-run]` to reconcile criteria, validate cited files, and generate the delivery and evidence pages.
Run `ego build-plugin [--check]` to build or validate the multi-harness plugin bundle (`plugins/ego/`).
