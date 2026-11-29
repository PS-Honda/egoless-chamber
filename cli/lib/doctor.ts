import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { egoHome, loadPersona, repoRoot } from './persona';
import { CODEBASE_SEARCH_TOOLS } from './codebase-search';

export const projectRoot = repoRoot;

export function getContextPolicy(home = homedir(), root = projectRoot): Record<string, number> {
  const scopes = Bun.TOML.parse(readFileSync(join(root, 'registry', 'scopes.toml'), 'utf8')) as {
    context_policy?: Record<string, number>;
  };
  const persona = loadPersona(home, root);
  return {
    ...(scopes.context_policy ?? {}),
    ...(persona.context_policy ?? {}),
  };
}

export function doctor(home = homedir()): string[] {
  const names = ['claude', 'codex', 'agy', 'grok', 'kiro-cli', 'opencode', 'bun', ...CODEBASE_SEARCH_TOOLS, 'docker'];
  const cmd = process.platform === 'win32' ? 'where' : 'which';
  const lines = names.map(name => `${name}: ${spawnSync(cmd, [name], { encoding: 'utf8' }).status === 0 ? 'available' : 'missing'}`);
  lines.push(`ego home: ${egoHome(home)}`);
  const policy = getContextPolicy(home);
  const limit = policy.max_context_window;
  lines.push('context policy: warn ' + policy.warn_tokens + ', compact ' + policy.auto_compact_tokens + ', max ' + limit);
  lines.push(`registry max context: ${limit} ${typeof limit === 'number' && limit <= 450000 ? 'OK' : 'OVER LIMIT / INVALID'}`);
  for (const path of [
    join(home, '.codex', 'config.toml'),
    join(home, '.claude', 'settings.json'),
    join(home, '.grok', 'config.toml'),
    join(home, '.config', 'opencode', 'opencode.json'),
  ]) {
    if (!existsSync(path)) {
      lines.push(`${path}: missing (skipped)`);
      continue;
    }
    const values = [
      ...readFileSync(path, 'utf8').matchAll(
        /(?:model_context_window|max_context_window|context_window|CLAUDE_CODE_AUTO_COMPACT_WINDOW|"context")\s*["']?\s*[:=]\s*["']?(\d+)/g
      ),
    ].map(match => Number(match[1]));
    lines.push(`${path}: ${values.some(value => value > 450000) ? 'OVER LIMIT' : 'OK'}`);
  }
  return lines;
}
