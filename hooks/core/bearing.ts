import { existsSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { defaultMemoryRoot, defaultWorkspaceRoot } from '../../cli/lib/persona';

export function workspacePointer(cwd: string, root?: string, home = homedir()): string {
  const result = spawnSync('git', ['-C', cwd, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' });
  const repo = basename(resolve(result.status === 0 ? result.stdout.trim() : cwd));
  const workspaceRoot = root ?? defaultWorkspaceRoot(home);
  const status = join(workspaceRoot, repo, 'STATUS.md');
  const memoryCandidates = [
    join(defaultMemoryRoot(home), 'projects', repo, 'memory', 'MEMORY.md'),
    join(home, '.agents', 'projects', repo, 'memory', 'MEMORY.md'),
  ];
  const memory = memoryCandidates.find(path => existsSync(path));
  return `STATUS: ${status}${memory ? ` | MEMORY: ${memory}` : ''}`;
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
    console.log(workspacePointer((input.cwd as string | undefined) ?? process.cwd(), rootArg));
  } catch (error) {
    console.error(`Pointer failed: ${error}`);
    process.exitCode = 2;
  }
}
