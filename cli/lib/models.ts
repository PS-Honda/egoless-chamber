import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { writeJsonAtomic } from './active-item';
import { egoHome } from './persona';

/** Model string for "whatever the tool itself runs by default". Hints and commands leave the model flag out. */
export const TOOL_DEFAULT = 'default';
export const MODEL_TIERS = ['cheap', 'mid', 'lead'] as const;
export type Tier = (typeof MODEL_TIERS)[number];
export type ModelCatalog = Record<string, Partial<Record<Tier, string>>>;
export type Family = { list?: string[]; cheap?: string; mid?: string };
export type Families = Record<string, Family>;
export type CacheEntry = {
  at: string;
  failed?: boolean;
  ids?: string[];
  resolved?: { cheap?: string; mid?: string };
  change?: { tier: Tier; from: string; to: string; at: string };
};
export type ModelCache = Record<string, CacheEntry>;
/** Returns the output of a tool's list command, or null when it could not be run. */
export type Lister = (command: string[], env: NodeJS.ProcessEnv, cwd: string) => string | null;
export type Resolved = { model: string; source: string; reason?: 'no family known' | 'model list not available' | 'no match' };

const DAY = 24 * 60 * 60 * 1000;

export const findTool = (name: string, env: NodeJS.ProcessEnv, cwd?: string): string | null =>
  Bun.which(name, { PATH: env.PATH ?? env.Path ?? '', ...(cwd ? { cwd } : {}) });

export function loadFamilies(root: string): Families {
  return Bun.TOML.parse(readFileSync(join(root, 'registry', 'model-families.toml'), 'utf8')) as Families;
}

export const runList: Lister = (command, env, cwd) => {
  const executable = findTool(command[0], env, cwd);
  if (!executable) return null;
  try {
    const result = Bun.spawnSync([executable, ...command.slice(1)], { env: cwd ? { ...env, PWD: cwd } : env, cwd, stdin: 'ignore', stdout: 'pipe', stderr: 'ignore', timeout: 15_000 });
    return result.success ? result.stdout.toString() : null;
  } catch {
    return null;
  }
};

/**
 * Model ids from JSON `{models: [...]}`, from `<id>\t<label>` lines, or from one `provider/model` per line.
 * Any other text gives none: a tool can exit 0 after printing only a message.
 */
export function parseModelList(text: string): string[] {
  const trimmed = text.replace(/^\uFEFF/, '').trim();
  let ids: unknown[];
  if (trimmed.startsWith('{')) {
    try {
      const { models } = JSON.parse(trimmed) as { models?: Array<Record<string, unknown>> };
      ids = (models ?? [])
        .filter(m => m.visibility === undefined || m.visibility === 'list')
        .map(m => m.slug ?? m.model_id ?? m.id ?? m.model_name);
    } catch {
      return [];
    }
  } else {
    const lines = trimmed.split(/\r?\n/);
    const tabbed = lines.filter(line => line.includes('\t'));
    ids = tabbed.length
      ? tabbed.map(line => line.split('\t')[0].trim())
      : lines.map(line => line.trim()).filter(line => line.includes('/') && !line.includes('://'));
  }
  return [...new Set(ids.filter((id): id is string => typeof id === 'string' && /^\S+$/.test(id)))];
}

/** Newest id that fits the pattern; a name without a version only when no versioned one fits. */
export function matchFamily(pattern: string, ids: string[]): string | undefined {
  const source = pattern
    .split(/(-?\{version\})/)
    .map(part => part.endsWith('{version}')
      ? `(?:${part.startsWith('-') ? '-' : ''}(\\d+(?:[.-]\\d+)*))?`
      : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('');
  const matches = ids.flatMap(id => {
    const match = new RegExp(`^${source}$`).exec(id);
    return match ? [{ id, version: match[1]?.split(/[.-]/).map(Number) ?? [] }] : [];
  });
  const newer = (a: number[], b: number[]) => {
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      const diff = (a[i] ?? -1) - (b[i] ?? -1);
      if (diff) return diff;
    }
    return 0;
  };
  return matches.sort((a, b) => newer(b.version, a.version))[0]?.id;
}

