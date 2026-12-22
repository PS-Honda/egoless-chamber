import { copyFileSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadPersona, repoRoot } from './persona';
import { renderReport, type EvidenceRow } from './report';
import { classify, evaluateShipCheckDir } from './ship-check-core';
import { findItem, type WorkspaceOptions } from './workspace';

export { classify };

export function shipCheck(
  slug: string,
  options: WorkspaceOptions & { env?: string; locale?: string; dryRun?: boolean; home?: string; envVars?: NodeJS.ProcessEnv } = {}
): EvidenceRow[] {
  if (options.env && !['local', 'local-container', 'local-device', 'staging', 'real', 'custom'].includes(options.env)) {
    throw new Error('Environment must be local, local-container, local-device, staging, real, or custom.');
  }
  const { dir, workspace, name } = findItem(slug, options);
  const { rows, revision } = evaluateShipCheckDir(dir, workspace, { env: options.env });

  if (!options.dryRun) {
    const rendered = renderReport(rows, {
      item: name,
      env: options.env ?? 'unspecified',
      verificationSource: 'self-declared',
      revision,
      locale: options.locale ?? loadPersona(options.home, undefined, { env: options.envVars }).locale,
    });
    writeFileSync(join(dir, 'DELIVERY-REPORT.md'), rendered.markdown);
    writeFileSync(join(dir, 'DELIVERY-REPORT.html'), rendered.html);
    writeFileSync(join(dir, 'EVIDENCE.html'), rendered.evidenceHtml);
    const themeSrc = join(repoRoot, 'templates', 'delivery-report', 'paper-theme.css');
    if (existsSync(themeSrc)) {
      copyFileSync(themeSrc, join(dir, 'paper-theme.css'));
    }
  }
  return rows;
}
