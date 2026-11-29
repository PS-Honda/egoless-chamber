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
  expect(output(ego(api, 'item', 'new', 'feat', 'cross-repo'))).toBe(join(shared, 'items', 'feat-cross-repo'));
  expect(JSON.parse(output(ego(web, 'tracker', 'status', 'cross-repo'))).item).toBe('feat-cross-repo');
  expect(JSON.parse(output(ego(parent, 'tracker', 'status', 'cross-repo', '--repo', 'service-team'))).item).toBe('feat-cross-repo');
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

test('local storage uses the primary checkout and keeps both ledgers in place when switching', () => {
  const primary = join(fixtures, 'local-storage');
  initRepo(primary);
  output(run(primary, 'git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'Initial', '--allow-empty']));
  const linked = join(fixtures, 'local-storage-topic');
  output(run(primary, 'git', ['worktree', 'add', '-q', '-b', 'topic', linked]));
  const exclude = join(primary, '.git', 'info', 'exclude');
  writeFileSync(exclude, '# Keep this local rule\r\n/local-only.txt');

  const externalItem = output(ego(primary, 'item', 'new', 'bug', 'external-item'));
  const externalStatus = join(ledger, 'local-storage', 'STATUS.md');
  const oldStatus = readFileSync(externalStatus, 'utf8');
  const localDir = join(primary, '.ego-ledger');
  expect(existsSync(localDir)).toBe(false);

  output(ego(linked, 'workspace', 'storage', 'local'));
  output(ego(primary, 'workspace', 'storage', 'local'));
  expect(readFileSync(exclude, 'utf8')).toBe('# Keep this local rule\r\n/local-only.txt\r\n/.ego-ledger/\r\n');
  expect(output(ego(linked, 'workspace', 'init'))).toBe(localDir);
  const localItem = output(ego(linked, 'item', 'new', 'feat', 'local-item'));
  expect(localItem).toBe(join(localDir, 'items', 'feat-local-item'));
  expect(output(hook('bearing', linked))).toBe(`STATUS: ${join(localDir, 'STATUS.md')}`);
  expect(output(hook('bearing', primary, '--repo', 'local-storage'))).toBe(`STATUS: ${externalStatus}`);
  expect(output(ego(primary, 'item', 'activate', 'local-item'))).toBe('Active item: feat-local-item');
  expect(hook('seal', primary).status).toBe(2);
  expect(hook('seal', linked).status).toBe(0);
  expect(readFileSync(externalStatus, 'utf8')).toBe(oldStatus);
  expect(JSON.parse(output(ego(linked, 'tracker', 'status', 'external-item', '--repo', 'local-storage'))).item).toBe('bug-external-item');
  expect(ego(linked, 'workspace', 'use', 'shared-team').status).toBe(2);

  writeFileSync(join(localItem, 'evidence', 'sample.log'), 'private evidence\n');
  expect(output(run(primary, 'git', ['status', '--porcelain'])).trim()).toBe('');
  output(run(primary, 'git', ['add', '--all']));
  expect(output(run(primary, 'git', ['ls-files', '--cached']))).toBe('');
  expect(existsSync(join(linked, '.ego-ledger'))).toBe(false);

  output(ego(primary, 'workspace', 'storage', 'external'));
  expect(output(hook('bearing', linked))).toBe(`STATUS: ${externalStatus}`);
  expect(existsSync(externalItem)).toBe(true);
  expect(existsSync(join(localItem, 'evidence', 'sample.log'))).toBe(true);
  expect(output(run(primary, 'git', ['status', '--porcelain']))).toBe('');
  expect(ego(primary, 'tracker', 'status', 'local-item').status).toBe(2);
  output(ego(primary, 'workspace', 'storage', 'local'));
  expect(JSON.parse(output(ego(primary, 'tracker', 'status', 'local-item'))).item).toBe('feat-local-item');
});

test('local storage refuses tracked, unignored, or named shared workspaces', () => {
  const cwd = join(fixtures, 'unsafe-local-storage');
  initRepo(cwd);
  const localDir = join(cwd, '.ego-ledger');
  const exclude = join(cwd, '.git', 'info', 'exclude');
  mkdirSync(localDir);
  writeFileSync(join(localDir, 'tracked.txt'), 'existing content');
  output(run(cwd, 'git', ['add', '--', '.ego-ledger/tracked.txt']));
  expect(ego(cwd, 'workspace', 'storage', 'local').stderr).toContain('is tracked');
  expect(readFileSync(exclude, 'utf8')).not.toContain('/.ego-ledger/');
  output(run(cwd, 'git', ['rm', '--cached', '--', '.ego-ledger/tracked.txt']));

  writeFileSync(join(cwd, '.gitignore'), '!/.ego-ledger/\n');
  expect(ego(cwd, 'workspace', 'storage', 'local').stderr).toContain('Git does not ignore');
  expect(output(hook('bearing', cwd))).toBe(`STATUS: ${join(ledger, 'unsafe-local-storage', 'STATUS.md')}`);
  writeFileSync(join(cwd, '.gitignore'), '');
  output(ego(cwd, 'workspace', 'storage', 'local'));
  writeFileSync(exclude, '# The ledger rule was removed\n');
  expect(ego(cwd, 'item', 'new', 'bug', 'blocked').stderr).toContain('exclude rule is missing');
  expect(existsSync(join(localDir, 'STATUS.md'))).toBe(false);
  expect(hook('bearing', cwd).status).toBe(2);

  output(ego(cwd, 'workspace', 'storage', 'external'));
  output(ego(cwd, 'workspace', 'use', 'shared-team'));
  expect(ego(cwd, 'workspace', 'storage', 'local').stderr).toContain('uses a named workspace');
  expect(output(hook('bearing', cwd))).toBe(`STATUS: ${join(ledger, 'shared-team', 'STATUS.md')}`);
  expect(readFileSync(join(localDir, 'tracked.txt'), 'utf8')).toBe('existing content');
});
