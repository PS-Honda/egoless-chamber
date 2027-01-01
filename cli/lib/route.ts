import { recordRouteReceipt } from './active-item';
import { TOOL_DEFAULT } from './models';
import { adaptTierlist, loadScopesRegistry, loadSettings, type Choice, type Routing, type SettingsOptions } from './setup';

export type RouteOptions = Omit<SettingsOptions, 'force'> & {
  /** The registry view: tiers only, nothing read from this machine and nothing listed. */
  abstract?: boolean;
  cwd?: string;
};

export function routes(options: RouteOptions = {}): Record<string, Routing> {
  if (options.abstract) {
    return Object.fromEntries(Object.entries(loadScopesRegistry(options.root).scopes).map(([name, scope]) => [name, {
      primary: { harness: 'host', model: `<${scope.tier}>`, effort: scope.default_effort },
      fallbacks: [],
      max_parallel: scope.max_parallel,
      tier: scope.tier,
      ...(scope.prefer_host ? { prefer_host: true } : {}),
      ...(scope.description ? { description: scope.description } : {}),
    }]));
  }
  const { config, resolve } = loadSettings(options);
  return adaptTierlist({
    host: config.host,
    secondaryHost: config.secondary_host && config.available_harnesses.includes(config.secondary_host) ? config.secondary_host : undefined,
    availableHarnesses: config.available_harnesses,
    codeWorker: config.code_standard_harness,
    resolve,
    root: options.root,
  }).task_routing;
}

const format = (c: Choice) => `${c.harness} ${c.model}${c.effort ? ` (${c.effort})` : ''}`;

export function route(name: string, json = false, options: RouteOptions = {}): string {
  const normalized = name.replaceAll('-', '_');
  // Checked first so that a wrong name does not list any models.
  if (!(normalized in loadScopesRegistry(options.root).scopes)) throw new Error(`Unknown scope: ${name}`);
  const item = routes(options)[normalized];

  const cliHint = options.abstract ? 'Run without --abstract to see the models of this machine.' : routeHint(item.primary);
  if (!options.abstract) {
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
  const manual = 'Check the harness configuration and select the model in its native CLI.';
  if (!/^[a-z0-9][a-z0-9._:/-]*(?:\[1m\])?$/i.test(model)) return manual;
  const words = [harness];
  if (model !== TOOL_DEFAULT) words.push('--model', model.endsWith('[1m]') ? `"${model}"` : model);
  switch (harness) {
    case 'codex':
    case 'claude':
      if (!/^[a-z0-9][a-z0-9_-]*$/i.test(effort)) return manual;
      if (effort !== 'auto') words.push(...(harness === 'codex' ? ['-c', `model_reasoning_effort=${effort}`] : ['--effort', effort]));
      return words.join(' ');
    case 'grok':
    case 'agy':
    case 'kiro-cli':
    case 'opencode':
      return words.join(' ');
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
