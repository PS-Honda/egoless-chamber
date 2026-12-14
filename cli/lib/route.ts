import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { recordRouteReceipt } from './active-item';
import { projectRoot } from './doctor';
import { defaultModelsLocalPath } from './persona';
import { isUnboundModel, loadScopesRegistry, researchRoute, type Adapted, type Choice, type Routing } from './setup';

export type RouteOptions = {
  abstract?: boolean;
  root?: string;
  home?: string;
  configPath?: string;
  cwd?: string;
  env?: NodeJS.ProcessEnv;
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
        const parsed = Bun.TOML.parse(readFileSync(path, 'utf8')) as Partial<Adapted>;
        if (parsed.task_routing) {
          const research = parsed.task_routing.raw_research;
          if (research) {
            const available = parsed.available_harnesses ?? [research.primary, ...research.fallbacks].map(choice => choice.harness);
            parsed.task_routing.raw_research = researchRoute(research, available, parsed.model_catalog ?? {}, parsed.opencode_confirmed_cheap_model);
          }
          return parsed.task_routing;
        }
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

const format = (c: Choice) => `${c.harness} ${c.model}${c.model_tier ? ` [${c.model_tier}]` : ''}${c.effort ? ` (${c.effort})` : ''}`;

export function route(name: string, json = false, options: RouteOptions = {}): string {
  const normalized = name.replaceAll('-', '_');
  const item = routes(options)[normalized];
  if (!item) throw new Error(`Unknown scope: ${name}`);
  if (normalized === 'raw_research' && !options.abstract && !item.primary.model_tier) {
    throw new Error('No bound light or cheap model for raw_research. Ask the owner which model to use before delegating.');
  }

  const cliHint = routeHint(item.primary);
  if (!options.abstract && item.primary.harness !== 'setup-required' && !isUnboundModel(item.primary)) {
    try {
      recordRouteReceipt(
        options.cwd ?? process.cwd(),
        {
          scope: normalized,
          harness: item.primary.harness,
          fallbacks: item.fallbacks.map(f => f.harness),
          model: item.primary.model,
          effort: item.primary.effort,
          at: new Date().toISOString(),
        },
        options.env
      );
    } catch {
      // Outside a git worktree or read-only gitDir should not fail ego route.
    }
  }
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

function routeHint({ harness, model, effort }: Choice): string {
  if (harness === 'setup-required') return 'Run ego setup to select the available harnesses for this route.';
  if (isUnboundModel({ harness, model, effort })) {
    return 'Bind a model with ego setup --models before running this route.';
  }
  const manual = 'Check the harness configuration and select the model in its native CLI.';
  if (!/^[a-z0-9][a-z0-9._:/-]*(?:\[1m\])?$/i.test(model)) return manual;
  const modelArg = model.endsWith('[1m]') ? `"${model}"` : model;
  switch (harness) {
    case 'codex':
    case 'claude':
      if (!/^[a-z0-9][a-z0-9_-]*$/i.test(effort)) return manual;
      return harness === 'codex'
        ? `codex --model ${modelArg} -c model_reasoning_effort=${effort}`
        : `claude --model ${modelArg} --effort ${effort}`;
    case 'grok':
    case 'agy':
    case 'kiro-cli':
    case 'opencode':
      return `${harness} --model ${modelArg}`;
    default:
      return manual;
  }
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
