import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { containsLinks } from './ward';

export function findAuditDirs(root: string): string[] {
  const found: string[] = [];
  function walk(dir: string) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.isSymbolicLink() || entry.name === '.git' || entry.name === 'node_modules') continue;
      const path = resolve(dir, entry.name);
      if (entry.name === '.audit') found.push(path);
      else walk(path);
    }
  }
  walk(root);
  return found;
}

export function inspectHygiene(root: string, options: { hook?: boolean } = {}): string[] {
  const lines = findAuditDirs(root).map(path => `Warning: leftover .audit directory: ${path}`);
  if (options.hook) return lines;
  const git = (...args: string[]) => spawnSync('git', ['-C', root, ...args], { encoding: 'utf8' });
  const branches = git('branch', '--merged');
  if (branches.status === 0) lines.push(`Merged branches (preview):\n${branches.stdout.trim()}`);
  const worktrees = git('worktree', 'list', '--porcelain');
  if (worktrees.status === 0) {
    const paths = worktrees.stdout
      .split(/\r?\n/)
      .filter(line => line.startsWith('worktree '))
      .map(line => line.slice(9));
    // Skip index 0 (the main worktree checkout itself); inspect only linked worktrees.
    for (const path of paths.slice(1)) {
      try {
        lines.push(containsLinks(path) ? `Warning: skipping linked worktree: ${path}` : `Worktree (preview): ${path}`);
      } catch {
        lines.push(`Warning: cannot inspect worktree: ${path}`);
      }
    }
  }
  return lines;
}

function hookCachePath(sessionId: string, cwd: string): string {
  const key = createHash('sha256').update(`${sessionId}\0${resolve(cwd)}`).digest('hex');
  return join(tmpdir(), 'ego-sweep-cache', `${key}.txt`);
}

if (import.meta.main) {
  try {
    const raw = await Bun.stdin.text();
    const input = raw.trim() ? JSON.parse(raw) : {};
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw new Error('Expected JSON object.');
    }
    const hook = process.argv.includes('--hook');
    const cwd = typeof input.cwd === 'string' && input.cwd ? input.cwd : process.cwd();
    const lines = inspectHygiene(hook ? cwd : process.argv[2] ?? cwd, { hook });
    if (hook) {
      let warnings = lines.filter(line => line.startsWith('Warning:')).join('\n');
      const sessionId = typeof input.session_id === 'string' && input.session_id ? input.session_id : 'default';
      const cache = hookCachePath(sessionId, cwd);
      if (!warnings) {
        rmSync(cache, { force: true });
      } else {
        const previous = existsSync(cache) ? readFileSync(cache, 'utf8') : '';
        if (previous === warnings) {
          warnings = '';
        } else {
          mkdirSync(join(tmpdir(), 'ego-sweep-cache'), { recursive: true });
          writeFileSync(cache, warnings, 'utf8');
        }
      }
      console.log(JSON.stringify(warnings ? { systemMessage: warnings } : {}));
    } else {
      for (const line of lines) console.error(line);
    }
  } catch (error) {
    console.error(`Hygiene scan failed: ${error}`);
    process.exitCode = 2;
  }
}
