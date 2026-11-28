import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { containsLinks } from './ward';

export function findAuditDirs(root: string): string[] {
  const found: string[] = [];
  function walk(dir: string) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.isSymbolicLink() || entry.name === '.git') continue;
      const path = resolve(dir, entry.name);
      if (entry.name === '.audit') found.push(path);
      else walk(path);
    }
  }
  walk(root);
  return found;
}

export function inspectHygiene(root: string): string[] {
  const lines = findAuditDirs(root).map(path => `Warning: leftover .audit directory: ${path}`);
  const git = (...args: string[]) => spawnSync('git', ['-C', root, ...args], { encoding: 'utf8' });
  const branches = git('branch', '--merged');
  if (branches.status === 0) lines.push(`Merged branches (preview):\n${branches.stdout.trim()}`);
  const worktrees = git('worktree', 'list', '--porcelain');
  if (worktrees.status === 0) {
    for (const line of worktrees.stdout.split(/\r?\n/)) {
      if (!line.startsWith('worktree ')) continue;
      const path = line.slice(9);
      try {
        lines.push(containsLinks(path) ? `Warning: skipping linked worktree: ${path}` : `Worktree (preview): ${path}`);
      } catch {
        lines.push(`Warning: cannot inspect worktree: ${path}`);
      }
    }
  }
  return lines;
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
    const lines = inspectHygiene(hook ? cwd : process.argv[2] ?? cwd);
    if (hook) {
      const warnings = lines.filter(line => line.startsWith('Warning:')).join('\n');
      console.log(JSON.stringify(warnings ? { systemMessage: warnings } : {}));
    } else {
      for (const line of lines) console.error(line);
    }
  } catch (error) {
    console.error(`Hygiene scan failed: ${error}`);
    process.exitCode = 2;
  }
}
