import { constants, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';
import { defaultModelsLocalPath, loadPersona, repoRoot, scopedEnv, type PersonaConfig } from './persona';
import { codebaseSearchMode, configureCodebaseSearch } from './codebase-search';
import { inLaneRepository, laneAutoCleanMode, setLaneAutoClean } from './lane';
import { applyGlobalInstructions, globalInstructionsMode, planGlobalInstructions } from './global-instructions';
import {
  findTool, loadFamilies, matchFamily, MODEL_TIERS, refreshModels, resolveModel, TOOL_DEFAULT,
  type Families, type Lister, type ModelCache, type ModelCatalog, type Resolved, type Tier,
} from './models';

export type { ModelCatalog, Tier } from './models';
export const SUPPORTED_HARNESSES = ['claude', 'codex', 'agy', 'grok', 'kiro-cli', 'opencode'] as const;
export const PROOF_ENVS = ['local-container', 'local-device', 'staging', 'custom'] as const;
export type ProofEnv = (typeof PROOF_ENVS)[number];
export type Choice = { harness: string; model: string; effort: string };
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
/** The choices kept in models.local.toml. Routes are computed from them at each call. */
export type LocalConfig = {
  host: string;
  secondary_host?: string;
  code_standard_harness?: string;
  proof_env?: string;
  available_harnesses: string[];
  model_overrides: ModelCatalog;
};
export type Adapted = { host_mode: string; task_routing: Record<string, Routing> };
type Saved = Record<string, unknown>;

export function discoverHarnesses(env: NodeJS.ProcessEnv = process.env): string[] {
  return SUPPORTED_HARNESSES.filter(name => findTool(name, env));
}

function detectHost(env: NodeJS.ProcessEnv, among: readonly string[] = SUPPORTED_HARNESSES): string {
  if (env.CLAUDECODE && among.includes('claude')) return 'claude';
  const host = discoverHarnesses(env).find(name => among.includes(name)) ?? (among === SUPPORTED_HARNESSES ? undefined : among[0]);
  if (!host) {
    throw new Error(`No supported tool found on PATH. Install one of: ${SUPPORTED_HARNESSES.join(', ')}, or run ego setup --host <tool>.`);
  }
  return host;
}

export function loadScopesRegistry(root = repoRoot): ScopesRegistry {
  return Bun.TOML.parse(readFileSync(join(root, 'registry', 'scopes.toml'), 'utf8')) as ScopesRegistry;
}

/** The old format stored computed routes and a model catalog beside the choices. */
const isOldFormat = (saved: Saved) => saved.task_routing !== undefined || saved.model_catalog !== undefined;

const savedCatalog = (saved: Saved): ModelCatalog =>
  ((isOldFormat(saved) ? saved.model_catalog : saved.model_overrides) ?? {}) as ModelCatalog;

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined);

/** Choices from either format. For the old one, `dropped` says which catalog entries are not carried over. */
function readChoices(saved: Saved, families: Families, cache: ModelCache, persona: ModelCatalog = {}) {
  const dropped: string[] = [];
  const old = isOldFormat(saved);
  const overrides = { ...(saved.model_overrides as ModelCatalog | undefined) };
  const available = Array.isArray(saved.available_harnesses)
    ? saved.available_harnesses.filter((name): name is string => (SUPPORTED_HARNESSES as readonly unknown[]).includes(name))
    : [];
  const choices = {
    host: text(saved.host),
    secondary_host: text(saved.secondary_host),
    code_standard_harness: text(saved.code_standard_harness),
    proof_env: text(saved.proof_env),
    available_harnesses: available.length ? available : undefined,
    model_overrides: overrides,
  };
  if (old) {
    for (const [tool, entry] of Object.entries(savedCatalog(saved))) {
      for (const [tier, value] of Object.entries(entry ?? {})) {
        const model = text(value);
        if (!model) continue;
        const label = `${tool} ${tier} ${model}`;
        if (tier !== 'cheap' && tier !== 'mid') {
          dropped.push(`${label} (${tier === 'lead' ? "lead is now the tool's own default" : 'this tier no longer exists'})`);
          continue;
        }
        if (overrides[tool]?.[tier]) {
          dropped.push(`${label} (model_overrides defines it)`);
          continue;
        }
        const family = families[tool];
        const ids = cache[tool]?.ids;
        const current = family?.[tier] && (family.list ? matchFamily(family[tier]!, ids ?? []) : family[tier]);
        if (text(persona[tool]?.[tier])) dropped.push(`${label} (persona defines it)`);
        else if (model === current) dropped.push(`${label} (the family gives the same model)`);
        else if (ids && !ids.includes(model)) dropped.push(`${label} (no longer in the ${tool} model list)`);
        // The old format could only name versions, so an older one of the family was a snapshot, not a choice.
        else if (family?.list && family[tier] && matchFamily(family[tier]!, [model])) dropped.push(`${label} (older version of the family; now follows the newest)`);
        else overrides[tool] = { ...overrides[tool], [tier]: model };
      }
    }
    dropped.push('task_routing (routes are now computed at each call)');
    if (saved.opencode_confirmed_cheap_model) dropped.push('opencode_confirmed_cheap_model (no confirmation step any more)');
  }
  return { choices, dropped };
}