const cachePath = (home: string, env: NodeJS.ProcessEnv) => join(egoHome(home, env), 'models.cache.json');

/** A listing runs in the ego directory or else the home, never in a project whose own settings or plugins a tool would load. */
function listingDir(dir: string, home: string, create: boolean): string {
  try {
    if (create) mkdirSync(dir, { recursive: true });
    return existsSync(dir) ? dir : home;
  } catch {
    return home;
  }
}

function readCache(path: string): ModelCache {
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as ModelCache : {};
  } catch {
    return {};
  }
}

/**
 * The model list cache, listed again for those of `tools` that have a family pattern or an override to check
 * and whose last try is over a day old (`force`: always). A family that now gives another model is reported.
 */
export function refreshModels(options: {
  tools: string[];
  overrides: ModelCatalog[];
  families: Families;
  home: string;
  env: NodeJS.ProcessEnv;
  force?: boolean;
  write?: boolean;
  lister?: Lister;
  now?: Date;
  report?: (line: string) => void;
}): ModelCache {
  const path = cachePath(options.home, options.env);
  const cache = readCache(path);
  const now = options.now ?? new Date();
  let changed = false;
  for (const tool of new Set(options.tools)) {
    const family = options.families[tool];
    if (!family?.list || !(family.cheap || family.mid || options.overrides.some(catalog => catalog?.[tool]))) continue;
    const old = cache[tool];
    if (!options.force && old && now.getTime() - Date.parse(old.at) <= DAY) continue;
    const cwd = listingDir(egoHome(options.home, options.env), options.home, options.write !== false);
    const output = (options.lister ?? runList)(family.list, options.env, cwd);
    const listed = output === null ? [] : parseModelList(output);
    const entry: CacheEntry = { ...old, at: now.toISOString(), failed: !listed.length };
    changed = true;
    cache[tool] = entry;
    if (!listed.length) continue;
    entry.ids = listed;
    for (const tier of ['cheap', 'mid'] as const) {
      const pattern = family[tier];
      if (!pattern) continue;
      const to = matchFamily(pattern, listed) ?? TOOL_DEFAULT;
      const from = old?.resolved?.[tier];
      entry.resolved = { ...entry.resolved, [tier]: to };
      if (from && from !== to) {
        entry.change = { tier, from, to, at: entry.at };
        (options.report ?? console.error)(`${tool} ${tier}: ${from} -> ${to}`);
      }
    }
  }
  if (changed && options.write !== false) {
    try {
      writeJsonAtomic(path, cache);
    } catch {
      // A read-only home must not stop routing; the next call lists again.
    }
  }
  return cache;
}

/** First hit wins: local override, persona override, lead = the tool's default, family, the tool's default. */
export function resolveModel(
  tool: string,
  tier: Tier,
  context: { families: Families; persona?: ModelCatalog; local?: ModelCatalog; cache: ModelCache }
): Resolved {
  for (const [catalog, source] of [[context.local, 'local override'], [context.persona, 'persona override']] as const) {
    const model = catalog?.[tool]?.[tier];
    if (typeof model === 'string' && model.trim()) return { model: model.trim(), source };
  }
  if (tier === 'lead') return { model: TOOL_DEFAULT, source: 'tool default' };
  const family = context.families[tool];
  const pattern = family?.[tier];
  const fallback = (reason: NonNullable<Resolved['reason']>): Resolved => ({ model: TOOL_DEFAULT, source: 'tool default', reason });
  if (!pattern) return fallback('no family known');
  if (!family.list) return { model: pattern, source: 'family alias' };
  const ids = context.cache[tool]?.ids;
  if (!ids?.length) return fallback('model list not available');
  const model = matchFamily(pattern, ids);
  return model ? { model, source: 'newest in list' } : fallback('no match');
}
