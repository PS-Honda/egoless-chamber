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
- **Views for decisions:** Use chat or Markdown for short decisions and briefs. Use `pick-and-paste` when a set of independent questions benefits from a form. Choose a comparison, matrix, or flow according to what the reader needs to see.
- **Throwaway `spike` (optional mid-frame):** Small feasibility PoC to prove a risky technical assumption works (no edge cases, throwaway or clearly isolated).

### Stage 2 — Draft and lock scope by slice
- A discovery brief can close a conversation-preparation request. For delivery, draft each stable slice in the ledger and link any DDD, QA, or stakeholder material to its criteria.
- Use bound `light` or `cheap` research workers and bound `mid` document workers when delegation pays off. Reserve stronger reasoning for a material decision or risk.
- Lock a slice after required decisions and review are resolved. Grounding maps approved criteria to work, checks, dependencies, risk tier, and estimates before dispatch.

### Stage 3 — Living Spec Feedback Loop (`condensed`)
- After each milestone, update DDD-Lite, Tech Design, and QA Baseline docs back to match reality so the codebase stays maintainable long-term.

---

## 3. Two-Stage Delivery (`Completed` vs `Proven`)

1. **`Completed` (`grounding` and applicable review):**
   - Work passes targeted checks and the integration and review gates required by its risk tier and repository.
   - **Test Oracle Rule:** Tests must derive from the **spec/AC**, never reverse-engineered from the implementation.
2. **`Proven` (`crystallized` / `ego ship-check`):**
   - Independent Proof Verification: prove on **Local Container + Headless Browser / API smoke** (or staging/Test when external creds are required).
   - Explicitly separate **`REAL-PROVEN`** from **`LOCAL-CONTAINER-PROVEN`** and **`TEST-ONLY (blocked by external credentials)`**.
   - Use the generated delivery report and evidence views when sharing milestone proof.

---

## 4. HTML Forms & Reports Stack

- **`pick-and-paste`** provides 11 input types (`single`, `multiple`, `choice-other`, `text-short`, `text-long`, `yes-no-depends`, `number`, `scale`, `date`, `ordering`, `matrix`), 1-click `recommendation` + `selfCritique`, and built-in `flow`, `compare`, and sanitized inline `svg`/Mermaid diagrams.
- Delivery and Evidence pages use one read-only HTML template and the same paper palette as `pick-and-paste`. Both render offline with English or Thai interface labels.
