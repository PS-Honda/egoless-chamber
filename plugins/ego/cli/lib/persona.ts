import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const repoRoot = join(import.meta.dir, '..', '..');

export type PersonaConfig = {
  workspace_root?: string;
  memory_root?: string;
  locale?: string;
  report_theme?: string;
  report_publish_dir?: string;
  report_base_url?: string;
  interaction_mode?: string;
  proof_env?: string;
  proof_note?: string;
  context_policy?: Record<string, number>;
  hosts?: { primary?: string; secondary?: string };
  policy?: {
    protected_branches?: string[];
    online_mcp_mode?: 'blocker' | 'ask' | 'allowed';
    online_mcp_prefixes?: string[];
    write_gate?: 'off' | 'ask' | 'block';
    route_gate?: 'off' | 'ask' | 'block';
    protected_branch_push?: 'off' | 'ask' | 'block';
    footer_gate?: 'on' | 'off';
  };
  delivery?: {
    pap_single_page?: boolean;
    pap_default_view?: string;
    reply_locale?: string;
  };
  model_catalog?: Record<string, Record<string, string>>;
};

export function egoHome(home = homedir(), env: NodeJS.ProcessEnv = process.env): string {
  const envHome = env.EGO_HOME?.trim();
  return envHome ? expandHome(envHome, home) : join(home, '.egoless-chamber');
}

/**
 * The environment that decides the ego directory of a call: an injected one as it is; else, when the caller
 * named a home, this process's without EGO_HOME, so that the named home wins; else this process's.
 */
export function scopedEnv(home?: string, env?: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  if (env) return env;
  if (home === undefined) return process.env;
  return Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toUpperCase() !== 'EGO_HOME'));
}

export function expandHome(value: string, home = homedir()): string {
  if (value === '~') return home;
  if (value.startsWith('~/') || value.startsWith('~\\')) return join(home, value.slice(2));
  return value;
}

export function loadPersona(home = homedir(), root: string | null = repoRoot, options: { env?: NodeJS.ProcessEnv; strict?: boolean } = {}): PersonaConfig {
  const candidates = [
    join(egoHome(home, options.env), 'persona.toml'),
    ...(root ? [join(root, 'registry', 'persona.local.toml')] : []),
  ];
  for (const path of candidates) {
    if (!options.strict && !existsSync(path)) continue;
    try {
      const parsed = Bun.TOML.parse(readFileSync(path, 'utf8'));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as PersonaConfig;
      }
      throw new Error('Expected a persona table.');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
      if (options.strict) throw error;
      return {};
    }
  }
  return {};
}

export function defaultWorkspaceRoot(home = homedir(), root = repoRoot, env: NodeJS.ProcessEnv = process.env): string {
  const persona = loadPersona(home, root, { env });
  if (typeof persona.workspace_root === 'string' && persona.workspace_root.trim()) {
    return expandHome(persona.workspace_root.trim(), home);
  }
  return join(egoHome(home, env), 'workspaces');
}

export function memoryLayout(home = homedir(), root = repoRoot): { memory: string; projects: string } {
  const persona = loadPersona(home, root);
  const configured = typeof persona.memory_root === 'string' ? persona.memory_root.trim() : '';
  const memory = configured ? expandHome(configured, home) : join(egoHome(home), 'memory');
  const legacy = join(home, '.agents');
  if (!configured && !existsSync(memory) && (existsSync(join(legacy, 'memory')) || existsSync(join(legacy, 'projects')))) {
    return { memory: join(legacy, 'memory'), projects: join(legacy, 'projects') };
  }
  return { memory, projects: join(memory, 'projects') };
}

export function defaultMemoryRoot(home = homedir(), root = repoRoot): string {
  return memoryLayout(home, root).memory;
}

export function defaultModelsLocalPath(home = homedir(), env: NodeJS.ProcessEnv = process.env): string {
  return join(egoHome(home, env), 'models.local.toml');
}
