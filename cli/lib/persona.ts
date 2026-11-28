import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const repoRoot = join(import.meta.dir, '..', '..');

export type PersonaConfig = {
  workspace_root?: string;
  memory_root?: string;
  locale?: string;
  report_theme?: string;
  interaction_mode?: string;
  context_policy?: Record<string, number>;
  hosts?: { primary?: string; secondary?: string };
  policy?: { protected_branches?: string[]; online_mcp_prefixes?: string[] };
  model_catalog?: Record<string, Record<string, string>>;
};

export function egoHome(home = homedir()): string {
  const envHome = process.env.EGO_HOME?.trim();
  return envHome ? expandHome(envHome, home) : join(home, '.egoless-chamber');
}

export function expandHome(value: string, home = homedir()): string {
  if (value === '~') return home;
  if (value.startsWith('~/') || value.startsWith('~\\')) return join(home, value.slice(2));
  return value;
}

export function loadPersona(home = homedir(), root = repoRoot): PersonaConfig {
  const candidates = [
    join(egoHome(home), 'persona.toml'),
    join(root, 'registry', 'persona.local.toml'),
  ];
  for (const path of candidates) {
    if (!existsSync(path)) continue;
    try {
      const parsed = Bun.TOML.parse(readFileSync(path, 'utf8'));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as PersonaConfig;
      }
    } catch {
      return {};
    }
  }
  return {};
}

export function defaultWorkspaceRoot(home = homedir(), root = repoRoot): string {
  const persona = loadPersona(home, root);
  if (typeof persona.workspace_root === 'string' && persona.workspace_root.trim()) {
    return expandHome(persona.workspace_root.trim(), home);
  }
  return join(egoHome(home), 'workspaces');
}

export function defaultMemoryRoot(home = homedir(), root = repoRoot): string {
  const persona = loadPersona(home, root);
  if (typeof persona.memory_root === 'string' && persona.memory_root.trim()) {
    return expandHome(persona.memory_root.trim(), home);
  }
  return join(egoHome(home), 'memory');
}

export function defaultModelsLocalPath(home = homedir()): string {
  return join(egoHome(home), 'models.local.toml');
}
