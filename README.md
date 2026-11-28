# EGOLESS//CHAMBER (`ego`)

> **Bun + TypeScript** · **8 Core Skills + 1 Standalone** · **4 Zero-Token Hooks** · **4 Harnesses (Claude Code, Codex, Agy, Grok)**

**EGOLESS//CHAMBER (`ego`)** is a lean, harness-agnostic engineering workflow framework inspired by Gerald Weinberg's *Egoless Programming* (1971). It separates artifact quality from author identity by moving planning and tracking out of shared product repositories into an external Context Ledger, enforcing critical safety and evidence rules through zero-token deterministic hooks, and requiring zero-bias review plus independent runtime proof before declaring work shipped.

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

# Or non-interactive setup
ego setup --host claude --available claude,codex,agy
```
Optionally copy `registry/persona.example.toml` to `~/.egoless-chamber/persona.toml` to customize `workspace_root`, `memory_root`, `locale`, `report_theme`, and `interaction_mode`.

### 4. Build & Install the 4-Harness Plugin (`ego build-plugin`)
Generate the zero-symlink plugin bundle under `plugins/ego/` and root marketplace catalogs:
```bash
bun run build:plugin
```
- **Claude Code:** Add this repository as a marketplace and install plugin `ego` (`.claude-plugin/marketplace.json` -> `plugins/ego/.claude-plugin/plugin.json`). Slash commands register as `/ego:<skill>` and `/ego:<alias>` (for example `/ego:ambient` or `/ego:amb`).
- **Codex / ChatGPT:** Register `.agents/plugins/marketplace.json` pointing to `plugins/ego/.codex-plugin/plugin.json` (`skills` + `hooks/codex-hooks.json`).
- **Agy (Antigravity):** Load `plugins/ego/` directly (`plugin.json`, `.antigravity-plugin/plugin.json`, root `hooks.json`, `rules/AGENTS.md`, `skills/`).
- **Grok CLI:** Add `.grok-plugin/marketplace.json` (`grok plugin marketplace add ./egoless-chamber && grok plugin install ego --trust`).

---

## Visual Overview (A4 Reference Sheets)

| Sheet 1: System Architecture | Sheet 2: Skills Workflow | Sheet 3: Hooks & Routing |
|---|---|---|
| [![System Architecture Overview](docs/assets/a4-01-system-overview.jpg)](docs/assets/a4-01-system-overview.jpg) | [![Skills Workflow and Two-Stage Delivery](docs/assets/a4-02-skills-workflow.jpg)](docs/assets/a4-02-skills-workflow.jpg) | [![0-Token Hooks and Abstract Tier Routing](docs/assets/a4-03-hooks-and-routing.jpg)](docs/assets/a4-03-hooks-and-routing.jpg) |

---

## End-to-End Workflow

```mermaid
flowchart TD
    Start(["Session Start (bearing.ts hook)<br/>Injects STATUS.md & MEMORY.md"]) --> Entry{"Work Type?"}

    Entry -->|"New feature / design"| Amb["1. ambient (/ego:amb)<br/>Research · Adaptive Grill / pick-and-paste<br/>DDD-Lite & Tech Design"]
    Entry -->|"Bug / regression"| Drl["drilling (/ego:drl)<br/>Minimal Repro · Root Cause · Repair"]
    Entry -->|"UI / UX brief"| Pol["polishing (/ego:pol)<br/>Mode A (Brief) · Mode B (Draft)"]
    Entry -->|"CLI / sync / memory"| Ech["echo-chamber (/ego:ech)<br/>ego setup · sync · mcp · memory"]

    Amb -->|"Decision form needed"| Pap["pick-and-paste<br/>11-Type Offline HTML Form"]
    Pap --> Amb

    Amb -->|"Locked Spec & AC"| Gnd["2. grounding (/ego:gnd)<br/>External Ledger ~/.egoless-chamber<br/>Disjoint Lane Briefs · Worktrees"]
    Pol --> Gnd
    Drl --> Gnd

    Gnd -->|"ward.ts (PreToolUse)<br/>sweep.ts (PostToolUse)<br/>seal.ts (Stop)"| Prs["3. pressuring (/ego:prs)<br/>Zero-Bias Fresh Context Review<br/>Standards · Spec · Security"]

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
| `pressuring` | `/ego:prs` | Zero-bias pre-Tier-3 and post-batch review (standards, spec, security) | Evidence-backed findings without author/log bias |
| `crystallized` | `/ego:crys` | Separate `Completed` from `Proven` via `ego ship-check` | `DELIVERY-REPORT.md`, `DELIVERY-REPORT.html` + `paper-theme.css` |
| `drilling` | `/ego:drl` | Minimal reproduction, execution trace, root-cause repair | Fail-to-pass regression check and causal summary |
| `condensed` | `/ego:cnd` | Living spec reconciliation, ledger compaction, memory triage | Updated specs, compacted `SUMMARY.md`, memory promotions |
| `polishing` | `/ego:pol` | Mode A (faithful senior UX brief) & Mode B (restrained UI draft) | Responsive (`390px`+) accessible UI with state coverage |
| `echo-chamber` | `/ego:ech` | Operate `ego` CLI, setup discovery, sync, MCP, and memory | Synced harness configs, validated plugin bundle |
| `pick-and-paste` | *(standalone)* | Offline 11-type HTML decision & memory triage form | Self-contained HTML + JSON answer export (`plan-review-answers/v1`) |

---

## Deterministic 0-Token Hooks (`hooks/core/`)

All four hooks run with Bun (`exit 0` allow, `exit 2` block/error) and invoke **zero LLM tokens**:

