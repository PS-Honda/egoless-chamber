---
name: ambient
description: Research, frame, and design a scoped change with traceable acceptance criteria.
---

# ambient

## Purpose

- Translate the owner goal into a contract that a team can build and verify.
- Choose the next action by the owner goal, not by the last artifact produced.
- Frame scaled features before implementation.
- A small bug can use a lightweight plan.
- A spike can build first to answer a narrow feasibility question.
- Keep working notes for tracked work in the resolved ledger. In repo storage, write the shared Markdown for teammates and keep private notes outside it.
- Separate owner decisions from proposed recommendations.
- A question alone never locks a decision.
- Do not reopen an already settled policy.

## Match the requested outcome

Use the requested outcome to decide which steps below apply.

- **Demonstration:** Use the supplied case or fixtures and label assumptions as hypothetical. If the owner asks to verify live facts, observe them read-only and distinguish them from the example. Keep product changes, tracking actions, and production checks outside the demonstration.
- **Planning:** Inspect the real evidence needed to ground the plan. Deliver the plan or handoff and stop there. Keep pending decisions visible. Approval of a requirement or plan alone does not authorize implementation.
- **Execution:** When the request authorizes implementation, execute only the authorized slice and apply its review and verification gates. Carry the requested outcome and scope forward into `grounding`. Ask only when ambiguity changes whether a consequential action is authorized.

## Choose the depth

| Work | Start with |
| --- | --- |
| Brainstorming or preparing for a conversation | A short brief with the goal, known facts, assumptions, viable options, and questions that affect the next decision. Stop when it is ready for that conversation. |
| Isolated, reversible bug or Tier 1–2 tweak | Capture expected behavior. Fast-track via `ego item quick [type] <slug> --goal "<outcome>" [--tier 1|2]`. For bugs, use `coring`. |
| Feature or multi-component change | Develop the contract in slices, then hand grounded, approved slices to `grounding`. |
| Tier 3, scientific design, or feedback-loop system | Load [causal inquiry](references/causal-inquiry.md) before locking scope or designing spikes. |

Choose depth by the next decision, uncertainty, and consequences. Use the risk tiers in `kernel/DELEGATION.md` to select implementation checks. A short request can expose a high-risk change.

## Research before questions

- Think through the problem and inspect existing evidence first.
- Use divide and conquer when several uncertainties could change the conclusion. Break the problem into smaller questions until you can answer each with evidence. Resolve dependencies first, then check that the combined findings answer the original question.
- Answer factual questions from existing code and tests, the project knowledge base, or authoritative external sources and real examples. Check actual behavior when it can resolve uncertainty.
- When useful and authorized, delegate bounded read-only research. Ask the agent for its recommended answer, evidence, and any uncertainty that could change it.
- Before delegating research, run `ego route raw_research --json`. Pin a verified `light` or `cheap` binding on an available harness. If no eligible binding can be pinned, do the bounded research in the current session when feasible. If delegation is needed, ask the owner for a model and wait before dispatching.
- Distinguish observations, assumptions, and decisions. Record only the evidence, constraints, and unknowns that affect the plan.
- Verify any credential, target DB/environment, or permission claim with a read-only probe before recommending or locking it; if probing is unavailable, mark it `UNVERIFIED` as a blocking dependency rather than assuming from names. For changes touching external infrastructure boundaries ("What sits in front of or behind this component?" — LB, TLS, ingress, gateway, DNS, redirects), probe live topology read-only first or mark `UNVERIFIED` and escalate to Tier 3 minimum.

## Necessity and seam triage

- Before locking a slice, apply [build or reuse](references/build-or-reuse.md): is the code needed, does equivalent code, a platform feature, or an installed dependency already do it, and what do the unbuilt options cost.
- Hunt the real-use cases the spec or BRD missed. Sort each into Support, Block at seam, or Skip so downstream code stays small. **Seam stopping rule:** stop tracing downstream edge cases once an upstream seam blocks them or a question cannot change the next action. Record the result in `SPEC.md`.
- Judge a proposed dependency by the nature of the feature, not by release frequency alone.
- If the triage shows a smaller or no-code route, bring it to the owner as a recommendation before locking.

## Adaptive framing

