import { test, expect, afterAll, describe } from 'bun:test';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { defaultRoot, initWorkspace, newItem, scaffoldItem } from '../lib/workspace';
import { sync } from '../lib/sync';
import { doctor } from '../lib/doctor';
import { shipCheck } from '../lib/ship-check';
import { syncMemory } from '../lib/memory';
import { spawnSync } from 'node:child_process';

const root = mkdtempSync(join(tmpdir(), 'ego-cli-'));
const isolatedHome = join(root, 'isolated-ego-home');
mkdirSync(isolatedHome, { recursive: true });
const isolatedEnv: NodeJS.ProcessEnv = { ...process.env, EGO_HOME: isolatedHome };
afterAll(() => rmSync(root, { recursive: true, force: true }));

test('default workspace root is portable under homedir .egoless-chamber', () => {
  expect(defaultRoot).toBe(join(homedir(), '.egoless-chamber', 'workspaces'));
});

test('initializes workspace and creates all item types', () => {
  const dir = initWorkspace('repo', root);
  expect(existsSync(join(dir, 'proof.config.json'))).toBe(true);
  for (const type of ['feat', 'bug', 'improve', 'spike']) {
    const item = newItem(type, 'example', 'repo', root);
    for (const name of ['SPEC.md', 'TASKS.md', 'REPORT.md', 'evidence']) {
      expect(existsSync(join(item, name))).toBe(true);
    }
    expect(readFileSync(join(item, 'REPORT.md'), 'utf8')).toContain('## PR & Security Review');
  }
});

test('compacts oldest completed status entries', () => {
  const dir = initWorkspace('compact', root);
  writeFileSync(
    join(dir, 'STATUS.md'),
    '# status\n' + Array.from({ length: 98 }, (_, i) => `- [x] done ${i}\n`).join('')
  );
  newItem('feat', 'one', 'compact', root);
  expect(readFileSync(join(dir, 'STATUS.md'), 'utf8').trimEnd().split('\n').length).toBeLessThan(100);
  expect(readFileSync(join(dir, 'SUMMARY.md'), 'utf8')).toContain('done 0');
});

test('item templates scaffold new and existing items without overwriting authored files', () => {
  const item = newItem('feat', 'templated-change', 'template-repo', root);
  expect(readFileSync(join(item, 'DDD.md'), 'utf8')).toContain('bounded contexts');
  expect(readFileSync(join(item, 'BIZ.md'), 'utf8')).toContain('Stories and business rules');
  expect(readFileSync(join(item, 'QA.md'), 'utf8')).toContain('Verification cases');
  expect(readFileSync(join(item, 'TASKS.md'), 'utf8')).toContain('Depends on');
  const realSpec = '# Existing spec\n\n## Acceptance criteria\n- User sees the record.\n';
  const realReport = '# Existing report\n\n- `bun test` PASS\n';
  writeFileSync(join(item, 'SPEC.md'), realSpec);
  writeFileSync(join(item, 'REPORT.md'), realReport);
  rmSync(join(item, 'DDD.md'));
  expect(scaffoldItem('templated-change', { repo: 'template-repo', root })).toEqual(['DDD.md']);
  expect(scaffoldItem('templated-change', { repo: 'template-repo', root })).toEqual([]);
  expect(readFileSync(join(item, 'SPEC.md'), 'utf8')).toBe(realSpec);
  expect(readFileSync(join(item, 'REPORT.md'), 'utf8')).toBe(realReport);
  const small = newItem('bug', 'small-fix', 'template-repo', root);
  expect(existsSync(join(small, 'BIZ.md'))).toBe(false);
  expect(existsSync(join(small, 'QA.md'))).toBe(true);
  expect(scaffoldItem('small-fix', { repo: 'template-repo', root })).toEqual(['BIZ.md', 'DDD.md']);
});

