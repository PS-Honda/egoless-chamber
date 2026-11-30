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

## Minimum workflow

| Work | Start with |
| --- | --- |
| Small, reversible bug | Reproduce the symptom, fix it, run a targeted check, and link its result. |
| Feature or change spanning multiple components | Draft the ledger contract and review it before handing off implementation. |
| Work with security or data-integrity risk | Add a fresh review before implementation, plan recovery, and obtain independent proof. |

## Research before questions

- Think through the problem and inspect existing evidence first.
- Use divide and conquer when several uncertainties could change the conclusion. Break the problem into smaller questions until you can answer each with evidence. Resolve dependencies first, then check that the combined findings answer the original question.
- Answer factual questions from existing code and tests, the project knowledge base, or authoritative external sources and real examples. Check actual behavior when it can resolve uncertainty.
- When useful and authorized, delegate bounded read-only research. Ask the agent for its recommended answer, evidence, and any uncertainty that could change it.
- Before delegating, run `ego route raw_research --json`. Explicitly select and verify a bound `light` or `cheap` model on an available harness. If no eligible binding can be verified or the dispatch cannot pin that model, ask the owner which model to use and wait before dispatching. Never rely on the parent session's default model.
- Distinguish observations, assumptions, and decisions. Record only the evidence, constraints, and unknowns that affect the plan.

## Adaptive framing

- For routine, reversible choices within the requested scope, choose an evidence-backed default and proceed. State assumptions that affect the outcome and give the owner an easy way to correct them.
- Ask the owner when a choice changes the product goal, scope, agreed acceptance criteria, or a public commitment, or has significant security, data, cost, or rollback consequences. Ask when evidence still leaves a tradeoff that depends on the owner's priorities. Wait for the answer before doing work that depends on it.
- Bring a recommendation, its rationale, and the consequence of the choice. Group independent decisions into one short request. Ask one at a time when answers determine the next question.
- Use `pick-and-paste` for rich facts and discrete decisions.
- Include consequences, a recommendation, and its self-critique in decision forms.
- Add flow or comparison diagrams where they clarify a choice.
- Use `autonomous-defaults` for decisions the owner explicitly delegates. Required approvals and decisions outside that delegation still go to the owner.
- Do not treat elapsed time or silence as an answer to a required decision.
- Optionally run a tiny isolated spike to test a risky assumption.
- Keep a spike disposable and omit edge-case coverage.

## Draft, review, then hand off

- For a feature or multi-component change, write a draft in the resolved ledger before starting implementation. Use `ego item new` or `ego item scaffold` to create missing templates.
- Fill `SPEC.md` with scope, proposed behavior, and observable acceptance criteria, and `TASKS.md` with the work and dependencies. Add `DDD.md` for meaningful domain rules or component boundaries. Use the Biz and QA templates when stakeholders need those views.
- Show the proposed flow in the Spec or DDD when it has multiple steps, state transitions, or component handoffs. Use a small Mermaid flowchart, sequence diagram, or readable text flow. Include the main path and consequential failure or approval branches.
- Link the draft and its flow in the review handoff. Summarize the decisions and open questions and ask for approval to implement this version, unless the owner explicitly delegated approval of the framing contract. Wait for required decisions and any risk-tier review before locking the criteria and starting implementation. A conversation or scaffold alone does not satisfy this handoff.
- Keep the lightweight bug path and explicitly scoped disposable spikes separate from this feature handoff.
- Serve primary readers: PM, BA/BD, Senior Dev, Mid/Junior Dev, and QA.
- Include PO, UX/UI Designer, C-Level, and Tech Lead as needed.
- Record the locked scope, approval or delegated review disposition, and next action in the ledger.
- Describe bounded contexts, shared language, invariants, and replaceable seams.
- Favor simple layers and room to evolve future capabilities cleanly.
- Avoid speculative abstractions, flags, and gold-plating.
- Cross-link the packs and record decisions in their canonical location.
- Use neutral third-person prose in formal team material, following `persona.toml` locale and theme settings where configured.
- Route optional interface work through `polishing`.
- Hand locked criteria to `grounding` and independent reviewers (`pressuring`).
- Record unresolved choices without presenting them as approved scope.