- For routine, reversible choices within the requested scope, choose an evidence-backed default and proceed. State assumptions that affect the outcome and give the owner an easy way to correct them.
- Ask the owner when a choice changes the product goal, scope, agreed acceptance criteria, or a public commitment, or has significant security, data, cost, or rollback consequences. Ask when evidence still leaves a tradeoff that depends on the owner's priorities. Wait for the answer before doing work that depends on it.
- Bring a recommendation, its rationale, and the consequence of the choice. Group independent decisions into one short request. Ask one at a time when answers determine the next question.
- Default to chat for one short decision or when an answer determines the next question. Use Markdown for a shareable brief. Use `pick-and-paste` when bundling independent decisions saves a round of discussion or the reader benefits from structured answers or an interactive comparison. Include only unresolved choices that need the reader's input, with consequences and concise recommendations. Keep settled facts and routine follow-ups as context. Choose a flow or before/after view for changes in steps, a journey for experience over time, and a matrix when shared rows and columns make differences easier to scan.
- Use `autonomous-defaults` for decisions the owner explicitly delegates. Required approvals and decisions outside that delegation still go to the owner.
- Do not treat elapsed time or silence as an answer to a required decision.
- Use a tiny isolated spike when the requested outcome permits it and it can resolve a risky assumption.
- Keep a spike disposable and omit edge-case coverage.
- When a design conversation grows past ~5 turns, proactively offer a `pick-and-paste` (`pap`) or structured brief checkpoint to consolidate settled facts and open decisions.

## Draft and review by scope

- Put reusable drafts for tracked work in the resolved ledger as each slice stabilizes. Use `ego item new` or `ego item scaffold` when needed. Keep behavior, boundaries, and observable criteria in `SPEC.md`. Keep proposed criteria outside the `Acceptance criteria` section until locked. Link optional DDD, QA, or Biz material to the same criteria. Grounding owns the implementation task breakdown.
- Start with one orchestrator draft. Delegate disjoint pieces in parallel only when the scope is stable enough for reuse and the work can proceed independently. Before dispatch, run `ego route stakeholder_docs --json`, verify and pin an available bound `mid` model, and stay within the route concurrency limit. If unavailable, keep local drafts small or defer optional work. Never silently promote a document worker to `lead` or `apex`.
- Use `lead` for a material tradeoff, contradiction, or final contract judgment that needs it. Consult `ego route frame_grill --json` if a separate framing model is useful. Reserve `apex` for a specific architecture decision with significant impact that remains unresolved after evidence and focused review. Record the reason and scope of any escalation. Bring questions that only the owner or users can answer to them.
- Cross-check evidence, domain rules, and examples against the Spec. Use [discovery methods](references/discovery-evidence.md) for consequential gaps in user experience, service handoffs, behavior, or quality attributes. For stateful or cross-component behavior, show the main path and relevant failure or approval branches. Route a focused interface prototype through `polishing` when it can resolve an open question.
- Share a short checkpoint when a slice is ready or a material decision is needed. Link the draft and summarize scope, observable criteria, and open decisions. Lock only slices with `## Risk tier` filled in `SPEC.md`, required decisions and risk-tier review resolved (including Tier 3 pre-lock contract review), and owner approval or explicit delegated authority. Use `ego item decisions <slug>` to check settled decisions before opening new questions, and `ego item stage <slug> <stage>` to persist stage, run mode, and ball-in-court in `TASKS.md`. Record the approval, selected Run Mode (`Step-Gate`, default for Tier 3, or `Run-to-Merge-Gate`, opt-in for Tier 1–2), and next action. End every checkpoint or phase transition with the 4-line Ball-in-Court Status Footer (`Stage`, `Ball in court`, `Blocker`, `Remaining & ETA`) and update `TASKS.md` on stage transitions (Stage-Transition Heartbeat). Unresolved independent slices can stay in discovery.
- Deadline pressure shrinks **scope** (fewer acceptance criteria or a smaller slice), never **risk-tier gates**. Propose a smaller slice instead of skipping `grounding`, `ego item gate <slug>`, or review gates.
- Give `grounding` the slice, evidence, dependencies, and risk tier for planning. Mark proposed scope and unresolved decisions. Dispatch implementation only for an authorized, locked slice. Activate delivery tracking and run `ego item gate <slug>` before the first product file write outside the ledger. If a pre-scope estimate helps the conversation, give a range with its assumptions, exclusions, and biggest uncertainties. Keep cost and elapsed time distinct.
