import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { projectRoot } from './doctor';
import { defaultModelsLocalPath, loadPersona } from './persona';
import { codebaseSearchMode, configureCodebaseSearch } from './codebase-search';
import { inLaneRepository, laneAutoCleanMode, setLaneAutoClean } from './lane';
import { applyGlobalInstructions, globalInstructionsMode, planGlobalInstructions } from './global-instructions';

export const SUPPORTED_HARNESSES = ['claude', 'codex', 'agy', 'grok', 'kiro-cli', 'opencode'] as const;
export const PROOF_ENVS = ['local-container', 'local-device', 'staging', 'custom'] as const;
export type ProofEnv = (typeof PROOF_ENVS)[number];
export type Tier = 'apex' | 'lead' | 'mid' | 'light' | 'cheap';
export type Choice = { harness: string; model: string; effort: string; model_tier?: Tier };
export type ScopeDefinition = {
  tier: Tier;
  default_effort: string;
  max_parallel: number;
  prefer_host?: boolean;
  description?: string;
};
export type ScopesRegistry = {
  context_policy: Record<string, number>;
  tiers: Record<Tier, { description: string }>;
  scopes: Record<string, ScopeDefinition>;
};
export type Routing = {
  primary: Choice;
  fallbacks: Choice[];
  max_parallel: number;
  tier: Tier;
  prefer_host?: boolean;
  description?: string;
  adapted_note?: string;
};
export type ModelCatalog = Record<string, Partial<Record<Tier, string>>>;
export type SetupOptions = {
  host: string;
  secondaryHost?: string;
  availableHarnesses: string[];
  modelCatalog?: ModelCatalog;
  savedModelCatalog?: ModelCatalog;
  savedOpenCodeCheapModel?: string;
  codeWorker?: string;
  savedCodeWorker?: string;
  proofEnv?: string;
  home?: string;
  root?: string;
};
export type Adapted = {
  host: string;
  secondary_host?: string;
  code_standard_harness?: string;
  host_mode: string;
  proof_env: string;
  available_harnesses: string[];
  context_policy: Record<string, number>;
  model_catalog: ModelCatalog;
  opencode_confirmed_cheap_model?: string;
  task_routing: Record<string, Routing>;
};

export function discoverHarnesses(): string[] {
  return SUPPORTED_HARNESSES.filter(name => Bun.which(name));
}

export function discoverLocalModels(home = homedir()): ModelCatalog {
  const catalog: ModelCatalog = {};
  const codex = join(home, '.codex', 'config.toml');
  if (existsSync(codex)) {
    try {
      const parsed = Bun.TOML.parse(readFileSync(codex, 'utf8')) as { model?: unknown };
      if (typeof parsed.model === 'string' && parsed.model.trim()) {
        catalog.codex = { mid: parsed.model.trim() };
      }
    } catch {
      // ignore malformed user config during discovery
    }
  }
  const claude = join(home, '.claude', 'settings.json');
  if (existsSync(claude)) {
    try {
      const parsed = JSON.parse(readFileSync(claude, 'utf8')) as { model?: unknown };
      if (typeof parsed.model === 'string' && parsed.model.trim()) {
        catalog.claude = { lead: parsed.model.trim() };
      }
    } catch {
      // ignore malformed user config during discovery
    }
  }
  const grok = join(home, '.grok', 'config.toml');
  if (existsSync(grok)) {
    try {
      const parsed = Bun.TOML.parse(readFileSync(grok, 'utf8')) as { model?: unknown };
      if (typeof parsed.model === 'string' && parsed.model.trim()) {
        catalog.grok = { mid: parsed.model.trim() };
      }
    } catch {
      // ignore malformed user config during discovery
    }
  }
  const opencode = join(home, '.config', 'opencode', 'opencode.json');
  if (existsSync(opencode)) {
    try {
      const parsed = JSON.parse(readFileSync(opencode, 'utf8')) as { model?: unknown };
      if (typeof parsed.model === 'string' && parsed.model.trim()) {
        catalog.opencode = { cheap: parsed.model.trim() };
      }
    } catch {
      // ignore malformed user config during discovery
    }
  }
  return catalog;
}

