import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { egoHome, expandHome, loadPersona, repoRoot, scopedEnv } from './persona';
import { CODEBASE_SEARCH_TOOLS } from './codebase-search';
import { MODEL_TIERS, TOOL_DEFAULT, type Lister, type ModelCatalog } from './models';
import { loadSettings } from './setup';

export const projectRoot = repoRoot;

export function getContextPolicy(home = homedir(), root = projectRoot, env: NodeJS.ProcessEnv = process.env): Record<string, number> {
  const scopes = Bun.TOML.parse(readFileSync(join(root, 'registry', 'scopes.toml'), 'utf8')) as {
    context_policy?: Record<string, number>;
  };
  const persona = loadPersona(home, root, { env });
  return {
    ...(scopes.context_policy ?? {}),
    ...(persona.context_policy ?? {}),
  };
}

export function checkHookExecutables(settingsPath: string, home = homedir()): string[] {
  if (!existsSync(settingsPath)) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(settingsPath, 'utf8'));
  } catch {
    return [`hook config (${settingsPath}): INVALID JSON`];
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return [];
  const hooks = (parsed as { hooks?: unknown }).hooks;
  if (!hooks || typeof hooks !== 'object' || Array.isArray(hooks)) return [];

  const commands: string[] = [];
  for (const entries of Object.values(hooks as Record<string, unknown>)) {
    if (!Array.isArray(entries)) continue;
    for (const entry of entries) {
      if (!entry || typeof entry !== 'object') continue;
      const nested = (entry as { hooks?: unknown }).hooks;
      if (Array.isArray(nested)) {
        for (const item of nested) {
          if (item && typeof item === 'object' && typeof (item as { command?: unknown }).command === 'string') {
            commands.push((item as { command: string }).command);
          }
        }
      } else if (typeof (entry as { command?: unknown }).command === 'string') {
        commands.push((entry as { command: string }).command);
      }
    }
  }
  if (!commands.length) return [];

  const missing: string[] = [];
  let checked = 0;
  for (const cmd of commands) {
    if (/\$\{?CLAUDE_PLUGIN_ROOT\}?|\$\{?PLUGIN_ROOT\}?|\$env:PLUGIN_ROOT/i.test(cmd)) continue;
    const tokens = cmd.match(/"[^"]+"|'[^']+'|\S+/g) ?? [];
    for (const raw of tokens) {
      const token = raw.replace(/^["']|["']$/g, '');
      if (!/^(?:~[\\/]|\/|[A-Za-z]:[\\/])/.test(token)) continue;
      checked++;
      const resolved = expandHome(token, home);
      if (!existsSync(resolved)) missing.push(`hook missing (${settingsPath}): ${token}`);
    }
  }
  if (missing.length) return missing;
  return checked > 0 ? [`hooks (${settingsPath}): OK`] : [];
}

/** One line per tool in use with its cheap and mid models, then what needs attention. Lists the models again. */
export function modelStatus(home: string | undefined, options: { env?: NodeJS.ProcessEnv; lister?: Lister } = {}): string[] {
  let settings: ReturnType<typeof loadSettings>;
  try {
    settings = loadSettings({ home, ...options, force: true });
  } catch (error) {
    return [`warning: model routes: ${error instanceof Error ? error.message : String(error)}`];
  }
  const { config, persona, families, cache, resolve } = settings;
  const lines: string[] = [];
  const warnings: string[] = [];
  if (settings.old) warnings.push('warning: settings file has the old format; run ego setup to rewrite it');
  const personaCatalog = (persona.model_catalog ?? {}) as Record<string, Record<string, string>>;
  for (const [tool, entry] of Object.entries(personaCatalog)) {
    for (const key of Object.keys(entry ?? {}).filter(key => key === 'light' || key === 'apex')) {
      warnings.push(`warning: persona model_catalog.${tool}.${key} is ignored; the tiers are ${MODEL_TIERS.join(', ')}`);
    }
  }
  for (const tool of config.available_harnesses) {
    lines.push(`models ${tool}: ` + (['cheap', 'mid'] as const).map(tier => {
      const { model, source, reason } = resolve(tool, tier);
      return `${tier} ${model} (${reason ? `${source}: ${reason}` : source})`;
    }).join(', '));
    const entry = cache[tool];
    if (families[tool]?.list && entry?.failed) {
      warnings.push(`warning: ${tool} model list not available${entry.ids ? '; using the last list that was read' : ''}`);
    }
    for (const tier of MODEL_TIERS) {
      const override = config.model_overrides[tool]?.[tier] ?? (personaCatalog as ModelCatalog)[tool]?.[tier];
      if (override && override !== TOOL_DEFAULT && entry?.ids && !entry.ids.includes(override)) {
        warnings.push(`warning: ${tool} ${tier} override ${override} is not in the ${tool} model list`);
      } else if (tier !== 'lead' && resolve(tool, tier).reason === 'no match') {
        warnings.push(`warning: ${tool} ${tier}: no listed model matches the family ${families[tool][tier]}`);
      }
    }
    if (entry?.change) {
      const { tier, from, to, at } = entry.change;
      warnings.push(`warning: ${tool} ${tier} changed on ${at.slice(0, 10)}: ${from} -> ${to}`);
    }
  }
  return [...lines, ...warnings];
}

export function doctor(given?: string, cwd = process.cwd(), options: { env?: NodeJS.ProcessEnv; lister?: Lister } = {}): string[] {
  const home = given ?? homedir();
  const env = scopedEnv(given, options.env);
  const names = ['claude', 'codex', 'agy', 'grok', 'kiro-cli', 'opencode', 'bun', ...CODEBASE_SEARCH_TOOLS, 'docker'];
  const cmd = process.platform === 'win32' ? 'where' : 'which';
  const lines = names.map(name => `${name}: ${spawnSync(cmd, [name], { encoding: 'utf8' }).status === 0 ? 'available' : 'missing'}`);
  lines.push(`ego home: ${egoHome(home, env)}`);
  lines.push(...modelStatus(given, options));
  const policy = getContextPolicy(home, projectRoot, env);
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
    const maxAllowed = typeof limit === 'number' ? limit : 450000;
    lines.push(`${path}: ${values.some(value => value > maxAllowed) ? 'OVER LIMIT' : 'OK'}`);
  }
  for (const settingsPath of [
    join(home, '.claude', 'settings.json'),
    join(cwd, '.claude', 'settings.local.json'),
  ]) {
    lines.push(...checkHookExecutables(settingsPath, home));
  }
  lines.push(agyContextWarnStatus(home));
  lines.push(agyAutoCompactEnvStatus(home, policy));
  lines.push(claudeGlobalInstructionsStatus(home));
  lines.push(personaStatus(home, env));
  return lines;
}

function claudeGlobalInstructionsStatus(home: string): string {
  const claudeMd = join(home, '.claude', 'CLAUDE.md');
  if (!existsSync(claudeMd)) {
    return 'claude global instructions: missing (run ego setup --global-instructions on)';
  }
  const content = readFileSync(claudeMd, 'utf8');
  return content.includes('egoless-chamber:global-instructions')
    ? 'claude global instructions: OK'
    : 'claude global instructions: missing marker (run ego setup --global-instructions on)';
}

function personaStatus(home: string, env: NodeJS.ProcessEnv): string {
  const path = join(egoHome(home, env), 'persona.toml');
  return existsSync(path)
    ? 'persona.toml: OK'
    : 'persona.toml: missing (defaults active; create persona.toml for locale/delivery/policy)';
}

function readAgyAutoCompactOverride(home: string): string | undefined {
  const fromProcess = process.env.AGY_CLI_AUTO_COMPACT_OVERRIDE;
  if (typeof fromProcess === 'string' && fromProcess.trim().length > 0) return fromProcess.trim();
  if (process.platform !== 'win32' || resolve(home) !== resolve(homedir())) return undefined;
  const result = spawnSync(
    'powershell',
    ['-NoProfile', '-Command', "[Environment]::GetEnvironmentVariable('AGY_CLI_AUTO_COMPACT_OVERRIDE','User')"],
    { encoding: 'utf8' }
  );
  const value = (result.stdout ?? '').trim();
  return value.length > 0 ? value : undefined;
}

function agyAutoCompactEnvStatus(home: string, policy: Record<string, number>): string {
  const maxAllowed = typeof policy.max_context_window === 'number' ? policy.max_context_window : 450000;
  const raw = readAgyAutoCompactOverride(home);
  const value = raw === undefined ? Number.NaN : Number(raw);
  const label = 'agy auto-compact env (AGY_CLI_AUTO_COMPACT_OVERRIDE)';
  if (Number.isFinite(value) && value > 0 && value <= maxAllowed) return `${label}: ${raw} OK`;
  return `${label}: unset (set ${policy.auto_compact_tokens} or run ego sync --apply)`;
}

function agyContextWarnStatus(home: string): string {
  const hooksJsonPath = join(home, '.gemini', 'config', 'hooks.json');
  const hookScriptPath = join(home, '.gemini', 'config', 'hooks', 'ego-context-warn.ts');
  const missing = 'agy context warn hook: missing (run ego sync --apply)';
  if (!existsSync(hooksJsonPath) || !existsSync(hookScriptPath)) return missing;
  try {
    const parsed: unknown = JSON.parse(readFileSync(hooksJsonPath, 'utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return missing;
    const entry = (parsed as Record<string, unknown>)['ego-context-warn'];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return missing;
    const hook = entry as { enabled?: unknown; PreInvocation?: unknown };
    if (hook.enabled === false || !Array.isArray(hook.PreInvocation)) return missing;
    const configured = hook.PreInvocation.some(item => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
      const handler = item as { type?: unknown; command?: unknown };
      return handler.type === 'command' && typeof handler.command === 'string' && handler.command.length > 0;
    });
    return configured ? 'agy context warn hook: OK' : missing;
  } catch {
    return missing;
  }
}