/** For the old format: each saved choice that the new file holds, and each that a flag replaced. */
function migrationReport(choices: ReturnType<typeof readChoices>['choices'], config: LocalConfig) {
  const kept: string[] = [];
  const replaced: string[] = [];
  const show = (value: unknown) => (Array.isArray(value) ? value.join(',') : String(value));
  for (const key of ['host', 'secondary_host', 'code_standard_harness', 'proof_env', 'available_harnesses'] as const) {
    const before = choices[key];
    if (!before) continue;
    if (show(config[key]) === show(before)) kept.push(`${key} ${show(before)}`);
    else replaced.push(`${key} ${show(before)} (replaced)`);
  }
  for (const [tool, entry] of Object.entries(choices.model_overrides)) {
    for (const [tier, model] of Object.entries(entry) as Array<[Tier, string]>) {
      if (config.model_overrides[tool]?.[tier] === model) kept.push(`${tool} ${tier} ${model} as an override`);
      else replaced.push(`${tool} ${tier} ${model} (replaced)`);
    }
  }
  return { kept, replaced };
}

export type SettingsOptions = {
  root?: string;
  home?: string;
  env?: NodeJS.ProcessEnv;
  configPath?: string;
  lister?: Lister;
  now?: Date;
  /** List again even when the cached list is recent. */
  force?: boolean;
};

/** The effective choices of this machine and a model for each tool and tier. Works without any file. */
export function loadSettings(options: SettingsOptions = {}) {
  const root = options.root ?? repoRoot;
  const home = options.home ?? homedir();
  const env = scopedEnv(options.home, options.env);
  const path = [
    ...(options.configPath ? [options.configPath] : []),
    defaultModelsLocalPath(home, env),
    join(root, 'registry', 'models.local.toml'),
  ].find(candidate => existsSync(candidate));
  const saved = path ? Bun.TOML.parse(readFileSync(path, 'utf8')) as Saved : {};
  const families = loadFamilies(root);
  const persona: PersonaConfig = loadPersona(home, root, { env });
  const host = text(saved.host);
  const tools = Array.isArray(saved.available_harnesses) && saved.available_harnesses.length
    ? saved.available_harnesses as string[]
    : [host ?? detectHost(env)];
  const cache = refreshModels({
    tools, families, home, env,
    overrides: [persona.model_catalog as ModelCatalog, savedCatalog(saved)],
    force: options.force, lister: options.lister, now: options.now,
  });
  const { choices } = readChoices(saved, families, cache, persona.model_catalog as ModelCatalog);
  const available = choices.available_harnesses ?? tools;
  const config: LocalConfig = {
    ...choices,
    host: choices.host ?? detectHost(env, available),
    available_harnesses: available,
  };
  const context = { families, persona: persona.model_catalog as ModelCatalog, local: config.model_overrides, cache };
  return {
    path,
    old: isOldFormat(saved),
    config,
    persona,
    families,
    cache,
    resolve: (tool: string, tier: Tier) => resolveModel(tool, tier, context),
  };
}

