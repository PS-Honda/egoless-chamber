import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { closeSync, lstatSync, mkdirSync, openSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { containsLinks } from '../../hooks/core/ward';

const setting = 'egoless-chamber.laneAutoClean';
const marker = 'egoless-chamber-lane';
const oid = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;

type Approved = { tip: string; landed: string };
type Lane = {
  id: string;
  ref: string;
  parent: string;
  start: string;
  path: string;
  gitDir?: string;
  approved?: Approved;
};

function git(cwd: string, ...args: string[]) {
  const env: NodeJS.ProcessEnv = { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1' };
  for (const name of ['GIT_DIR', 'GIT_COMMON_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY',
    'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_NAMESPACE', 'GIT_GRAFT_FILE', 'GIT_CONFIG', 'GIT_CONFIG_PARAMETERS',
    'GIT_CONFIG_COUNT']) delete env[name];
  return spawnSync('git', ['--no-replace-objects', '-C', cwd, ...args], { env, encoding: 'utf8', timeout: 60000 });
}

function line(cwd: string, ...args: string[]): string | undefined {
  const result = git(cwd, ...args);
  return result.status === 0 ? result.stdout.replace(process.platform === 'win32' ? /\r?\n$/ : /\n$/, '') : undefined;
}

export function inLaneRepository(cwd: string): boolean {
  return line(cwd, 'rev-parse', '--is-inside-work-tree') === 'true';
}

export function laneAutoCleanMode(value: string): boolean {
  if (value === 'on') return true;
  if (value === 'off') return false;
  throw new Error('--lane-auto-clean must be on or off.');
}

export function setLaneAutoClean(cwd: string, enabled: boolean): void {
  if (!inLaneRepository(cwd) || git(cwd, 'config', '--local', '--replace-all', setting, String(enabled)).status !== 0) {
    throw new Error('Set lane auto-clean from inside the product Git checkout.');
  }
}

function gitPath(cwd: string, path: '--git-common-dir' | '--absolute-git-dir'): string | undefined {
  const value = line(cwd, 'rev-parse', '--path-format=absolute', path);
  return value && isAbsolute(value) ? realpathSync(value) : undefined;
}

function laneRecord(cwd: string, branch: string) {
  const ref = 'refs/heads/' + branch;
  if (branch.startsWith('-') || git(cwd, 'check-ref-format', ref).status !== 0) throw new Error('Invalid lane branch.');
  const common = gitPath(cwd, '--git-common-dir');
  const parent = line(cwd, 'symbolic-ref', '--quiet', 'HEAD');
  if (!common || !parent?.startsWith('refs/heads/')) throw new Error('Run from the checkout of the parent branch.');
  if (ref === parent) throw new Error('The lane must be a separate branch.');
  const key = createHash('sha256').update(ref).digest('hex');
  return { ref, parent, common, file: join(common, 'egoless-chamber', 'lanes', key + '.json') };
}

function missing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException | null)?.code === 'ENOENT';
}

function present(path: string): boolean {
  try {
    lstatSync(path);
    return true;
  } catch (error) {
    if (missing(error)) return false;
    throw error;
  }
}

function withLaneLock(file: string, action: () => string): string {
  mkdirSync(dirname(file), { recursive: true });
  const path = file + '.lock';
  let lock: number;
  try {
    lock = openSync(path, 'wx', 0o600);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') return 'Skipped: another lane operation holds the lock.';
    throw error;
  }
  try {
    writeFileSync(lock, String(process.pid) + '\n');
    return action();
  } finally {
    closeSync(lock);
    rmSync(path);
  }
}

function save(file: string, lane: Lane): void {
  const temp = file + '.' + randomUUID() + '.tmp';
  try {
    writeFileSync(temp, JSON.stringify(lane) + '\n', { flag: 'wx', mode: 0o600 });
    renameSync(temp, file);
  } finally {
    rmSync(temp, { force: true });
  }
}

