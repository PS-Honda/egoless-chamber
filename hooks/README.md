# Deterministic hooks

Each hook runs with Bun, reads a JSON object from stdin, and invokes no model directly. Claude Code and Codex use exit 0 for allow and exit 2 for a block or error. Antigravity uses JSON decisions on stdout.

- `core/ward.ts`: checks `tool_name`, `tool_input`, and optional `cwd`; fails closed on non-object payloads; blocks protected force pushes (`main`, `master`, `develop`, `release*`), `checkout --theirs`, unapproved online MCP calls, `.audit` writes (including interpreter/redirection writes), and forced removal of worktrees containing symlinks or junctions.
- `core/sweep.ts [repo]`: warns about leftover `.audit` directories and previews merged branches and worktrees. It never deletes anything.
- `core/seal.ts [lane-dir-or-report]` uses an explicit path first, then the active ledger item's `REPORT.md`, then a `REPORT.md` in the working directory. A bound report must exist and cite a command with `PASS`, `FAIL`, or `N/A`. Give a reason for `INCOMPLETE`. Sessions with no binding or report can stop.
- `core/bearing.ts [--workspace-root path]`: prints the external `STATUS.md` path (default `~/.egoless-chamber/workspaces/<repo>/STATUS.md`) and an existing project `MEMORY.md` path.

| Harness | Registered events | Manifest |
|---|---|---|
| Claude Code | SessionStart, PreToolUse, PostToolUse, Stop | `hooks/hooks.json` |
| Codex | SessionStart, PreToolUse, PostToolUse, Stop | `hooks/codex-hooks.json`. Trust the hooks in `/hooks`. |
| Antigravity | SessionStart and PreToolUse | Named group in root `hooks.json` |
| Grok | Skills and commands only | `.grok-plugin/plugin.json` |

The command-text checks cover common forms of intercepted operations. Enforce branch policy on the Git server and protect read-only paths with filesystem permissions.

Run `ego item activate <slug> --repo <project>` from the product worktree to bind a ledger item before working on it. Pass `--root` if that ledger uses a custom root. The binding lives in the Git worktree's administrative directory and the report stays in the external ledger. Git discards the binding when it removes or prunes a linked worktree, even if a new worktree reuses the path. Use the same `EGO_HOME` for the CLI and the hook. After upgrading from path-based bindings, run `ego item activate` again for any in-progress item. Run `ego item deactivate` when finished. `seal` checks format once per Stop attempt so an automatic continuation cannot loop.
