# Causal Inquiry & Formal Verification

Lazy-loaded deep contemplation guide. Skip on routine Tier 1–2 work.

## Budget gate (Value of Information)

Open this guide only when `Cost(inquiry) << P(error) * Cost(reversal)`:
- Tier 3 changes (auth, data integrity, irreversible or external infra boundaries)
- Scientific, quantitative, or feedback-loop system design
- `coring` 2-strike stalls (two failed repair attempts on the same symptom)

## 4-step causal frame

1. **Symptom & scope:** State measurable friction without embedding a solution name. Separate observed facts from assumptions.
2. **Conditions & impulse:** Map the causal chain, reinforcing/balancing feedback loops (`R`/`B`), and delays. Check whether removing needless machinery eliminates the symptom before adding components.
3. **Target invariants:** Define the steady-state condition where the failure cannot exist as falsifiable criteria (including deletion or an upstream seam guard).
4. **Proportionate path (Benefit / Hidden Harm / Escape Hatch):** For each viable option, record (a) expected gain, (b) hidden failure mode or lock-in, and (c) the seam guard or rollback exit that caps that harm.

## Scientific & forensic rigor

- Form competing hypotheses (`H0`, `H1`, ...). Record the single observation or test that falsifies each one before building.
- Lock baseline, metric, threshold, and observation window before running a spike or rollout experiment.
- Tag claims by evidence class (`code`, `git`, `runtime`, `doc`, or `UNVERIFIED`). Never treat correlation or an untested explanation as root cause.
- Stop tracing downstream once a decision-relevant upstream seam blocks the failure or a question cannot change the next action.

## TypeScript + Bun 3-trigger formal rule

Skip formal methods on ~90% of CRUD, UI, and wiring tasks. Apply them only when a trigger holds:

| Trigger | Method (TypeScript + Bun) |
| --- | --- |
| Parsers, encoders, or conservation laws | Seeded property tests (`forAll` in `cli/__tests__/helpers/prop.ts`) |
| Combinatorial rules, bounds, or RBAC/pricing conflicts | Optional external SMT solver (e.g. `z3-solver` WASM; not a repo dependency) |
| Tier 3 concurrency, retries, or multi-step state machines | Finite-state BFS (`exploreStateSpace` in `prop.ts`; optional external `fast-check` scheduler for async races) |

Record the counterexample trace (or checked state count) alongside the criterion it proves.
