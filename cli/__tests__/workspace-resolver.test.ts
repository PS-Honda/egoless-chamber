import { afterAll, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { projectRoot } from '../lib/doctor';

const fixtures = mkdtempSync(join(tmpdir(), 'ego-workspace-resolver-'));
const home = join(fixtures, 'ego-home');
const ledger = join(home, 'workspaces');
const env = { ...process.env, EGO_HOME: home };
afterAll(() => rmSync(fixtures, { recursive: true, force: true }));

function run(cwd: string, command: string, args: string[], input?: string) {
  return spawnSync(command, args, { cwd, env, encoding: 'utf8', input });
}

function output(result: ReturnType<typeof run>): string {
  expect(result.stderr).toBe('');
  expect(result.status).toBe(0);
  return result.stdout.trim();
}

function ego(cwd: string, ...args: string[]) {
  return run(cwd, process.execPath, [join(projectRoot, 'cli', 'ego.ts'), ...args]);
}

function hook(name: string, cwd: string, ...args: string[]) {
  return run(cwd, process.execPath, [join(projectRoot, 'hooks', 'core', `${name}.ts`), ...args], JSON.stringify({ cwd, workspacePaths: [cwd] }));
}

function initRepo(cwd: string) {
  mkdirSync(cwd, { recursive: true });
  output(run(cwd, 'git', ['init', '-q', '-b', 'main']));
}

test('monorepo and linked worktree use the primary ledger from CLI and bearing', () => {
  const primary = join(fixtures, 'monorepo');
  initRepo(primary);
  output(run(primary, 'git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'Initial', '--allow-empty']));
  const linked = join(fixtures, 'different-worktree-name');
  output(run(primary, 'git', ['worktree', 'add', '-q', '-b', 'topic', linked]));
  const api = join(primary, 'apps', 'api');
  mkdirSync(api, { recursive: true });

  const dir = join(ledger, 'monorepo');
  const item = join(dir, 'items', 'feat-shared');
  expect(output(ego(api, 'item', 'new', 'feat', 'shared'))).toBe(item);
  expect(output(hook('bearing', api))).toBe(`STATUS: ${join(dir, 'STATUS.md')}`);
  expect(output(hook('bearing', linked))).toBe(`STATUS: ${join(dir, 'STATUS.md')}`);
  expect(JSON.parse(output(ego(linked, 'tracker', 'status', 'shared')))).toEqual({ mode: 'local', item: 'feat-shared' });
  expect(output(ego(linked, 'item', 'activate', 'shared'))).toBe('Active item: feat-shared');
  expect(readFileSync(join(item, 'REPORT.md'), 'utf8')).toContain('## PR & Security Review');
  expect(hook('seal', linked).status).toBe(2);
  expect(hook('seal', primary).status).toBe(0);
  writeFileSync(join(item, 'REPORT.md'), '- bun test PASS\n');
  expect(output(hook('seal', linked))).toBe('{}');

  output(ego(linked, 'workspace', 'use', 'team-ledger'));
  expect(output(hook('bearing', api))).toBe(`STATUS: ${join(ledger, 'team-ledger', 'STATUS.md')}`);
  output(ego(primary, 'workspace', 'clear'));
  expect(output(hook('bearing', linked))).toBe(`STATUS: ${join(dir, 'STATUS.md')}`);
  expect(existsSync(join(ledger, 'different-worktree-name'))).toBe(false);
});

test('repo-local selections share a named workspace without inferring membership from the parent', () => {
  const parent = join(fixtures, 'non-git-parent');
  const api = join(parent, 'service-api');
  const web = join(parent, 'service-web');
  const other = join(parent, 'unrelated');
  for (const repo of [api, web, other]) initRepo(repo);

  const shared = join(ledger, 'service-team');
  output(ego(parent, 'workspace', 'init', 'service-team'));
  output(ego(api, 'workspace', 'use', 'service-team'));
  output(ego(web, 'workspace', 'use', 'service-team'));
  const item = join(shared, 'items', 'feat-cross-repo');
  expect(output(ego(api, 'item', 'new', 'feat', 'cross-repo'))).toBe(item);
  expect(JSON.parse(output(ego(web, 'tracker', 'status', 'cross-repo'))).item).toBe('feat-cross-repo');
  expect(JSON.parse(output(ego(parent, 'tracker', 'status', 'cross-repo', '--repo', 'service-team'))).item).toBe('feat-cross-repo');
  const report = join(item, 'REPORT.md');
  expect(readFileSync(report, 'utf8')).toContain('## PR & Security Review');
  for (const repo of [api, web]) {
    expect(output(ego(repo, 'item', 'activate', 'cross-repo'))).toBe('Active item: feat-cross-repo');
    expect(hook('seal', repo).status).toBe(2);
  }
  writeFileSync(report, '# Report\n\n- `bun test` PASS\n\n## PR & Security Review\n\n- PR: reviewed `service-api#12` and `service-web#4`\n');
  for (const repo of [api, web]) expect(output(hook('seal', repo))).toBe('{}');
  const agy = JSON.parse(output(hook('bearing', web, '--agy')));
  expect(agy.injectSteps[0].systemMessage.systemMessage).toBe(`STATUS: ${join(shared, 'STATUS.md')}`);
  expect(output(hook('bearing', parent, '--repo', 'service-team'))).toBe(`STATUS: ${join(shared, 'STATUS.md')}`);
  expect(output(hook('bearing', other))).toBe(`STATUS: ${join(ledger, 'unrelated', 'STATUS.md')}`);
  expect(ego(other, 'tracker', 'status', 'cross-repo').status).toBe(2);
  expect(ego(api, 'workspace', 'use', '../escape').status).toBe(2);
  output(ego(web, 'workspace', 'clear'));
  output(ego(web, 'workspace', 'clear'));
  expect(output(hook('bearing', web))).toBe(`STATUS: ${join(ledger, 'service-web', 'STATUS.md')}`);
});

test('reads existing ledgers in place and keeps explicit repo and root overrides', () => {
  const cwd = join(fixtures, 'legacy-repo');
  initRepo(cwd);
  const paths = [join(ledger, 'legacy-repo'), join(fixtures, 'legacy-root', 'old-folder-name')];
  for (const dir of paths) {
    mkdirSync(join(dir, 'items', 'bug-existing'), { recursive: true });
    writeFileSync(join(dir, 'STATUS.md'), '# Existing status\n');
  }
  expect(JSON.parse(output(ego(cwd, 'tracker', 'status', 'existing'))).item).toBe('bug-existing');
  output(ego(cwd, 'workspace', 'use', 'another-workspace'));
  const customRoot = join(fixtures, 'legacy-root');
  expect(JSON.parse(output(ego(cwd, 'tracker', 'status', 'existing', '--repo', 'old-folder-name', '--root', customRoot))).item).toBe('bug-existing');
  expect(output(hook('bearing', cwd, '--repo', 'old-folder-name', '--workspace-root', customRoot))).toBe(`STATUS: ${join(paths[1], 'STATUS.md')}`);
  for (const dir of paths) expect(readFileSync(join(dir, 'STATUS.md'), 'utf8')).toBe('# Existing status\n');
  expect(existsSync(join(ledger, 'another-workspace'))).toBe(false);
});

test('repo storage shares only handoff Markdown with a fresh clone and keeps external items in place', () => {
  const primary = join(fixtures, 'repo-storage');
  initRepo(primary);
  output(run(primary, 'git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'Initial', '--allow-empty']));
  const linked = join(fixtures, 'repo-storage-topic');
  output(run(primary, 'git', ['worktree', 'add', '-q', '-b', 'topic', linked]));
  const exclude = join(primary, '.git', 'info', 'exclude');
  writeFileSync(exclude, '# Keep this local rule\r\n/local-only.txt');

  const externalItem = output(ego(primary, 'item', 'new', 'bug', 'external-item'));
  const externalStatus = join(ledger, 'repo-storage', 'STATUS.md');
  const oldStatus = readFileSync(externalStatus, 'utf8');
  const repoLedger = join(linked, '.ego-ledger');
  expect(existsSync(repoLedger)).toBe(false);

  output(ego(linked, 'workspace', 'storage', 'repo'));
  output(ego(linked, 'workspace', 'storage', 'repo'));
  expect(readFileSync(exclude, 'utf8')).toBe('# Keep this local rule\r\n/local-only.txt');
  expect(output(ego(linked, 'workspace', 'init'))).toBe(repoLedger);
  const sharedItem = output(ego(linked, 'item', 'new', 'feat', 'shared-item'));
  expect(sharedItem).toBe(join(repoLedger, 'items', 'feat-shared-item'));
  expect(output(hook('bearing', linked))).toBe(`STATUS: ${join(repoLedger, 'STATUS.md')}`);
  expect(output(hook('bearing', primary))).toBe(`STATUS: ${join(primary, '.ego-ledger', 'STATUS.md')}`);
  expect(output(hook('bearing', primary, '--repo', 'repo-storage'))).toBe(`STATUS: ${externalStatus}`);
  expect(output(ego(linked, 'item', 'activate', 'shared-item'))).toBe('Active item: feat-shared-item');
  expect(hook('seal', linked).status).toBe(2);
  expect(hook('seal', primary).status).toBe(0);
  expect(readFileSync(externalStatus, 'utf8')).toBe(oldStatus);
  expect(JSON.parse(output(ego(linked, 'tracker', 'status', 'external-item', '--repo', 'repo-storage'))).item).toBe('bug-external-item');
  expect(ego(linked, 'workspace', 'use', 'shared-team').status).toBe(2);

  const privateFiles = [
    'evidence/sample.log', 'evidence/screenshot.png', 'evidence/SPEC.md', 'raw.log',
    'DELIVERY-REPORT.md', 'DELIVERY-REPORT.html', 'EVIDENCE.html', 'paper-theme.css',
    'proof-report.json', 'UPDATES.md', 'tracker-link.json',
  ];
  for (const file of ['evidence/sample.log', 'evidence/screenshot.png', 'evidence/SPEC.md', 'raw.log', 'UPDATES.md', 'tracker-link.json']) {
    writeFileSync(join(sharedItem, file), 'private fixture');
  }
  writeFileSync(join(sharedItem, 'SPEC.md'), '## Acceptance criteria\n- AC-1: Shows the result\n');
  writeFileSync(join(sharedItem, 'proof-report.json'), JSON.stringify({
    revision: 'fixture-revision',
    acceptanceCriteria: [{ id: 'AC-1', classification: 'LOCAL-CONTAINER-PROVEN', checks: [
      { title: 'Shows the result', result: 'PASS', evidence: ['evidence/sample.log'] },
    ] }],
  }));
  expect(output(ego(linked, 'ship-check', 'shared-item', '--env', 'local-container'))).toContain('LOCAL-CONTAINER-PROVEN');
  for (const file of privateFiles) expect(existsSync(join(sharedItem, file))).toBe(true);
  writeFileSync(join(sharedItem, 'REPORT.md'), '- bun test PASS');
  output(run(linked, 'git', ['-c', 'core.autocrlf=false', 'add', '--all']));
  const expectedDocs = ['BIZ.md', 'DDD.md', 'QA.md', 'REPORT.md', 'SPEC.md', 'TASKS.md'];
  expect(output(run(linked, 'git', ['ls-files', '--cached'])).split(/\r?\n/).sort()).toEqual([
    '.ego-ledger/.gitignore', '.ego-ledger/STATUS.md', '.ego-ledger/SUMMARY.md',
    ...expectedDocs.map(file => `.ego-ledger/items/feat-shared-item/${file}`),
  ].sort());
  output(run(linked, 'git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'Share handoff']));
  const clone = join(fixtures, 'teammate-clone');
  output(run(primary, 'git', ['clone', '-q', '-b', 'topic', primary, clone]));
  expect(output(hook('bearing', clone))).toBe(`STATUS: ${join(ledger, 'teammate-clone', 'STATUS.md')}`);
  output(ego(clone, 'workspace', 'storage', 'repo'));
  const clonedItem = join(clone, '.ego-ledger', 'items', 'feat-shared-item');
  expect(JSON.parse(output(ego(clone, 'tracker', 'status', 'shared-item'))).item).toBe('feat-shared-item');
  for (const file of expectedDocs) expect(existsSync(join(clonedItem, file))).toBe(true);
  for (const file of privateFiles) expect(existsSync(join(clonedItem, file))).toBe(false);
  expect(existsSync(join(primary, '.ego-ledger'))).toBe(false);

  output(ego(primary, 'workspace', 'storage', 'external'));
  expect(output(hook('bearing', linked))).toBe(`STATUS: ${externalStatus}`);
  expect(existsSync(externalItem)).toBe(true);
  expect(existsSync(join(sharedItem, 'evidence', 'sample.log'))).toBe(true);
  expect(output(run(primary, 'git', ['status', '--porcelain']))).toBe('');
  expect(ego(linked, 'tracker', 'status', 'shared-item').status).toBe(2);
  output(ego(linked, 'workspace', 'storage', 'repo'));
  expect(JSON.parse(output(ego(linked, 'tracker', 'status', 'shared-item'))).item).toBe('feat-shared-item');
}, 15_000);

test('repo storage refuses old layouts, unsafe Git visibility, and named external workspaces', () => {
  const cwd = join(fixtures, 'unsafe-repo-storage');
  initRepo(cwd);
  const repoLedger = join(cwd, '.ego-ledger');
  const exclude = join(cwd, '.git', 'info', 'exclude');
  const oldRepo = join(fixtures, 'old-storage');
  initRepo(oldRepo);
  mkdirSync(join(oldRepo, '.ego-ledger'));
  writeFileSync(join(oldRepo, '.ego-ledger', 'STATUS.md'), 'original unshared Markdown');
  expect(ego(oldRepo, 'workspace', 'storage', 'repo').stderr).toContain('Existing files have been left in place');
  expect(readFileSync(join(oldRepo, '.ego-ledger', 'STATUS.md'), 'utf8')).toBe('original unshared Markdown');

  writeFileSync(exclude, '/.ego-ledger/\n');
  expect(ego(cwd, 'workspace', 'storage', 'repo').stderr).toContain('Git must allow');
  expect(output(hook('bearing', cwd))).toBe(`STATUS: ${join(ledger, 'unsafe-repo-storage', 'STATUS.md')}`);
  writeFileSync(exclude, '# Keep project-local excludes here\n');
  output(ego(cwd, 'workspace', 'storage', 'repo'));
  writeFileSync(join(repoLedger, 'tracked.log'), 'private log');
  output(run(cwd, 'git', ['add', '-f', '--', '.ego-ledger/tracked.log']));
  expect(ego(cwd, 'item', 'new', 'bug', 'blocked').stderr).toContain('private files tracked or visible');
  expect(existsSync(join(repoLedger, 'STATUS.md'))).toBe(false);
  expect(hook('bearing', cwd).status).toBe(2);
  output(run(cwd, 'git', ['rm', '--cached', '--', '.ego-ledger/tracked.log']));
  const item = output(ego(cwd, 'item', 'new', 'bug', 'nested-rules'));
  writeFileSync(join(item, '.gitignore'), '!EVIDENCE.html\n');
  expect(hook('bearing', cwd).stderr).toContain('Nested rules could expose private files');
  writeFileSync(join(repoLedger, '.gitignore'), '# Invalid policy');
  expect(hook('bearing', cwd).stderr).toContain('must contain the EGO ledger rules');

  output(ego(cwd, 'workspace', 'storage', 'external'));
  output(ego(cwd, 'workspace', 'use', 'shared-team'));
  expect(ego(cwd, 'workspace', 'storage', 'repo').stderr).toContain('uses a named workspace');
  expect(output(hook('bearing', cwd))).toBe(`STATUS: ${join(ledger, 'shared-team', 'STATUS.md')}`);
  expect(readFileSync(join(repoLedger, 'tracked.log'), 'utf8')).toBe('private log');
});
