import { copyFileSync, existsSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { basename, isAbsolute, join, resolve, sep } from 'node:path';
import { defaultWorkspaceRoot, repoRoot } from './persona';
import { renderReport, type Classification, type EvidenceRow, type VerificationSource } from './report';

const valid = new Set([
  'REAL-PROVEN',
  'LOCAL-CONTAINER-PROVEN',
  'TEST-ONLY (blocked by external credentials)',
  'FAILED',
  'INCOMPLETE',
]);

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function isContainedEvidenceFile(evidencePath: string, itemDir: string): { ok: boolean; reason?: string } {
  if (!evidencePath || isAbsolute(evidencePath)) {
    return { ok: false, reason: 'Evidence path must be relative to the item directory.' };
  }
  const candidate = resolve(itemDir, evidencePath);
  if (!existsSync(candidate)) {
    return { ok: false, reason: 'Evidence file missing.' };
  }
  const stat = statSync(candidate);
  if (!stat.isFile()) {
    return { ok: false, reason: 'Evidence path must be a regular file.' };
  }
  const itemReal = realpathSync(itemDir);
  const candidateReal = realpathSync(candidate);
  const itemPrefix = itemReal.endsWith(sep) ? itemReal : itemReal + sep;
  if (!candidateReal.startsWith(itemPrefix)) {
    return { ok: false, reason: 'Evidence path escapes the item directory.' };
  }
  return { ok: true };
}

export function classify(
  value: unknown,
  itemDir: string,
  options: { env?: string; verificationSource?: VerificationSource } = {}
): EvidenceRow {
  const ac = record(value);
  const title = String(ac.title ?? ac.description ?? ac.id ?? 'Acceptance criterion');
  const verificationSource: VerificationSource =
    ac.verificationSource === 'cli-executed' || options.verificationSource === 'cli-executed'
      ? 'cli-executed'
      : 'self-declared';

  let classification: Classification = valid.has(String(ac.classification ?? ac.status))
    ? (String(ac.classification ?? ac.status) as Classification)
    : 'INCOMPLETE';
  const evidence = Array.isArray(ac.evidence) ? ac.evidence.filter((v): v is string => typeof v === 'string') : [];
  let reason = typeof ac.reason === 'string' ? ac.reason : '';

  if (
    classification === 'REAL-PROVEN' &&
    (ac.authMode === 'local-stub' || (Array.isArray(ac.stubbedServices) && ac.stubbedServices.length > 0))
  ) {
    classification = 'LOCAL-CONTAINER-PROVEN';
    reason = 'Downgraded: local stub or stubbed services.';
  }
  if (classification === 'REAL-PROVEN' && options.env === 'local') {
    classification = 'LOCAL-CONTAINER-PROVEN';
    reason = 'Downgraded: --env local cannot claim REAL-PROVEN.';
  }

  for (const path of evidence) {
    const check = isContainedEvidenceFile(path, itemDir);
    if (!check.ok) {
      classification = 'INCOMPLETE';
      reason = check.reason ?? 'Invalid evidence file.';
      break;
    }
  }

  if (
    ['REAL-PROVEN', 'LOCAL-CONTAINER-PROVEN', 'TEST-ONLY (blocked by external credentials)'].includes(classification) &&
    evidence.length === 0
  ) {
    classification = 'INCOMPLETE';
    reason = 'Evidence file not cited.';
  }

  return { title, classification, evidence, reason, verificationSource };
}

export function shipCheck(
  slug: string,
  options: { repo?: string; root?: string; env?: string; dryRun?: boolean } = {}
): EvidenceRow[] {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(slug)) throw new Error('Invalid item slug.');
  if (options.env && !['local', 'staging'].includes(options.env)) {
    throw new Error('Environment must be local or staging.');
  }
  const repo = options.repo ?? basename(process.cwd());
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(repo)) throw new Error('Invalid repo.');

  const workspace = join(options.root ?? defaultWorkspaceRoot(), repo);
  const items = join(workspace, 'items');
  const matches = readdirSync(items).filter(
    name =>
      name === slug ||
      (/^(feat|bug|improve|spike)-/.test(name) && name.replace(/^(feat|bug|improve|spike)-/, '') === slug)
  );
  if (matches.length !== 1) throw new Error(`Expected one matching item for ${slug}, found ${matches.length}.`);

  const dir = join(items, matches[0]);
  const reportPath = join(dir, 'proof-report.json');
  const configPath = existsSync(join(dir, 'proof.config.json'))
    ? join(dir, 'proof.config.json')
    : join(workspace, 'proof.config.json');
  const source = existsSync(reportPath)
    ? JSON.parse(readFileSync(reportPath, 'utf8'))
    : existsSync(configPath)
      ? JSON.parse(readFileSync(configPath, 'utf8'))
      : {};
  const data = record(source);
  let criteria = Array.isArray(data.acceptanceCriteria)
    ? data.acceptanceCriteria
    : Array.isArray(data.acs)
      ? data.acs
      : [];

  if (!existsSync(reportPath)) {
    const spec = join(dir, 'SPEC.md');
    if (existsSync(spec)) {
      const text = readFileSync(spec, 'utf8');
      const section = text.match(/##\s+Acceptance criteria\s*\r?\n([\s\S]*?)(?=\r?\n##\s|$)/i)?.[1] ?? '';
      const parsed = section
        .split(/\r?\n/)
        .filter(line => /^\s*[-*]\s+/.test(line))
        .map(line => ({ title: line.replace(/^\s*[-*]\s+(?:\[[ xX]\]\s*)?/, '') }));
      if (parsed.length) criteria = parsed;
    }
  }
  if (!criteria.length) criteria = [{ title: 'Acceptance criteria not supplied' }];

  const verificationSource: VerificationSource =
    data.verificationSource === 'cli-executed' ? 'cli-executed' : 'self-declared';

  const rows = criteria.map((value: unknown) => {
    const ac = record(value);
    return classify(
      {
        ...ac,
        authMode: ac.authMode ?? data.authMode,
        stubbedServices: [
          ...(Array.isArray(data.stubbedServices) ? data.stubbedServices : []),
          ...(Array.isArray(ac.stubbedServices) ? ac.stubbedServices : []),
        ],
      },
      dir,
      { env: options.env, verificationSource }
    );
  });

  if (!options.dryRun) {
    const rendered = renderReport(rows, {
      item: matches[0],
      env: options.env ?? 'unspecified',
      verificationSource,
    });
    writeFileSync(join(dir, 'DELIVERY-REPORT.md'), rendered.markdown);
    writeFileSync(join(dir, 'DELIVERY-REPORT.html'), rendered.html);
    const themeSrc = join(repoRoot, 'templates', 'delivery-report', 'paper-theme.css');
    if (existsSync(themeSrc)) {
      copyFileSync(themeSrc, join(dir, 'paper-theme.css'));
    }
  }
  return rows;
}
