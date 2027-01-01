import { afterAll, expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const temp = mkdtempSync(join(tmpdir(), 'ego-lanes-'));
const cli = join(import.meta.dir, '..', 'ego.ts');
const parent = 'refs/heads/feat/orders';
const lane = 'lanes/orders-worker';
const laneRef = 'refs/heads/' + lane;
const preference = 'egoless-chamber.laneAutoClean';
afterAll(() => rmSync(temp, { recursive: true, force: true }));

function execute(cwd: string, args: string[]) {
  return Bun.spawnSync(args, { cwd, stdout: 'pipe', stderr: 'pipe' });
}

function git(cwd: string, ...args: string[]): string {
  const result = execute(cwd, ['git', ...args]);
  if (result.exitCode !== 0) throw new Error(result.stderr.toString());
  return result.stdout.toString().trim();
}

function ego(cwd: string, ...args: string[]): string {
  const result = execute(cwd, [process.execPath, cli, ...args]);
  if (result.exitCode !== 0) throw new Error(result.stderr.toString());
  return result.stdout.toString().trim();
}

function fixture(name: string) {
  const base = join(temp, name);
  const repo = join(base, 'parent checkout');
  const checkout = join(base, 'lane checkout');
  const origin = join(base, 'origin.git');
  mkdirSync(repo, { recursive: true });
  git(repo, 'init', '-b', 'develop');
  git(repo, 'config', 'user.name', 'EGO test');
  git(repo, 'config', 'user.email', 'ego@example.test');
  git(repo, 'config', 'commit.gpgsign', 'false');
  writeFileSync(join(repo, '.gitignore'), 'private.env\n');
  writeFileSync(join(repo, 'order.txt'), 'before\n');
  git(repo, 'add', '.');
  git(repo, 'commit', '-m', 'Start');
  git(repo, 'switch', '-c', 'feat/orders');
  git(base, 'init', '--bare', origin);
  git(repo, 'remote', 'add', 'origin', origin);
  git(repo, 'push', 'origin', 'HEAD:' + parent);

  const setup = (...args: string[]) => ego(repo, 'setup', '--host', 'claude', '--available', 'claude',
    '--home', base, '--out', join(base, 'models.toml'), ...args);
  const open = () => {
    expect(ego(repo, 'lane', 'open', lane, '--worktree', checkout)).toContain('Opened managed Tier 4 lane');
    writeFileSync(join(checkout, 'order.txt'), 'after\n');
    git(checkout, 'commit', '-am', 'Change order');
  };
  const close = (landed: string) => ego(repo, 'lane', 'close', lane, '--landed', landed);
  const branchExists = () => execute(repo, ['git', 'show-ref', '--verify', '--quiet', laneRef]).exitCode === 0;
  return { base, repo, checkout, origin, setup, open, close, branchExists };
}

test('cleanup requires repo opt-in and live publication, and removes only the local lane', () => {
  const f = fixture('normal');
  f.open();
  const start = git(f.repo, 'rev-parse', 'HEAD');
  git(f.repo, 'push', 'origin', laneRef + ':' + laneRef);
  git(f.repo, 'merge', '--no-ff', lane, '-m', 'Land lane');
  const landed = git(f.repo, 'rev-parse', 'HEAD');
  expect(f.close(landed)).toContain('auto-clean is off');
  f.setup('--lane-auto-clean', 'on', '--dry-run');
  expect(existsSync(join(f.base, 'models.toml'))).toBe(false);
  expect(f.close(landed)).toContain('auto-clean is off');
  f.setup('--lane-auto-clean', 'on');
  f.setup();
  expect(git(f.checkout, 'config', '--local', '--get', preference)).toBe('true');

  git(f.repo, 'update-ref', 'refs/remotes/origin/feat/orders', landed);
  expect(f.close(landed)).toContain('cannot confirm');
  expect(existsSync(f.checkout)).toBe(true);
  expect(f.branchExists()).toBe(true);

  git(f.repo, 'commit', '--allow-empty', '-m', 'Advance parent');
  git(f.repo, 'push', 'origin', 'HEAD:' + parent);
  const pretend = execute(f.repo, [process.execPath, cli, 'lane', 'close', lane, '--landed', landed, '--dry-run']);
  expect(pretend.exitCode).toBe(2);
  expect(existsSync(f.checkout)).toBe(true);
  expect(f.close(landed)).toContain('Removed the local Tier 4 worktree and branch');
  expect(existsSync(f.checkout)).toBe(false);
  expect(f.branchExists()).toBe(false);
  expect(git(f.repo, 'rev-parse', 'refs/heads/develop')).toBe(start);
  expect(git(f.origin, 'show-ref', '--verify', laneRef)).toContain(laneRef);
  expect(f.close(landed)).toContain('no managed Tier 4 lane');

  f.setup('--lane-auto-clean', 'off');
  expect(git(f.repo, 'config', '--local', '--get', preference)).toBe('false');
}, 20_000);

test('cleanup verifies exact squash incorporation and preserves locally valuable worktree data', () => {
  const f = fixture('squash');
  f.setup('--lane-auto-clean', 'on');
  f.open();
  git(f.repo, 'commit', '--allow-empty', '-m', 'Unrelated commit');
  const unrelated = git(f.repo, 'rev-parse', 'HEAD');
  git(f.repo, 'push', 'origin', 'HEAD:' + parent);
  expect(f.close(unrelated)).toContain('does not prove incorporation');

  git(f.repo, 'merge', '--squash', lane);
  git(f.repo, 'commit', '-m', 'Squash lane');
  const landed = git(f.repo, 'rev-parse', 'HEAD');
  git(f.repo, 'push', 'origin', 'HEAD:' + parent);
  git(f.repo, 'worktree', 'lock', f.checkout);
  expect(f.close(landed)).toContain('is locked');
  git(f.repo, 'worktree', 'unlock', f.checkout);
  for (const file of ['scratch.txt', 'private.env']) {
    const path = join(f.checkout, file);
    writeFileSync(path, 'local-only\n');
    expect(f.close(landed)).toContain('worktree has local files');
    expect(existsSync(path)).toBe(true);
    rmSync(path);
  }
  git(f.checkout, 'update-index', '--assume-unchanged', '--', 'order.txt');
  expect(f.close(landed)).toContain('unsupported index state');
  git(f.checkout, 'update-index', '--no-assume-unchanged', '--', 'order.txt');

  expect(f.close(landed)).toContain('Removed the local Tier 4 worktree and branch');
  expect(f.branchExists()).toBe(false);
  expect(existsSync(f.checkout)).toBe(false);
}, 20_000);

test('cleanup keeps unmanaged branches and can resume after a branch deletion failure', () => {
  const f = fixture('retry');
  f.setup('--lane-auto-clean', 'on');
  git(f.repo, 'branch', 'ordinary');
  const base = git(f.repo, 'rev-parse', 'HEAD');
  expect(ego(f.repo, 'lane', 'close', 'ordinary', '--landed', base)).toContain('no managed Tier 4 lane');
  expect(git(f.repo, 'rev-parse', 'ordinary')).toBe(base);
  f.open();
  git(f.repo, 'merge', '--ff-only', lane);
  const landed = git(f.repo, 'rev-parse', 'HEAD');
  git(f.repo, 'push', 'origin', 'HEAD:' + parent);

  const branchLock = join(f.repo, '.git', ...laneRef.split('/')) + '.lock';
  mkdirSync(dirname(branchLock), { recursive: true });
  writeFileSync(branchLock, '');
  try {
    expect(f.close(landed)).toContain('local branch retained');
    expect(f.branchExists()).toBe(true);
    expect(existsSync(f.checkout)).toBe(false);
  } finally {
    rmSync(branchLock);
  }
  expect(f.close(landed)).toContain('Removed the local Tier 4 worktree and branch');
  expect(f.branchExists()).toBe(false);
}, 20_000);

test('a replacement branch at the same tip survives an interrupted close', () => {
  const f = fixture('recreated-branch');
  f.setup('--lane-auto-clean', 'on');
  f.open();
  git(f.repo, 'merge', '--ff-only', lane);
  const landed = git(f.repo, 'rev-parse', 'HEAD');
  git(f.repo, 'push', 'origin', 'HEAD:' + parent);

  const lock = join(f.repo, '.git', ...laneRef.split('/')) + '.lock';
  writeFileSync(lock, '');
  try {
    expect(f.close(landed)).toContain('local branch retained');
  } finally {
    rmSync(lock);
  }
  git(f.repo, 'branch', '-c', lane, 'lane-backup');
  git(f.repo, 'branch', '-D', lane);
  git(f.repo, 'branch', '-m', 'lane-backup', lane);
  expect(f.close(landed)).toContain('branch identity');
  expect(f.branchExists()).toBe(true);
  expect(existsSync(f.checkout)).toBe(false);
}, 20_000);

test('an interrupted lane open resumes using its Git creation lock', () => {
  const f = fixture('resume-open');
  f.open();
  const records = join(f.repo, '.git', 'egoless-chamber', 'lanes');
  const path = join(records, readdirSync(records).find(name => name.endsWith('.json'))!);
  const record = JSON.parse(readFileSync(path, 'utf8'));
  const marker = join(record.gitDir, 'egoless-chamber-lane');
  git(f.repo, 'worktree', 'lock', '--reason', 'egoless-chamber-lane ' + record.id, f.checkout);
  rmSync(marker);
  delete record.gitDir;
  writeFileSync(path, JSON.stringify(record));

  expect(ego(f.repo, 'lane', 'open', lane, '--worktree', f.checkout)).toContain('Opened managed Tier 4 lane');
  expect(readFileSync(marker, 'utf8')).toBe(record.id);
  expect(git(f.repo, 'worktree', 'list', '--porcelain')).not.toContain('locked egoless-chamber-lane');
  expect(readFileSync(join(f.checkout, 'order.txt'), 'utf8')).toContain('after');
}, 20_000);

test('cleanup uses the push URL and rejects a checkout recreated at the recorded path', () => {
  const f = fixture('identity');
  const pushOrigin = join(f.base, 'push destination.git');
  git(f.repo, 'init', '--bare', pushOrigin);
  git(f.repo, 'remote', 'set-url', '--push', 'origin', pushOrigin);
  f.setup('--lane-auto-clean', 'on');
  f.open();
  git(f.repo, 'merge', '--ff-only', lane);
  const landed = git(f.repo, 'rev-parse', 'HEAD');
  git(f.repo, 'push', f.origin, 'HEAD:' + parent);
  expect(f.close(landed)).toContain('cannot confirm');

  git(f.repo, 'push', 'origin', 'HEAD:' + parent);
  git(f.repo, 'worktree', 'remove', f.checkout);
  git(f.repo, 'worktree', 'add', f.checkout, lane);
  expect(f.close(landed)).toContain('moved, changed, or is locked');
  expect(existsSync(f.checkout)).toBe(true);
  expect(f.branchExists()).toBe(true);
}, 20_000);
