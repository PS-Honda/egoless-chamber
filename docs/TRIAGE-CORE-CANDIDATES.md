# Triage of Core Skills & Patterns vs Optional Work Packs

This note records the boundary between **Universal Core** (tracked in `egoless-chamber`) and **Optional Work / Persona Packs** (configured per user/team outside Core).

## 1. Universal Core (8 Core Skills + 2 Standalone Skills + 4 Hooks)
| Component | Role |
|---|---|
| `ambient` (`/ego:amb`) | Research, adaptive framing, DDD-Lite, tech design |
| `grounding` (`/ego:gnd`) | External context ledger, bounded lane briefs, worktree integration |
| `pressuring` (`/ego:prs`) | Zero-bias pre/post standards, spec, and security review |
| `crystallized` (`/ego:crys`) | Two-stage delivery (`Completed` vs `Proven`) and reports |
| `coring` (`/ego:cor`) | Deterministic failure reproduction and root-cause repair |
| `condensed` (`/ego:cnd`) | Living spec reconciliation, ledger compaction, memory triage |
| `polishing` (`/ego:pol`) | Mode A (faithful UX brief) & Mode B (restrained UI draft) |
| `echo-chamber` (`/ego:ech`) | `ego` CLI, `setup`, harness sync, memory & plugin management |
| `pick-and-paste` | Standalone 11-type HTML decision & triage form |
| `service-blueprint` | Standalone offline HTML+SVG service blueprint generator with geometry linter |
| `ward` / `sweep` / `seal` / `bearing` | Deterministic 0-token safety, hygiene, evidence, and pointer hooks |

## 2. Persona & Local Environment Boundary
User-specific preferences belong in `~/.egoless-chamber/persona.toml` (or gitignored `registry/persona.local.toml`) and `~/.egoless-chamber/models.local.toml`, never in Universal Core:
- `workspace_root` and `memory_root` paths
- Conversation `locale` (e.g. `en`, `th`) and `report_theme`
- `interaction_mode` (`grill` vs `autonomous`)
- Installed harnesses and concrete vendor model mappings (`ego setup`)
- Company/team-specific integrations (issue trackers, wikis, CI servers, cloud registries) as optional external packs.
