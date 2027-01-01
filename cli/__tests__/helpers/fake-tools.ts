/** Fake vendor executables on a PATH of their own, so that no test runs a real tool. */
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Each tool prints its text for any arguments; `null` makes it exit with an error. */
export function fakeTools(dir: string, tools: Record<string, string | null>): string {
  mkdirSync(dir, { recursive: true });
  for (const [name, output] of Object.entries(tools)) {
    const data = join(dir, `${name}.out`);
    writeFileSync(data, output ?? '');
    const windows = process.platform === 'win32';
    const file = join(dir, windows ? `${name}.cmd` : name);
    writeFileSync(file, windows
      ? `@echo off\r\n${output === null ? 'exit /b 1' : `type "%~dp0${name}.out"`}\r\n`
      : `#!/bin/sh\n${output === null ? 'exit 1' : `/bin/cat "${data}"`}\n`);
    chmodSync(file, 0o755);
  }
  return dir;
}

/** A copy of this environment with only `path` on PATH and nothing that points at the real ego home. */
export function isolatedEnv(path: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of Object.keys(env)) {
    if (['PATH', 'EGO_HOME', 'CLAUDECODE'].includes(key.toUpperCase())) delete env[key];
  }
  return { ...env, PATH: path, ...extra };
}
