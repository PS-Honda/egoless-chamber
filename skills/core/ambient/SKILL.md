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
- Keep working notes in the resolved ledger. In repo storage, write the shared Markdown for teammates and keep private notes outside it.
- Separate owner decisions from proposed recommendations.
- A question alone never locks a decision.
- Do not reopen an already settled policy.

## Choose the depth

| Work | Start with |
| --- | --- |
| Brainstorming or preparing for a conversation | A short brief with the goal, known facts, assumptions, viable options, and questions that affect the next decision. Stop when it is ready for that conversation. |
| Isolated, reversible bug | Capture the expected behavior and use `coring` for reproduction, focused repair, and a targeted check. Use the delivery gate for the risk tier. |
| Feature or multi-component change | Develop the contract in slices, then hand grounded, approved slices to `grounding`. |

Choose depth by the next decision, uncertainty, and consequences. Use the risk tiers in `kernel/DELEGATION.md` to select implementation checks. A short request can expose a high-risk change.

## Research before questions

- Think through the problem and inspect existing evidence first.
- Use divide and conquer when several uncertainties could change the conclusion. Break the problem into smaller questions until you can answer each with evidence. Resolve dependencies first, then check that the combined findings answer the original question.
- Answer factual questions from existing code and tests, the project knowledge base, or authoritative external sources and real examples. Check actual behavior when it can resolve uncertainty.
- When useful and authorized, delegate bounded read-only research. Ask the agent for its recommended answer, evidence, and any uncertainty that could change it.
- Before delegating research, run `ego route raw_research --json`. Pin a verified `light` or `cheap` binding on an available harness. If no eligible binding can be pinned, do the bounded research in the current session when feasible. If delegation is needed, ask the owner for a model and wait before dispatching.
- Distinguish observations, assumptions, and decisions. Record only the evidence, constraints, and unknowns that affect the plan.

## Adaptive framing

- For routine, reversible choices within the requested scope, choose an evidence-backed default and proceed. State assumptions that affect the outcome and give the owner an easy way to correct them.
- Ask the owner when a choice changes the product goal, scope, agreed acceptance criteria, or a public commitment, or has significant security, data, cost, or rollback consequences. Ask when evidence still leaves a tradeoff that depends on the owner's priorities. Wait for the answer before doing work that depends on it.
- Bring a recommendation, its rationale, and the consequence of the choice. Group independent decisions into one short request. Ask one at a time when answers determine the next question.
- Use chat for a short or dependent decision. Use Markdown for a shareable brief. Use `pick-and-paste` when independent questions benefit from a single form with consequences, recommendations, and short critiques. Choose a flow or before/after comparison for a change in steps, option cards or a small table for tradeoffs, a journey for experiences over time, and a matrix when common rows and columns make differences easier to scan. Add another view when it answers a different question from the same evidence.
- Use `autonomous-defaults` for decisions the owner explicitly delegates. Required approvals and decisions outside that delegation still go to the owner.
- Do not treat elapsed time or silence as an answer to a required decision.
- Optionally run a tiny isolated spike to test a risky assumption.
- Keep a spike disposable and omit edge-case coverage.

## Draft and review by scope

- Draft material that will be reused in the resolved ledger as each slice stabilizes. Use `ego item new` or `ego item scaffold` when needed. Keep behavior, boundaries, and observable criteria in `SPEC.md`. Keep proposed criteria outside the `Acceptance criteria` section until locked. Link optional DDD, QA, or Biz material to the same criteria. Grounding owns the implementation task breakdown.
- Start with one orchestrator draft. Delegate disjoint pieces in parallel only when the scope is stable enough for reuse and the work can proceed independently. Before dispatch, run `ego route stakeholder_docs --json`, verify and pin an available bound `mid` model, and stay within the route concurrency limit. If unavailable, keep local drafts small or defer optional work. Never silently promote a document worker to `lead` or `apex`.
- Use `lead` for a material tradeoff, contradiction, or final contract judgment that needs it. Consult `ego route frame_grill --json` if a separate framing model is useful. Reserve `apex` for a specific architecture decision with significant impact that remains unresolved after evidence and focused review. Record the reason and scope of any escalation. Bring questions that only the owner or users can answer to them.
- Cross-check evidence, domain rules, and examples against the Spec. Use [discovery methods](references/discovery-evidence.md) for consequential gaps in user experience, service handoffs, behavior, or quality attributes. For stateful or cross-component behavior, show the main path and relevant failure or approval branches. Route a focused interface prototype through `polishing` when it can resolve an open question.
- Share a short checkpoint when a slice is ready or a material decision is needed. Link the draft and summarize scope, observable criteria, and open decisions. Lock only slices with the required decisions and risk-tier review resolved and owner approval or explicit delegated authority. Record the approval and next action. Unresolved independent slices can stay in discovery.
- Give `grounding` the locked slice, relevant evidence, dependencies, and risk tier for planning. Activate delivery tracking when implementation starts. If a pre-scope estimate helps the conversation, give a range with its assumptions, exclusions, and biggest uncertainties. Keep cost and elapsed time distinct.