export function openLane(cwd: string, branch: string, worktree: string): string {
  const record = laneRecord(cwd, branch);
  return withLaneLock(record.file, () => {
    const path = resolve(cwd, worktree);
    if (line(cwd, 'check-ref-format', '--branch', branch) !== branch) throw new Error('Invalid lane branch.');
    let lane: Lane;
    if (present(record.file)) {
      lane = JSON.parse(readFileSync(record.file, 'utf8')) as Lane;
      const requestedPath = lane.gitDir && present(path) ? realpathSync(path) : path;
      if (lane.ref !== record.ref || lane.parent !== record.parent || lane.path !== requestedPath) {
        throw new Error('A different managed lane record already exists for this branch.');
      }
    } else {
      const start = line(cwd, 'rev-parse', '--verify', 'HEAD^{commit}');
      if (!start || !oid.test(start)) throw new Error('The parent branch has no commit.');
      if (present(path) || line(cwd, 'rev-parse', '--verify', record.ref) || line(cwd, 'symbolic-ref', '--quiet', record.ref)) {
        throw new Error('Use a new local branch and a new worktree path for the managed lane.');
      }
      lane = { id: randomUUID(), ref: record.ref, parent: record.parent, start, path };
      save(record.file, lane);
    }

    if (!ownsBranch(cwd, lane)) {
      if (lane.gitDir || line(cwd, 'symbolic-ref', '--quiet', lane.ref)
          || git(cwd, 'update-ref', '--no-deref', '--create-reflog', '-m', marker + ' ' + lane.id,
            lane.ref, lane.start, '0'.repeat(lane.start.length)).status !== 0) {
        throw new Error('Git could not verify or create the lane branch; the record was retained.');
      }
    }
    const existing = present(path);
    if (lane.gitDir && !existing) throw new Error('The managed worktree is missing; the record was retained.');
    const lockReason = marker + ' ' + lane.id;
    if (!existing && git(cwd, 'worktree', 'add', '--lock', '--reason', lockReason, '--', path, branch).status !== 0) {
      throw new Error('Git could not create the worktree; the new branch and pending record were retained.');
    }
    try {
      const gitDir = gitPath(path, '--absolute-git-dir');
      if (!gitDir || gitPath(path, '--git-common-dir') !== record.common
          || line(path, 'symbolic-ref', '--quiet', 'HEAD') !== record.ref || (lane.gitDir && lane.gitDir !== gitDir)) {
        throw new Error('Lane identity mismatch.');
      }
      const checkout = worktrees(cwd, lane.ref);
      const hasCreationLock = checkout.length === 1 && checkout[0].includes('locked ' + lockReason);
      if (!lane.gitDir && !hasCreationLock) throw new Error('Lane creation lock mismatch.');
      const markerPath = join(gitDir, marker);
      if (hasCreationLock && !present(markerPath)) writeFileSync(markerPath, lane.id, { flag: 'wx', mode: 0o600 });
      if (readFileSync(markerPath, 'utf8') !== lane.id) throw new Error('Lane worktree marker mismatch.');
      const canonicalPath = realpathSync(path);
      save(record.file, { ...lane, path: canonicalPath, gitDir });
      if (hasCreationLock && git(cwd, 'worktree', 'unlock', '--', canonicalPath).status !== 0) throw new Error('Could not release creation lock.');
      return 'Opened managed Tier 4 lane ' + branch + ' at ' + canonicalPath;
    } catch {
      throw new Error('Could not record lane ownership; the worktree and branch were retained for inspection.');
    }
  });
}

function worktrees(cwd: string, ref: string) {
  const result = git(cwd, 'worktree', 'list', '--porcelain', '-z');
  if (result.status !== 0) throw new Error('Cannot verify the Git worktree inventory.');
  return result.stdout.split('\0\0').map(record => record.split('\0')).filter(fields => fields.includes('branch ' + ref));
}

function ancestor(cwd: string, before: string, after: string): boolean {
  return git(cwd, 'merge-base', '--is-ancestor', before, after).status === 0;
}

function incorporatesLane(cwd: string, start: string, tip: string, landed: string): boolean {
  if (!ancestor(cwd, start, tip)) return false;
  if (ancestor(cwd, tip, landed)) return true;

  const parents = line(cwd, 'rev-list', '--parents', '-1', landed)?.split(' ');
  if (parents?.length !== 2 || !ancestor(cwd, start, parents[1])) return false;
  const parent = parents[1];
  const expectedTree = line(cwd, 'merge-tree', '--write-tree', parent, tip);
  return !!expectedTree && oid.test(expectedTree)
    && expectedTree !== line(cwd, 'rev-parse', parent + '^{tree}')
    && expectedTree === line(cwd, 'rev-parse', landed + '^{tree}');
}

function published(cwd: string, parent: string, landed: string): boolean {
  const destinations = line(cwd, 'remote', 'get-url', '--push', '--all', 'origin')?.split(/\r?\n/);
  if (destinations?.length !== 1 || !destinations[0]) return false;
  // Reject ambiguous URLs that ls-remote would interpret as a remote name or rewrite again.
  if (line(cwd, 'ls-remote', '--get-url', '--', destinations[0]) !== destinations[0]) return false;
  const remote = line(cwd, 'ls-remote', '--exit-code', '--refs', '--', destinations[0], parent)?.split('\t');
  return remote?.length === 2 && remote[1] === parent && oid.test(remote[0]) && ancestor(cwd, landed, remote[0]);
}

