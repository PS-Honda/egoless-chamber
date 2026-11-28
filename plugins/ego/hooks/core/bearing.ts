import { existsSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { memoryLayout, defaultWorkspaceRoot } from '../../cli/lib/persona';

export function workspacePointer(cwd: string, root?: string, home = homedir()): string {
  const result = spawnSync('git', ['-C', cwd, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' });
  const repo = basename(resolve(result.status === 0 ? result.stdout.trim() : cwd));
  const workspaceRoot = root ?? defaultWorkspaceRoot(home);
  const status = join(workspaceRoot, repo, 'STATUS.md');
  const memory = join(memoryLayout(home).projects, repo, 'memory', 'MEMORY.md');
  return `STATUS: ${status}${existsSync(memory) ? ` | MEMORY: ${memory}` : ''}`;
}

if (import.meta.main) {
  try {
    const raw = await Bun.stdin.text();
    const input = raw.trim() ? JSON.parse(raw) : {};
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw new Error('Expected JSON object.');
    }
    const i = process.argv.indexOf('--workspace-root');
    const rootArg = i >= 0 ? process.argv[i + 1] : undefined;
    if (process.argv.includes('--agy')) {
      const cwd = Array.isArray(input.workspacePaths) ? input.workspacePaths.find((path: unknown) => typeof path === 'string' && path) : undefined;
      const injectSteps = cwd ? [{ systemMessage: { systemMessage: workspacePointer(cwd, rootArg) } }] : [];
      console.log(JSON.stringify({ injectSteps }));
    } else {
      const cwd = typeof input.cwd === 'string' && input.cwd ? input.cwd : process.cwd();
      console.log(workspacePointer(cwd, rootArg));
    }
  } catch (error) {
    console.error(`Pointer failed: ${error}`);
    process.exitCode = 2;
  }
}
