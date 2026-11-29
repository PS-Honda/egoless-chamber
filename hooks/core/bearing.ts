import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { memoryLayout } from '../../cli/lib/persona';
import { resolveWorkspace } from '../../cli/lib/workspace-resolver';

export function workspacePointer(cwd: string, root?: string, home = homedir(), repo?: string): string {
  const workspace = resolveWorkspace({ cwd, root, home, repo });
  const status = join(workspace.path, 'STATUS.md');
  const memory = join(memoryLayout(home).projects, workspace.name, 'memory', 'MEMORY.md');
  return `STATUS: ${status}${existsSync(memory) ? ` | MEMORY: ${memory}` : ''}`;
}

if (import.meta.main) {
  try {
    const raw = await Bun.stdin.text();
    const input = raw.trim() ? JSON.parse(raw) : {};
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw new Error('Expected JSON object.');
    }
    const option = (name: string) => {
      const index = process.argv.indexOf(name);
      if (index < 0) return undefined;
      const value = process.argv[index + 1];
      if (!value || value.startsWith('--')) throw new Error(`${name} needs a value`);
      return value;
    };
    const rootArg = option('--workspace-root');
    const repo = option('--repo');
    if (process.argv.includes('--agy')) {
      const cwd = Array.isArray(input.workspacePaths) ? input.workspacePaths.find((path: unknown) => typeof path === 'string' && path) : undefined;
      const injectSteps = cwd ? [{ systemMessage: { systemMessage: workspacePointer(cwd, rootArg, undefined, repo) } }] : [];
      console.log(JSON.stringify({ injectSteps }));
    } else {
      const cwd = typeof input.cwd === 'string' && input.cwd ? input.cwd : process.cwd();
      console.log(workspacePointer(cwd, rootArg, undefined, repo));
    }
  } catch (error) {
    console.error(`Pointer failed: ${error}`);
    process.exitCode = 2;
  }
}
