import { copyFileSync, existsSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, isAbsolute, join, relative, resolve, sep, win32 } from 'node:path';
import { defaultWorkspaceRoot, repoRoot } from './persona';
import { renderReport, type Classification, type EvidenceRow } from './report';

const classifications: Classification[] = [
  'REAL-PROVEN',
  'LOCAL-CONTAINER-PROVEN',
  'LOCAL-DEVICE-PROVEN',
  'TEST-ONLY (blocked by external credentials)',
  'FAILED',
  'INCOMPLETE',
];

const textEvidenceExtensions = new Set(['.txt', '.log', '.md', '.json', '.jsonl', '.csv', '.xml', '.html', '.yaml', '.yml']);
const verificationSource = 'self-declared';

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : {};
}

function evidenceProblem(evidencePath: string, itemDir: string): string | undefined {
  if (!evidencePath.trim() || isAbsolute(evidencePath) || win32.parse(evidencePath).root) {
    return 'Evidence path must be relative to the item directory.';
  }
  const candidate = resolve(itemDir, evidencePath);
  try {
    if (!existsSync(candidate)) return 'Evidence file missing.';
    const candidateReal = realpathSync(candidate);
    const inside = relative(realpathSync(itemDir), candidateReal);
    if (inside === '..' || inside.startsWith('..' + sep) || isAbsolute(inside)) {
      return 'Evidence path escapes the item directory.';
    }
    const stat = statSync(candidateReal);
    if (!stat.isFile()) return 'Evidence path must be a regular file.';
    if (stat.size === 0 || (
      stat.size <= 65_536 && textEvidenceExtensions.has(extname(candidate).toLowerCase()) &&
      !readFileSync(candidateReal, 'utf8').trim()
    )) return 'Evidence file is empty.';
  } catch {
    return 'Evidence file could not be checked.';
  }
}

export function classify(
  value: unknown,
  itemDir: string,
  options: { env?: string; revision?: string } = {}
): EvidenceRow {
  const ac = record(value);
  const title = String(ac.title ?? ac.description ?? ac.id ?? 'Acceptance criterion');
  let classification = classifications.find(status => status === (ac.classification ?? ac.status)) ?? 'INCOMPLETE';
  const evidence = Array.isArray(ac.evidence) ? ac.evidence.filter((v): v is string => typeof v === 'string') : [];
  let reason = typeof ac.reason === 'string' ? ac.reason : '';

  if (classification === 'REAL-PROVEN') {
    const usesStubs = ac.authMode === 'local-stub' || (Array.isArray(ac.stubbedServices) && ac.stubbedServices.length > 0);
    if (!options.env) {
      classification = 'INCOMPLETE';
      reason = 'REAL-PROVEN requires an explicit --env.';
    } else if (options.env === 'local-device') {
      classification = 'LOCAL-DEVICE-PROVEN';
      reason = 'Downgraded: --env local-device limits the claim to local-device proof.';
    } else if (options.env === 'local' || options.env === 'local-container') {
      classification = 'LOCAL-CONTAINER-PROVEN';
      reason = `Downgraded: --env ${options.env} limits the claim to local-container proof.`;
    } else if (usesStubs) {
      classification = 'INCOMPLETE';
      reason = 'Stubbed services require a local proof classification and environment.';
    } else if (!options.revision) {
      classification = 'INCOMPLETE';
      reason = 'REAL-PROVEN requires a revision in proof-report.json.';
    }
  }

  for (const path of evidence) {
    const problem = evidenceProblem(path, itemDir);
    if (problem) {
      if (classification !== 'FAILED') classification = 'INCOMPLETE';
      reason = [reason, problem].filter(Boolean).join(' ');
      break;
    }
  }

  if (
    ['REAL-PROVEN', 'LOCAL-CONTAINER-PROVEN', 'LOCAL-DEVICE-PROVEN', 'TEST-ONLY (blocked by external credentials)'].includes(classification) &&
    evidence.length === 0
  ) {
    classification = 'INCOMPLETE';
    reason = 'Evidence file not cited.';
  }

  return { title, classification, evidence, reason, verificationSource };
}

const normalizeTitle = (title: string) => title.trim().replace(/\s+/g, ' ');

