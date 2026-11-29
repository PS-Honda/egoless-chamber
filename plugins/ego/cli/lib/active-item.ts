import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { egoHome } from './persona';

export function worktreeRoot(cwd: string): string | undefined {
  const git = spawnSync('git', ['-C', cwd, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' });
  if (git.status !== 0) return undefined;
  return realpathSync(git.stdout.replace(process.platform === 'win32' ? /\r?\n$/ : /\n$/, ''));
}

export function worktreeGitDir(cwd: string): string | undefined {
  const git = spawnSync('git', ['-C', cwd, 'rev-parse', '--is-inside-work-tree', '--absolute-git-dir'], { encoding: 'utf8' });
  if (git.status !== 0) return undefined;
  // The first line is a boolean. The directory can contain newlines on POSIX.
  const inside = /^true\r?\n/.exec(git.stdout);
  if (!inside) return undefined;
  return realpathSync(git.stdout.slice(inside[0].length).replace(process.platform === 'win32' ? /\r?\n$/ : /\n$/, ''));
}

function bindingPath(gitDir: string): string {
  const home = resolve(egoHome());
  const key = createHash('sha256').update(process.platform === 'win32' ? home.toLowerCase() : home).digest('hex');
  // Git removes the binding with the worktree metadata, even when a new worktree reuses the path.
  return join(gitDir, 'egoless-chamber', 'active-items', key + '.json');
}

export function setActiveItem(gitDir: string, itemDir: string): void {
  const path = bindingPath(gitDir);
  const temporary = path + '.' + randomUUID() + '.tmp';
  mkdirSync(dirname(path), { recursive: true });
  try {
    writeFileSync(temporary, JSON.stringify({ itemDir: realpathSync(itemDir) }) + '\n', { flag: 'wx', mode: 0o600 });
    renameSync(temporary, path);
  } finally {
    rmSync(temporary, { force: true });
  }
}

export function clearActiveItem(gitDir: string): void {
  rmSync(bindingPath(gitDir), { force: true });
}

export function activeReport(cwd: string): string | undefined {
  const gitDir = worktreeGitDir(cwd);
  if (!gitDir) return undefined;
  let text: string;
  try {
    text = readFileSync(bindingPath(gitDir), 'utf8');
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') return undefined;
    throw error;
  }
  const binding: unknown = JSON.parse(text);
  if (!binding || typeof binding !== 'object' || !('itemDir' in binding) ||
      typeof binding.itemDir !== 'string' || !isAbsolute(binding.itemDir)) {
    throw new Error('Invalid active item binding. Run ego item activate to replace it or ego item deactivate to clear it.');
  }
  return join(binding.itemDir, 'REPORT.md');
}
