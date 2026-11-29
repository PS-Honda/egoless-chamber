# Record evidence for a delivery

A useful report lets another engineer see what you checked, repeat the check, and judge whether the result supports the delivery claim.

## From a criterion to a report

1. Create an item with `ego item new bug missing-total --repo example-shop`.
2. In the item's `SPEC.md`, add a bullet under `## Acceptance criteria`. For example, `- AC-1: The order total remains visible after reload`.
3. Exercise the flow on the intended target. Keep the raw result under the item's `evidence/` directory. Include the environment and tested revision in the record, along with the command or steps and the observed result.
4. In the same item directory, write `proof-report.json`. This example assumes you ran the flow in a local container and saved a real log. Replace the revision with the tested commit or build ID.

```json
{
  "revision": "<tested commit or build ID>",
  "acceptanceCriteria": [
    {
      "id": "AC-1",
      "classification": "LOCAL-CONTAINER-PROVEN",
      "checks": [
        {
          "title": "The order total remains visible after reload",
          "result": "PASS",
          "evidence": ["evidence/order-reload.log"]
        }
      ]
    }
  ]
}
```

5. Pass the environment you exercised to `ship-check`.

```bash
ego ship-check missing-total --repo example-shop --env local-container
```

Open `DELIVERY-REPORT.md` or `DELIVERY-REPORT.html` for the outcome, and `EVIDENCE.html` for the artifacts by criterion. The evidence page links validated text, image, and PDF files. Open other artifact types directly from the ledger.

## How to read the result

`ship-check` uses Bun 1.3.8 or newer to read the Markdown structure of `SPEC.md`. Place the acceptance criteria in a top-level section and supply one proof row per locked criterion. For a compound criterion, add a nested Markdown bullet for each required check and supply the parent criterion's plain text as the proof row's `title`. For a single criterion, use the criterion text as the check title. Supply one result per required check using its plain text and `PASS`, `FAIL`, or `BLOCKED`. A proven classification requires `PASS` and nonempty, item-relative evidence files for every required check in the declared environment and revision. A matching `FAIL` fails the criterion.

Older reports with only a criterion-level file list remain readable and render as incomplete for proof until their check results are supplied. Imported claims are marked `self-declared`. Open the cited output and verify that it supports each claim for the tested revision.

| Exit | Meaning |
| --- | --- |
| `0` | Every criterion has a proven classification at the supplied scope, or a dry-run preview completed. |
| `1` | At least one criterion failed or has incomplete evidence. |
| `2` | The command or input could not be processed. |
| `3` | At least one criterion is test-only and none failed or had incomplete evidence. |

Use `--dry-run` to preview the classifications without writing reports. `proof_env` in `models.local.toml` is a planning hint. Use the environment you actually exercised for the final command.

Choose `--locale th` or `--locale en` for report labels. The default follows the persona locale and falls back to English. Evidence text stays in its authored language. The separate `pick-and-paste` decision form uses `meta.locale` and keeps the same answer JSON format.

For a representative container or device, record the image or build identifier and what differs from production. For a deployed flow, keep a read-only smoke result for the deployed revision. If you claim a metric changed, record the baseline, threshold, observation window, and observed result.

For the underlying practices, see the [NIST Secure Software Development Framework](https://csrc.nist.gov/pubs/sp/800/218/final), [SLSA build provenance](https://slsa.dev/spec/v1.2/build-provenance), and [Google's SRE canary guidance](https://sre.google/workbook/canarying-releases/).
