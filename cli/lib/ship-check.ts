import { copyFileSync, existsSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { extname, isAbsolute, join, relative, resolve, sep, win32 } from 'node:path';
import { loadPersona, repoRoot } from './persona';
import { renderReport, type Classification, type EvidenceArtifact, type EvidenceRow } from './report';
import { findItem, type WorkspaceOptions } from './workspace';

const classifications: Classification[] = [
  'REAL-PROVEN',
  'LOCAL-CONTAINER-PROVEN',
  'LOCAL-DEVICE-PROVEN',
  'TEST-ONLY (blocked by external credentials)',
  'FAILED',
  'INCOMPLETE',
];

const textEvidenceExtensions = new Set(['.txt', '.log', '.md', '.json', '.jsonl', '.csv', '.xml', '.html', '.yaml', '.yml']);
const linkedEvidenceExtensions = new Set([
  '.txt', '.log', '.md', '.json', '.jsonl', '.csv', '.tsv', '.yaml', '.yml',
  '.png', '.jpg', '.jpeg', '.webp', '.gif', '.pdf',
]);
const proofEnvironments = {
  'REAL-PROVEN': ['staging', 'real', 'custom'],
  'LOCAL-CONTAINER-PROVEN': ['local', 'local-container'],
  'LOCAL-DEVICE-PROVEN': ['local-device'],
};
const isProven = (classification: unknown) =>
  typeof classification === 'string' && Object.hasOwn(proofEnvironments, classification);
const verificationSource = 'self-declared';

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : {};
}

function inspectArtifact(evidencePath: string, itemDir: string): EvidenceArtifact {
  const invalid = (problem: string) => ({ path: evidencePath, problem });
  if (!evidencePath.trim() || isAbsolute(evidencePath) || win32.parse(evidencePath).root) {
    return invalid('Evidence path must be relative to the item directory.');
  }
  const candidate = resolve(itemDir, evidencePath);
  try {
    if (!existsSync(candidate)) return invalid('Evidence file missing.');
    const candidateReal = realpathSync(candidate);
    const inside = relative(realpathSync(itemDir), candidateReal);
    if (inside === '..' || inside.startsWith('..' + sep) || isAbsolute(inside)) {
      return invalid('Evidence path escapes the item directory.');
    }
    const stat = statSync(candidateReal);
    if (!stat.isFile()) return invalid('Evidence path must be a regular file.');
    if (stat.size === 0 || (
      stat.size <= 65_536 && textEvidenceExtensions.has(extname(candidate).toLowerCase()) &&
      !readFileSync(candidateReal, 'utf8').trim()
    )) return invalid('Evidence file is empty.');
    return {
      path: evidencePath,
      href: './' + inside.split(sep).map(encodeURIComponent).join('/'),
      openInBrowser: linkedEvidenceExtensions.has(extname(candidateReal).toLowerCase()),
    };
  } catch {
    return invalid('Evidence file could not be checked.');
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
    if (options.env === 'local-device') {
      classification = 'LOCAL-DEVICE-PROVEN';
      reason = 'Downgraded: --env local-device limits the claim to local-device proof.';
    } else if (options.env === 'local' || options.env === 'local-container') {
      classification = 'LOCAL-CONTAINER-PROVEN';
      reason = `Downgraded: --env ${options.env} limits the claim to local-container proof.`;
    } else if (usesStubs) {
      classification = 'INCOMPLETE';
      reason = 'Stubbed services require a local proof classification and environment.';
    }
  }
  if (classification === 'REAL-PROVEN' || classification === 'LOCAL-CONTAINER-PROVEN' || classification === 'LOCAL-DEVICE-PROVEN') {
    const allowed = proofEnvironments[classification];
    if (!options.env) {
      reason = classification + ' requires an explicit --env.';
      classification = 'INCOMPLETE';
    } else if (!allowed.includes(options.env)) {
      reason = classification + ' requires an environment of ' + allowed.join(' or ') + '.';
      classification = 'INCOMPLETE';
    } else if (!options.revision?.trim() || /^(?:unspecified|unknown|n\/a|pending|-)$/i.test(options.revision.trim())) {
      reason = classification + ' requires a revision or build ID in proof-report.json.';
      classification = 'INCOMPLETE';
    }
  }

  const artifacts = evidence.map(path => inspectArtifact(path, itemDir));
  const problems = [...new Set(artifacts.flatMap(artifact => 'problem' in artifact ? [artifact.problem] : []))];
  if (problems.length) {
    if (classification !== 'FAILED') classification = 'INCOMPLETE';
    reason = [reason, ...problems].filter(Boolean).join(' ');
  }

  if (
    ['REAL-PROVEN', 'LOCAL-CONTAINER-PROVEN', 'LOCAL-DEVICE-PROVEN', 'TEST-ONLY (blocked by external credentials)'].includes(classification) &&
    evidence.length === 0
  ) {
    classification = 'INCOMPLETE';
    reason = 'Evidence file not cited.';
  }

  return { title, classification, evidence, artifacts, reason, verificationSource };
}

const normalizeTitle = (title: string) => title.trim().replace(/\s+/g, ' ');

type SpecCriterion = { id?: string; title: string; checks: string[] };

type MarkdownNode = string | { type: string | symbol; props: { children?: MarkdownNode | MarkdownNode[] } };

function childrenOf(node: MarkdownNode): MarkdownNode[] {
  if (typeof node === 'string') return [];
  const children = node.props.children;
  return children === undefined ? [] : Array.isArray(children) ? children : [children];
}

