import { test, expect, afterAll } from 'bun:test';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { defaultRoot, initWorkspace, newItem } from '../lib/workspace';
import { sync } from '../lib/sync';
import { doctor } from '../lib/doctor';
import { shipCheck } from '../lib/ship-check';
import { syncMemory } from '../lib/memory';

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

  writeFileSync(
    join(item, 'proof-report.json'),
    JSON.stringify({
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
});

test('memory reports non repositories', () => {
  expect(() => syncMemory(root)).toThrow('Not a git repository');
});

test('apply sync is isolated and preserves unrelated Codex configuration', () => {
  const home = join(root, 'apply-home');
  mkdirSync(join(home, '.codex'), { recursive: true });
  writeFileSync(
    join(home, '.codex', 'config.toml'),
    'model_context_window = 900000\n[profiles.example]\nmodel_context_window = 123\n'
  );
  sync({ home, target: 'codex', apply: true });
  const config = readFileSync(join(home, '.codex', 'config.toml'), 'utf8');
  expect(config).toContain('model_context_window = 450000');
  expect(config).toContain('[profiles.example]\nmodel_context_window = 123');
});
