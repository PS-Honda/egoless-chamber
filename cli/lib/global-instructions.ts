import { randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const start = '<!-- egoless-chamber:global-instructions:start';
const end = '<!-- egoless-chamber:global-instructions:end -->';
type Mode = 'on' | 'off';

export function globalInstructionsMode(value: string): Mode {
  if (value === 'on' || value === 'off') return value;
  throw new Error('--global-instructions must be on or off.');
}

function read(path: string) {
  try {
    const stat = lstatSync(path);
    if (!stat.isFile()) throw new Error('Refusing to edit a non-regular instruction file: ' + path);
    const content = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(readFileSync(path));
    return { content, mode: stat.mode & 0o777 };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw error;
  }
}

function targets(harnesses: string[], mode: Mode, homeOverride?: string, injected?: NodeJS.ProcessEnv) {
  const home = homeOverride ?? homedir();
  const env: NodeJS.ProcessEnv = injected ?? (homeOverride === undefined ? process.env : {});
  const claudeFallback = join(home, '.claude', 'CLAUDE.md');
  const claude = resolve(env.CLAUDE_CONFIG_DIR || join(home, '.claude'), 'CLAUDE.md');
  return harnesses.flatMap(harness => {
    switch (harness) {
      case 'claude':
        return [{ path: claude, active: true }];
      case 'codex': {
        const dir = resolve(env.CODEX_HOME || join(home, '.codex'));
        const override = join(dir, 'AGENTS.override.md');
        const active = !!read(override)?.content.trim();
        return [{ path: override, active }, { path: join(dir, 'AGENTS.md'), active: !active }];
      }
      case 'kiro-cli':
        return [{ path: resolve(env.KIRO_HOME || join(home, '.kiro'), 'steering', 'AGENTS.md'), active: true }];
      case 'opencode': {
        const path = resolve(env.XDG_CONFIG_HOME || join(home, '.config'), 'opencode', 'AGENTS.md');
        if (mode === 'on' && !read(path) && env.OPENCODE_DISABLE_CLAUDE_CODE_PROMPT !== '1' && env.OPENCODE_DISABLE_CLAUDE_CODE !== '1') {
          const fallback = read(claudeFallback)?.content;
          if (fallback?.trim()) {
            if (!(harnesses.includes('claude') && claude === claudeFallback)) {
              throw new Error('OpenCode inherits existing Claude global instructions. Select Claude alongside OpenCode to update the shared file, or move the existing rules to the native OpenCode file first.');
            }
            console.error('OpenCode receives the EGO pointer through its existing Claude instructions fallback.');
            return [];
          }
        }
        return [{ path, active: true }];
      }
      default:
        return [];
    }
  });
}

function update(content: string, lines: string[], enabled: boolean, path: string, exists: boolean) {
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const block = (marker: string, lineEnding: string) => [marker, ...lines, end, ''].join(lineEnding);
  const first = content.indexOf(start);
  const last = content.indexOf(end);
  if (first < 0 && last < 0) {
    if (!enabled) return { next: content, remove: false };
    const separator = content && content !== '\uFEFF' ? eol + eol : '';
    const marker = start + ` ${exists ? 'existing' : 'created'} ${separator ? (eol === '\r\n' ? 'crlf' : 'lf') : 'none'} -->`;
    return { next: content + separator + block(marker, eol), remove: false };
  }
  const header = /^(<!-- egoless-chamber:global-instructions:start (existing|created) (none|lf|crlf) -->)(\r?\n)/.exec(content.slice(first));
  const onOwnLine = (index: number, marker: string) =>
    (index === 0 || (index === 1 && content[0] === '\uFEFF') || content[index - 1] === '\n') &&
    (index + marker.length === content.length || /^\r?\n/.test(content.slice(index + marker.length)));
  if (first < 0 || last < first || content.indexOf(start, first + start.length) >= 0 ||
      content.indexOf(end, last + end.length) >= 0 || !header || !onOwnLine(first, header[1]) || !onOwnLine(last, end)) {
    throw new Error('Malformed EGO instruction markers in ' + path);
  }
  const before = content.slice(0, first);
  const after = content.slice(last + end.length);
  const tail = after.startsWith(header[4]) ? after.slice(header[4].length) : after;
  if (enabled) return { next: before + block(header[1], header[4]) + tail, remove: false };
  const separator = header[3] === 'crlf' ? '\r\n\r\n' : header[3] === 'lf' ? '\n\n' : '';
  const next = (separator && before.endsWith(separator) ? before.slice(0, -separator.length) : before) + tail;
  return { next, remove: next === '' && header[2] === 'created' };
}

export function planGlobalInstructions(mode: Mode, harnesses: string[], root: string, home?: string, env?: NodeJS.ProcessEnv) {
  const kernel = join(root, 'kernel', 'AGENTS.md');
  const lines = [
    'For EGOLESS//CHAMBER work, read ' + JSON.stringify(kernel.replaceAll('\\', '/')) + ' when applying the workflow.',
    'Load only the EGO skill and referenced rules needed for the task. Back delivery claims with evidence.',
  ];
  return targets(harnesses, mode, home, env).flatMap(({ path, active }) => {
    const existing = read(path);
    const content = existing?.content ?? '';
    const { next, remove } = update(content, lines, mode === 'on' && active, path, existing !== undefined);
    return next !== content ? [{ path, content, next, remove, mode: existing?.mode, existed: existing !== undefined }] : [];
  });
}

export function applyGlobalInstructions(changes: ReturnType<typeof planGlobalInstructions>, dryRun: boolean): void {
  for (const change of changes) {
    if (dryRun) {
      console.error('Would update EGO global instructions: ' + change.path);
      continue;
    }
    const current = read(change.path);
    if ((current !== undefined) !== change.existed || (current?.content ?? '') !== change.content) {
      throw new Error('Instruction file changed during setup: ' + change.path);
    }
    if (change.remove) {
      rmSync(change.path);
    } else {
      mkdirSync(dirname(change.path), { recursive: true });
      const temporary = change.path + '.' + randomUUID() + '.tmp';
      try {
        writeFileSync(temporary, change.next, { mode: change.mode ?? 0o600, flag: 'wx' });
        renameSync(temporary, change.path);
      } finally {
        rmSync(temporary, { force: true });
      }
    }
    console.error('Updated EGO global instructions: ' + change.path);
  }
}