function stillManaged(lane: Lane, common: string, fields: string[]): boolean {
  const path = fields.find(field => field.startsWith('worktree '))?.slice('worktree '.length);
  if (!path || !lane.gitDir || fields.some(field => /^(locked|prunable)( |$)/.test(field))) return false;
  try {
    return realpathSync(path) === lane.path && gitPath(path, '--absolute-git-dir') === lane.gitDir
      && gitPath(path, '--git-common-dir') === common && readFileSync(join(lane.gitDir, marker), 'utf8') === lane.id;
  } catch (error) {
    if (missing(error)) return false;
    throw error;
  }
}

function cleanWorktree(path: string): boolean {
  const status = line(path, '-c', 'core.fsmonitor=false', '-c', 'core.untrackedCache=false',
    'status', '--porcelain=v1', '--untracked-files=all', '--ignored=matching', '--ignore-submodules=none');
  if (status !== '' || containsLinks(path)) return false;
  const index = line(path, 'ls-files', '-v', '--stage', '-z');
  return index !== undefined && index.split('\0').every(entry => entry === '' || /^H (?:100644|100755) /.test(entry));
}

function ownsBranch(cwd: string, lane: Lane): boolean {
  const entries = line(cwd, 'reflog', 'show', '--format=%gs', lane.ref)?.split(/\r?\n/) ?? [];
  const created = entries.indexOf(marker + ' ' + lane.id);
  return created >= 0 && !entries.slice(0, created).some(entry => /^Branch: (copied|renamed) /i.test(entry));
}

export function closeLane(cwd: string, branch: string, landed: string): string {
  if (!oid.test(landed)) throw new Error('--landed must be a full Git commit ID.');
  if (line(cwd, 'config', '--local', '--get', setting) !== 'true') return 'Skipped: Tier 4 lane auto-clean is off.';
  const record = laneRecord(cwd, branch);
  if (!present(record.file)) return 'Skipped: no managed Tier 4 lane with that branch.';
  return withLaneLock(record.file, () => {
    if (!present(record.file)) return 'Skipped: lane is already closed.';
    const lane = JSON.parse(readFileSync(record.file, 'utf8')) as Lane;
    if (lane.ref !== record.ref || lane.parent !== record.parent || !oid.test(lane.start) ||
        !isAbsolute(lane.path) || !lane.gitDir || !isAbsolute(lane.gitDir)) return 'Skipped: completed lane record or parent branch does not match.';
    const tip = line(cwd, 'rev-parse', '--verify', lane.ref + '^{commit}');
    const checkouts = worktrees(cwd, lane.ref);
    const approved = lane.approved;
    if (!tip && approved?.landed === landed && checkouts.length === 0 && !present(lane.path) && !present(lane.gitDir)) {
      rmSync(record.file);
      return 'Local Tier 4 lane already removed.';
    }
    if (!tip || !oid.test(tip) || line(cwd, 'symbolic-ref', '--quiet', lane.ref) || !ownsBranch(cwd, lane)) {
      return 'Skipped: lane branch identity or tip changed.';
    }
    if (line(cwd, 'rev-parse', '--verify', landed + '^{commit}') !== landed || !ancestor(cwd, landed, record.parent)
        || !incorporatesLane(cwd, lane.start, tip, landed)) return 'Skipped: the parent landing does not prove incorporation of the lane tip.';
    if (!published(cwd, record.parent, landed)) return 'Skipped: cannot confirm the landing on the live origin parent branch.';

    if (checkouts.length === 1) {
      if (!stillManaged(lane, record.common, checkouts[0]) || !checkouts[0].includes('HEAD ' + tip)) {
        return 'Skipped: the managed worktree moved, changed, or is locked.';
      }
      if (!cleanWorktree(lane.path)) return 'Skipped: the worktree has local files, links, or an unsupported index state.';
      save(record.file, { ...lane, approved: { tip, landed } });
      // Unforced Git removal rechecks the checkout. No filesystem deletion fallback.
      if (line(cwd, 'rev-parse', '--verify', lane.ref) !== tip || !ownsBranch(cwd, lane)
          || !stillManaged(lane, record.common, checkouts[0])
          || git(cwd, 'worktree', 'remove', '--', lane.path).status !== 0) {
        return 'Skipped: Git retained the worktree.';
      }
    } else if (checkouts.length || approved?.tip !== tip || approved.landed !== landed || present(lane.path) || present(lane.gitDir)) {
      return 'Skipped: the recorded lane worktree is missing or has another checkout.';
    }

    if (worktrees(cwd, lane.ref).length || !ownsBranch(cwd, lane)
        || git(cwd, 'update-ref', '--no-deref', '-d', lane.ref, tip).status !== 0) {
      return 'Worktree removed; local branch retained because Git could not safely delete the recorded tip.';
    }
    rmSync(record.file);
    return 'Removed the local Tier 4 worktree and branch ' + branch + '.';
  });
}
