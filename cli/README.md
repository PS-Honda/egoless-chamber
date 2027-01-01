# Unified CLI (`ego`)

Run `bun run cli/ego.ts --help` (or `ego --help`). `bun run doctor`, `bun run sync:dry`, and `bun test` need no package installation.

- `doctor` reports harness/tool availability, `EGO_HOME`, and local context policy checks. For each tool in use it shows the `cheap` and `mid` model and where each comes from, and warns about stale overrides, model lists and old settings.
- `setup --codebase-search skip|guide|install` controls optional search tools during setup. The default is `skip`. Installer status goes to stderr so `--json` stays machine-readable. See [optional codebase search tools](../docs/SETUP.md#optional-codebase-search-tools).
- `setup --lane-auto-clean on|off` sets the current repository's Tier 4 cleanup preference. `lane open <branch> --worktree <path>` creates a managed sub-lane. `lane close <branch> --landed <commit>` checks the landing on `origin` and applies enabled local cleanup. See [Tier 4 lane cleanup](../docs/SETUP.md#optional-tier-4-lane-cleanup).
- `setup --global-instructions on|off` adds or removes the short EGO block in the chosen harnesses' global files. `setup --code-worker auto|<harness>` sets the persistent primary harness for the `code_standard` scope.
- `setup [--host <h>] [--available <h1,h2,...>] [--secondary <h>] [--proof-env local-container|local-device|staging|custom] [--models <json>] [--out <path>] [--dry-run] [--json]` asks nothing. Each value comes from the flag, then the saved file, then detection, and only the host is used unless `--available` lists more. It saves your choices to `~/.egoless-chamber/models.local.toml`. See [model routing](../docs/SETUP.md#models).
- `sync [--target all|claude|codex|agy|kiro|grok|opencode] [--skills auto|link|skip] [--apply]` previews or applies context policy and skill delivery. The default links skills for Kiro and OpenCode, while plugin harnesses keep their plugin skills.
- `mcp sync [--home dir] [--mcp-file path] [--profile core|work] [--apply]` validates the incoming MCP config and adds absent server names. Existing entries take precedence. Changed files receive `.bak-ego` backups.
- `tierlist [--abstract]` and `route <scope> [--json]` show the 14 work scopes with harness, model and effort, computed at each call. Model `default` and effort `auto` put no flag in the hint. `--abstract` lists no models.
- `workspace init [name] [--root dir]` initializes the resolved ledger. Providing a name initializes an external ledger. `workspace use <name>` selects a named external ledger for the current Git repo and its worktrees. `workspace clear` clears that selection.
- `workspace storage <external|repo>` chooses storage. `external` is the default. `repo` uses `.ego-ledger/` in the current checkout and an allowlist in `.ego-ledger/.gitignore` so teammates receive handoff Markdown through Git. Switching leaves existing files in place.
- `item new <feat|bug|improve|spike> <slug> [--repo name] [--root dir]` creates an item and compacts completed status entries. Features get the full template set. Other types start with Spec, Tasks, and QA.
- `item quick [feat|bug|improve|spike] <slug> --goal <text> [--tier 1|2] [--no-activate] [--repo name] [--root dir]` creates a light item (`SPEC.md`, `TASKS.md`, `REPORT.md`) and activates it in the current worktree unless `--no-activate` is set. The default type is `improve` and the default tier is 1. A failed creation is rolled back.
- `item gate <slug> [--review] [--repo name] [--root dir]` checks that the item is ready for work. With `--review` it also requires `REPORT.md` for Tier 2/3 items to contain `PR: approved`, `Security: no findings` (or `not assessed` on Tier 2; strictly `no findings` on Tier 3), `Open: none` (each once, with no duplicate/conflicting lines), and at least one `Reviewed: <ref>` line.
- `item stage <slug> <stage> [--mode Step-Gate|Run-to-Merge-Gate] [--ball Owner|Agent] [--note text] [--repo name] [--root dir]` persists the item's stage, run mode, and ball-in-court in `state.json` and updates the `TASKS.md` heartbeat.
- `item decisions <slug> [--repo name] [--root dir]` lists locked decisions extracted from `SPEC.md` (`## Decisions and constraints`) (read-only).
- `lane run <scope> --brief <file> [--check "<command>"] [--cwd dir] [--dry-run] [--json] [--timeout sec]` runs a delegated lane on the harness that `route <scope>` resolves, from the given directory. `--check` runs through the shell there after the worker. If the worker or the check fails on `code_cheap`, `code_standard` runs once with the brief and the failing output, then the check runs again. A time limit that is reached ends the lane without a second run. The exit is non-zero unless the last worker and check succeed.
- Global flags `--color`, `--no-color`, and `--plain` control the terminal styling. `--json` output is never styled.
- `item scaffold <slug> [--repo name] [--root dir]` creates missing templates in an existing item.

- `item review <slug> --summary-file <json> [--repo name] [--root dir]` replaces the item's PR and security summary. The input uses `pr` (`approved`, `changes requested`, or `not assessed`), `security` (`no findings`, `changes requested`, or `not assessed`), string arrays `reviewed`, `open`, and `evidence`, and an optional `findings` array of objects (`{ path, summary, severity: "must-fix"|"should-fix"|"nice-to-have", status?, startLine?, endLine?, evidence? }`).
- `item activate <slug> [--repo name] [--root dir]` binds the current Git worktree to the item's report. Run `item deactivate` from that worktree to clear it.
- `memory list|audit|triage-html|apply|promote|sync` manages shared memory; `apply`, `promote`, and `sync` require `--apply` to mutate state.
- `ship-check <item> [--repo name] [--root dir] [--env local|local-container|local-device|staging|real|custom] [--locale en|th] [--dry-run]` validates cited evidence and writes delivery reports with `self-declared` provenance. Exit 0 means all criteria have a proven classification. Exit 1 means a failed or incomplete row, exit 2 means an error, and exit 3 means test-only coverage. Dry runs write no reports and return 0 after a successful preview.

Ledger commands and `bearing` resolve the same workspace from monorepo subdirectories and linked worktrees. `--repo <name>` or `--root <dir>` selects an external ledger for one command. See [ledger workspace setup](../docs/SETUP.md#ledger-workspaces) for choosing storage, sharing an item across independent repos, or opening a ledger created under an old folder name.
- `build-plugin [--check]` builds or validates the zero-symlink multi-harness plugin bundle under `plugins/ego/`.

## Project trackers

Each project stores its tracker setting in `tracker.json` beside its local `STATUS.md`. Existing workspaces default to local mode. Set `--root` as well as `--repo` when you use a non-default workspace location.

### Local ledger

```bash
ego item new bug missing-total --repo solo
ego tracker status missing-total --repo solo
ego tracker comment missing-total --repo solo --note-file local-update.md --apply
```

Use the card's DDD, Spec, Biz, Tasks, and QA files for scope and handoff. A local update can carry check results, links to evidence, decisions, or follow-ups. The command appends it to `UPDATES.md` in the item.

### Jira Cloud

```bash
ego tracker configure jira --repo team --site https://example.atlassian.net --project TEAM
ego item new bug missing-total --repo team
ego tracker create missing-total --repo team --type-id 10001 --title "Order total is blank" --details-file jira-issue.md
ego tracker create missing-total --repo team --type-id 10001 --title "Order total is blank" --details-file jira-issue.md --apply
ego tracker check missing-total --repo team
ego tracker comment missing-total --repo team --note-file jira-update.txt
ego tracker comment missing-total --repo team --note-file jira-update.txt --apply
```

You can bind an existing issue instead of creating one with `ego tracker link missing-total --repo team --issue TEAM-42`. Use a real issue type ID from the target Jira project. Issue creation supports projects whose create forms can be satisfied with project, type, title, and description. For projects with additional mandatory fields, create the issue in Jira and link it.

Use Markdown headings in the issue details. For a bug, include the observed behavior, expected behavior, steps to reproduce, and impact. For a change, include the user outcome, scope, and acceptance criteria. Keep a Jira comment short and tied to the issue's current state. Include the outcome, the check a teammate can perform, and the next action if there is one. Keep internal logs and private evidence in the ledger unless they are deliberately included in a reviewed update.

Keep `EGO_JIRA_EMAIL` and `EGO_JIRA_API_TOKEN` in the environment for `check` and `--apply`. For a scoped API token, supply `--cloud-id` during configuration. Jira calls use the project and issue permissions of that account. Preview, status, and link work offline. If issue creation loses its response, the local item records a pending attempt. Check Jira before retrying. Link the matching issue if it exists. Remove the item's `tracker-create.pending.json` only after confirming Jira did not create an issue.

See [Jira Cloud issue creation](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issues/#api-rest-api-3-issue-post) and [issue comments](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-comments/#api-rest-api-3-issue-issueidorkey-comment-post).
