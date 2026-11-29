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
- Keep working notes in the external context ledger under `~/.egoless-chamber/workspaces/<repo>/`.
- Separate owner decisions from proposed recommendations.
- A question alone never locks a decision.
- Do not reopen an already settled policy.

## Minimum workflow

| Work | Start with |
| --- | --- |
| Small, reversible bug | Reproduce the symptom, fix it, run a targeted check, and link its result. |
| Feature spanning multiple components | Lock acceptance criteria, split the work, integrate it, and exercise the delivered flow. |
| Work with security or data-integrity risk | Add a fresh review before implementation, plan recovery, and obtain independent proof. |

## Research before questions

- Think through the problem and inspect existing evidence first.
- Use divide and conquer when several uncertainties could change the conclusion. Break the problem into smaller questions until you can answer each with evidence. Resolve dependencies first, then check that the combined findings answer the original question.
- For unfamiliar domains, research authoritative sources and real examples.
- Delegate small read-only research tasks when delegation is authorized and useful.
- Record sources, constraints, and unresolved facts.
- Present evidence-backed options instead of abstract speculation.
- Avoid speculative blockers that real execution logs can resolve.
- Check existing code and behavior before making technical claims.
- Distinguish observations, assumptions, and decisions.

## Adaptive framing

- Use one-at-a-time chat questions when choices depend on earlier answers.
- Use `pick-and-paste` for rich facts and discrete decisions.
- Include consequences, a recommendation, and its self-critique in decision forms.
- Add flow or comparison diagrams where they clarify a choice.
- Use `autonomous-defaults` only when the owner explicitly opts out of grilling.
- Record chosen defaults and their rationale.
- Do not treat elapsed time or silence as an answer to a required decision.
- Optionally run a tiny isolated spike to test a risky assumption.
- Keep a spike disposable and omit edge-case coverage.

## Draft then publish

- During framing write lean technical notes and grilling tasks only.
- Publish stakeholder material once the scope and decisions are solid.
- Serve primary readers: PM, BA/BD, Senior Dev, Mid/Junior Dev, and QA.
- Include PO, UX/UI Designer, C-Level, and Tech Lead as needed.
- Create an AI Execution Ledger with locked scope, status, and tasks.
- Start with `ego item new` or run `ego item scaffold` for an existing item. Fill the DDD, Spec, Tasks, Biz, and QA templates that the work needs.
- Use Biz, Tasks, and QA when stakeholders need a shared record of outcomes, work, and verification.
- Use DDD-Lite and Tech Design when the change introduces meaningful domain rules or component boundaries.
- Describe bounded contexts, shared language, invariants, and replaceable seams.
- Favor simple layers and room to evolve future capabilities cleanly.
- Avoid speculative abstractions, flags, and gold-plating.
- Cross-link the packs and record decisions in their canonical location.
- Use neutral third-person prose in formal team material, following `persona.toml` locale and theme settings where configured.
- Route optional interface work through `polishing`.
- Hand locked criteria to `grounding` and independent reviewers (`pressuring`).
- Record unresolved choices without presenting them as approved scope.
