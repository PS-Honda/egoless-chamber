# EGOLESS//CHAMBER — Architecture Blueprint

> Replaces fragmented planning/review skills and in-repo tracking with an external, multi-user-safe **Spec-Driven Context Ledger**, a unified **`ambient` (`research-plan-design`)** pipeline biased toward **Under-engineer > Over-engineer**, and **Two-Stage Delivery (`Completed` vs `Proven`)**.

---

## 1. External Harness Workspace ("Spec-Driven Context Ledger")

### Why In-Repo Tracking Breaks Down
1. **No compaction/summary:** Old or large milestones/tasks bloat context forever.
2. **Multi-user `running` collision:** Shared tracking inside a code repo causes state conflicts when multiple devs/agents work concurrently.
3. **Manual trigger / teammate friction:** Teammates who use different tools never trigger it and produce inconsistent docs.
4. **Feature-only worldview:** No clean lightweight track for `bug`, `improve`, or small `spike` PoCs.
5. **Repo pollution:** AI tracking artifacts clutter code PRs and force-aligning teammates fails.

### Context Ledger
- **Location** defaults to `~/.egoless-chamber/workspaces/<repo>/` or the persona's `workspace_root`. A repo can opt into `.ego-ledger/` to share handoff Markdown on its Git branches with private evidence excluded.
- **Pointer hook (`bearing.ts`):** Shares the CLI resolver for the external status and project memory. A repo and its worktrees share a default workspace. Independent repos can opt in to a named workspace.
- **Multi-user / concurrent safety:** Active work is isolated per work-item & owner/lane under `items/<type>-<slug>/` (`feat-`, `bug-`, `improve-`, `spike-`) instead of a single global `running` pointer.
- **Rolling Compaction:** `STATUS.md` stays **< 100 lines** (active state + links to full specs). Completed items roll into `SUMMARY.md` when status reaches capacity.
- **Project trackers:** The local ledger stores the item's specifications and proof in either mode. A workspace can stay local or bind its items to a Jira Cloud project. Jira issue descriptions and comments are separately prepared and previewed. Publishing stakeholder documentation remains a separate workflow.

---

## 2. Unified `ambient` (`research-plan-design`) Pipeline

Combines grilling, decision forms, research, DDD-Lite, and Tech Design into one adaptive pipeline:

### Stage 0 — Owner Goal & Evidence
- Start from the owner's goal and answer factual questions from code, tests, project knowledge, and authoritative sources.
- When useful and authorized, delegate bounded read-only research and ask for a recommendation with evidence.

### Stage 1 — Adaptive Framing + Optional Tiny `spike`
- **Routine defaults:** Choose reversible, in-scope details from the evidence. For example, reuse the project's pagination pattern for a small feature and surface any assumption that affects behavior.
- **Owner decisions:** Bring a recommendation and consequences when a choice changes the goal, scope, agreed acceptance criteria, public commitments, or carries significant risk. Group independent decisions and ask sequentially when answers depend on each other.
- **HTML Decision Form (`pick-and-paste`):** Used when facts are rich & discrete so the owner can review `pros/cons/consequence`, `recommendation` + `selfCritique`, and `flow`/`compare` diagrams in one pass.
- **Throwaway `spike` (optional mid-frame):** Small feasibility PoC to prove a risky technical assumption works (no edge cases, throwaway or clearly isolated).

### Stage 2 — Draft-First → Publish-When-Solid Stakeholder Fan-Out
- **During Draft:** Write ONLY lean technical notes or grilling tasks (avoid premature doc churn).
- **When Ready:** Generate concise, cross-linked docs serving:
  - **Primary Stakeholders:** Project Manager, BA/BD, Senior Dev, Mid/Junior Dev, QA
  - **Secondary Stakeholders (as needed):** PO, UX/UI Designer, C-Level, Tech Lead
- **Output Pack:**
  1. **AI Execution Ledger** (external workspace `STATUS.md` + `TASKS.md` with locked scope)
  2. **Biz / Story / Acceptance / Tasks Pack**
  3. **QA Baseline Test Pack** (happy paths + key boundaries for dev self-check & QA)
  4. **Pragmatic DDD-Lite + Technical Design Spec** — explicit **Under-engineer > Over-engineer** bias: clean bounded contexts, ubiquitous language, core invariants, and replaceable seams, leaving room for future capabilities instead of gold-plating.
  5. **Optional UX/UI Wireframe Draft (`polishing`):** Mode A (Senior-UX Brief → faithful build) vs Mode B (Exploratory wireframe + design tokens).

### Stage 3 — Living Spec Feedback Loop (`condensed`)
- After each milestone, update DDD-Lite, Tech Design, and QA Baseline docs back to match reality so the codebase stays maintainable long-term.

---

## 3. Two-Stage Delivery (`Completed` vs `Proven`)

1. **`Completed` (`grounding` + `pressuring`):**
   - Delegated lane completes scoped tasks + AC-traced fail-to-pass targeted tests.
   - **Test Oracle Rule:** Tests must derive from the **spec/AC**, never reverse-engineered from the implementation.
2. **`Proven` (`crystallized` / `ego ship-check`):**
   - Independent Proof Verification: prove on **Local Container + Headless Browser / API smoke** (or staging/Test when external creds are required).
   - Explicitly separate **`REAL-PROVEN`** from **`LOCAL-CONTAINER-PROVEN`** and **`TEST-ONLY (blocked by external credentials)`**.
   - Emit a **Milestone Delivery Report** (`DELIVERY-REPORT.md` / `DELIVERY-REPORT.html` + bundled `paper-theme.css`) combining: Work Tasks + Biz/AC Traceability + Proof Evidence + Living Spec Sync.

---

## 4. HTML Forms & Reports Stack

- **`pick-and-paste`** provides 11 input types (`single`, `multiple`, `choice-other`, `text-short`, `text-long`, `yes-no-depends`, `number`, `scale`, `date`, `ordering`, `matrix`), 1-click `recommendation` + `selfCritique`, and built-in `flow`, `compare`, and sanitized inline `svg`/Mermaid diagrams.
- Delivery and Evidence pages use one read-only HTML template and the same paper palette as `pick-and-paste`. Both render offline with English or Thai interface labels.