test('item review replaces old summaries and preserves delivery across Markdown section styles', () => {
  const item = newItem('improve', 'review-report', 'review-repo', root);
  const report = join(item, 'REPORT.md');
  const input = join(root, 'review-summary.json');
  const run = (summary: object) => {
    writeFileSync(input, JSON.stringify(summary));
    return Bun.spawnSync([process.execPath, join(import.meta.dir, '..', 'ego.ts'), 'item', 'review', 'review-report',
      '--repo', 'review-repo', '--root', root, '--summary-file', input]);
  };
  const before = '# Report\r\n\r\n- `bun test` PASS\r\n\r\n';
  const delivery = 'Delivery\r\nchecks\r\n------\r\n\r\n- `bun run smoke` PASS\r\n\r\n';
  const trailing = '## Notes\r\n\r\nKeep this note.\r\n';
  writeFileSync(report, before + '## PR &amp; Security Review\r\n\r\n<!--\r\n## Fake boundary\r\n-->\r\n\r\nOld findings.\r\n\r\n' +
    delivery + 'PR & Security Review\r\n--------------------\r\n\r\nDuplicate old summary.\r\n\r\n' + trailing);
  expect(run({ pr: 'changes requested', security: 'no findings', reviewed: ['service#11 at old-head'],
    open: ['OLD-42'], evidence: ['evidence/round-1.log'] }).exitCode).toBe(0);
  expect(readFileSync(report, 'utf8')).toContain('OLD-42');

  const latest = { pr: 'approved', security: 'no findings', reviewed: ['service#11 at new-head'],
    open: [], evidence: ['evidence/round-2.log'] };
  expect(run(latest).exitCode).toBe(0);
  const after = readFileSync(report, 'utf8');
  expect(after.match(/^## PR & Security Review$/gm)).toHaveLength(1);
  expect(after).not.toMatch(/OLD-42|old-head|Old findings|Duplicate old summary|round-1/);
  expect(after).toContain('new-head');
  expect(after).toContain('evidence/round-2.log');
  expect(after.startsWith(before)).toBe(true);
  expect(after.endsWith(delivery + trailing)).toBe(true);
  expect(run(latest).exitCode).toBe(0);
  expect(readFileSync(report, 'utf8')).toBe(after);

  expect(run({ ...latest, reviewed: ['head\n## Delivery results'] }).exitCode).toBe(2);
  expect(readFileSync(report, 'utf8')).toBe(after);
  writeFileSync(report, before + delivery + trailing);
  expect(run(latest).exitCode).toBe(0);
  expect(readFileSync(report, 'utf8')).toContain(trailing + '\r\n## PR & Security Review');
});

describe('item review findings', () => {
  let n = 0;
  const setup = () => {
    const slug = `findings-report-${n++}`;
    const item = newItem('improve', slug, 'findings-repo', root);
    const report = join(item, 'REPORT.md');
    const input = join(root, 'findings-summary.json');
    const run = (summary: object) => {
      writeFileSync(input, JSON.stringify(summary));
      return Bun.spawnSync([process.execPath, join(import.meta.dir, '..', 'ego.ts'), 'item', 'review', slug,
        '--repo', 'findings-repo', '--root', root, '--summary-file', input]);
    };
    return { report, run };
  };
  const base = { pr: 'changes requested', security: 'no findings', reviewed: ['svc at head1'], open: [], evidence: [] };

  test('renders line-anchored findings and replaces them next round', () => {
    const { report, run } = setup();
    expect(run({ ...base, findings: [
      { path: 'src/a.ts', startLine: 10, endLine: 14, severity: 'must-fix', summary: 'unguarded empty input', evidence: 'repro.log' },
      { path: 'src/b.ts', startLine: 3, severity: 'should-fix', summary: 'duplicate guard', status: 'intended' },
      { path: 'src/c.ts', severity: 'nice-to-have', summary: 'collapse cases' },
    ] }).exitCode).toBe(0);
    const text = readFileSync(report, 'utf8');
    expect(text).toContain('[must-fix] src/a.ts:L10-L14 (open)');
    expect(text).toContain('Evidence: repro.log');
    expect(text).toContain('[should-fix] src/b.ts:L3 (intended)');
    expect(text).toContain('[nice-to-have] src/c.ts (open)');
    expect(run({ ...base, pr: 'approved' }).exitCode).toBe(0);
    expect(readFileSync(report, 'utf8')).not.toContain('src/a.ts');
  });

  test.each([
    ['invalid severity', { path: 'a.ts', severity: 'bad', summary: 's' }],
    ['endLine before startLine', { path: 'a.ts', startLine: 5, endLine: 2, severity: 'must-fix', summary: 's' }],
    ['endLine without startLine', { path: 'a.ts', endLine: 2, severity: 'must-fix', summary: 's' }],
    ['newline in summary', { path: 'a.ts', severity: 'must-fix', summary: 'x\n## Delivery' }],
  ])('rejects %s without writing', (_name, finding) => {
    const { report, run } = setup();
    expect(run(base).exitCode).toBe(0);
    const before = readFileSync(report, 'utf8');
    expect(run({ ...base, findings: [finding] }).exitCode).toBe(2);
    expect(readFileSync(report, 'utf8')).toBe(before);
  });
});

test('sync defaults to a no-write preview', () => {
  const home = join(root, 'home');
  mkdirSync(home);
  expect(sync({ home }).join('\n')).toContain('Dry run');
  expect(existsSync(join(home, '.codex'))).toBe(false);
});

test('doctor checks tools and missing configs', () => {
  const result = doctor(join(root, 'empty-home'), root, { env: { PATH: '' } }).join('\n');
  expect(result).toContain('bun:');
  expect(result).toContain('400000 OK');
  expect(result).toContain('warn 350000, compact 380000, max 400000');
  expect(result).toContain('missing');
});

test('ship-check downgrades stub, local env, out-of-item paths, and copies paper-theme.css', () => {
  const item = newItem('feat', 'proof', 'repo', root);
  mkdirSync(join(item, 'proof'));
  writeFileSync(join(item, 'proof', 'ok.txt'), 'ok');
  const outside = join(root, 'outside.txt');
  writeFileSync(outside, 'outside');
  writeFileSync(join(item, 'SPEC.md'), '## Acceptance criteria\n\n- stub\n- local-env\n- missing\n- abs-path\n- traversal\n- dir-only\n');

  writeFileSync(
    join(item, 'proof-report.json'),
    JSON.stringify({
      revision: 'fixture-revision',
      acceptanceCriteria: [
        { title: 'stub', classification: 'REAL-PROVEN', authMode: 'local-stub', evidence: ['proof/ok.txt'] },
        { title: 'local-env', classification: 'REAL-PROVEN', evidence: ['proof/ok.txt'] },
        { title: 'missing', classification: 'REAL-PROVEN', evidence: ['absent.txt'] },
        { title: 'abs-path', classification: 'REAL-PROVEN', evidence: [outside] },
        { title: 'traversal', classification: 'REAL-PROVEN', evidence: ['../../outside.txt'] },
        { title: 'dir-only', classification: 'REAL-PROVEN', evidence: ['proof'] },
      ].map(({ evidence, ...criterion }) => ({
        ...criterion, checks: [{ title: criterion.title, result: 'PASS', evidence }],
      })),
    })
  );

  const rows = shipCheck('proof', { repo: 'repo', root, env: 'local', envVars: isolatedEnv });
  expect(rows.map(row => row.classification)).toEqual([
    'LOCAL-CONTAINER-PROVEN',
    'LOCAL-CONTAINER-PROVEN',
    'INCOMPLETE',
    'INCOMPLETE',
    'INCOMPLETE',
    'INCOMPLETE',
  ]);
  expect(rows[0].verificationSource).toBe('self-declared');
  const md = readFileSync(join(item, 'DELIVERY-REPORT.md'), 'utf8');
  const html = readFileSync(join(item, 'DELIVERY-REPORT.html'), 'utf8');
  expect(md).toContain('Environment: local');
  expect(md).toContain('self-declared');
  expect(html).toContain('LOCAL-CONTAINER-PROVEN');
  expect(html).toContain('<html lang="en">');
  expect(html).toContain('href="EVIDENCE.html"');
  expect(existsSync(join(item, 'paper-theme.css'))).toBe(true);

  const deviceRows = shipCheck('proof', { repo: 'repo', root, env: 'local-device', envVars: isolatedEnv });
  expect(deviceRows[1].classification).toBe('LOCAL-DEVICE-PROVEN');
  const customRows = shipCheck('proof', { repo: 'repo', root, env: 'custom', dryRun: true, envVars: isolatedEnv });
  expect(customRows[1].classification).toBe('REAL-PROVEN');

  const thaiHome = join(root, 'thai-ego-home');
  mkdirSync(thaiHome, { recursive: true });
  writeFileSync(join(thaiHome, 'persona.toml'), 'locale = "th"\n');
  shipCheck('proof', { repo: 'repo', root, env: 'local', envVars: { ...process.env, EGO_HOME: thaiHome } });
  expect(readFileSync(join(item, 'DELIVERY-REPORT.html'), 'utf8')).toContain('<html lang="th">');
});

test('Thai evidence view links only validated files and preserves proof text safely', () => {
  const item = newItem('feat', 'evidence-view', 'template-repo', root);
  writeFileSync(join(item, 'SPEC.md'), '## เกณฑ์การยอมรับ\n\n- AC-1: เห็นยอดรวม <1>\n- AC-2: เปิดรายการได้\n');
  writeFileSync(join(item, 'evidence', 'proof note.txt'), 'Observed output');
  writeFileSync(join(item, 'evidence', 'transcript.html'), '<p>Observed output</p>');
  writeFileSync(join(item, 'proof-report.json'), JSON.stringify({
    revision: 'fixture',
    acceptanceCriteria: [
      { id: 'AC-1', classification: 'LOCAL-CONTAINER-PROVEN', checks: [
        { title: 'เห็นยอดรวม <1>', result: 'PASS', evidence: ['evidence/proof note.txt', 'evidence/transcript.html'] },
      ] },
      { id: 'AC-2', classification: 'LOCAL-CONTAINER-PROVEN', checks: [
        { title: 'เปิดรายการได้', result: 'PASS', evidence: ['https://example.com/file'] },
      ] },
    ],
  }));
  const rows = shipCheck('evidence-view', { repo: 'template-repo', root, env: 'local-container', locale: 'th-TH' });
  expect(rows.map(row => row.classification)).toEqual(['LOCAL-CONTAINER-PROVEN', 'INCOMPLETE']);
  const evidence = readFileSync(join(item, 'EVIDENCE.html'), 'utf8');
  const report = readFileSync(join(item, 'DELIVERY-REPORT.html'), 'utf8');
  expect(evidence).toContain('<html lang="th">');
  expect(report).toContain('รายงานส่งมอบ');
  expect(evidence).toContain('href="./evidence/proof%20note.txt" download');
  expect(evidence).toContain('เห็นยอดรวม &lt;1&gt;');
  expect(evidence).toContain('evidence/transcript.html');
  expect(evidence).not.toContain('href="./evidence/transcript.html"');
  expect(evidence).not.toContain('href="https://example.com/file"');
  expect(evidence).not.toContain('{{content}}');
});

test('ship-check enforces locked criteria, explicit real provenance and CLI status', () => {
  const item = newItem('feat', 'locked-proof', 'repo', root);
  const specPath = join(item, 'SPEC.md');
  const proofPath = join(item, 'proof-report.json');
  const evidence = ['evidence/run.log'];
  writeFileSync(join(item, evidence[0]), 'Observed: expected output\n');
  writeFileSync(join(item, 'evidence', 'empty.log'), ' \n');
  writeFileSync(specPath, '## Acceptance criteria\r\n\r\n1. AC-1: Shows the result\r\n- [ ] Keeps access scoped\r\n\r\n## Notes\r\n- Not an acceptance criterion\r\n');
  const report = {
    revision: 'fixture-revision',
    verificationSource: 'cli-executed',
    acceptanceCriteria: [
      { id: 'AC-1', classification: 'REAL-PROVEN', verificationSource: 'cli-executed',
        checks: [{ title: 'Shows the result', result: 'PASS', evidence }] },
      { title: 'Keeps access scoped', classification: 'FAILED', reason: 'Observed unexpected access.' },
    ],
  };
  writeFileSync(proofPath, JSON.stringify({
    ...report,
    acceptanceCriteria: [
      report.acceptanceCriteria[0],
      { title: 'Untracked claim', classification: 'LOCAL-DEVICE-PROVEN', evidence },
    ],
  }));
  const check = (env?: string) => shipCheck('locked-proof', { repo: 'repo', root, env, dryRun: true });
  expect(check('staging').map(row => [row.title, row.classification, row.verificationSource])).toEqual([
    ['Shows the result', 'REAL-PROVEN', 'self-declared'],
    ['Keeps access scoped', 'INCOMPLETE', 'self-declared'],
    ['Untracked claim', 'INCOMPLETE', 'self-declared'],
  ]);
  expect(check()[0].reason).toContain('explicit --env');
  writeFileSync(proofPath, JSON.stringify({ ...report, revision: undefined }));
  expect(check('staging')[0].reason).toContain('revision');
  writeFileSync(proofPath, JSON.stringify({
    ...report,
    acceptanceCriteria: [
      { ...report.acceptanceCriteria[0], checks: [
        { title: 'Shows the result', result: 'PASS', evidence: ['evidence/empty.log'] },
      ] },
      report.acceptanceCriteria[1],
    ],
  }));
  expect(check('staging')[0].reason).toContain('empty');
  writeFileSync(proofPath, JSON.stringify({
    ...report,
    acceptanceCriteria: [report.acceptanceCriteria[0], ...report.acceptanceCriteria],
  }));
  expect(check('staging')[0].reason).toContain('Multiple proof rows');
  writeFileSync(proofPath, JSON.stringify(report));
  const run = (...args: string[]) => spawnSync(process.execPath, [
    'run', join(import.meta.dir, '..', 'ego.ts'), 'ship-check', 'locked-proof',
    '--repo', 'repo', '--root', root, '--env', 'staging', ...args,
  ], { encoding: 'utf8', env: isolatedEnv });
  expect(run('--dry-run').status).toBe(0);
  expect(existsSync(join(item, 'DELIVERY-REPORT.md'))).toBe(false);
  const failed = run();
  expect(failed.status).toBe(1);
  expect(failed.stdout).toContain('FAILED (self-declared)');
  expect(readFileSync(join(item, 'DELIVERY-REPORT.md'), 'utf8')).toContain('Revision: fixture-revision');
  writeFileSync(proofPath, JSON.stringify({
    ...report,
    acceptanceCriteria: [report.acceptanceCriteria[0], { title: 'Keeps access scoped', classification: 'REAL-PROVEN',
      checks: [{ title: 'Keeps access scoped', result: 'PASS', evidence }] }],
  }));
  expect(run().status).toBe(0);
  const testOnly = { title: 'Keeps access scoped', classification: 'TEST-ONLY (blocked by external credentials)', evidence };
  writeFileSync(proofPath, JSON.stringify({ ...report, acceptanceCriteria: [report.acceptanceCriteria[0], testOnly] }));
  const limited = run();
  expect(limited.status).toBe(3);
  expect(limited.stdout).toContain('TEST-ONLY');
  expect(run('--dry-run').status).toBe(0);
  writeFileSync(proofPath, JSON.stringify({ ...report, acceptanceCriteria: [
    { ...report.acceptanceCriteria[0], classification: 'FAILED' }, testOnly,
  ] }));
  expect(run().status).toBe(1);
  writeFileSync(proofPath, 'invalid JSON');
  expect(run().status).toBe(2);
});

test('ship-check rejects missing specifications and inconsistent proof metadata', () => {
  const repo = 'review-regressions';
  const item = newItem('feat', 'validated-proof', repo, root);
  const spec = join(item, 'SPEC.md');
  const proof = join(item, 'proof-report.json');
  writeFileSync(join(item, 'evidence', 'run.log'), 'Observed expected output');
  function report(revision: string | undefined, classification: string) {
    writeFileSync(proof, JSON.stringify({
      revision, acceptanceCriteria: [{ id: 'AC-1', classification, checks: [
        { title: 'Shows the total.', result: 'PASS', evidence: ['evidence/run.log'] },
      ] }],
    }));
  }
  const check = (env?: string) => shipCheck('validated-proof', { repo, root, env, dryRun: true, envVars: isolatedEnv })[0];
  rmSync(spec);
  report('recorded-build', 'REAL-PROVEN');
  expect(check('staging')).toMatchObject({ classification: 'INCOMPLETE', reason: expect.stringContaining('SPEC.md is required') });
  const cli = spawnSync(process.execPath, [
    'run', join(import.meta.dir, '..', 'ego.ts'), 'ship-check', 'validated-proof',
    '--repo', repo, '--root', root, '--env', 'staging',
  ], { encoding: 'utf8', env: isolatedEnv });
  expect(cli.status).toBe(1);
  writeFileSync(spec, '## Acceptance criteria\n- AC-1: Shows the total.\n');
  report('recorded-build', 'LOCAL-DEVICE-PROVEN');
  expect(check('local-container').classification).toBe('INCOMPLETE');
  expect(check().classification).toBe('INCOMPLETE');
  expect(check('local-device').classification).toBe('LOCAL-DEVICE-PROVEN');
  report(undefined, 'LOCAL-DEVICE-PROVEN');
  expect(check('local-device').reason).toContain('revision or build ID');
  report('unspecified', 'LOCAL-CONTAINER-PROVEN');
  expect(check('local-container').classification).toBe('INCOMPLETE');
  report('recorded-build', 'LOCAL-CONTAINER-PROVEN');
  expect(check('local-device').classification).toBe('INCOMPLETE');
  expect(check('local-container').classification).toBe('LOCAL-CONTAINER-PROVEN');
});

test('ship-check counts a compound criterion only when all locked checks have passing evidence', () => {
  const item = newItem('feat', 'compound-proof', 'repo', root);
  const spec = join(item, 'SPEC.md');
  const originalSpec = [
    '~~~md',
    '    ~~~',
    '## Acceptance criteria',
    '- AC-0: Example before the locked section',
    '~~~',
    '',
    '- Example list item',
    '',
    '  ## Acceptance criteria',
    '  - AC-0: Example inside the list',
    '',
    '## Acceptance criteria',
    '- AC-1: Scheduled routines run',
    '  - Scout runs through the scheduler',
    '  - Queue preparation runs through the scheduler',
    '  - Board sweep runs',
    '    through the scheduler',
    '- AC-2: Shows the stock count',
    '',
    '```md',
    '- Example only',
    '```',
  ].join('\n');
  writeFileSync(spec, originalSpec);
  writeFileSync(join(item, 'evidence', 'run.log'), 'Raw fixture output');
  const evidence = ['evidence/run.log'];
  const pass = (title: string) => ({ title, result: 'PASS', evidence });
  const scout = pass('Scout runs through the scheduler');
  const queue = pass('Queue preparation runs through the scheduler');
  const sweep = pass('Board sweep runs through the scheduler');
  function writeReport(checks?: unknown[], title: string | null = 'Scheduled routines run') {
    writeFileSync(join(item, 'proof-report.json'), JSON.stringify({
      revision: 'fixture-revision',
      acceptanceCriteria: [
        { id: 'AC-1', title, classification: 'LOCAL-DEVICE-PROVEN', evidence, checks },
        { id: 'AC-2', classification: 'LOCAL-DEVICE-PROVEN', checks: [pass('Shows the stock count')] },
      ],
    }));
  }
  const check = () => shipCheck('compound-proof', { repo: 'repo', root, env: 'local-device', dryRun: true, envVars: isolatedEnv });
  writeReport();
  expect(check()[0]).toMatchObject({ classification: 'INCOMPLETE', evidence });
  writeReport([scout]);
  expect(check()[0]).toMatchObject({
    classification: 'INCOMPLETE', reason: expect.stringContaining('Queue preparation runs through the scheduler'),
  });
  shipCheck('compound-proof', { repo: 'repo', root, env: 'local-device', envVars: isolatedEnv });
  expect(readFileSync(join(item, 'DELIVERY-REPORT.html'), 'utf8')).toContain('<strong>1</strong><span>Proof claims</span>');
  writeReport([scout, queue, { ...sweep, result: 'BLOCKED' }]);
  expect(check()[0]).toMatchObject({ classification: 'INCOMPLETE', reason: expect.stringContaining('did not pass') });
  writeReport([scout, queue, { ...sweep, result: 'FAIL' }]);
  expect(check()[0].classification).toBe('FAILED');
  writeReport([scout, queue, sweep, sweep]);
  expect(check()[0]).toMatchObject({ classification: 'INCOMPLETE', reason: expect.stringContaining('Multiple results') });
  writeReport([scout, queue, { ...sweep, evidence: [] }]);
  expect(check()[0]).toMatchObject({ classification: 'INCOMPLETE', reason: expect.stringContaining('Evidence is required') });
  writeReport([scout, queue, { ...sweep, evidence: ['evidence/absent.log'] }]);
  expect(check()[0]).toMatchObject({ classification: 'INCOMPLETE', reason: expect.stringContaining('file missing') });
  writeReport([scout, queue, sweep], null);
  expect(check()[0]).toMatchObject({ classification: 'INCOMPLETE', reason: expect.stringContaining('Proof title is required') });
  writeReport([scout, queue, sweep]);
  expect(check().map(row => row.classification)).toEqual(['LOCAL-DEVICE-PROVEN', 'LOCAL-DEVICE-PROVEN']);
  writeFileSync(spec, originalSpec.replace('Board sweep runs', 'Board sweep and archive run'));
  expect(check()[0]).toMatchObject({ classification: 'INCOMPLETE', reason: expect.stringContaining('Board sweep and archive run') });
  writeFileSync(spec, originalSpec.replace('    through the scheduler', 'through the scheduler with a saved board'));
  expect(check()[0]).toMatchObject({ classification: 'INCOMPLETE', reason: expect.stringContaining('with a saved board') });
});

test('memory reports non repositories', () => {
  expect(() => syncMemory(root)).toThrow('Not a git repository');
});

test('apply sync is isolated and preserves unrelated Codex configuration', () => {
  const home = join(root, 'apply-home');
  mkdirSync(join(home, '.codex'), { recursive: true });
  writeFileSync(
    join(home, '.codex', 'config.toml'),
    'model_context_window = 900000\n[profiles.example]\nmodel_context_window = 123\n[mcp_servers.existing]\ncommand = "keep-me"\n'
  );
  mkdirSync(join(home, '.agents'));
  writeFileSync(join(home, '.agents', 'mcp.json'), '{"mcpServers":{"incoming":{"command":"new"}}}');
  sync({ home, target: 'codex', apply: true });
  const config = readFileSync(join(home, '.codex', 'config.toml'), 'utf8');
  expect(config).toContain('model_context_window = 400000');
  expect(config).toContain('model_auto_compact_token_limit = 380000');
  expect(config).toContain('[profiles.example]\nmodel_context_window = 123');
  expect(Bun.TOML.parse(config).mcp_servers).toEqual({ existing: { command: 'keep-me' } });
});

test('subcommand --help prints usage and exits 0', () => {
  for (const argv of [['item', 'new', '--help'], ['tracker', '--help'], ['memory', '-h']]) {
    const res = spawnSync(process.execPath, [join(import.meta.dir, '..', 'ego.ts'), ...argv], { encoding: 'utf8' });
    expect(res.status).toBe(0);
    expect(res.stdout).toContain('Usage:');
  }
});

test('item gate enforces risk tier, TASKS.md, active binding, and Tier 3 pre-lock review', () => {
  const repoDir = join(root, 'gate-repo');
  const ledger = join(root, 'gate-ledger');
  mkdirSync(repoDir, { recursive: true });
  spawnSync('git', ['init', '-q'], { cwd: repoDir });
  spawnSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', 'commit', '--allow-empty', '-qm', 'init'], { cwd: repoDir });

  const itemDir = newItem('feat', 'gated-item', 'gate-repo', ledger);
  const runCli = (...args: string[]) =>
    spawnSync(process.execPath, [join(import.meta.dir, '..', 'ego.ts'), ...args, '--repo', 'gate-repo', '--root', ledger], {
      cwd: repoDir,
      encoding: 'utf8',
      env: isolatedEnv,
    });

  // Not active and blank Risk tier
  expect(runCli('item', 'gate', 'gated-item').status).toBe(2);

  // Activate succeeds cleanly (stderr empty; Risk tier enforced by ego item gate / ward write_gate)
  const act = runCli('item', 'activate', 'gated-item');
  expect(act.status).toBe(0);
  expect(act.stderr).toBe('');

  // Still fails gate because Risk tier is blank (only comment)
  const failBlank = runCli('item', 'gate', 'gated-item');
  expect(failBlank.status).toBe(2);
  expect(failBlank.stderr).toContain('Risk tier');

  // Set Tier 2 -> passes
  writeFileSync(join(itemDir, 'SPEC.md'), '# feat-gated-item\n\n## Risk tier\nTier 2\n');
  const passT2 = runCli('item', 'gate', 'gated-item');
  expect(passT2.status).toBe(0);
  expect(passT2.stdout).toContain('Gate OK (Tier 2)');

  // Set Tier 3 without pre-lock review -> fails
  writeFileSync(join(itemDir, 'SPEC.md'), '# feat-gated-item\n\n## Risk tier\nTier 3\n');
  const failT3 = runCli('item', 'gate', 'gated-item');
  expect(failT3.status).toBe(2);
  expect(failT3.stderr).toContain('Tier 3');

  // Add pre-lock review -> passes
  writeFileSync(join(itemDir, 'SPEC.md'), '# feat-gated-item\n\n## Risk tier\nTier 3\n\nPre-lock review: approved.\n');
  const passT3 = runCli('item', 'gate', 'gated-item');
  expect(passT3.status).toBe(0);
  expect(passT3.stdout).toContain('Gate OK (Tier 3)');
});

test('doctor flags missing hook executables in Claude settings and passes when present', () => {
  const home = join(root, 'doctor-hooks-home');
  const claudeDir = join(home, '.claude');
  mkdirSync(claudeDir, { recursive: true });
  const existingHook = join(home, 'existing-hook.sh');
  writeFileSync(existingHook, '#!/bin/sh\n');
  const missingHook = join(home, 'missing-hook.sh');

  writeFileSync(
    join(claudeDir, 'settings.json'),
    JSON.stringify({
      hooks: {
        PostToolUse: [
          { matcher: 'Bash', hooks: [{ type: 'command', command: `sh "${missingHook}"` }] },
        ],
      },
    })
  );
  const badOut = doctor(home, root, { env: { PATH: '' } }).join('\n');
  expect(badOut).toContain('hook missing');
  expect(badOut).toContain('missing-hook.sh');

  writeFileSync(
    join(claudeDir, 'settings.json'),
    JSON.stringify({
      hooks: {
        PostToolUse: [
          { matcher: 'Bash', hooks: [{ type: 'command', command: `sh "${existingHook}"` }] },
        ],
      },
    })
  );
  const okOut = doctor(home, root, { env: { PATH: '' } }).join('\n');
  expect(okOut).toContain('hooks (');
  expect(okOut).toContain(': OK');
  expect(okOut).toContain('claude global instructions:');
  expect(okOut).toContain('persona.toml:');
});

test('item stage updates state.json and TASKS.md heartbeat, and item decisions lists SPEC decisions', () => {
  const item = newItem('improve', 'stage-decisions', 'repo', root);
  writeFileSync(
    join(item, 'SPEC.md'),
    '# improve-stage-decisions\n\n## Risk tier\nTier 1\n\n## Decisions and constraints\n- Keep Slice 3 deferred.\n- Default route_gate is ask.\n'
  );

  const runCli = (...args: string[]) =>
    spawnSync(process.execPath, ['run', join(import.meta.dir, '..', 'ego.ts'), ...args, '--repo', 'repo', '--root', root], {
      encoding: 'utf8',
      env: isolatedEnv,
    });

  const stageRes = runCli('item', 'stage', 'stage-decisions', 'grounding', '--mode', 'Run-to-Merge-Gate', '--ball', 'Agent');
  expect(stageRes.status).toBe(0);
  expect(stageRes.stdout).toContain('Stage: grounding | Mode: Run-to-Merge-Gate | Ball: Agent');
  const tasks = readFileSync(join(item, 'TASKS.md'), 'utf8');
  expect(tasks).toContain('<!-- ego:stage:start -->');
  expect(tasks).toContain('Stage: grounding | Mode: Run-to-Merge-Gate | Ball: Agent');

  const decRes = runCli('item', 'decisions', 'stage-decisions');
  expect(decRes.status).toBe(0);
  expect(decRes.stdout).toContain('- Keep Slice 3 deferred.');
  expect(decRes.stdout).toContain('- Default route_gate is ask.');
});

test('item quick creates lean 3-file Tier 1/2 items, auto-activates, rejects Tier 3, and gate --review enforces verdicts', () => {
  const repoDir = join(root, 'quick-repo');
  mkdirSync(repoDir, { recursive: true });
  spawnSync('git', ['init', '-q'], { cwd: repoDir });
  spawnSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', 'commit', '--allow-empty', '-qm', 'init'], { cwd: repoDir });

  const runCli = (...args: string[]) =>
    spawnSync(process.execPath, ['run', join(import.meta.dir, '..', 'ego.ts'), ...args, '--repo', 'quick-repo', '--root', root], {
      cwd: repoDir,
      encoding: 'utf8',
      env: isolatedEnv,
    });

  // 1-arg slug defaults to improve + Tier 1 + active
  const q1 = runCli('item', 'quick', 'fast-fix', '--goal', 'Fix blank header');
  expect(q1.status).toBe(0);
  expect(q1.stdout).toContain('improve-fast-fix (Tier 1) [active]');
  const q1Dir = join(root, 'quick-repo', 'items', 'improve-fast-fix');
  expect(existsSync(join(q1Dir, 'SPEC.md'))).toBe(true);
  expect(existsSync(join(q1Dir, 'TASKS.md'))).toBe(true);
  expect(existsSync(join(q1Dir, 'REPORT.md'))).toBe(true);
  expect(existsSync(join(q1Dir, 'BIZ.md'))).toBe(false);
  expect(existsSync(join(q1Dir, 'DDD.md'))).toBe(false);
  expect(existsSync(join(q1Dir, 'QA.md'))).toBe(false);
  expect(runCli('item', 'gate', 'fast-fix', '--review').status).toBe(0);

  // Tier 3 rejected with guidance to use ego item new
  const q3 = runCli('item', 'quick', 'feat', 'risky-auth', '--tier', '3', '--goal', 'Change auth');
  expect(q3.status).toBe(2);
  expect(q3.stderr).toContain('ego item new');

  // 2-arg type + slug at Tier 2 blocks gate --review until approved
  const q2 = runCli('item', 'quick', 'bug', 'seam-guard', '--tier', '2', '--goal', 'Block invalid input');
  expect(q2.status).toBe(0);
  expect(q2.stdout).toContain('bug-seam-guard (Tier 2) [active]');
  expect(runCli('item', 'gate', 'seam-guard').status).toBe(0);
  const unreviewed = runCli('item', 'gate', 'seam-guard', '--review');
  expect(unreviewed.status).toBe(2);
  expect(unreviewed.stderr).toContain('Tier 2');

  const summaryPath = join(root, 'quick-review.json');
  writeFileSync(summaryPath, JSON.stringify({
    pr: 'approved',
    security: 'no findings',
    reviewed: ['main..head'],
    open: [],
    evidence: [],
  }));
  expect(runCli('item', 'review', 'seam-guard', '--summary-file', summaryPath).status).toBe(0);
  expect(runCli('item', 'gate', 'seam-guard', '--review').status).toBe(0);
});
