import { spawnSync } from 'node:child_process';
import { lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { defaultWorkspaceRoot } from './persona';

const workspaceKey = 'ego.workspace';
const storageKey = 'ego.ledgerStorage';
const ledgerDir = '.ego-ledger';
const sharedItemFiles = ['SPEC.md', 'TASKS.md', 'QA.md', 'BIZ.md', 'DDD.md', 'REPORT.md'];
const sharedRootFiles = ['.gitignore', 'STATUS.md', 'SUMMARY.md'];
const ledgerIgnore = [
  '# Share only the ledger Markdown used for handoff.',
  '/*',
  ...sharedRootFiles.map(file => `!/${file}`),
  '!/items/',
  '/items/*',
  '!/items/*/',
  '/items/*/*',
  ...sharedItemFiles.map(file => `!/items/*/${file}`),
  '/items/*/*/',
  '',
].join('\n');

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

function ledgerStorage(commonDir: string): 'external' | 'repo' {
  const setting = localSetting(commonDir, storageKey) ?? 'external';
  if (setting !== 'external' && setting !== 'repo') throw new Error('Invalid ledger storage. Choose external or repo.');
  return setting;
}

function primaryWorktree(cwd: string): string {
  // Git lists the primary checkout first, even when called from a linked worktree.
  const worktrees = git(cwd, 'worktree', 'list', '--porcelain', '-z');
  const firstField = worktrees.stdout?.split('\0', 1)[0];
  if (worktrees.status !== 0 || !firstField?.startsWith('worktree ')) {
    throw new Error('Could not resolve the primary Git checkout. Use --repo to select a ledger explicitly.');
  }
  return firstField.slice('worktree '.length);
}

function isSharedLedgerPath(path: string): boolean {
  const [, folder, item, file, extra] = path.split('/');
  return item === undefined ? sharedRootFiles.includes(folder)
    : folder === 'items' && extra === undefined && sharedItemFiles.includes(file);
}

function repoLedger(cwd: string, initialize = false): string {
  const top = git(cwd, 'rev-parse', '--show-toplevel');
  if (top.status !== 0) throw new Error('Repo ledger storage requires a Git worktree.');
  const checkout = top.stdout.replace(/\r?\n$/, '');
  const path = join(checkout, ledgerDir);
  const entry = lstatSync(path, { throwIfNoEntry: false });
  if (entry && !entry.isDirectory()) throw new Error(`${path} must be a real directory.`);
  if (!entry && !initialize) return path;

  const ignorePath = join(path, '.gitignore');
  if (!entry) {
    mkdirSync(path, { recursive: true });
    try {
      writeFileSync(ignorePath, ledgerIgnore, { flag: 'wx' });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
  }
  if (!lstatSync(ignorePath, { throwIfNoEntry: false })?.isFile() ||
    readFileSync(ignorePath, 'utf8').replace(/\r\n/g, '\n') !== ledgerIgnore) {
    throw new Error(`${ledgerDir}/.gitignore must contain the EGO ledger rules. Existing files have been left in place.`);
  }

  const itemsPath = join(path, 'items');
  const items = lstatSync(itemsPath, { throwIfNoEntry: false });
  if (items) {
    if (!items.isDirectory()) throw new Error(`${itemsPath} must be a real directory.`);
    const itemDirs = readdirSync(itemsPath, { withFileTypes: true }).filter(entry => entry.isDirectory());
    const ignoreDirectories = [itemsPath, ...itemDirs.map(item => join(itemsPath, item.name))];
    if (ignoreDirectories.some(dir => lstatSync(join(dir, '.gitignore'), { throwIfNoEntry: false }))) {
      throw new Error(`Keep Git ignore rules in ${ledgerDir}/.gitignore. Nested rules could expose private files.`);
    }
  }

  const shareable = git(checkout, 'check-ignore', '--no-index', '-q', '--', `${ledgerDir}/STATUS.md`);
  if (shareable.status !== 1) throw new Error(`Git must allow ${ledgerDir}/STATUS.md. Check the repository's exclude and ignore rules.`);

  const visible = git(checkout, 'ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', ledgerDir);
  if (visible.status !== 0) throw new Error(`Could not verify the Git contents of ${ledgerDir}/.`);
  if (visible.stdout.split('\0').filter(Boolean).some(path => !isSharedLedgerPath(path))) {
    throw new Error(`${ledgerDir}/ has private files tracked or visible to Git. Keep only the shared Markdown and its .gitignore in Git.`);
  }
  return path;
}

export function resolveWorkspace({ repo, root, cwd = process.cwd(), home, initialize }: {
  repo?: string;
  root?: string;
  cwd?: string;
  home?: string;
  initialize?: boolean;
} = {}): { name: string; path: string } {
  const commonDir = repo === undefined ? gitCommonDir(cwd) : undefined;
  const selection = commonDir ? localSetting(commonDir, workspaceKey) : undefined;
  if (commonDir && root === undefined && ledgerStorage(commonDir) === 'repo') {
    if (selection !== undefined) throw new Error('A named workspace needs external storage. Run ego workspace clear or select external storage.');
    return { name: safeName(basename(primaryWorktree(cwd))), path: repoLedger(cwd, initialize) };
  }
  const name = safeName(repo ?? selection ?? basename(commonDir ? primaryWorktree(cwd) : resolve(cwd)));
  return { name, path: join(root ?? defaultWorkspaceRoot(home), name) };
}

export function selectWorkspace(cwd: string, repo?: string): void {
  const inside = git(cwd, 'rev-parse', '--is-inside-work-tree');
  if (inside.status !== 0 || inside.stdout.trim() !== 'true') {
    throw new Error('Run this command from a Git worktree, or use --repo on individual ledger commands.');
  }
  const commonDir = gitCommonDir(cwd);
  if (repo !== undefined && commonDir && ledgerStorage(commonDir) === 'repo') {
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
  if (storage !== 'external' && storage !== 'repo') throw new Error('Choose external or repo ledger storage.');
  const inside = git(cwd, 'rev-parse', '--is-inside-work-tree');
  const commonDir = inside.status === 0 && inside.stdout.trim() === 'true' ? gitCommonDir(cwd) : undefined;
  if (!commonDir) throw new Error('Run this command from a Git worktree to select ledger storage.');
  if (storage === 'repo') {
    if (localSetting(commonDir, workspaceKey) !== undefined) {
      throw new Error('This repo uses a named workspace. Run ego workspace clear before selecting repo storage.');
    }
    repoLedger(cwd, true);
  }
  if (git(cwd, 'config', '--local', '--replace-all', storageKey, storage).status !== 0) {
    throw new Error(`Could not update ${storageKey} in the Git repository.`);
  }
}
