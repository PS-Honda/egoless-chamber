# EGOLESS//CHAMBER (`ego`)

> **Bun + TypeScript** · **8 Core Skills + 1 Standalone** · **4 Zero-Token Hooks** · **4 Harnesses (Claude Code, Codex, Agy, Grok)**

**EGOLESS//CHAMBER (`ego`)** is a harness-agnostic engineering workflow inspired by Gerald Weinberg's *Egoless Programming* (1971). It keeps working notes in an external Context Ledger, checks common safety and evidence rules with local hooks, and separates independent review from runtime proof.

---

## Setup

### 1. Prerequisites
- [Bun](https://bun.sh/) `>= 1.3`
- `Git`
- At least one supported AI coding harness (`claude`, `codex`, `agy`, `grok`, `kiro-cli`, or `opencode`)

### 2. Clone, Link CLI & Verify
```bash
git clone https://github.com/PS-Honda/egoless-chamber.git egoless-chamber
cd egoless-chamber
bun link
ego doctor
bun test
```
*(Without `bun link`, every command can be run directly via `bun run cli/ego.ts <command>`.)*

### 3. Discover Harnesses & Bind Models (`ego setup`)
`egoless-chamber` keeps Core completely free of vendor model names. Run `ego setup` once per machine to probe installed harnesses and write your local routing file to `~/.egoless-chamber/models.local.toml`:
```bash
# Interactive setup
ego setup

# Or non-interactive setup (with optional proof target hint: local-container | local-device | staging | custom)
ego setup --host claude --available claude,codex,agy --proof-env local-container
```
Optionally copy `registry/persona.example.toml` to `~/.egoless-chamber/persona.toml` to customize `workspace_root`, `memory_root`, `locale`, `report_theme`, and `interaction_mode`.

### 4. Build & Install the 4-Harness Plugin (`ego build-plugin`)
Run these commands from the checkout to build and verify the plugin bundle.
```bash
bun run build:plugin
bun run cli/ego.ts build-plugin --check
```

| Harness | Install from the checkout | Verify in the harness |
|---|---|---|
| Claude Code | `claude plugin marketplace add ./`, then `claude plugin install ego@egoless-chamber` | Run `/reload-plugins`. Check `/plugin` and try `/ego:amb`. |
| Codex | `codex plugin marketplace add .`, then `codex plugin add ego@egoless-chamber` | Check `/plugins`. Inspect and trust the local hooks with `/hooks`. |
| Antigravity | `agy plugin validate ./plugins/ego`, then `agy plugin install ./plugins/ego` | Run `agy plugin list` and check for `ego`. |
| Grok CLI | `grok plugin marketplace add .`, then `grok plugin install ego --trust` | Check that `ego` skills and commands are listed. |

See the [hook coverage by harness](hooks/README.md).

---

## Visual Overview (A4 Reference Sheets)

| Sheet 1: System Architecture | Sheet 2: Skills Workflow | Sheet 3: Hooks & Routing |
|---|---|---|
| [![System Architecture Overview](docs/assets/a4-01-system-overview.jpg)](docs/assets/a4-01-system-overview.jpg) | [![Skills Workflow and Two-Stage Delivery](docs/assets/a4-02-skills-workflow.jpg)](docs/assets/a4-02-skills-workflow.jpg) | [![0-Token Hooks and Abstract Tier Routing](docs/assets/a4-03-hooks-and-routing.jpg)](docs/assets/a4-03-hooks-and-routing.jpg) |

---

## End-to-End Workflow

```mermaid
flowchart TD
    Start(["Session Start (bearing.ts hook)<br/>Prints STATUS.md & MEMORY.md pointers"]) --> Entry{"Work Type?"}

    Entry -->|"New feature / design"| Amb["1. ambient (/ego:amb)<br/>Research · Adaptive Grill / pick-and-paste<br/>DDD-Lite & Tech Design"]
    Entry -->|"Bug / regression"| Drl["drilling (/ego:drl)<br/>Minimal Repro · Root Cause · Repair"]
    Entry -->|"UI / UX brief"| Pol["polishing (/ego:pol)<br/>Mode A (Brief) · Mode B (Draft)"]
    Entry -->|"CLI / sync / memory"| Ech["echo-chamber (/ego:ech)<br/>ego setup · sync · mcp · memory"]

    Amb -->|"Decision form needed"| Pap["pick-and-paste<br/>11-Type Offline HTML Form"]
    Pap --> Amb

    Amb -->|"Locked Spec & AC"| Gnd["2. grounding (/ego:gnd)<br/>External Ledger ~/.egoless-chamber<br/>Disjoint Lane Briefs · Worktrees"]
    Pol --> Gnd
    Drl --> Gnd

    Gnd -->|"ward.ts (PreToolUse)<br/>sweep.ts (PostToolUse)<br/>seal.ts (Stop)"| Prs["3. pressuring (/ego:prs)<br/>Independent Blind Review<br/>Standards · Spec · Security"]

    Prs -->|"Findings"| Gnd
    Prs -->|"Stage 1: Completed"| Crys["4. crystallized (/ego:crys)<br/>ego ship-check · Independent Proof<br/>DELIVERY-REPORT.md / .html"]

    Crys -->|"Stage 2: Proven"| Cnd["5. condensed (/ego:cnd)<br/>Update Living Specs · Compact STATUS.md<br/>Triage Core Memory"]
```

---

## Repository vs Runtime Architecture

```mermaid
flowchart LR
    subgraph Repo["Tool Repository (egoless-chamber)"]
        K["kernel/<br/>PRINCIPLES · AGENTS · DELEGATION"]
        S["skills/<br/>8 Core + pick-and-paste"]
        H["hooks/core/<br/>ward · sweep · seal · bearing"]
        R["registry/<br/>scopes.toml · persona.example.toml"]
        C["cli/ego.ts<br/>Unified Bun + TS CLI"]
        P["plugins/ego/<br/>Zero-Symlink 4-Harness Bundle"]
    end

    subgraph Runtime["Runtime Workspace (~/.egoless-chamber/)"]
        Persona["persona.toml & models.local.toml"]
        Ledger["workspaces/&lt;repo&gt;/items/&lt;type&gt;-&lt;slug&gt;/<br/>STATUS.md · SPEC.md · REPORT.md · evidence/"]
        Mem["memory/<br/>Scoped Git Sync & Triage"]
    end

    C -->|"ego setup"| Persona
    C -->|"ego workspace / item / ship-check"| Ledger
    C -->|"ego memory"| Mem
    C -->|"ego build-plugin"| P
```

---

## Core Skills & Standalone Tools

| Skill | Alias | Stage / Purpose | Key Outputs |
|---|---|---|---|
| `ambient` | `/ego:amb` | Research, adaptive framing, DDD-Lite, tech design | `SPEC.md`, Biz/AC/QA packs, `pick-and-paste` decision forms |
| `grounding` | `/ego:gnd` | External ledger, bounded lane briefs, worktree integration | `STATUS.md` (<100 lines), `TASKS.md`, squashed commits |
| `pressuring` | `/ego:prs` | Fresh-context review of standards, specification, and security | Evidence-backed findings |
| `crystallized` | `/ego:crys` | Separate `Completed` from `Proven` via `ego ship-check` | `DELIVERY-REPORT.md`, `DELIVERY-REPORT.html` + `paper-theme.css` |
| `drilling` | `/ego:drl` | Minimal reproduction, execution trace, root-cause repair | Fail-to-pass regression check and causal summary |
| `condensed` | `/ego:cnd` | Living spec reconciliation, ledger compaction, memory triage | Updated specs, compacted `SUMMARY.md`, memory promotions |
| `polishing` | `/ego:pol` | Mode A (faithful senior UX brief) & Mode B (restrained UI draft) | Responsive (`390px`+) accessible UI with state coverage |
| `echo-chamber` | `/ego:ech` | Operate `ego` CLI, setup discovery, sync, MCP, and memory | Synced harness configs, validated plugin bundle |
| `pick-and-paste` | *(standalone)* | Offline 11-type HTML decision & memory triage form | Self-contained HTML + JSON answer export (`plan-review-answers/v1`) |

---

## Deterministic 0-Token Hooks (`hooks/core/`)

All four hooks run with Bun and invoke no model directly. Hook coverage and output protocols vary by harness. Use `ward` as defense in depth alongside server-side branch protection and filesystem permissions.

1. **`ward.ts` (`PreToolUse`).** Checks intercepted tool payloads for protected-branch force pushes, whole-file `git checkout --theirs`, common `.audit` writes, unapproved online MCP calls, and forced removal of worktrees containing links.
2. **`sweep.ts` (`PostToolUse`):** Scans read-only for leftover `.audit` directories and previews merged branches and worktrees without deleting anything.
3. **`seal.ts` (`Stop`).** Checks the active item's ledger report, an explicit report, or a report in the working directory. Each `INCOMPLETE` line needs a reason. Sessions without a lane report stop normally.
4. **`bearing.ts` (`SessionStart`):** Resolves the repository root from `cwd` and prints the external `STATUS.md` and project `MEMORY.md` pointers.

---

## CLI Reference (`ego`)

| Command | Purpose |
|---|---|
| `ego doctor [--home dir]` | Inspect harness and tool availability and the configured context thresholds |
| `ego setup [--host h] [--available list] [--proof-env env] [--models json]` | Probe harnesses and model bindings, suggest a separate review harness, and write `~/.egoless-chamber/models.local.toml` |
| `ego sync [--target all\|claude\|codex\|agy\|kiro\|grok\|opencode] [--apply]` | Preview or apply skill links and context window settings (dry-run by default) |
| `ego mcp sync [--mcp-file path] [--profile core\|work] [--apply]` | Add missing MCP server names while preserving existing entries and backing up changed files |
| `ego tierlist [--abstract]` / `ego route <scope> [--json]` | Inspect the 14 work scopes and get harness CLI invocation hints |
| `ego workspace init <repo> [--root dir]` | Initialize external ledger (`STATUS.md`, `SUMMARY.md`, `proof.config.json`) |
| `ego item new <feat\|bug\|improve\|spike> <slug>` | Create an isolated work item with a spec, DDD, tasks, business brief, QA, and evidence folder |
| `ego item scaffold <slug>` | Add missing DDD, Spec, Tasks, Biz, and QA templates to an existing item |
| `ego item activate <slug>` / `ego item deactivate` | Bind or clear the current Git worktree's ledger item for the Stop hook |
| `ego tracker configure\|status\|link\|check\|create\|comment` | Use a local ledger or connect a project's work items to Jira Cloud |
| `ego memory list\|audit\|triage-html\|apply\|promote\|sync` | Inspect, audit, generate HTML triage forms, and safely Git-sync memory (`--apply` required) |
| `ego ship-check <item> [--env local\|local-container\|local-device\|staging\|real\|custom]` | Reconcile locked acceptance criteria, validate cited files, and emit delivery reports |
| `ego build-plugin [--check]` | Build or validate the zero-symlink 4-harness plugin bundle (`plugins/ego/`) |

---

## Core vs Persona Split & 14 Abstract Work Scopes

Universal Core (`registry/scopes.toml`) defines **5 capability tiers** (`apex`, `lead`, `mid`, `light`, `cheap`) across **14 scopes** (`raw_research`, `frame_grill`, `stakeholder_docs`, `tiny_spike`, `code_standard`, `code_complex`, `code_exhaustive`, `code_cheap`, `ui_surface`, `bug_trace`, `blind_review`, `live_proof`, `stuck_escalate`, `just_chatting`).

User-specific preferences — `workspace_root`, `memory_root`, `locale`, `report_theme`, `interaction_mode`, and concrete model bindings — live strictly in `~/.egoless-chamber/persona.toml` and `models.local.toml`. Whether you use 1 harness or 4 harnesses, `ego setup` adapts all 14 scopes without touching Core.

The default context policy warns at 350k tokens, compacts at 380k, and sets a 400k window. Each harness applies the thresholds it supports.

With multiple harnesses, setup routes `blind_review` away from the primary `code_standard` harness, including Claude Code and OpenCode pairs. It prefers a bound, different model ID and excludes the implementation harness from review fallbacks. Confirm independence against the actual implementation run and check model families separately. When model IDs are missing or shared, the route reports the limitation.

The configured `memory_root` contains `standard/`, `inbox/`, `archive/`, and `projects/<repo>/memory/`. When no root is configured and the default store does not exist, the CLI recognizes the existing split layout at `~/.agents/memory/` and `~/.agents/projects/`. Sync the legacy projects separately by passing their scoped Git directory to `ego memory sync --dir`.

---

## Two-Stage Delivery (`Completed` vs `Proven`)

| Stage | Gate | Allowed Classifications |
|---|---|---|
| **Stage 1. Completed** | AC-derived fail-to-pass checks where applicable, integration, and independent `pressuring` review | `Completed` |
| **Stage 2. Proven** | Independent exercise of the delivered flow on a real target, representative container, or device, followed by `ego ship-check` | `REAL-PROVEN` · `LOCAL-CONTAINER-PROVEN` · `LOCAL-DEVICE-PROVEN` · `TEST-ONLY (blocked by external credentials)` · `FAILED` · `INCOMPLETE` |

Create an item with `ego item new feat sample-flow --repo sample-repo`. Under the item's `## Acceptance criteria` heading in `SPEC.md`, record each locked criterion as a list entry. Use a stable ID such as `- AC-1: Shows the order total`, or match the criterion's full title in the report. After exercising the flow, place its raw output under `evidence/` and write `proof-report.json` in the item directory. This example shows the report shape.

```json
{
  "revision": "<tested commit or build ID>",
  "acceptanceCriteria": [
    {
      "id": "AC-1",
      "classification": "LOCAL-CONTAINER-PROVEN",
      "evidence": ["evidence/order-flow.log"]
    }
  ]
}
```

Run `ego ship-check sample-flow --repo sample-repo --env local-container` to generate `DELIVERY-REPORT.md`, `DELIVERY-REPORT.html`, and `EVIDENCE.html`. The reports use one offline HTML template. Delivery shows scope and results. Evidence lists referenced files by criterion and links validated text, image, and PDF files. Open other artifact types directly from the ledger.

The CLI requires locked criteria in `SPEC.md`, matches one proof row per criterion, and verifies that cited files are nonempty and inside the item. Each `*-PROVEN` claim requires a matching environment and a tested revision or build ID. JSON imports remain `self-declared`. Exit `0` means every criterion has a proven classification at the supplied scope. Exit `1` means failure or incomplete evidence. Exit `2` means a command or input error. Exit `3` means at least one criterion is test-only and none failed or were incomplete. A dry run previews classifications and returns `0` if it completes without an error. `proof_env` in `models.local.toml` is a planning hint. Pass the environment you actually exercised to `ship-check`.

Use `--locale th` for Thai report labels or `--locale en` for English. The default follows the persona locale and falls back to English. Markdown content and evidence retain their authored language. The `pick-and-paste` form uses the locale in its own `meta.locale` field and keeps the same answer JSON format.

### Evidence across the delivery loop

| Loop | Evidence to keep |
|---|---|
| Inner | Expected and observed results tied to the criterion, tested revision, environment, and command or run link. Capture fail-to-pass for a reproduced defect. |
| Outer | Independent review outcome and separate execution of the delivered flow. Link raw outputs or screenshots to each criterion. |
| After deployment | Read-only smoke results for the deployed revision. For a regression or impact claim, record the baseline or control, metric, threshold, observation window, and observed result. |

See the [NIST Secure Software Development Framework](https://csrc.nist.gov/pubs/sp/800/218/final) for review and executable tests, [SLSA build provenance](https://slsa.dev/spec/v1.2/build-provenance) for linking execution to an artifact, and [Google's SRE canary guidance](https://sre.google/workbook/canarying-releases/) for baseline comparisons in production.

## Item templates and project trackers

New feature items get DDD, Spec, Tasks, Biz, and QA templates. Bugs, improvements, and spikes start with Spec, Tasks, and QA. The criteria in `SPEC.md` connect the plans, checks, and proof. Use `ego item scaffold <slug>` to add missing templates to any item while keeping authored files intact.

The workspace is the source for private planning and evidence in both tracker modes. A project starts in local mode. To switch explicitly, select the project with `--repo`.

```bash
ego tracker configure local --repo personal-project
ego tracker configure jira --repo team-project --site https://example.atlassian.net --project TEAM
ego tracker link sample-flow --repo team-project --issue TEAM-42
ego tracker status sample-flow --repo team-project
```

| Operation | Local ledger | Jira Cloud |
|---|---|---|
| Open a card or issue | `ego item new` adds a card to `STATUS.md` and prepares the internal specifications, tasks, and QA. | Link an existing issue or run `ego tracker create` with a reviewed title, Jira issue type ID, and separate issue details. |
| Record a comment | `ego tracker comment` records a dated Markdown update in `UPDATES.md`. Link relevant local evidence and follow-up work. | `ego tracker comment` posts a short update to the linked issue. State what changed, what a teammate can verify, and any next action. |

See the [CLI tracker examples](cli/README.md#project-trackers) for preview and apply commands, including the different content for opening an issue and posting an update.

---

## Strengths & Trade-offs

| Strengths | Trade-offs / Limitations |
|---|---|
| **Zero repo clutter:** Tracking, specs, and proof stay in `~/.egoless-chamber/workspaces/`, never polluting shared product PRs. | **External dependency on `ego` & Bun:** Requires `Bun >= 1.3` installed locally for CLI commands and deterministic hooks. |
| **Multi-harness from one source:** Single repo builds zero-symlink plugin bundles for Claude Code, Codex, Agy, and Grok. | **Harness capability variance:** Slash-command aliases (`/ego:amb`, etc.) and hook schemas differ across harnesses; `opencode` and `kiro-cli` rely on `ego sync` rather than native plugin bundles. |
| **Zero-token guardrails:** Critical safety checks (`ward`, `seal`) run deterministically in milliseconds without spending model context. | **Setup step required:** Concrete model routing is intentionally absent from Core, so users must run `ego setup` before `ego route` emits vendor CLI commands. |
| **Scoped proof:** `Completed` and `Proven` capture different stages of verification. | **Static `ship-check` boundary:** A reviewer still needs to inspect the cited content and confirm the reported execution. |
