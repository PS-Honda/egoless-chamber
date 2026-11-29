# Deterministic hooks

Each hook runs with Bun, reads a JSON object from stdin, and invokes no model directly. Claude Code and Codex use exit 0 for allow and exit 2 for a block or error. Antigravity uses JSON decisions on stdout.

- `core/ward.ts` checks intercepted tool calls. It blocks protected force pushes, `checkout --theirs`, `.audit` writes, and forced removal of worktrees containing symlinks or junctions. It also supports an optional MCP approval policy.
- `core/sweep.ts [repo]`: warns about leftover `.audit` directories and previews merged branches and worktrees. It never deletes anything.
- `core/seal.ts [lane-dir-or-report]` uses an explicit path first, then the active ledger item's `REPORT.md`, then a `REPORT.md` in the working directory. A bound report must exist and cite a command with `PASS`, `FAIL`, or `N/A`. Give a reason for `INCOMPLETE`. Sessions with no binding or report can stop.
- `core/bearing.ts [--workspace-root path] [--repo name]` prints the selected external `STATUS.md` path and an existing project `MEMORY.md` path. It uses the same workspace resolver as the CLI and respects `ego workspace use`.

| Harness | Registered events | Manifest |
|---|---|---|
| Claude Code | SessionStart, PreToolUse, PostToolUse, Stop | `hooks/hooks.json` |
| Codex | SessionStart, PreToolUse, PostToolUse, Stop | `hooks/codex-hooks.json`. Trust the hooks in `/hooks`. |
| Antigravity | SessionStart and PreToolUse | Named group in root `hooks.json` |
| Grok | Skills and commands only | `.grok-plugin/plugin.json` |

The command-text checks cover common forms of intercepted operations. Enforce branch policy on the Git server and protect read-only paths with filesystem permissions.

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

Run `ego item activate <slug> --repo <project>` from the product worktree to bind a ledger item before working on it. Pass `--root` if that ledger uses a custom root. The binding lives in the Git worktree's administrative directory and the report stays in the external ledger. Git discards the binding when it removes or prunes a linked worktree, even if a new worktree reuses the path. Use the same `EGO_HOME` for the CLI and the hook. After upgrading from path-based bindings, run `ego item activate` again for any in-progress item. Run `ego item deactivate` when finished. `seal` checks format once per Stop attempt so an automatic continuation cannot loop.
