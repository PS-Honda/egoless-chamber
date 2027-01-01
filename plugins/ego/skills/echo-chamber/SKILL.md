---
name: echo-chamber
description: Operate the ego CLI, discover harnesses and models, sync harnesses, and manage shared memory.
---

# Echo-Chamber operations

Use the CLI from the chamber checkout with Bun (`bun run cli/ego.ts --help`) or via the installed `ego` binary.
Keep credentials and personal settings in `~/.egoless-chamber/` or gitignored `*.local.*` files, outside version control.

## Inspect and sync

Run `ego doctor` (or `bun run doctor`) to inspect harness/tool availability, context limits, and the `cheap` and `mid` model of each tool in use.
Run `ego sync` to preview skill and policy changes; pass `--apply` only for an intended update.
Choose a harness with `--target claude|codex|agy|kiro|grok|opencode`, and use `--home <dir>` for an isolated home.
Skill links point back to the skills in this checkout; existing non-link skill directories are protected from replacement.

Run `ego mcp sync` to preview MCP configuration alone; pass `--apply` to write target configurations.
Use `--mcp-file <path>` for an explicit canonical JSON file, and `--profile core|work` to select matching and unprofiled servers.
The explicit MCP sync adds missing server names and preserves existing names and settings. Configuration writes keep a `.bak-ego` backup. Restart a harness session when its configuration changes.

## Setup and route work

Run `ego setup`; it asks nothing and saves choices to `~/.egoless-chamber/models.local.toml`. `ego route` also works without it.
Set a value with `--host`, `--available <h1,h2,...>`, `--secondary`, or `--models <json>` (keys `cheap`, `mid`, `lead`); `--dry-run` writes nothing. Only the host is used unless `--available` lists more; another tool can send code to another vendor.
Run `ego tierlist` to compare the 14 work scopes, or `ego route <scope> [--json]` for a route and CLI command hint. Run a lane with `ego lane run <scope> --brief <file> [--check "<command>"]`.

## Manage memory

Run `ego memory list [--scope standard|project|inbox] [--untriaged] [--root <home>]` to inspect memory entries.
Run `ego memory audit [--root <home>]` to find index and metadata problems.
Run `ego memory triage-html --out <path>` to create a `pick-and-paste` triage form, then preview with `ego memory apply <answers.json>` and execute with `--apply`.
Run `ego memory promote <file> --topic <topic> [--apply]` to promote a memory to standard.
Run `ego memory sync --dir <path>` to preview Git sync; pass `--apply` to stage, commit, and push (refuses when unrelated staged changes exist in the index).

## Track, prove, and package

Run `ego workspace init` to initialize the selected ledger. Select Git-shared Markdown explicitly with `ego workspace storage repo`. Use `ego workspace init <name> [--root <dir>]` for a named external ledger.
Run `ego item new <type> <slug> [--repo <repo>] [--root <dir>]` to create the item. Features get the full set of templates. Other work starts with Spec, Tasks, and QA. Run `ego item scaffold <slug>` to add missing templates later.
Run `ego tracker status <item>` to see whether the project uses the local ledger or Jira. Use `ego tracker create` for an authorized Jira issue and `ego tracker comment` for a separate update. Preview the title and details or comment text before using `--apply`.
Run `ego ship-check <item> [--repo <repo>] [--root <dir>] [--env local|local-container|local-device|staging|real|custom] [--locale en|th] [--dry-run]` to reconcile criteria, validate cited files, and generate the delivery and evidence pages.
Run `ego build-plugin [--check]` to build or validate the multi-harness plugin bundle (`plugins/ego/`).
