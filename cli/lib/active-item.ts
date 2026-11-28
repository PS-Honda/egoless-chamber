import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';
import { egoHome } from './persona';

export function worktreeRoot(cwd: string): string | undefined {
  const git = spawnSync('git', ['-C', cwd, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' });
  return git.status === 0 && git.stdout.trim() ? realpathSync(git.stdout.trim()) : undefined;
}

function bindingPath(worktree: string): string {
  const key = createHash('sha256').update(process.platform === 'win32' ? worktree.toLowerCase() : worktree).digest('hex');
  return join(egoHome(), 'active-items', key + '.json');
}

export function setActiveItem(worktree: string, itemDir: string): void {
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

export function clearActiveItem(worktree: string): void {
  rmSync(bindingPath(worktree), { force: true });
}

export function activeReport(cwd: string): string | undefined {
  const worktree = worktreeRoot(cwd);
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
