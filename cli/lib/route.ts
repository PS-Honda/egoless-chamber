import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { projectRoot } from './doctor';
import { defaultModelsLocalPath } from './persona';
import { isUnboundModel, loadScopesRegistry, type Choice, type Routing } from './setup';

export type RouteOptions = {
  abstract?: boolean;
  root?: string;
  home?: string;
  configPath?: string;
};

export function routes(options: RouteOptions = {}): Record<string, Routing> {
  const root = options.root ?? projectRoot;
  const home = options.home ?? homedir();
  const candidates = [
    ...(options.configPath ? [options.configPath] : []),
    defaultModelsLocalPath(home),
    join(root, 'registry', 'models.local.toml'),
  ];
  if (!options.abstract) {
    for (const path of candidates) {
      if (existsSync(path)) {
        const parsed = Bun.TOML.parse(readFileSync(path, 'utf8')) as { task_routing?: Record<string, Routing> };
        if (parsed.task_routing) return parsed.task_routing;
      }
    }
  }
  const registry = loadScopesRegistry(root);
  const out: Record<string, Routing> = {};
  for (const [name, scope] of Object.entries(registry.scopes)) {
    out[name] = {
      primary: { harness: 'setup-required', model: `<${scope.tier}>`, effort: scope.default_effort },
      fallbacks: [],
      max_parallel: scope.max_parallel,
      tier: scope.tier,
      ...(scope.prefer_host ? { prefer_host: true } : {}),
      ...(scope.description ? { description: scope.description } : {}),
    };
  }
  return out;
}

const format = (c: Choice) => `${c.harness} ${c.model}${c.effort ? ` (${c.effort})` : ''}`;

export function route(name: string, json = false, options: RouteOptions = {}): string {
  const normalized = name.replaceAll('-', '_');
  const item = routes(options)[normalized];
  if (!item) throw new Error(`Unknown scope: ${name}`);

  const hints: Record<string, string> = {
    codex: `codex --model ${item.primary.model} -c model_reasoning_effort=${item.primary.effort}`,
    claude: `claude --model ${item.primary.model} --effort ${item.primary.effort}`,
    grok: `grok --model ${item.primary.model}`,
    agy: `agy --model ${item.primary.model}`,
    'kiro-cli': `kiro-cli --model ${item.primary.model}`,
    opencode: `opencode --model ${item.primary.model}`,
    'setup-required': 'ego setup --host <harness> --available <h1,h2,...>',
  };
  const cliHint = isUnboundModel(item.primary)
    ? 'Bind a model with ego setup --models before running this route.'
    : hints[item.primary.harness] ?? `${item.primary.harness} --model ${item.primary.model}`;
  const result = { scope: normalized, ...item, cli_hint: cliHint };
  if (json) return JSON.stringify(result, null, 2);
  return [
    normalized,
    `Tier: ${item.tier}`,
    `Primary: ${format(item.primary)}`,
    `Fallbacks: ${item.fallbacks.length ? item.fallbacks.map(format).join('; ') : '(none)'}`,
    `Max parallel: ${item.max_parallel}`,
    ...(item.description ? [item.description] : []),
    ...(item.adapted_note ? [item.adapted_note] : []),
    `Hint: ${cliHint}`,
  ].join('\n');
}

export function tierlist(options: RouteOptions = {}): string {
  return [
    'Scope | Tier | Primary | Fallbacks | Max parallel',
    '--- | --- | --- | --- | ---',
    ...Object.entries(routes(options)).map(
      ([name, r]) =>
        `${name} | ${r.tier} | ${format(r.primary)} | ${r.fallbacks.length ? r.fallbacks.map(format).join('; ') : '-'} | ${r.max_parallel}`
    ),
  ].join('\n');
}
