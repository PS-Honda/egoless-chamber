# EGOLESS//CHAMBER — Phase 2 Roadmap (Completed)

> Captures owner directives (2026-11-28), the locked rename map, and all `gpt-6-luna @max` blind-audit hardening fixes implemented in Phase 2 (`v0.2.0`).
> The current skill and command are `coring` and `/ego:cor`. The Phase 2 names below record the original release.

---

## 1. Multi-Harness Plugin Distribution (Claude Code, Codex/ChatGPT, Agy, Grok) — DONE
Built from a single repository via `ego build-plugin` (`cli/lib/build-plugin.ts`):
- **Root Marketplaces:**
  - `.claude-plugin/marketplace.json` (Claude Code + Grok)
  - `.grok-plugin/marketplace.json` (Grok)
  - `.agents/plugins/marketplace.json` (Codex / ChatGPT)
- **Zero-Symlink Plugin Bundle (`plugins/ego/`):**
  - `.claude-plugin/plugin.json`, `.codex-plugin/plugin.json`, `.antigravity-plugin/plugin.json`, `.grok-plugin/plugin.json`, root `plugin.json`
  - `hooks.json` (Agy), `hooks/hooks.json` (Claude/Grok), `hooks/codex-hooks.json` (Codex), `hooks/core/{ward,sweep,seal,bearing}.ts`
  - `rules/AGENTS.md` + `skills/` (8 core + `pick-and-paste`) + `commands/{amb,gnd,prs,crys,drl,cnd,pol,ech}.md` (`/ego:****`)

---

## 2. Development Tool Repo vs Harness-Bound Runtime Workspace — DONE
- **Development Tool Repo (`<repo-root>`):** Universal Core framework, skills, templates, plugin manifests, and `ego` CLI.
- **Harness-Bound Runtime Workspace (`~/.egoless-chamber/` via `os.homedir()` or `EGO_HOME`):**
  - `~/.egoless-chamber/persona.toml` / `models.local.toml`
  - `~/.egoless-chamber/workspaces/<repo>/items/<type>-<slug>/`
  - `~/.egoless-chamber/memory/`

---

## 3. Core vs Persona Split, `ego setup` & Blind Audit Hardening — DONE
- **Universal Core (`registry/scopes.toml`):** Abstract 5 tiers (`apex`, `lead`, `mid`, `light`, `cheap`) + 14 work scopes, zero hardcoded vendor models/promos/deprecation dates.
- **Setup-Phase Discovery (`cli/lib/setup.ts`):** Probes installed harnesses (`claude`, `codex`, `agy`, `grok`, `kiro-cli`, `opencode`) and local configs into `~/.egoless-chamber/models.local.toml`.
- **Hardening Fixes:**
  1. **[Blocker]** OS-portable `os.homedir()/.egoless-chamber` workspace defaults (`cli/lib/persona.ts`, `cli/lib/workspace.ts`, `hooks/core/bearing.ts`).
  2. **[High]** `memory sync` defaults to dry-run, requires `--apply`, refuses unrelated staged index changes, and scopes `git add` to the memory directory.
  3. **[High]** `ship-check` enforces relative regular-file `realpath` containment inside item directory, honors `--env`, records `verificationSource`, and bundles `paper-theme.css`.
  4. **[High]** `ward` protects `develop` + `--force-with-lease`, fails closed on non-object JSON, and blocks interpreter/redirection `.audit` writes.
  5. **[High]** `pick-and-paste` validates `section.id`, escapes `s.id`, strips external `url(...)` in SVG styles, and sanitizes root `<svg>` attributes.
  6. **[Medium]** `triage` verifies `format`/`pageId`/`revision` + content hashes and rejects `.`/`..` project paths; `mcp-sync` validates `command`/`url`/`args`/`env`/`headers`; `setup` & `route` support all 6 harnesses including OpenCode and Grok.

---

## 4. Final Naming & Security Gate — DONE
- **Locked Renames:** CLI & plugin `ego`; runtime `~/.egoless-chamber`; skills `ambient` (`amb`), `grounding` (`gnd`), `pressuring` (`prs`), `crystallized` (`crys`), `drilling` (`drl`), `condensed` (`cnd`), `polishing` (`pol`), `echo-chamber` (`ech`); hooks `ward`, `sweep`, `seal`, `bearing`; CLI `ship-check` & `build-plugin`.
- **Skill Security Gate (`NVIDIA/SkillSpector v2.13.7 --no-llm`):** Post-Phase-2 scan on `skills/` returned `Score 9/100 (LOW)` (2 `MEDIUM: RA2 - Session Persistence` heuristic hits at `core/echo-chamber/SKILL.md:39` and `core/grounding/SKILL.md:10` from documenting the explicit `~/.egoless-chamber/workspaces/` ledger path; 0 injection/exfiltration/escalation findings).