const tagOf = (node: MarkdownNode) => typeof node === 'string' ? '' : node.type;
const isList = (node: MarkdownNode) => tagOf(node) === 'ul' || tagOf(node) === 'ol';

function criterionText(node: MarkdownNode): string {
  if (typeof node === 'string') return node;
  if (node.type === 'br') return ' ';
  if (isList(node) || node.type === 'pre' || node.type === 'blockquote' || node.type === 'html') return '';
  const text = childrenOf(node).map(criterionText).join('');
  return node.type === 'p' ? text + ' ' : text;
}

function listItems(list: MarkdownNode): MarkdownNode[] {
  return childrenOf(list).filter(node => tagOf(node) === 'li');
}

function nestedCheckTitles(item: MarkdownNode): string[] {
  return childrenOf(item).filter(isList).flatMap(list => listItems(list).flatMap(child => [
    normalizeTitle(criterionText(child)),
    ...nestedCheckTitles(child),
  ]));
}

function specCriteria(text: string): SpecCriterion[] {
  if (!Bun.markdown?.react) throw new Error('ship-check requires Bun 1.3.8 or newer to read SPEC.md.');
  const document = Bun.markdown.react(text) as MarkdownNode;
  const blocks = childrenOf(document);
  const heading = blocks.findIndex(node => tagOf(node) === 'h2' &&
    /^(?:Acceptance criteria|เกณฑ์การยอมรับ)$/i.test(normalizeTitle(criterionText(node))));
  if (heading === -1) return [];

  const parsed: SpecCriterion[] = [];
  for (const block of blocks.slice(heading + 1)) {
    if (tagOf(block) === 'h1' || tagOf(block) === 'h2') break;
    if (!isList(block)) continue;
    for (const item of listItems(block)) {
      const title = normalizeTitle(criterionText(item));
      if (!title) continue;
      const tagged = title.match(/^(AC[-_][\w.-]+)\s*:\s*(.+)$/i);
      parsed.push({
        id: tagged?.[1],
        title: tagged?.[2] ?? title,
        checks: nestedCheckTitles(item),
      });
    }
  }
  return parsed;
}

function checkCoverage(row: Record<string, unknown>, ac: SpecCriterion): Record<string, unknown> {
  const required = ac.checks.length ? ac.checks : [ac.title];
  const results = Array.isArray(row.checks) ? row.checks.map(record) : [];
  const evidence = new Set(Array.isArray(row.evidence) ? row.evidence : []);
  const issues: string[] = [];
  let failed = false;
  for (const title of required) {
    const matches = results.filter(result =>
      typeof result.title === 'string' && normalizeTitle(result.title) === normalizeTitle(title)
    );
    for (const result of matches) {
      if (Array.isArray(result.evidence)) {
        for (const path of result.evidence) evidence.add(path);
      }
      if (result.result === 'FAIL') failed = true;
    }
    const result = matches[0];
    if (!result) issues.push(`Missing check result for “${title}”.`);
    else if (matches.length > 1) issues.push(`Multiple results for “${title}”.`);
    else if (result.result !== 'PASS') issues.push(`Check “${title}” did not pass.`);
    else if (!Array.isArray(result.evidence) || !result.evidence.length ||
      !result.evidence.every(path => typeof path === 'string' && !!path.trim())
    ) issues.push(`Evidence is required for “${title}”.`);
  }
  if (ac.checks.length && typeof (row.title ?? row.description) !== 'string') {
    issues.push('Proof title is required for a criterion with nested checks.');
  }
  if (new Set(required.map(normalizeTitle)).size !== required.length) {
    issues.push('Required checks in SPEC.md must have distinct titles.');
  }
  if (required.some(title => !title)) issues.push('Required checks in SPEC.md must have observable text.');

  const classification = row.classification ?? row.status;
  if (failed || (isProven(classification) && issues.length)) {
    return {
      classification: failed ? 'FAILED' : 'INCOMPLETE',
      evidence: [...evidence],
      reason: [row.reason, ...issues].filter(Boolean).join(' '),
    };
  }
  return { evidence: [...evidence] };
}

function reconcile(criteria: Record<string, unknown>[], locked: SpecCriterion[]): Record<string, unknown>[] {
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
    return { ...matches[0], ...checkCoverage(matches[0], ac), id: ac.id, title: ac.title };
  });
  return [...reconciled, ...Array.from(remaining, row => ({
    title: row.title ?? row.description ?? row.id,
    reason: 'Proof row does not match a locked criterion in SPEC.md.',
  }))];
}

export function shipCheck(
  slug: string,
  options: WorkspaceOptions & { env?: string; locale?: string; dryRun?: boolean } = {}
): EvidenceRow[] {
  if (options.env && !['local', 'local-container', 'local-device', 'staging', 'real', 'custom'].includes(options.env)) {
    throw new Error('Environment must be local, local-container, local-device, staging, real, or custom.');
  }
  const { dir, workspace, name } = findItem(slug, options);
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
  if (!existsSync(spec)) {
    criteria = (criteria.length ? criteria : [{ title: 'Acceptance criteria not supplied' }]).map(ac => ({
      ...ac,
      classification: 'INCOMPLETE',
      reason: 'SPEC.md is required to verify locked acceptance criteria.',
    }));
  } else {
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
      item: name,
      env: options.env ?? 'unspecified',
      verificationSource,
      revision,
      locale: options.locale ?? loadPersona().locale,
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
