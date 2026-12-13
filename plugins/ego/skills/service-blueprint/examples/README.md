# Service Blueprint Schema & Examples

Reference for authoring JSON configs rendered by [scripts/render-blueprint.ts](../scripts/render-blueprint.ts).

## CLI Usage

```bash
bun run scripts/render-blueprint.ts <config.json> <output.html> [--check]
```

- `--check` exits with code `1` if any geometry lint issue is detected (`through`, `overlap-h`, `overlap-v`, `node-overlap`, `under-label`), while still writing `<output.html>` for inspection.

## Config Shape

| Field | Required | Default | Description |
|---|---|---|---|
| `title` | yes | — | Page & SVG diagram title |
| `subtitle` | no | `""` | Secondary description under the title |
| `locale` | no | `"en"` | `"en"` or `"th"` (controls legend labels, button text, `<html lang>`) |
| `cols` | yes | — | Array of `{ label, width }` workflow step columns |
| `rows` | yes | — | Ordered actor/system row labels from top to bottom |
| `lines` | no | `[]` | Array of `{ afterRow, label, color? }` horizontal dashed dividers |
| `systems` | no | `{}` | Map of system tag -> badge hex color (e.g. `{ "CRM": "#c9631a" }`) |
| `styleFill` | no | built-in | Override or add `[fill, stroke, text]` tuples keyed by style name |
| `dashedStyles` | no | `[]` | Style names whose boxes render with a dashed border |
| `arrowTypes` | no | built-in | Override or add `{ name, nameTh?, color, dash?, w? }` |
| `nodes` | yes | — | Array of node objects |
| `arrows` | yes | — | Array of arrow objects |
| `notes` | no | `[]` | Array of `{ heading, text }` rendered below the diagram |

Optional layout tuning: `headerH` (62), `labelW` (175), `rowH` (130), `nodeW` (170), `nodeH` (70), `diamondW` (104), `diamondH` (92), `colGap` (40).

## Built-in Node Styles

| Style | Meaning | Default Palette |
|---|---|---|
| `evidence` | Physical Evidence / artifact | White fill, slate border |
| `customer` | Customer action | Soft green |
| `staff` | Frontstage / backstage staff | Warm cream |
| `system` | Support system / automation | Soft indigo |

## Built-in Arrow Types

| Type | English | Thai | Style |
|---|---|---|---|
| `flow` | Normal Flow | ลำดับงานปกติ | Solid navy |
| `approve` | Approved | อนุมัติ | Solid green |
| `reject` | Rejected / Return | ไม่อนุมัติ / ส่งกลับ | Dashed red |
| `revise` | Revise / Negotiate | แก้ไข / ต่อรอง | Dashed amber |
| `option` | Optional / Bypass | ทางเลือก / ข้ามขั้น | Dashed violet |
| `alert` | Alert / Escalate | แจ้งเตือน | Dotted pink |
| `manual` | Manual Re-key | คีย์ข้อมูลซ้ำ | Dashed gray |

## Routing & Lane Tokens

Each `via` entry is `"xToken,yToken"`. Orthogonal corners are inserted automatically.

- **X tokens**:
  - `c<col>:<frac>` — fraction (`0..1`) inside 1-based column `<col>` (e.g. `c2:0.9`)
  - `g<col>:<px>` — center of the gap right of column `<col>` plus `<px>` offset (e.g. `g1:0`, `g4:8`)
  - `n<nodeId>:<dx>` — node center X plus `<dx>` px (e.g. `nc3:0`)
- **Y tokens**:
  - `r<rowIdx>:<frac>` — fraction (`0..1`) inside 0-based row `<rowIdx>` (e.g. `r0:0.9` near bottom of row 0)
  - `m<nodeId>:<dy>` — node center Y plus `<dy>` px (e.g. `ms2:-48`)

## Sample

- [order-fulfillment.json](order-fulfillment.json) — 6-step B2B quotation & order fulfillment blueprint with decision diamonds, approval/rejection/revision loops, and zero geometry issues (`issues: []`).
- [order-fulfillment.html](order-fulfillment.html) — rendered offline HTML output.