1. **`ward.ts` (`PreToolUse`):** Fails closed on malformed/non-object JSON payloads; blocks `git push --force` / `--force-with-lease` on `main`, `master`, `develop`, and `release*`; blocks `git checkout --theirs`; blocks writes to `.audit` (including `python`/`node`/`bun`/shell redirection); blocks unapproved online MCP calls; blocks `git worktree remove --force` when symlinks or junctions are present inside the target.
2. **`sweep.ts` (`PostToolUse`):** Scans read-only for leftover `.audit` directories and previews merged branches and worktrees without deleting anything.
3. **`seal.ts` (`Stop`):** Enforces that `REPORT.md` cites at least one executed command paired with `PASS`, `FAIL`, or `N/A`, and requires an explicit reason for any `INCOMPLETE` line.
4. **`bearing.ts` (`SessionStart`):** Resolves the repository root from `cwd` and prints the external `STATUS.md` and project `MEMORY.md` pointers.

---

## CLI Reference (`ego`)

| Command | Purpose |
|---|---|
| `ego doctor [--home dir]` | Inspect harness/tool availability, `EGO_HOME`, and `<= 450k` context limits |
| `ego setup [--host h] [--available list] [--models json] [--dry-run]` | Probe installed harnesses & local models; write `~/.egoless-chamber/models.local.toml` |
| `ego sync [--target all\|claude\|codex\|agy\|kiro\|grok\|opencode] [--apply]` | Preview or apply skill links and context window settings (dry-run by default) |
| `ego mcp sync [--mcp-file path] [--profile core\|work] [--apply]` | Validate MCP schemas and sync to all 6 harnesses with `.bak-ego` backups |
| `ego tierlist [--abstract]` / `ego route <scope> [--json]` | Inspect the 14 work scopes and get harness CLI invocation hints |
| `ego workspace init <repo> [--root dir]` | Initialize external ledger (`STATUS.md`, `SUMMARY.md`, `proof.config.json`) |
| `ego item new <feat\|bug\|improve\|spike> <slug>` | Create isolated work item (`SPEC.md`, `TASKS.md`, `REPORT.md`, `evidence/`) |
| `ego memory list\|audit\|triage-html\|apply\|promote\|sync` | Inspect, audit, generate HTML triage forms, and safely Git-sync memory (`--apply` required) |
| `ego ship-check <item> [--env local\|staging] [--dry-run]` | Enforce relative regular-file `realpath` evidence containment and emit delivery reports |
| `ego build-plugin [--check]` | Build or validate the zero-symlink 4-harness plugin bundle (`plugins/ego/`) |

---

## Core vs Persona Split & 14 Abstract Work Scopes

Universal Core (`registry/scopes.toml`) defines **5 capability tiers** (`apex`, `lead`, `mid`, `light`, `cheap`) across **14 scopes** (`raw_research`, `frame_grill`, `stakeholder_docs`, `tiny_spike`, `code_standard`, `code_complex`, `code_exhaustive`, `code_cheap`, `ui_surface`, `bug_trace`, `blind_review`, `live_proof`, `stuck_escalate`, `just_chatting`).

User-specific preferences — `workspace_root`, `memory_root`, `locale`, `report_theme`, `interaction_mode`, and concrete model bindings — live strictly in `~/.egoless-chamber/persona.toml` and `models.local.toml`. Whether you use 1 harness or 4 harnesses, `ego setup` adapts all 14 scopes without touching Core.

---

## Two-Stage Delivery (`Completed` vs `Proven`)

| Stage | Gate | Allowed Classifications |
|---|---|---|
| **Stage 1: Completed** | AC-derived fail-to-pass targeted tests + integration + `pressuring` blind review | `Completed` (never equated with production proof) |
| **Stage 2: Proven** | `ego ship-check` + independent container/browser/real-system exercise | `REAL-PROVEN` · `LOCAL-CONTAINER-PROVEN` · `TEST-ONLY (blocked by external credentials)` · `FAILED` · `INCOMPLETE` |

`ego ship-check` rejects absolute paths, `../` traversals, and directories cited as evidence, downgrades `REAL-PROVEN` when `--env local` or stubbed services are used, and separates `self-declared` from `cli-executed` verification in both `DELIVERY-REPORT.md` and `DELIVERY-REPORT.html`.

---

## Strengths & Trade-offs

| Strengths | Trade-offs / Limitations |
|---|---|
| **Zero repo clutter:** Tracking, specs, and proof stay in `~/.egoless-chamber/workspaces/`, never polluting shared product PRs. | **External dependency on `ego` & Bun:** Requires `Bun >= 1.3` installed locally for CLI commands and deterministic hooks. |
| **Multi-harness from one source:** Single repo builds zero-symlink plugin bundles for Claude Code, Codex, Agy, and Grok. | **Harness capability variance:** Slash-command aliases (`/ego:amb`, etc.) and hook schemas differ across harnesses; `opencode` and `kiro-cli` rely on `ego sync` rather than native plugin bundles. |
| **Zero-token guardrails:** Critical safety checks (`ward`, `seal`) run deterministically in milliseconds without spending model context. | **Setup step required:** Concrete model routing is intentionally absent from Core, so users must run `ego setup` before `ego route` emits vendor CLI commands. |
| **Honest proof separation:** Prevents "unit tests passed" from masquerading as real end-to-end verification (`Completed` vs `Proven`). | **Static `ship-check` boundary:** When reading static `proof-report.json` instead of an automated runner, `ship-check` marks `verificationSource` as `self-declared` and relies on human/reviewer inspection of the cited evidence files. |
