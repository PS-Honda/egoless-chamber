# Deterministic hooks

Each hook runs with Bun, reads a JSON object from stdin, and invokes no model directly. Claude Code and Codex use exit 0 for allow and exit 2 for a block or error. Antigravity uses JSON decisions on stdout.

- `core/ward.ts` checks intercepted tool calls. It blocks protected force pushes, `checkout --theirs`, `.audit` writes, and forced removal of worktrees containing symlinks or junctions. It also supports an optional MCP approval policy.
  It can also gate writes and routing and ask before pushes to protected branches. See [Ward policy](#ward-policy).
- `core/sweep.ts [repo]`: warns about leftover `.audit` directories and previews merged branches and worktrees. It never deletes anything.
- `core/seal.ts [lane-dir-or-report]` uses an explicit path first, then the active ledger item's `REPORT.md`, then a `REPORT.md` in the working directory. A bound report must exist and cite a command with `PASS`, `FAIL`, or `N/A`. Give a reason for `INCOMPLETE`. Sessions with no binding or report can stop.
- `core/bearing.ts [--workspace-root path] [--repo name]` prints the resolved `STATUS.md` path and an existing project `MEMORY.md` path. For an active item it also prints the item anchor and a `TIER RAIL:` line with the tier's verification and review expectations, and it restores that anchor after compaction. It uses the CLI's workspace selection and storage settings.

| Harness | Registered events | Manifest |
|---|---|---|
| Claude Code | SessionStart, PreToolUse, PostToolUse, Stop | `hooks/hooks.json` |
| Codex | SessionStart, PreToolUse, PostToolUse, Stop | `hooks/codex-hooks.json`. Trust the hooks in `/hooks`. |
| Antigravity | SessionStart and PreToolUse | Named group in root `hooks.json` |
| Grok | Skills and commands only | `.grok-plugin/plugin.json` |

The command-text checks cover common forms of intercepted operations. Enforce branch policy on the Git server and protect read-only paths with filesystem permissions.

## Ward policy

Gates live in `[policy]` of `persona.toml`. Each accepts `off`, `ask`, or `block`, except `footer_gate`. An invalid value or an unreadable policy blocks the intercepted call.

```toml
[policy]
write_gate = "ask"             # default off: product edits need an active ledger item
route_gate = "ask"             # default ask: subagent and external CLI lane launches need a route receipt
protected_branch_push = "ask"  # default ask: pushes to protected branches
footer_gate = "on"             # default on: seal checks the Ball-in-Court footer
```

- `write_gate` asks or blocks product-file edits and non-read-only shell commands when no active item passes `ego item gate` (pointing to `ego item quick`). Only read-only `ego` subcommands (`route`, `tierlist`, `doctor`, `item decisions|gate`, `tracker status|check`, `memory list|audit`, `ship-check --dry-run`, `build-plugin --check`) bypass it; mutating `ego` commands such as `ego item stage` are gated until an active item passes.
- `route_gate` covers both Claude Code subagent (`Agent`) calls (requiring an explicit non-Opus `model` and a recent `ego route <scope> --json` receipt; Opus requires approval) and shell launches of external CLI lanes (`claude -p`, `codex exec`, `kiro-cli chat`, `opencode run`, `agy run|chat|exec`, `run-lane(s).sh`) unless dispatched via `ego lane run` or backed by a recent route receipt.
- `protected_branch_push` covers ordinary pushes to `protected_branches`. Force pushes stay blocked.
- `footer_gate` makes `seal` require the 4-line Ball-in-Court footer in the final reply.
- `seal` also refuses a Proven claim without a fresh `ship-check`, and for Tier 2/3 items without a passing `ego item gate --review`.

## Ward MCP policy

Choose an optional mode for MCP tools in `~/.egoless-chamber/persona.toml` (or `$EGO_HOME/persona.toml`). Prefixes match the tool names reported by the harness, using literal case-insensitive matching. Explicit modes use `mcp__claude_ai_` when no prefix list is set.

```toml
[policy]
online_mcp_mode = "ask"
online_mcp_prefixes = ["mcp__claude_ai_"]
```

| Mode | Behavior for matching tools |
| --- | --- |
| `allowed` (default) | Defer to the harness's normal permissions. |
| `ask` | Claude Code requests confirmation. Antigravity requests confirmation even if it has a cached grant. Codex's PreToolUse hook cannot request approval, so Ward blocks the call and tells you how to use native approval instead. |
| `blocker` | Block the tool call. |

An explicit mode takes precedence over legacy MCP environment overrides. Without an explicit mode, a legacy custom `EGO_ONLINE_MCP_PREFIX` keeps its opt-in restriction and legacy approval behavior. A malformed policy blocks intercepted MCP calls pending correction.

## Ledger hooks

Run `ego item activate <slug>` from the product worktree to bind a ledger item before working on it. Use `--repo` or `--root` to select an external ledger explicitly. The binding lives in the Git worktree's administrative directory and points to the report in the selected ledger. Git discards the binding when it removes or prunes a linked worktree, even if a new worktree reuses the path. Use the same `EGO_HOME` for the CLI and the hook. After upgrading from path-based bindings, run `ego item activate` again for any in-progress item. Run `ego item deactivate` when finished. `seal` checks format once per Stop attempt so an automatic continuation cannot loop.
