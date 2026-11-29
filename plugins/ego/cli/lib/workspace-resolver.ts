import { spawnSync } from 'node:child_process';
import { basename, join, resolve } from 'node:path';
import { defaultWorkspaceRoot } from './persona';

const workspaceKey = 'ego.workspace';

export function safeName(value: string): string {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(value) || value === '.' || value === '..') {
    throw new Error(`Invalid name: ${value}`);
  }
  return value;
}

function git(cwd: string, ...args: string[]) {
  return spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8' });
}

function repoWorkspace(cwd: string): string {
  const common = git(cwd, 'rev-parse', '--path-format=absolute', '--git-common-dir');
  if (common.status !== 0) return basename(resolve(cwd));

  const commonDir = common.stdout.replace(/\r?\n$/, '');
  const selection = git(commonDir, 'config', '--local', '--null', '--get', workspaceKey);
  if (selection.status === 0) return selection.stdout.replace(/\0$/, '');
  if (selection.status !== 1) throw new Error(`Could not read ${workspaceKey} from the Git repository.`);

  // Git lists the primary checkout first, even when called from a linked worktree.
  const worktrees = git(cwd, 'worktree', 'list', '--porcelain', '-z');
  const firstField = worktrees.stdout?.split('\0', 1)[0];
  if (worktrees.status !== 0 || !firstField?.startsWith('worktree ')) {
    throw new Error('Could not resolve the primary Git checkout. Use --repo to select a ledger explicitly.');
  }
  return basename(firstField.slice('worktree '.length));
}

export function resolveWorkspace({ repo, root, cwd = process.cwd(), home }: {
  repo?: string;
  root?: string;
  cwd?: string;
  home?: string;
} = {}): { name: string; path: string } {
  const name = safeName(repo ?? repoWorkspace(cwd));
  return { name, path: join(root ?? defaultWorkspaceRoot(home), name) };
}

export function selectWorkspace(cwd: string, repo?: string): void {
  const inside = git(cwd, 'rev-parse', '--is-inside-work-tree');
  if (inside.status !== 0 || inside.stdout.trim() !== 'true') {
    throw new Error('Run this command from a Git worktree, or use --repo on individual ledger commands.');
  }
  const result = repo === undefined
    ? git(cwd, 'config', '--local', '--unset-all', workspaceKey)
    : git(cwd, 'config', '--local', '--replace-all', workspaceKey, safeName(repo));
  if (result.status !== 0 && !(repo === undefined && result.status === 5)) {
    throw new Error(`Could not update ${workspaceKey} in the Git repository.`);
  }
}
