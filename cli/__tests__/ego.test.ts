import { test, expect, afterAll } from 'bun:test';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { defaultRoot, initWorkspace, newItem } from '../lib/workspace';
import { sync } from '../lib/sync';
import { doctor } from '../lib/doctor';
import { shipCheck } from '../lib/ship-check';
import { syncMemory } from '../lib/memory';
import { spawnSync } from 'node:child_process';

const root = mkdtempSync(join(tmpdir(), 'ego-cli-'));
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

test('sync defaults to a no-write preview', () => {
  const home = join(root, 'home');
  mkdirSync(home);
  expect(sync({ home }).join('\n')).toContain('Dry run');
  expect(existsSync(join(home, '.codex'))).toBe(false);
});

test('doctor checks tools and missing configs', () => {
  const result = doctor(join(root, 'empty-home')).join('\n');
  expect(result).toContain('bun:');
  expect(result).toContain('450000 OK');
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
      ],
    })
  );

  const rows = shipCheck('proof', { repo: 'repo', root, env: 'local' });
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
  expect(existsSync(join(item, 'paper-theme.css'))).toBe(true);

  const deviceRows = shipCheck('proof', { repo: 'repo', root, env: 'local-device' });
  expect(deviceRows[1].classification).toBe('LOCAL-DEVICE-PROVEN');
  const customRows = shipCheck('proof', { repo: 'repo', root, env: 'custom', dryRun: true });
  expect(customRows[1].classification).toBe('REAL-PROVEN');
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
      { id: 'AC-1', classification: 'REAL-PROVEN', evidence, verificationSource: 'cli-executed' },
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
      { ...report.acceptanceCriteria[0], evidence: ['evidence/empty.log'] },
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
  ], { encoding: 'utf8' });
  expect(run('--dry-run').status).toBe(0);
  expect(existsSync(join(item, 'DELIVERY-REPORT.md'))).toBe(false);
  const failed = run();
  expect(failed.status).toBe(1);
  expect(failed.stdout).toContain('FAILED (self-declared)');
  expect(readFileSync(join(item, 'DELIVERY-REPORT.md'), 'utf8')).toContain('Revision: fixture-revision');
  writeFileSync(proofPath, JSON.stringify({
    ...report,
    acceptanceCriteria: [report.acceptanceCriteria[0], { title: 'Keeps access scoped', classification: 'REAL-PROVEN', evidence }],
  }));
  expect(run().status).toBe(0);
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
  expect(config).toContain('model_context_window = 450000');
  expect(config).toContain('[profiles.example]\nmodel_context_window = 123');
  expect(Bun.TOML.parse(config).mcp_servers).toEqual({ existing: { command: 'keep-me' } });
});