export function adaptTierlist(opts: {
  host: string;
  secondaryHost?: string;
  availableHarnesses: string[];
  codeWorker?: string;
  resolve: (harness: string, tier: Tier) => Resolved;
  root?: string;
}): Adapted {
  const available = [...new Set(opts.availableHarnesses.map(h => h.trim()).filter(Boolean))];
  if (!available.length || available.some(h => !(SUPPORTED_HARNESSES as readonly string[]).includes(h))) {
    throw new Error(`Provide available harnesses: ${SUPPORTED_HARNESSES.join(', ')}.`);
  }
  if (!available.includes(opts.host)) throw new Error('The host must be an available harness.');
  if (opts.secondaryHost && !available.includes(opts.secondaryHost)) {
    throw new Error('The secondary host must be an available harness.');
  }

  const registry = loadScopesRegistry(opts.root);
  // A saved worker that is not available is kept in the file and not used.
  const codeWorker = opts.codeWorker && available.includes(opts.codeWorker) ? opts.codeWorker : undefined;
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
      const order = [...available.filter(h => h === 'opencode'), ...available.filter(h => h !== 'opencode' && h !== opts.host), opts.host];
      // A tool without a known cheap model would run its default, which can be its dearest one.
      return order.find(h => !opts.resolve(h, tier).reason) ?? order[0];
    }
    const external = nonCheap.find(h => h !== opts.host);
    return external ?? opts.host;
  };

  const taskRouting: Record<string, Routing> = {};
  for (const [scopeName, scope] of Object.entries(registry.scopes)) {
    const choose = (harness: string): Choice =>
      ({ harness, model: opts.resolve(harness, scope.tier).model, effort: scope.default_effort });
    const primaryHarness = (scopeName === 'code_standard' && codeWorker) || pickHarness(scope.tier, scope.prefer_host);

    const fallbackPool = [
      ...(opts.secondaryHost && opts.secondaryHost !== primaryHarness ? [opts.secondaryHost] : []),
      ...available.filter(h => h !== primaryHarness && h !== opts.secondaryHost),
    ];
    const fallbacks = fallbackPool
      .filter(h => h !== 'opencode' || scope.tier === 'cheap')
      .slice(0, 2)
      .map(choose);

    const { reason } = opts.resolve(primaryHarness, scope.tier);
    taskRouting[scopeName] = {
      primary: choose(primaryHarness),
      fallbacks,
      max_parallel: scope.max_parallel,
      tier: scope.tier,
      ...(scope.prefer_host ? { prefer_host: true } : {}),
      ...(scope.description ? { description: scope.description } : {}),
      ...(reason ? { adapted_note: `${primaryHarness} ${scope.tier}: ${reason}; using the tool's own default model.` } : {}),
    };
  }

  const implementer = taskRouting.code_standard?.primary;
  const review = taskRouting.blind_review;
  if (review && implementer) {
    let note = 'Single-harness review: use a fresh session and a different model family when one is available.';
    if (available.length >= 2) {
      const preferred = new Set([review.primary.harness, ...(opts.secondaryHost ? [opts.secondaryHost] : []), ...available]);
      preferred.delete(implementer.harness);
      const candidates = [...preferred].map(harness =>
        ({ harness, model: opts.resolve(harness, review.tier).model, effort: review.primary.effort }));
      const named = (c: Choice) => c.model !== TOOL_DEFAULT;
      const distinct = candidates
        .filter(c => !named(c) || c.model.toLowerCase() !== implementer.model.toLowerCase())
        .sort((a, b) => Number(named(b)) - Number(named(a)));
      review.primary = distinct[0] ?? candidates[0];
      review.fallbacks = distinct.filter(c => c.harness !== review.primary.harness).slice(0, 2);
      note = distinct.length
        ? 'Cross-model review: routed to a different harness. Confirm the actual model families before review.'
        : 'Cross-model review unavailable: reviewer and implementer resolve to the same model ID.';
    }
    const { reason } = opts.resolve(review.primary.harness, review.tier);
    review.adapted_note = reason
      ? `${note} ${review.primary.harness} ${review.tier}: ${reason}; using the tool's own default model.`
      : note;
  }

  return { host_mode: hostMode, task_routing: taskRouting };
}

const tomlKey = (key: string) => (/^[A-Za-z0-9_-]+$/.test(key) ? key : JSON.stringify(key));