export function loadScopesRegistry(root = projectRoot): ScopesRegistry {
  return Bun.TOML.parse(readFileSync(join(root, 'registry', 'scopes.toml'), 'utf8')) as ScopesRegistry;
}

function resolveModel(harness: string, tier: Tier, catalog: ModelCatalog): string {
  const entry = catalog[harness];
  if (entry) {
    if (entry[tier]) return entry[tier]!;
    if (tier === 'cheap' && entry.light) return entry.light;
    if (tier === 'light' && entry.mid) return entry.mid;
    if (tier === 'apex' && entry.lead) return entry.lead;
  }
  return `${harness}:${tier}`;
}

export function isUnboundModel(choice: Choice): boolean {
  return choice.model.startsWith(choice.harness + ':') &&
    ['apex', 'lead', 'mid', 'light', 'cheap'].includes(choice.model.slice(choice.harness.length + 1));
}

export function researchRoute(route: Routing, available: string[], catalog: ModelCatalog, confirmedOpenCodeCheapModel?: string): Routing {
  const choices: Choice[] = [];
  for (const tier of ['light', 'cheap'] as const) {
    for (const harness of available) {
      const binding = catalog[harness]?.[tier];
      const model = typeof binding === 'string' ? binding.trim() : '';
      if (!model || !/^[a-z0-9][a-z0-9._:/-]*(?:\[1m\])?$/i.test(model)) continue;
      if (harness === 'opencode' && !/^[a-z0-9][a-z0-9_.-]*\/[a-z0-9][a-z0-9._:/-]*$/i.test(model)) continue;
      // Setup can infer cheap from the session default. Research requires confirmation of this exact ID.
      if (harness === 'opencode' && tier === 'cheap' && model !== confirmedOpenCodeCheapModel) continue;
      const choice = { harness, model, effort: route.primary.effort, model_tier: tier };
      if (!isUnboundModel(choice) && !choices.some(bound => bound.harness === harness && bound.model === model)) {
        choices.push(choice);
      }
    }
  }
  const [primary, ...fallbacks] = choices;
  return {
    ...route,
    primary: primary ?? { harness: route.primary.harness, model: `${route.primary.harness}:light`, effort: route.primary.effort },
    fallbacks,
  };
}

