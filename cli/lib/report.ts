export type Classification =
  | 'REAL-PROVEN'
  | 'LOCAL-CONTAINER-PROVEN'
  | 'LOCAL-DEVICE-PROVEN'
  | 'TEST-ONLY (blocked by external credentials)'
  | 'FAILED'
  | 'INCOMPLETE';

export type VerificationSource = 'self-declared' | 'cli-executed';

export type EvidenceRow = {
  title: string;
  classification: Classification;
  evidence: string[];
  reason: string;
  verificationSource: VerificationSource;
};

export type ReportMeta = {
  item: string;
  env: string;
  verificationSource: VerificationSource;
  revision?: string;
};

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function renderReport(rows: EvidenceRow[], meta: ReportMeta): { markdown: string; html: string } {
  const markdown =
    `# Delivery report: ${meta.item}\n\n` +
    `Environment: ${meta.env} · Revision: ${meta.revision || 'unspecified'} · Verification source: ${meta.verificationSource}\n\n` +
    rows
      .map(
        row =>
          `## ${row.title}\n\n**${row.classification}** (${row.verificationSource})\n\n${row.reason}\n\n${row.evidence
            .map(path => `- Evidence: ${path}`)
            .join('\n')}\n`
      )
      .join('\n');

  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Delivery report: ${escapeHtml(meta.item)}</title><link rel="stylesheet" href="paper-theme.css"><style>body{font:16px system-ui;color:#222;background:#f5f4ef;max-width:60rem;margin:auto;padding:2rem}main{background:white;padding:2rem}section{border-top:1px solid #ddd;padding:1rem 0}.meta{color:#555;font-size:.9rem}</style></head><body><main class="paper"><h1>Delivery report: ${escapeHtml(meta.item)}</h1><p class="meta">Environment: <strong>${escapeHtml(meta.env)}</strong> · Revision: <strong>${escapeHtml(meta.revision || 'unspecified')}</strong> · Verification source: <strong>${escapeHtml(meta.verificationSource)}</strong></p>${rows
    .map(
      row =>
        `<section><h2>${escapeHtml(row.title)}</h2><strong>${escapeHtml(row.classification)}</strong> <span class="meta">(${escapeHtml(row.verificationSource)})</span><p>${escapeHtml(row.reason)}</p><ul>${row.evidence
          .map(path => `<li>${escapeHtml(path)}</li>`)
          .join('')}</ul></section>`
    )
    .join('')}</main></body></html>`;

  return { markdown, html };
}
