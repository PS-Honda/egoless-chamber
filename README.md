# EGOLESS//CHAMBER

EGOLESS//CHAMBER is a workflow for engineers who use coding agents and want to show how a change was checked. It keeps a ledger of decisions and evidence, gives reviewers a fresh context, and records what was exercised after implementation.

![An engineering workbench with a notebook, a metal test specimen, and a printed trace](docs/assets/evidence-workbench.webp)

[Try the CLI](#try-the-cli) · [See what counts as evidence](#what-counts-as-evidence) · [Set up a harness](docs/SETUP.md)

## What it looks like in a real task

Say an order's total disappears when you reload the page. Reproduce it first, then record what the user should see after a reload. After the fix, run the regression check and apply the review gates for the change's risk tier. When independent proof is needed, exercise the order flow on the target you can reach and save the result alongside the criterion.

That gives you two useful milestones:

| Milestone | What you can say |
| --- | --- |
| **Completed** | The change was implemented and the checks and review required by its risk tier passed. |
| **Proven** | The delivered flow was exercised and the evidence identifies the tested revision and environment. A local container result is scoped to that container. |

The name comes from Gerald Weinberg's idea of egoless programming. Review the work on its merits and make it easy for someone else to check your conclusions.

## Try the CLI

You need [Bun](https://bun.sh/) 1.3 or newer and Git. Use Bun 1.3.8 or newer for `ego ship-check`, `ego item review`, and the `seal` hook. You can inspect the CLI and create a ledger item before configuring an agent.

```bash
git clone https://github.com/PS-Honda/egoless-chamber.git
cd egoless-chamber
bun link
ego doctor
ego item new bug missing-total --repo example-shop
```

By default, the item lives at `~/.egoless-chamber/workspaces/example-shop/items/bug-missing-total/`. Open its `SPEC.md`, `TASKS.md`, and `QA.md` to see what the ledger keeps. To use the CLI without linking it, run `bun run cli/ego.ts <command>` from the checkout.

When you take the item into a product Git worktree, run `ego item activate missing-total --repo example-shop` there. In harnesses with the Stop hook, `seal` will use that binding to find the ledger's `REPORT.md`. Run `ego item deactivate` when work on the item ends.

Use [harness setup](docs/SETUP.md) to install the plugin or sync skills. `ego setup` asks nothing and needs no model names.

## What counts as evidence

- **When building:** Keep the expected result, command or run link, actual result, revision, and environment. For a reproduced bug, capture the failing check and the same check passing after the fix.
- **When reviewing and delivering:** Keep applicable review results and evidence for any independent run of the delivered flow. Link the output, screenshot, or trace to the criterion it supports.
- **After deployment:** Run a read-only smoke check against the deployed revision. For a regression or impact claim, record what you compared, the threshold, the observation window, and what happened.

`ego ship-check` matches reported evidence to the locked criteria, checks the proof metadata and artifact paths, and generates delivery and evidence views. Imported proof is labeled `self-declared`. A reviewer still needs to inspect the evidence and confirm how it was produced. The project records delivery evidence and does not run production monitoring.

See the [evidence walkthrough](docs/EVIDENCE.md) for a report example, exit codes, and language settings.

## Skills and commands

| When you need to… | Skill | Plugin command |
| --- | --- | --- |
| Prepare a discovery brief or lock a feature's scope and acceptance criteria | `ambient` | `/ego:amb` |
| Plan approved work, isolate delegated writes when needed, and integrate the result | `grounding` | `/ego:gnd` |
| Reproduce a failure and verify a focused repair | `coring` | `/ego:cor` |
| Get an independent review of a proposal or change | `pressuring` | `/ego:prs` |
| Verify the delivered flow and assemble a report | `crystallized` | `/ego:crys` |
| Reconcile living specs and carry forward what was learned | `condensed` | `/ego:cnd` |
| Prepare a UX brief or draft a UI | `polishing` | `/ego:pol` |
| Set up the CLI, sync harnesses, or work with shared memory | `echo-chamber` | `/ego:ech` |

Two standalone skills ship alongside: [`pick-and-paste`](skills/standalone/pick-and-paste/SKILL.md) prepares offline decision and triage forms with a JSON answer export, and [`service-blueprint`](skills/standalone/service-blueprint/SKILL.md) draws a service blueprint as offline HTML and SVG. Command availability varies by harness.

For a small Tier 1 change, `ego item quick bug missing-total --goal "..."` creates and activates a light item in one step. `ego item gate <slug> [--review]` checks that the item is ready, and with `--review` that Tier 2/3 work has one PR verdict, one Security verdict, and no open blockers. `ego lane run <scope> --brief <file>` dispatches a bounded lane to the harness that `ego route <scope>` resolves; `--check "<command>"` runs the check after the worker. The causal-inquiry reference in `ambient` gives a compact method for tracing a cause and for checking small state machines with the TypeScript helper in `cli/__tests__/helpers/prop.ts`.

## Where things live

Your product repo holds the change. The external Context Ledger holds work items, specs, and proof under `~/.egoless-chamber/` by default. Each project starts with a local tracker. Teams that use Jira Cloud can link an existing issue or preview a new one, and prepare short Jira updates separately from detailed ledger notes. See the [tracker examples](cli/README.md#project-trackers).

Hooks run locally without calling a model. `bearing` points the session to its ledger and memory and prints a `TIER RAIL` line for the active item, `ward` checks common intercepted operations (write, route and protected-branch gates are configurable), `sweep` reports leftovers, and `seal` checks the report format, the Ball-in-Court footer, and the Tier 2/3 review gate before it accepts a Proven claim. Their coverage depends on the harness. Keep branch protection and filesystem permissions in place. See the [hook coverage table](hooks/README.md).

Working solo with one harness is supported. For independent review, use a fresh reviewer context and record the reviewer and implementer model IDs when they are available. Model choices and personal configuration live locally. See [setup and routing](docs/SETUP.md#models), the [CLI reference](cli/README.md), or the [architecture blueprint](docs/ARCHITECTURE-BLUEPRINT.md).