export function adaptTierlist(opts: SetupOptions): Adapted {
  const available = [...new Set(opts.availableHarnesses.map(h => h.trim()).filter(Boolean))];
  if (!available.length || available.some(h => !(SUPPORTED_HARNESSES as readonly string[]).includes(h))) {
    throw new Error(`Provide available harnesses: ${SUPPORTED_HARNESSES.join(', ')}.`);
  }
  if (!available.includes(opts.host)) throw new Error('The host must be an available harness.');
  if (opts.secondaryHost && !available.includes(opts.secondaryHost)) {
    throw new Error('The secondary host must be an available harness.');
  }

  const root = opts.root ?? projectRoot;
  const home = opts.home ?? homedir();
  const registry = loadScopesRegistry(root);
  const persona = loadPersona(home, root);
  const proofEnv = (opts.proofEnv?.trim() || persona.proof_env?.trim() || 'local-container');
  if (!(PROOF_ENVS as readonly string[]).includes(proofEnv)) {
    throw new Error(`Invalid proof environment: ${proofEnv}. Choose: ${PROOF_ENVS.join(', ')}.`);
  }
  const discovered = discoverLocalModels(home);
  const catalog: ModelCatalog = { ...opts.savedModelCatalog };
  for (const harness of available) {
    catalog[harness] = {
      ...(discovered[harness] ?? {}),
      ...(opts.savedModelCatalog?.[harness] ?? {}),
      ...(persona.model_catalog?.[harness] ?? {}),
      ...(opts.modelCatalog?.[harness] ?? {}),
    };
  }
  const configuredOpenCodeCheap = available.includes('opencode')
    ? opts.modelCatalog?.opencode?.cheap ?? persona.model_catalog?.opencode?.cheap
    : undefined;
  const savedOpenCodeCheap = opts.savedModelCatalog?.opencode?.cheap;
  const savedConfirmation = typeof savedOpenCodeCheap === 'string' && savedOpenCodeCheap.trim() === opts.savedOpenCodeCheapModel
    ? opts.savedOpenCodeCheapModel : undefined;
  const confirmation = configuredOpenCodeCheap ?? savedConfirmation;
  const storedOpenCodeCheap = catalog.opencode?.cheap;
  const confirmedOpenCodeCheapModel = typeof confirmation === 'string' && typeof storedOpenCodeCheap === 'string' &&
    confirmation.trim() === storedOpenCodeCheap.trim() ? storedOpenCodeCheap.trim() : undefined;
  if (opts.codeWorker && opts.codeWorker !== 'auto' && !available.includes(opts.codeWorker)) {
    throw new Error('The code worker must be an available harness.');
  }
  const preferredWorker = opts.codeWorker === 'auto' ? undefined : (opts.codeWorker ?? opts.savedCodeWorker);
  const codeWorker = preferredWorker && available.includes(preferredWorker) ? preferredWorker : undefined;
  const workerModel = codeWorker ? catalog[codeWorker]?.mid : undefined;
  if (codeWorker && (typeof workerModel !== 'string' || !workerModel.trim())) {
    throw new Error('Bind a mid-tier model for the code worker with --models.');
  }
  if (codeWorker === 'opencode' && !/^[a-z0-9][a-z0-9_.-]*\/[a-z0-9][a-z0-9._:/-]*$/i.test(workerModel ?? '')) {
    throw new Error('Use the full provider/model ID for the OpenCode worker.');
  }

  const hostMode =
    available.length <= 1
      ? 'single-harness'
      : opts.host === 'agy'
        ? 'host-native-plus-heavy-lanes'
        : 'external-lane-first';

  const nonCheap = available.filter(h => h !== 'opencode');
  const pickHarness = (tier: Tier, preferHost?: boolean): string => {
    if (preferHost) return opts.host;
    if (tier === 'cheap') {
      if (available.includes('opencode')) return 'opencode';
      return available.find(h => h !== opts.host) ?? opts.host;
    }
    const external = nonCheap.find(h => h !== opts.host);
    return external ?? opts.host;
  };

  const taskRouting: Record<string, Routing> = {};
  for (const [scopeName, scope] of Object.entries(registry.scopes)) {
    const primaryHarness = (scopeName === 'code_standard' && codeWorker) || pickHarness(scope.tier, scope.prefer_host);
    const primary: Choice = {
      harness: primaryHarness,
      model: resolveModel(primaryHarness, scope.tier, catalog),
      effort: scope.default_effort,
    };

    const fallbackPool = [
      ...(opts.secondaryHost && opts.secondaryHost !== primaryHarness ? [opts.secondaryHost] : []),
      ...available.filter(h => h !== primaryHarness && h !== opts.secondaryHost),
    ];

    const fallbacks: Choice[] = [];
    for (const h of fallbackPool) {
      if (h === 'opencode' && scope.tier !== 'cheap' && available.length > 1) continue;
      const model = resolveModel(h, scope.tier, catalog);
      if (!fallbacks.some(f => f.harness === h && f.model === model)) {
        fallbacks.push({ harness: h, model, effort: scope.default_effort });
      }
      if (fallbacks.length >= 2) break;
    }

    taskRouting[scopeName] = {
      primary,
      fallbacks,
      max_parallel: scope.max_parallel,
      tier: scope.tier,
      ...(scope.prefer_host ? { prefer_host: true } : {}),
      ...(scope.description ? { description: scope.description } : {}),
    };
  }

  if (taskRouting.raw_research) {
    taskRouting.raw_research = researchRoute(taskRouting.raw_research, available, catalog, confirmedOpenCodeCheapModel);
  }
  const implementer = taskRouting.code_standard?.primary;
  const review = taskRouting.blind_review;
  if (review && implementer && available.length >= 2) {
    const preferred = new Set([review.primary.harness, ...(opts.secondaryHost ? [opts.secondaryHost] : []), ...available]);
    preferred.delete(implementer.harness);
    const candidates = [...preferred].map(harness => ({
      harness,
      model: resolveModel(harness, review.tier, catalog),
      effort: review.primary.effort,
    }));
    const distinct = candidates.filter(choice => choice.model.toLowerCase() !== implementer.model.toLowerCase());
    const bound = distinct.filter(choice => !isUnboundModel(choice));
    review.primary = bound[0] ?? distinct[0] ?? candidates[0];
    review.fallbacks = bound.filter(choice => choice.harness !== review.primary.harness).slice(0, 2);
    if (isUnboundModel(review.primary) || isUnboundModel(implementer)) {
      review.adapted_note = 'Cross-model review: bind the missing model IDs and confirm the actual model families before review.';
    } else if (!distinct.length) {
      review.adapted_note = 'Cross-model review unavailable: reviewer and implementer resolve to the same model ID.';
    } else {
      review.adapted_note = 'Cross-model review: routed to a different harness and model ID. Confirm the actual model families before review.';
    }
  } else if (review) {
    review.adapted_note = 'Single-harness review: use a fresh session and a different model family when one is available.';
  }

  return {
    host: opts.host,
    ...(opts.secondaryHost ? { secondary_host: opts.secondaryHost } : {}),
    ...(preferredWorker ? { code_standard_harness: preferredWorker } : {}),
    host_mode: hostMode,
    proof_env: proofEnv,
    available_harnesses: available,
    context_policy: { ...registry.context_policy, ...(persona.context_policy ?? {}) },
    model_catalog: catalog,
    ...(confirmedOpenCodeCheapModel ? { opencode_confirmed_cheap_model: confirmedOpenCodeCheapModel } : {}),
    task_routing: taskRouting,
  };
}

