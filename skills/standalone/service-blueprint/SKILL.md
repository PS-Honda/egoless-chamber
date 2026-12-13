---
name: service-blueprint
description: Generate a Service Design Blueprint as a self-contained offline HTML+SVG diagram with horizontal workflow steps, vertical actor/system rows, three blueprint separator lines, decision diamonds, and colour-coded orthogonal arrows with automated geometry linting. Use whenever the user asks for a service blueprint, service design, customer-journey-with-backstage diagram, swimlane process map, or role-based flowchart with decision diamonds (including Thai phrases like "ทำ service blueprint", "service design", "เขียนแบบ nodes กับ arrow", "แยกตาม role", "ใส่ decision", "Workflow แนวนอน User แนวตั้ง").
metadata:
  tags: [service-blueprint, service-design, workflow, diagram, html, svg]
---

# Service Blueprint

Produce a presentation-quality **Service Design Blueprint** as a self-contained offline HTML+SVG page using the Bun TypeScript renderer and geometry linter.

Files:

- [scripts/render-blueprint.ts](scripts/render-blueprint.ts): Bun TypeScript renderer and geometry linter (`--check`).
- [examples/README.md](examples/README.md): compact schema reference, built-in styles/arrows, and lane token syntax.
- [examples/order-fulfillment.json](examples/order-fulfillment.json): generic 6-step B2B quotation & order fulfillment config (`issues: []`).
- [examples/order-fulfillment.html](examples/order-fulfillment.html): rendered offline HTML output.

## Layout Principles

- **Workflow runs horizontally** (numbered steps as columns across the top). **Actors and systems run vertically** (rows down the side).
- **Every arrow type has its own colour, dash style, and label** so readers can trace normal flow, approvals, rejections, and revisions at a glance.
- **Approve and reject branches** leave decision diamonds from different sides (`fs`) and enter targets at different points (`tx`/`sx`) so no two arrows share a segment.
- **Widen columns instead of shrinking nodes** when a step holds multiple boxes (e.g. `width: 380–500`).
- **Colour by layer** (`evidence`, `customer`, `staff`, `system`), not by "new vs existing" unless explicitly requested.

## Workflow

1. **Gather and confirm business rules** from the conversation or source docs (BRD, TOR, prototype, MOM):
   - Sequence of steps, who acts in each step, every decision diamond and its branches (`approve` / `reject` / `revise` / `option`), and which support system each staff action uses.
   - Check approval order before customer contact, whether optional steps run always or on request, and where data is integrated vs manually re-keyed.
   - Mark unknown metrics clearly as placeholders (e.g. `[5] business days (placeholder)`) and list them in `notes`.
2. **Design rows and columns**:
   - Standard top-to-bottom layers: `Physical Evidence` → `Customer` → `LINE OF INTERACTION` → frontstage staff → `LINE OF VISIBILITY` → backstage staff (split approvers into separate rows when different roles approve different documents) → `LINE OF INTERNAL INTERACTION` → `Support Systems`.
   - Columns are numbered workflow steps (`1. ...`, `2. ...`).
3. **Write the JSON config**:
   - Use camelCase fields (`afterRow`, `styleFill`, `arrowTypes`, `nodeW`, `colGap`). Built-in node styles (`evidence`, `customer`, `staff`, `system`) and arrow types (`flow`, `approve`, `reject`, `revise`, `option`, `alert`, `manual`) work out of the box.
   - Set `locale` to `"th"` for Thai UI/legend labels or `"en"` (default).
4. **Render and lint until clean**:
   ```bash
   bun run skills/standalone/service-blueprint/scripts/render-blueprint.ts <config.json> <output.html> --check
   ```
   Fix every reported issue (`through`, `overlap-h`, `overlap-v`, `node-overlap`, `under-label`) until it exits `0` with `issues: []`.
5. **Publish and link**:
   - If `report_publish_dir` and `report_base_url` are configured in `persona.toml`, copy the rendered HTML there and return the clickable URL (or local file path when unconfigured) in the reply.

## Routing Tips

- **Long return arrows** (e.g. customer negotiation returning to step 1 or 2): route along the bottom of the `Physical Evidence` row (`r0:0.9`), drop down in a column gap (`g1:0`), and enter the target from the top or side (`ts: "T"` or `"L"`).
- **Shared targets**: when `approve` and `reject` land on the same box, separate them with `tx` (e.g. `-35` vs `+35`) or enter different sides.
- **Avoid passing through intermediate boxes**: shift a blocking node's `frac` (e.g. `0.28` vs `0.78`) or route through a column gap lane (`g<col>:<px>`).
- **Optional bypasses**: use `type: "option"` through a gap lane with `sx`/`tx` offsets so it never overlaps the main `flow` segment.
