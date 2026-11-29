import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { egoHome } from './persona';

type Worktree = { root: string; gitDir: string };

export function worktreeContext(cwd: string): Worktree | undefined {
  const git = spawnSync('git', ['-C', cwd, 'rev-parse', '--show-toplevel', '--absolute-git-dir'], { encoding: 'utf8' });
  if (git.status !== 0) return undefined;
  const [root, gitDir] = git.stdout.split(/\r?\n/);
  return root && gitDir ? { root: realpathSync(root), gitDir: realpathSync(gitDir) } : undefined;
}

function bindingPath(worktree: Worktree): string {
  const home = resolve(egoHome());
  const key = createHash('sha256').update(process.platform === 'win32' ? home.toLowerCase() : home).digest('hex');
  // Git removes the binding with the worktree metadata, even when a new worktree reuses the path.
  return join(worktree.gitDir, 'egoless-chamber', 'active-items', key + '.json');
}

export function setActiveItem(worktree: Worktree, itemDir: string): void {
  const path = bindingPath(worktree);
  const temporary = path + '.' + randomUUID() + '.tmp';
  mkdirSync(dirname(path), { recursive: true });
  try {
    writeFileSync(temporary, JSON.stringify({ itemDir: realpathSync(itemDir) }) + '\n', { flag: 'wx', mode: 0o600 });
    renameSync(temporary, path);
  } finally {
    rmSync(temporary, { force: true });
  }
}

export function clearActiveItem(worktree: Worktree): void {
  rmSync(bindingPath(worktree), { force: true });
}

export function activeReport(cwd: string): string | undefined {
  const worktree = worktreeContext(cwd);
  if (!worktree) return undefined;
  let text: string;
  try {
    text = readFileSync(bindingPath(worktree), 'utf8');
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