function tomlValue(value: unknown): string {
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return `[${value.map(tomlValue).join(', ')}]`;
  if (value && typeof value === 'object') {
    return `{ ${Object.entries(value)
      .map(([key, v]) => `${key} = ${tomlValue(v)}`)
      .join(', ')} }`;
  }
  throw new Error('Unsupported TOML value');
}

export function renderLocalModelsToml(adapted: Adapted): string {
  const lines = [
    `host = ${tomlValue(adapted.host)}`,
    ...(adapted.secondary_host ? [`secondary_host = ${tomlValue(adapted.secondary_host)}`] : []),
    ...(adapted.code_standard_harness ? [`code_standard_harness = ${tomlValue(adapted.code_standard_harness)}`] : []),
    `host_mode = ${tomlValue(adapted.host_mode)}`,
    `proof_env = ${tomlValue(adapted.proof_env)}`,
    `available_harnesses = ${tomlValue(adapted.available_harnesses)}`,
    ...(adapted.opencode_confirmed_cheap_model ? [`opencode_confirmed_cheap_model = ${tomlValue(adapted.opencode_confirmed_cheap_model)}`] : []),
    `\n[context_policy]`,
    ...Object.entries(adapted.context_policy).map(([key, value]) => `${key} = ${tomlValue(value)}`),
    `\n[model_catalog]`,
    ...Object.entries(adapted.model_catalog).map(([key, value]) => `${key} = ${tomlValue(value)}`),
  ];
  for (const [name, item] of Object.entries(adapted.task_routing)) {
    lines.push(
      `\n[task_routing.${name}]`,
      ...Object.entries(item).map(([key, value]) => `${key} = ${tomlValue(value)}`)
    );
  }
  return `${lines.join('\n')}\n`;
}

