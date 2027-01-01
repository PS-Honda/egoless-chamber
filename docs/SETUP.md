# Set up EGOLESS//CHAMBER

From the EGOLESS//CHAMBER checkout, run:

```bash
ego setup
```

It asks nothing and names no model you have to look up. The host is Claude inside Claude Code, otherwise the first supported tool on your PATH. Only the host is used. If `ego` is not linked yet, see [the README's CLI walkthrough](../README.md#try-the-cli). Keep Bun and Git available to the CLI and to any harness that runs hooks.

## Add a second tool

```bash
ego setup --available claude,codex
```

List the host and each tool you want used. **Another tool can send your code to another vendor**, so none is added on its own. `--code-worker <harness>` sends `code_standard` to one of them (`auto` clears it). `--host`, `--secondary` and `--proof-env` set the other choices, and `--dry-run` writes nothing. Setup keeps your choices in `~/.egoless-chamber/models.local.toml` for later runs.

## Models

The [14 work scopes](../registry/scopes.toml) use three tiers: `cheap`, `mid` and `lead`. For `cheap` and `mid`, each tool's [model family](../registry/model-families.toml) picks the highest version the tool lists. `lead` is the tool's own default. Where no model can be picked, the route says `default`, passes no model flag, and notes why. This project has measured only Claude's `haiku` and `sonnet` for these tiers; the other families are a starting choice.

To override one model:

```bash
ego setup --models '{"claude":{"mid":"opus"}}'
```

The keys are `cheap`, `mid` and `lead`; `--models` also takes a JSON file. The saved override wins over a `[model_catalog.<tool>]` entry in your persona. With several tools, `blind_review` prefers another tool and model than `code_standard`. OpenCode has no family, so give it the full `provider/model` ID from `opencode models`.

`ego doctor` shows the `cheap` and `mid` model of each tool in use and where it came from. It warns about an override the tool no longer lists, a list it cannot get, a family without a match, an old settings file, old `light` or `apex` persona keys, and the last time a model changed. `ego tierlist` and `ego route <scope>` show the routes. Model lists are refreshed after a day, and a changed model is reported in one line.

A settings file from an earlier version still works. `ego setup` rewrites it, keeps the old one as a `.bak` file, and prints what it kept and dropped.

## Other settings

Optional personal settings live in `~/.egoless-chamber/persona.toml`. Start with the [example persona](../registry/persona.example.toml) to set the ledger or memory root, report locale, theme, or interaction mode. The default context policy warns at 350,000 tokens, compacts at 380,000, and uses a 400,000-token window; each harness applies the thresholds it supports. Use the [CLI reference](../cli/README.md) for sync and memory commands, and the optional [Ward MCP policy](../hooks/README.md#ward-mcp-policy) for connectors that need more approval controls.

The memory store has `standard/`, `inbox/`, `archive/`, and `projects/<repo>/memory/`. When neither a custom root nor the default store exists, the CLI can read the legacy split across `~/.agents/memory/` and `~/.agents/projects/`. To sync a legacy project separately, pass its scoped Git directory to `ego memory sync --dir`.

## Optional global instructions

`--global-instructions on` adds a short EGO pointer for the selected harnesses, in Claude Code's `CLAUDE.md`, Codex's active `AGENTS.md` or `AGENTS.override.md`, Kiro's `steering/AGENTS.md`, and OpenCode's `AGENTS.md`, each in its native config directory. Agy loads rules from its plugin. The pointer asks for `kernel/AGENTS.md` only when applying EGO.

`off` removes EGO's block and keeps your own text; without the option, setup leaves the installation as it is. `--dry-run` lists the files that would change. Run `on` again after moving the EGO checkout.

OpenCode can inherit `~/.claude/CLAUDE.md` when it has no instructions of its own. If that file has guidance, select Claude with OpenCode so one pointer serves both, and select Claude again to remove it. To keep OpenCode separate, first move the rules into its own `AGENTS.md`.

## Optional codebase search tools

`--codebase-search skip|guide|install` covers machine-level search CLIs; the default is `skip`.

- `guide` shows install commands and upstream links for missing tools.
- `install` adds missing `ast-grep` (Node.js 20+) and `repomix` (Node.js 22+) globally with Bun on Windows, macOS, and Linux, and `tgrep` through an existing Homebrew on macOS and Linux. Where it cannot install or find a tool on PATH, it prints the link and continues.

`--dry-run` previews the commands. `ego doctor` checks which tools a harness can see.

## Optional Tier 4 lane cleanup

In the product checkout, run `ego setup --lane-auto-clean on`, or `off` (the default). The setting belongs to the Git repository and all its worktrees.

`grounding` creates a sub-lane with `ego lane open <branch> --worktree <path>` from the branch that will receive the work. After the worker stops, integrate the lane, push the parent to `origin`, and run `ego lane close <branch> --landed <commit>` from the parent checkout.

Cleanup checks that the lane tip is in that landing on `origin`, including a conflict-free squash merge with the same tree, then removes the local worktree and branch. It keeps a worktree that is locked, dirty, moved, unmanaged, unverifiable, or holds ignored files, links, submodules, or hidden index flags. Stop lane workers and other Git work on that branch first.

An interrupted run can leave a PID lock under `egoless-chamber/lanes` in the common Git directory. When that process is gone and no other lane command is running, remove the `.lock` file and retry. Keep the JSON record beside it and any Git worktree lock.

## Ledger workspaces

The ledger lives under `~/.egoless-chamber/workspaces/`, or the persona's `workspace_root`. A monorepo root, its subdirectories, and linked worktrees share one workspace, named after the primary checkout. Outside Git, ledger commands use the folder name.

To share ledger Markdown with the team, run `ego workspace storage repo`, then `ego workspace init`, and commit `.ego-ledger/.gitignore` and the handoff Markdown with the product change. The choice is local Git config, so a teammate runs the same storage command to use the files. Each linked worktree uses its own `.ego-ledger/`, so the Markdown follows the branch.

Repo mode shares `STATUS.md`, `SUMMARY.md`, and each item's `SPEC.md`, `TASKS.md`, `QA.md`, `BIZ.md`, `DDD.md`, and `REPORT.md`. Put the outcome, tested revision, repeatable checks, and team-readable links in `REPORT.md`. The ledger's `.gitignore` keeps screenshots, logs, `proof-report.json`, generated reports, tracker metadata, and private archives out of Git.

For Tier 2–3, `pressuring` uses `ego item review` to replace the PR and security summary in the item's `REPORT.md`, one report per item. Use the reviewed PR or commit range, with a link to the pinned diff list for larger batches. `seal` checks delivery evidence outside that review section.

`ego workspace storage external` switches back. Neither command moves existing files. Re-activate an item to use the new ledger. `--repo <name>` or `--root <dir>` opens an external ledger for one command.

For work across independent repos, keep external storage in each and select one named workspace; `ego workspace clear` restores a repo's default, and is needed before switching it to repo storage.

```bash
ego workspace init service-team
cd service-api
ego workspace use service-team
cd ../service-web
ego workspace use service-team
```

The selection is local Git config and covers all worktrees of that repo. From the non-Git parent, `ego tracker status <slug> --repo service-team` reaches a shared item. Keep one item for the cross-repo work, with each repo's revision, PR, and evidence and the integrated check, and activate it in each worktree whose report Stop should check.

Existing ledgers keep their paths. For one made from a subdirectory or worktree name, or to tell apart two checkouts with the same name, use `--repo <old-name>` or `ego workspace use <old-name>`.

## Install the plugin

Build the distribution from the repository root. The same source generates package manifests for Claude Code, Codex, Antigravity, and Grok.

```bash
bun run build:plugin
bun run build:plugin --check
```

| Harness | Install from the checkout | Check the result |
| --- | --- | --- |
| Claude Code | `claude plugin marketplace add ./`, then `claude plugin install ego@egoless-chamber` | Reload plugins and try `/ego:amb` |
| Codex | `codex plugin marketplace add .`, then `codex plugin add ego@egoless-chamber` | Open `/plugins` and inspect local hooks with `/hooks` |
| Antigravity | `agy plugin validate ./plugins/ego`, then `agy plugin install ./plugins/ego` | Check `agy plugin list` |
| Grok CLI | `grok plugin marketplace add .`, then review the source with `grok plugin install ego` before installing with `--trust` | Check `grok plugin list` |

See [hook coverage](../hooks/README.md) for the events registered by each harness. OpenCode and Kiro CLI use `ego sync` for skill delivery. Preview changes before applying them.

`ego sync` defaults to `--skills auto`. Claude, Codex, Agy, and Grok keep their plugin as the skill source. Kiro and OpenCode get local skill links when their config and skills directories are local. OpenCode skips an EGO skill that already links to this checkout from `~/.agents/skills` or `~/.claude/skills`. `--skills link` selects link-based installation explicitly, and `--skills skip` applies only supported config changes. These modes preserve existing skill files when skipping. Remove old duplicate links separately after checking their targets.

For Claude, context sync writes `CLAUDE_CODE_AUTO_COMPACT_WINDOW` and derives `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` from the configured token targets. The defaults write `400000` and `95`. Claude applies the percentage under its own compaction rules.

For Grok's marketplace and trust behavior, see the [Grok Build plugin guide](https://github.com/xai-org/grok-build/blob/main/crates/codegen/xai-grok-pager/docs/user-guide/09-plugins.md).

```bash
ego sync --target opencode
ego sync --target opencode --apply
```

In OpenCode, use `/ego/amb` to frame work, `/ego/cor` to investigate a defect, or `/ego/pap` to open the decision-form workflow. Type `/ego/` to find the commands. They ask the current agent to load the corresponding skill. You can also mention a skill directly, for example `@ambient`. OpenCode uses its native command and skill registries.

On Linux and macOS, Git preserves the executable mode of the `ego` entry point across pulls. The CLI is also available without `bun link`. Use `bun run cli/ego.ts <command>` from the checkout.
