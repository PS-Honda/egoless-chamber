import { spawnSync } from 'node:child_process';
import { appendFileSync, lstatSync, mkdirSync, readFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { defaultWorkspaceRoot } from './persona';

const workspaceKey = 'ego.workspace';
const storageKey = 'ego.ledgerStorage';
const ledgerDir = '.ego-ledger';
const excludeRule = `/${ledgerDir}/`;

export function safeName(value: string): string {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(value) || value === '.' || value === '..') {
    throw new Error(`Invalid name: ${value}`);
  }
  return value;
}

function git(cwd: string, ...args: string[]) {
  return spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8' });
}

function gitCommonDir(cwd: string): string | undefined {
  const common = git(cwd, 'rev-parse', '--path-format=absolute', '--git-common-dir');
  if (common.status === 0) return common.stdout.replace(/\r?\n$/, '');
}

function localSetting(commonDir: string, key: string): string | undefined {
  const selection = git(commonDir, 'config', '--local', '--null', '--get', key);
  if (selection.status === 0) return selection.stdout.replace(/\0$/, '');
  if (selection.status !== 1) throw new Error(`Could not read ${key} from the Git repository.`);
}

function ledgerStorage(commonDir: string): 'external' | 'local' {
  const setting = localSetting(commonDir, storageKey) ?? 'external';
  if (setting !== 'external' && setting !== 'local') throw new Error('Invalid ledger storage. Choose external or local.');
  return setting;
}

function primaryWorktree(cwd: string): { path: string; bare: boolean } {
  // Git lists the primary checkout first, even when called from a linked worktree.
  const worktrees = git(cwd, 'worktree', 'list', '--porcelain', '-z');
  const [firstField, ...fields] = worktrees.stdout?.split('\0\0', 1)[0].split('\0') ?? [];
  if (worktrees.status !== 0 || !firstField?.startsWith('worktree ')) {
    throw new Error('Could not resolve the primary Git checkout. Use --repo to select a ledger explicitly.');
  }
  return { path: firstField.slice('worktree '.length), bare: fields.includes('bare') };
}

function verifiedLocalLedger(cwd: string, commonDir: string, enable = false): { name: string; path: string } {
  const primary = primaryWorktree(cwd);
  if (primary.bare || !isAbsolute(primary.path)) throw new Error('Local ledger storage requires a primary Git checkout.');
  const path = join(primary.path, ledgerDir);
  const entry = lstatSync(path, { throwIfNoEntry: false });
  if (entry && !entry.isDirectory()) throw new Error(`${path} must be a real directory.`);

  const tracked = git(primary.path, 'ls-files', '--cached', '-z', '--', ledgerDir);
  if (tracked.status !== 0 || tracked.stdout) throw new Error(`Cannot use local ledger storage while ${ledgerDir} is tracked or its index cannot be checked.`);

  const exclude = join(commonDir, 'info', 'exclude');
  let text = '';
  try {
    text = readFileSync(exclude, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  if (!text.split(/\r?\n/).includes(excludeRule)) {
    if (!enable) throw new Error('The local ledger exclude rule is missing. Run ego workspace storage local.');
    const newline = text.includes('\r\n') ? '\r\n' : '\n';
    mkdirSync(dirname(exclude), { recursive: true });
    appendFileSync(exclude, `${text && !text.endsWith('\n') ? newline : ''}${excludeRule}${newline}`);
  }

  if (git(primary.path, 'check-ignore', '-q', '--', `${ledgerDir}/`).status !== 0) {
    throw new Error(`Git does not ignore ${ledgerDir}/ in the primary checkout. Check its ignore rules before using local storage.`);
  }
  return { name: safeName(basename(primary.path)), path };
}

export function resolveWorkspace({ repo, root, cwd = process.cwd(), home }: {
  repo?: string;
  root?: string;
  cwd?: string;
  home?: string;
} = {}): { name: string; path: string } {
  const commonDir = repo === undefined ? gitCommonDir(cwd) : undefined;
  const selection = commonDir ? localSetting(commonDir, workspaceKey) : undefined;
  if (commonDir && root === undefined && ledgerStorage(commonDir) === 'local') {
    if (selection !== undefined) throw new Error('A named workspace needs external storage. Run ego workspace clear or select external storage.');
    return verifiedLocalLedger(cwd, commonDir);
  }
  const name = safeName(repo ?? selection ?? basename(commonDir ? primaryWorktree(cwd).path : resolve(cwd)));
  return { name, path: join(root ?? defaultWorkspaceRoot(home), name) };
}

export function selectWorkspace(cwd: string, repo?: string): void {
  const inside = git(cwd, 'rev-parse', '--is-inside-work-tree');
  if (inside.status !== 0 || inside.stdout.trim() !== 'true') {
    throw new Error('Run this command from a Git worktree, or use --repo on individual ledger commands.');
  }
  const commonDir = gitCommonDir(cwd);
  if (repo !== undefined && commonDir && ledgerStorage(commonDir) === 'local') {
    throw new Error('Named workspaces use external storage. Run ego workspace storage external first.');
  }
  const result = repo === undefined
    ? git(cwd, 'config', '--local', '--unset-all', workspaceKey)
    : git(cwd, 'config', '--local', '--replace-all', workspaceKey, safeName(repo));
  if (result.status !== 0 && !(repo === undefined && result.status === 5)) {
    throw new Error(`Could not update ${workspaceKey} in the Git repository.`);
  }
}

export function selectLedgerStorage(cwd: string, storage: string): void {
  if (storage !== 'external' && storage !== 'local') throw new Error('Choose external or local ledger storage.');
  const inside = git(cwd, 'rev-parse', '--is-inside-work-tree');
  const commonDir = inside.status === 0 && inside.stdout.trim() === 'true' ? gitCommonDir(cwd) : undefined;
  if (!commonDir) throw new Error('Run this command from a Git worktree to select ledger storage.');
  if (storage === 'local') {
    if (localSetting(commonDir, workspaceKey) !== undefined) {
      throw new Error('This repo uses a named workspace. Run ego workspace clear before selecting local storage.');
    }
    verifiedLocalLedger(cwd, commonDir, true);
  }
  if (git(cwd, 'config', '--local', '--replace-all', storageKey, storage).status !== 0) {
    throw new Error(`Could not update ${storageKey} in the Git repository.`);
  }
}
