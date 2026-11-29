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

```bash
ego setup --host claude --available claude,codex --proof-env local-container
```

The repository defines [14 work scopes and five capability tiers](../registry/scopes.toml). You can inspect the abstract defaults with `ego tierlist --abstract`. The default context policy warns at 350,000 tokens, compacts at 380,000, and uses a 400,000-token window. Each harness applies the thresholds it supports.

With multiple harnesses, setup can separate `blind_review` from `code_standard` and prefers a different bound model ID. Check the actual reviewer and implementer when independence matters. Route hints describe the configured choices. They do not attest to which agent ran.

Optional personal settings live in `~/.egoless-chamber/persona.toml`. Start with the [example persona](../registry/persona.example.toml) to set the ledger or memory root, report locale, theme, or interaction mode. Use the [CLI reference](../cli/README.md) for sync and memory commands.

The memory store has `standard/`, `inbox/`, `archive/`, and `projects/<repo>/memory/`. When neither a custom root nor the default store exists, the CLI can read the legacy split across `~/.agents/memory/` and `~/.agents/projects/`. To sync a legacy project separately, pass its scoped Git directory to `ego memory sync --dir`.

## Optional codebase search tools

Interactive setup offers `skip`, `guide`, and `install`. The default is `skip`. Pass `--codebase-search` to choose a mode in scripts. The tools are machine-level CLIs shared by harnesses whose PATH includes them.

- `guide` shows installation commands and upstream links for missing tools.
- `install` installs missing `ast-grep` and `repomix` globally with Bun on supported Windows, macOS, and Linux hosts. Their packages require Node.js 20 and 22 or newer, respectively. On macOS and Linux, an existing Homebrew installation can install `tgrep`. If a tool cannot be installed or verified on PATH, setup prints its upstream link and continues.
- `--dry-run` previews the commands and leaves both tools and setup files untouched. Run `ego doctor` to check tool availability from a harness's environment.

```bash
ego setup --host claude --available claude,codex,agy --codebase-search guide
```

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

For Grok's marketplace and trust behavior, see the [Grok Build plugin guide](https://github.com/xai-org/grok-build/blob/main/crates/codegen/xai-grok-pager/docs/user-guide/09-plugins.md).

```bash
ego sync --target opencode
ego sync --target opencode --apply
```

The CLI is also available without `bun link`. Use `bun run cli/ego.ts <command>` from the checkout.