export function renderLocalModelsToml(config: LocalConfig): string {
  const lines = [
    '# Your choices only. Models and routes are computed at each call (see `ego tierlist`).',
    `host = ${JSON.stringify(config.host)}`,
    ...(config.secondary_host ? [`secondary_host = ${JSON.stringify(config.secondary_host)}`] : []),
    ...(config.code_standard_harness ? [`code_standard_harness = ${JSON.stringify(config.code_standard_harness)}`] : []),
    ...(config.proof_env ? [`proof_env = ${JSON.stringify(config.proof_env)}`] : []),
    `available_harnesses = ${JSON.stringify(config.available_harnesses)}`,
  ];
  for (const [tool, entry] of Object.entries(config.model_overrides)) {
    lines.push(
      `\n[model_overrides.${tomlKey(tool)}]`,
      ...Object.entries(entry).map(([tier, model]) => `${tomlKey(tier)} = ${JSON.stringify(model)}`)
    );
  }
  return `${lines.join('\n')}\n`;
}

/** OpenCode names a model `provider/model`; anything else given by hand is refused. */
function checkOpenCodeModel(model: string) {
  if (model !== TOOL_DEFAULT && !/^[a-z0-9][a-z0-9_.-]*\/[a-z0-9][a-z0-9._:/-]*$/i.test(model)) {
    throw new Error(`Use the full provider/model ID for OpenCode, not "${model}".`);
  }
}

function parseModelsOption(value: string): ModelCatalog {
  const parsed = JSON.parse(existsSync(value) ? readFileSync(value, 'utf8') : value) as ModelCatalog;
  for (const [tool, entry] of Object.entries(parsed ?? {})) {
    for (const [tier, model] of Object.entries(entry ?? {})) {
      if (!(MODEL_TIERS as readonly string[]).includes(tier)) {
        throw new Error(`--models takes the tiers ${MODEL_TIERS.join(', ')}; "${tier}" is not one of them.`);
      }
      if (!text(model)) throw new Error(`--models needs a model ID for ${tier}.`);
      if (tool === 'opencode') checkOpenCodeModel(model);
    }
  }
  return parsed;
}