function specCriteria(text: string): { id?: string; title: string }[] {
  const lines = text.split(/\r?\n/);
  const heading = lines.findIndex(line => /^##[ \t]+Acceptance criteria[ \t]*$/i.test(line));
  if (heading === -1) return [];
  const parsed: { id?: string; title: string }[] = [];
  for (const line of lines.slice(heading + 1)) {
    if (/^#{1,2}[ \t]/.test(line)) break;
    const title = line.match(/^ {0,3}(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?(\S.*)$/)?.[1]?.trim();
    if (!title) continue;
    const tagged = title.match(/^(AC[-_][\w.-]+)\s*:\s*(.+)$/i);
    parsed.push(tagged ? { id: tagged[1], title: tagged[2] } : { title });
  }
  return parsed;
}

function reconcile(criteria: Record<string, unknown>[], locked: ReturnType<typeof specCriteria>): Record<string, unknown>[] {
  const remaining = new Set(criteria);
  const consumed = new Set<Record<string, unknown>>();
  const reconciled = locked.map(ac => {
    const matches = criteria.filter(row => {
      if (ac.id && typeof row.id === 'string') return ac.id.toLowerCase() === row.id.trim().toLowerCase();
      const title = row.title ?? row.description;
      return typeof title === 'string' && normalizeTitle(title) === normalizeTitle(ac.title);
    });
    for (const match of matches) remaining.delete(match);
    if (matches.length !== 1 || consumed.has(matches[0])) {
      return {
        ...ac,
        reason: matches.length > 1 ? 'Multiple proof rows match this locked criterion.'
          : matches.length === 1 ? 'A proof row was already used for another locked criterion.'
          : 'No proof row matches this locked criterion.',
      };
    }
    consumed.add(matches[0]);
    const claimedTitle = matches[0].title ?? matches[0].description;
    if (typeof claimedTitle === 'string' && normalizeTitle(claimedTitle) !== normalizeTitle(ac.title)) {
      return { ...ac, reason: 'Proof title differs from the locked criterion in SPEC.md.' };
    }
    return { ...matches[0], ...ac };
  });
  return [...reconciled, ...Array.from(remaining, row => ({
    title: row.title ?? row.description ?? row.id,
    reason: 'Proof row does not match a locked criterion in SPEC.md.',
  }))];
}

export function shipCheck(
  slug: string,
  options: { repo?: string; root?: string; env?: string; dryRun?: boolean } = {}
): EvidenceRow[] {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(slug)) throw new Error('Invalid item slug.');
  if (options.env && !['local', 'local-container', 'local-device', 'staging', 'real', 'custom'].includes(options.env)) {
    throw new Error('Environment must be local, local-container, local-device, staging, real, or custom.');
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
  const hasReport = existsSync(reportPath);
  const source: unknown = hasReport
    ? JSON.parse(readFileSync(reportPath, 'utf8'))
    : existsSync(configPath)
      ? JSON.parse(readFileSync(configPath, 'utf8'))
      : {};
  const data = record(source);
  const inputCriteria = Array.isArray(data.acceptanceCriteria)
    ? data.acceptanceCriteria
    : Array.isArray(data.acs)
      ? data.acs
      : [];

  let criteria = inputCriteria.map(record);
  if (!hasReport) {
    criteria = criteria.map(({ id, title, description }) => ({ id, title, description, reason: 'proof-report.json is missing.' }));
  }
  const spec = join(dir, 'SPEC.md');
  if (existsSync(spec)) {
    const locked = specCriteria(readFileSync(spec, 'utf8'));
    criteria = locked.length
      ? reconcile(criteria, locked)
      : [{ title: 'Acceptance criteria not supplied', reason: 'Add locked acceptance criteria to SPEC.md.' }];
  }
  if (!criteria.length) criteria = [{ title: 'Acceptance criteria not supplied' }];

  const revision = typeof data.revision === 'string' ? data.revision.trim() : undefined;

  const rows = criteria.map(ac => {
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
      { env: options.env, revision }
    );
  });

  if (!options.dryRun) {
    const rendered = renderReport(rows, {
      item: matches[0],
      env: options.env ?? 'unspecified',
      verificationSource,
      revision,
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
