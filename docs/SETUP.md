# Set up EGOLESS//CHAMBER

Start with [the README's CLI walkthrough](../README.md#try-the-cli). Keep Bun and Git available to the CLI and to any harness that runs hooks.

## Model routing

From the EGOLESS//CHAMBER checkout, run `ego setup` to discover your coding harnesses and write local model bindings to `~/.egoless-chamber/models.local.toml`. One harness is enough to use the ledger and skills.

```bash
ego setup
ego tierlist
ego route blind_review
```

For non-interactive setup, pass the harnesses you actually have. You can supply explicit bindings with `--models` when automatic discovery leaves a scope unbound.

Setup keeps saved model bindings ahead of auto-discovery, including bindings for harnesses temporarily omitted from `--available`. A persona binding or a new `--models` value can replace a saved value, with `--models` taking precedence.

```bash
ego setup --host claude --available claude,codex --proof-env local-container
```

The repository defines [14 work scopes and five capability tiers](../registry/scopes.toml). You can inspect the abstract defaults with `ego tierlist --abstract`. The default context policy warns at 350,000 tokens, compacts at 380,000, and uses a 400,000-token window. Each harness applies the thresholds it supports.

With multiple harnesses, setup can separate `blind_review` from `code_standard` and prefers a different bound model ID. Check the actual reviewer and implementer when independence matters. Route hints describe the configured choices. They do not attest to which agent ran.

`ego route raw_research --json` lists explicit `light` and `cheap` bindings across available harnesses, with each choice's `model_tier`. The orchestrator pins one eligible model when dispatching and asks the owner if it cannot pin one. Set `opencode.cheap` via `ego setup --models` or the persona model catalog and run setup with OpenCode in `--available` to confirm the exact model ID for research. Its confirmation survives temporarily removing OpenCode from `--available` while the saved binding still matches that ID.

`--code-worker <harness>` selects the primary harness for `code_standard`. The harness must be in `--available` and have a `mid` model binding. For OpenCode, use the full `provider/model` ID reported by `opencode models`. Setup retains the choice on later runs and routes automatically while the selected worker is unavailable. `--code-worker auto` clears the saved choice.

For example, after connecting Alibaba Cloud directly in OpenCode, substitute your provider ID in this model catalog and run setup from the checkout.

```json
{
  "codex": { "light": "gpt-6-sol" },
  "opencode": { "mid": "bailian-token-plan/qwen4-max" }
}
```

```bash
ego setup --host codex --available codex,opencode --models models.json --code-worker opencode
```

Optional personal settings live in `~/.egoless-chamber/persona.toml`. Start with the [example persona](../registry/persona.example.toml) to set the ledger or memory root, report locale, theme, or interaction mode. Use the [CLI reference](../cli/README.md) for sync and memory commands.

For connectors that need additional approval controls, see the optional [Ward MCP policy](../hooks/README.md#ward-mcp-policy).

The memory store has `standard/`, `inbox/`, `archive/`, and `projects/<repo>/memory/`. When neither a custom root nor the default store exists, the CLI can read the legacy split across `~/.agents/memory/` and `~/.agents/projects/`. To sync a legacy project separately, pass its scoped Git directory to `ego memory sync --dir`.

## Optional global instructions

Choose `on` in interactive setup or pass `--global-instructions on` to add a short EGO pointer for the selected harnesses. Setup updates Claude Code's `CLAUDE.md`, Codex's active `AGENTS.md` or `AGENTS.override.md`, Kiro's global `steering/AGENTS.md`, and OpenCode's global `AGENTS.md` in their native config directories. Agy loads rules from its plugin.

The pointer asks the harness to read `kernel/AGENTS.md` only when applying EGO. `--dry-run` lists the files that would change. `--global-instructions off` removes EGO's block from the selected harnesses and preserves user guidance. Setup keeps the current installation when the option is omitted. Rerun with `on` after moving the EGO checkout to refresh its path.

OpenCode can inherit `~/.claude/CLAUDE.md` when its native instructions are absent. If that fallback contains guidance, select Claude alongside OpenCode to install one shared EGO pointer in Claude's default config directory. For an independent OpenCode setup, first migrate the existing rules to its native `AGENTS.md`. Select Claude again when removing the shared pointer.

## Optional codebase search tools

Interactive setup offers `skip`, `guide`, and `install`. The default is `skip`. Pass `--codebase-search` to choose a mode in scripts. The tools are machine-level CLIs shared by harnesses whose PATH includes them.

- `guide` shows installation commands and upstream links for missing tools.
- `install` installs missing `ast-grep` and `repomix` globally with Bun on supported Windows, macOS, and Linux hosts. Their packages require Node.js 20 and 22 or newer, respectively. On macOS and Linux, an existing Homebrew installation can install `tgrep`. If a tool cannot be installed or verified on PATH, setup prints its upstream link and continues.
- `--dry-run` previews the commands and leaves both tools and setup files untouched. Run `ego doctor` to check tool availability from a harness's environment.

```bash
ego setup --host claude --available claude,codex,agy --codebase-search guide
```

## Optional Tier 4 lane cleanup

From the product checkout, choose `on` or `off` in interactive `ego setup`, or pass `--lane-auto-clean on|off`. The setting is local to the Git repository and shared across its worktrees. It starts off. A blank answer or omitted flag keeps the current setting.

`grounding` creates managed sub-lanes with `ego lane open <branch> --worktree <path>` from the branch that will receive the work. After the worker stops, integrate the lane and record the full landing commit ID. Once the parent is pushed to `origin`, the lead runs `ego lane close <branch> --landed <commit>` from the parent checkout. Branch names follow the project's workflow.

Cleanup checks the live parent ref at the `origin` push destination and verifies the current lane tip is in the landing, including conflict-free squash merges whose resulting tree matches exactly. It removes the local worktree and local branch. Locked, dirty, moved, unmanaged, and unverifiable worktrees are kept. Ignored files, links, submodules, and hidden index flags also keep a worktree in place. Stop lane workers and avoid parallel Git changes to the same branch or worktree during closeout.

An interrupted EGO process can leave a PID lock under `egoless-chamber/lanes` in the common Git directory. If the process has exited and no other lane operation is running, remove its `.lock` file before retrying the same command. Keep the adjacent JSON record and any Git worktree lock that EGO created so it can verify ownership during recovery.

## Ledger workspaces

By default the ledger lives under `~/.egoless-chamber/workspaces/` or the `workspace_root` in your persona. Commands and the `bearing` hook resolve the same workspace from a monorepo root, its subdirectories, or a linked worktree. They use the primary checkout's directory name unless you select a different workspace. From a folder outside Git, ledger commands default to the folder name.

To share ledger Markdown with the team, run `ego workspace storage repo` followed by `ego workspace init`. Commit `.ego-ledger/.gitignore` and the handoff Markdown with the product change. The storage selection is local Git config. A teammate can read the committed files immediately and run `ego workspace storage repo` to use them through EGO. Linked worktrees use `.ego-ledger/` in their own checkout so the Markdown follows the current branch.

Repo mode shares `STATUS.md`, `SUMMARY.md`, and each item's `SPEC.md`, `TASKS.md`, `QA.md`, `BIZ.md`, `DDD.md`, and `REPORT.md`. Use `REPORT.md` for the outcome, tested revision, repeatable checks, and links the team can open. Keep screenshots, logs, `proof-report.json`, generated reports, tracker metadata, and private archives outside Git. The ledger's `.gitignore` travels with the Markdown and excludes these files in every clone. Build outputs stored separately use their existing locations.

For Tier 2–3, `pressuring` uses `ego item review` to replace the PR and security summary in the item's `REPORT.md`. Use the reviewed PR or commit range and link to the pinned diff list for larger batches. A single repo, a monorepo, and a cross-repo workspace each use one report per item. `seal` checks delivery evidence outside the Markdown review section.

Run `ego workspace storage external` to switch back. Neither command migrates existing files. Re-activate an item if it should use the newly selected ledger. `--repo <name>` or `--root <dir>` opens an external ledger for a single command.

For work spanning independent repos, use external storage in each participating repo and opt in to one named workspace. Repos in the same parent folder keep their own workspaces until selected. Run `ego workspace clear` before changing a repo with a named workspace to repo storage.

```bash
ego workspace init service-team
cd service-api
ego workspace use service-team
cd ../service-web
ego workspace use service-team
```

The selection lives in local Git config and applies to all worktrees of the selected repo. `ego workspace clear` restores its default. From the non-Git parent, use `ego tracker status <slug> --repo service-team` to access a shared item. Keep one item for the cross-repo work and record each repo's revision, PR, and evidence plus the integrated check there. Activate the item separately in each worktree that needs its report checked at Stop.

Existing ledgers keep their paths. If a ledger was created with a subdirectory or worktree name, use `--repo <old-name>` for one command or `ego workspace use <old-name>` to keep using it. The same override also distinguishes two checkouts with the same directory name.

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