/** First free name for a copy of the previous settings file; an existing backup is never overwritten. */
function backupPath(path: string): string {
  let candidate = `${path}.bak`;
  for (let i = 1; existsSync(candidate); i++) candidate = `${path}.bak.${i}`;
  return candidate;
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
  env?: NodeJS.ProcessEnv;
  lister?: Lister;
}): Promise<string> {
  const searchMode = codebaseSearchMode(options.codebaseSearch);
  const instructions = options.globalInstructions === undefined ? undefined : globalInstructionsMode(options.globalInstructions);
  const laneAutoClean = options.laneAutoClean === undefined ? undefined : laneAutoCleanMode(options.laneAutoClean);
  const flagModels = options.models ? parseModelsOption(options.models) : {};
  const home = options.home ?? homedir();
  const env = scopedEnv(options.home, options.env);
  const out = options.out || defaultModelsLocalPath(home, env);
  let saved: Saved = {};
  let unreadable = false;
  if (existsSync(out)) {
    try {
      saved = Bun.TOML.parse(readFileSync(out, 'utf8')) as Saved;
    } catch {
      unreadable = true;
    }
  }

  const families = loadFamilies(repoRoot);
  const persona = loadPersona(home, repoRoot, { env });
  const flagAvailable = options.available?.split(',').map(h => h.trim()).filter(Boolean);
  const savedAvailable = readChoices(saved, families, {}).choices.available_harnesses;
  const known = flagAvailable ?? savedAvailable;
  const host = options.host ?? text(saved.host) ?? detectHost(env, known);
  // A host named by flag joins the saved list; otherwise only the host is used.
  const available = flagAvailable ?? [...new Set([...(savedAvailable ?? []), host])];

  const cache = refreshModels({
    tools: [...available, ...(isOldFormat(saved) ? Object.keys(savedCatalog(saved)) : [])],
    overrides: [persona.model_catalog as ModelCatalog, savedCatalog(saved), flagModels],
    families, home, env, force: true, write: !options.dryRun, lister: options.lister,
  });
  const { choices, dropped } = readChoices(saved, families, cache, persona.model_catalog as ModelCatalog);

  const overrides: ModelCatalog = { ...choices.model_overrides };
  for (const [tool, entry] of Object.entries(flagModels)) overrides[tool] = { ...overrides[tool], ...entry };
  const proofEnv = options.proofEnv?.trim() || choices.proof_env || persona.proof_env?.trim() || 'local-container';
  if (!(PROOF_ENVS as readonly string[]).includes(proofEnv)) {
    throw new Error(`Invalid proof environment: ${proofEnv}. Choose: ${PROOF_ENVS.join(', ')}.`);
  }
  if (options.codeWorker && options.codeWorker !== 'auto' && !available.includes(options.codeWorker)) {
    throw new Error('The code worker must be an available harness.');
  }
  const codeWorker = options.codeWorker === 'auto' ? undefined : (options.codeWorker ?? choices.code_standard_harness);
  // A saved secondary host that is not in use stays in the file; routing leaves it out.
  const secondary = options.secondary ?? choices.secondary_host;

  const config: LocalConfig = {
    host,
    ...(secondary ? { secondary_host: secondary } : {}),
    ...(codeWorker ? { code_standard_harness: codeWorker } : {}),
    proof_env: proofEnv,
    available_harnesses: [...new Set(available)],
    model_overrides: overrides,
  };
  const context = { families, persona: persona.model_catalog as ModelCatalog, local: overrides, cache };
  const resolve = (tool: string, tier: Tier) => resolveModel(tool, tier, context);
  const adapted = adaptTierlist({ host, secondaryHost: options.secondary ?? (secondary && available.includes(secondary) ? secondary : undefined),
    availableHarnesses: config.available_harnesses, codeWorker, resolve });
  // Overrides from the file or persona were given by hand too.
  if (codeWorker === 'opencode' && available.includes('opencode')) checkOpenCodeModel(resolve('opencode', 'mid').model);

  const instructionChanges = instructions ? planGlobalInstructions(instructions, config.available_harnesses, repoRoot, options.home, options.env) : [];
  const cwd = process.cwd();
  if (laneAutoClean !== undefined && !inLaneRepository(cwd)) throw new Error('Set lane auto-clean from inside the product Git checkout.');
  const backup = isOldFormat(saved) || unreadable ? backupPath(out) : undefined;
  if (!options.dryRun) {
    mkdirSync(dirname(out), { recursive: true });
    if (backup) copyFileSync(out, backup, constants.COPYFILE_EXCL);
    writeFileSync(out, renderLocalModelsToml(config));
    if (laneAutoClean !== undefined) setLaneAutoClean(cwd, laneAutoClean);
  }
  if (laneAutoClean !== undefined) {
    console.error((options.dryRun ? 'Would set' : 'Set') + ' Tier 4 lane auto-clean ' + (laneAutoClean ? 'on' : 'off') + ' for this repository.');
  }
  applyGlobalInstructions(instructionChanges, options.dryRun ?? false);
  configureCodebaseSearch(searchMode, options.dryRun ?? false, message => console.error(message));

  const migrated = isOldFormat(saved) ? migrationReport(choices, config) : { kept: [], replaced: [] };
  const kept = migrated.kept;
  dropped.push(...migrated.replaced);
  const models = Object.fromEntries(config.available_harnesses.map(tool =>
    [tool, Object.fromEntries(MODEL_TIERS.map(tier => [tier, resolve(tool, tier).model]))]));
  if (options.json) {
    return JSON.stringify({ ...config, ...adapted, models, ...(backup ? { backup, kept, dropped } : {}) }, null, 2);
  }
  const unused = discoverHarnesses(env).filter(tool => !config.available_harnesses.includes(tool));
  return [
    `Host: ${host}`,
    `Tools in use: ${config.available_harnesses.join(', ')}`,
    ...(unused.length
      ? [`Found but not used: ${unused.join(', ')}. To use them: ego setup --available ${[...config.available_harnesses, ...unused].join(',')}`]
      : []),
    ...config.available_harnesses.map(tool => `Models for ${tool}: ` + MODEL_TIERS.map(tier => {
      const { model, reason } = resolve(tool, tier);
      return `${tier} ${model}${reason ? ` (${reason})` : ''}`;
    }).join(', ')),
    ...(backup
      ? [unreadable ? 'The previous settings file could not be read.' : 'The previous settings file has the old format.',
        `${options.dryRun ? 'Would back it up' : 'Backup'}: ${backup}`]
      : []),
    ...kept.map(line => `Kept: ${line}`),
    ...dropped.map(line => `Dropped: ${line}`),
    "Optional: --models '{\"<tool>\":{\"mid\":\"<id>\"}}', --code-worker <tool>, --proof-env <env>, --codebase-search guide|install, --global-instructions on, --lane-auto-clean on",
    `${options.dryRun ? 'Would write' : 'Wrote'} ${out}`,
  ].join('\n');
}