export async function setup(options: {
  host?: string;
  available?: string;
  secondary?: string;
  models?: string;
  proofEnv?: string;
  home?: string;
  out?: string;
  codebaseSearch?: string;
  globalInstructions?: string;
  codeWorker?: string;
  laneAutoClean?: string;
  dryRun?: boolean;
  json?: boolean;
}): Promise<string> {
  let { host, available, secondary, proofEnv } = options;
  let searchMode = codebaseSearchMode(options.codebaseSearch);
  let instructions = options.globalInstructions === undefined ? undefined : globalInstructionsMode(options.globalInstructions);
  const out = options.out || defaultModelsLocalPath(options.home);
  let codeWorker = options.codeWorker;
  let savedCodeWorker: string | undefined;
  let savedModelCatalog: ModelCatalog | undefined;
  let savedOpenCodeCheapModel: string | undefined;
  if (existsSync(out)) {
    try {
      const existing = Bun.TOML.parse(readFileSync(out, 'utf8')) as Partial<Adapted>;
      if (typeof existing.code_standard_harness === 'string') savedCodeWorker = existing.code_standard_harness;
      savedModelCatalog = existing.model_catalog;
      savedOpenCodeCheapModel = existing.opencode_confirmed_cheap_model;
    } catch {
      // Setup can replace an older or invalid generated routing file.
    }
  }
  let laneAutoClean = options.laneAutoClean === undefined ? undefined : laneAutoCleanMode(options.laneAutoClean);
  const cwd = process.cwd();
  if (!host || !available) {
    if (options.json || !stdin.isTTY || !stdout.isTTY) throw new Error('Non-interactive setup requires --host and --available.');
    const detected = discoverHarnesses();
    const rl = createInterface({ input: stdin, output: stdout });
    try {
      host = host || (await rl.question(`Primary host [${detected[0] || 'claude'}]: `)).trim() || detected[0] || 'claude';
      secondary = secondary || (await rl.question('Secondary host (optional): ')).trim() || undefined;
      available =
        available ||
        (await rl.question(`Available harnesses, comma-separated [${detected.join(',')}]: `)).trim() ||
        detected.join(',');
      proofEnv =
        proofEnv ||
        (await rl.question('Default proof env [local-container | local-device | staging | custom] (local-container): ')).trim() ||
        'local-container';
      if (options.codebaseSearch === undefined) {
        const choice = (await rl.question('Codebase Search [skip | guide | install] (skip): ')).trim();
        searchMode = codebaseSearchMode(choice || undefined);
      }
      if (options.globalInstructions === undefined) {
        const choice = (await rl.question('Global EGO instructions [on | off] (keep current, initially off): ')).trim();
        if (choice) instructions = globalInstructionsMode(choice);
      }
      if (options.codeWorker === undefined) {
        const choice = (await rl.question('Standard code worker [auto | harness] (' + (savedCodeWorker || 'auto') + '): ')).trim();
        if (choice) codeWorker = choice;
      }
      if (laneAutoClean === undefined && inLaneRepository(cwd)) {
        const choice = (await rl.question('Auto-clean local Tier 4 lanes after parent push [on | off] (keep current, initially off): ')).trim();
        if (choice) laneAutoClean = laneAutoCleanMode(choice);
      }
    } finally {
      rl.close();
    }
  }

  let modelCatalog: ModelCatalog | undefined;
  if (options.models) {
    const raw = existsSync(options.models) ? readFileSync(options.models, 'utf8') : options.models;
    modelCatalog = JSON.parse(raw) as ModelCatalog;
  }

  const adapted = adaptTierlist({
    host,
    secondaryHost: secondary,
    availableHarnesses: available.split(','),
    modelCatalog,
    savedModelCatalog,
    savedOpenCodeCheapModel,
    codeWorker,
    savedCodeWorker,
    proofEnv,
    home: options.home,
  });
  const rendered = renderLocalModelsToml(adapted);
  const instructionChanges = instructions ? planGlobalInstructions(instructions, adapted.available_harnesses, projectRoot, options.home) : [];
  if (laneAutoClean !== undefined && !inLaneRepository(cwd)) throw new Error('Set lane auto-clean from inside the product Git checkout.');
  if (!options.dryRun) {
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, rendered);
    if (laneAutoClean !== undefined) setLaneAutoClean(cwd, laneAutoClean);
  }
  if (laneAutoClean !== undefined) {
    console.error((options.dryRun ? 'Would set' : 'Set') + ' Tier 4 lane auto-clean ' + (laneAutoClean ? 'on' : 'off') + ' for this repository.');
  }
  applyGlobalInstructions(instructionChanges, options.dryRun ?? false);
  configureCodebaseSearch(searchMode, options.dryRun ?? false, message => console.error(message));
  return options.json ? JSON.stringify(adapted, null, 2) : options.dryRun ? rendered : `Wrote ${out}`;
}
