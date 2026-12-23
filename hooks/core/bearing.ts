import { existsSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { homedir } from 'node:os';
import { activeItemDir, evaluateItemGate, readItemState } from '../../cli/lib/active-item';
import { loadPersona, memoryLayout } from '../../cli/lib/persona';
import { resolveWorkspace } from '../../cli/lib/workspace-resolver';

export function workspacePointer(
  cwd: string,
  root?: string,
  home = homedir(),
  repo?: string
): string {
  const workspace = resolveWorkspace({ cwd, root, home, repo });
  const status = join(workspace.path, 'STATUS.md');
  const memory = join(memoryLayout(home).projects, workspace.name, 'memory', 'MEMORY.md');
  return `STATUS: ${status}${existsSync(memory) ? ` | MEMORY: ${memory}` : ''}`;
}

function formatDeliverySummary(home: string, env: NodeJS.ProcessEnv): string | undefined {
  const persona = loadPersona(home, undefined, { env });
  const parts: string[] = [];
  const locale = persona.delivery?.reply_locale ?? persona.locale;
  if (locale) parts.push(`locale=${locale}`);
  if (persona.report_theme) parts.push(`theme=${persona.report_theme}`);
  if (persona.delivery?.pap_single_page !== undefined) parts.push(`pap_single_page=${persona.delivery.pap_single_page}`);
  if (persona.delivery?.pap_default_view) parts.push(`pap_view=${persona.delivery.pap_default_view}`);
  if (persona.report_publish_dir) parts.push(`publish_dir=${persona.report_publish_dir}`);
  if (persona.report_base_url) parts.push(`base_url=${persona.report_base_url}`);
  return parts.length ? `DELIVERY: ${parts.join(' | ')}` : undefined;
}

/** Build the compact SessionStart / PostCompact operational anchor for the active harness. */
export function buildBearingContext(options: {
  cwd: string;
  root?: string;
  home?: string;
  repo?: string;
  source?: string;
  env?: NodeJS.ProcessEnv;
}): string {
  const home = options.home ?? homedir();
  const env = options.env ?? process.env;
  if (!options.source) {
    return workspacePointer(options.cwd, options.root, home, options.repo);
  }

  let activeDir: string | undefined;
  try {
    activeDir = activeItemDir(options.cwd, env);
  } catch {
    activeDir = undefined;
  }

  let statusLine: string;
  if (!options.root && !options.repo && activeDir && existsSync(activeDir) && basename(dirname(activeDir)) === 'items') {
    const wsPath = dirname(dirname(activeDir));
    const wsName = basename(wsPath);
    const status = join(wsPath, 'STATUS.md');
    const memory = join(memoryLayout(home).projects, wsName, 'memory', 'MEMORY.md');
    statusLine = `STATUS: ${status}${existsSync(memory) ? ` | MEMORY: ${memory}` : ''}`;
  } else {
    statusLine = workspacePointer(options.cwd, options.root, home, options.repo);
  }

  const lines = [statusLine];
  if (activeDir && existsSync(activeDir)) {
    const slug = basename(activeDir);
    const gate = evaluateItemGate(activeDir, { cwd: options.cwd, requireActive: false });
    const state = readItemState(activeDir);
    lines.push(
      `ACTIVE ITEM: ${slug} | Tier: ${gate.riskTier ?? 'unset'} | Stage: ${state?.stage ?? 'unset'} | Mode: ${state?.runMode ?? 'unset'} | Ball: ${state?.ballInCourt ?? 'unset'}`
    );
    const tierRail: Record<string, string> = {
      'Tier 1': 'TIER RAIL: Targeted fail-to-pass check only; skip extra docs and pressuring.',
      'Tier 2': 'TIER RAIL: Focused medium blind_review + ego item review required; 2 failed fix rounds -> ego route stuck_escalate.',
      'Tier 3': 'TIER RAIL: Pre-lock review + causal-inquiry/formal check + blind_review + runtime proof required.',
    };
    if (gate.riskTier && tierRail[gate.riskTier]) lines.push(tierRail[gate.riskTier]);
  }

  const delivery = formatDeliverySummary(home, env);
  if (delivery) lines.push(delivery);

  lines.push(
    'EGO RULES: Lead updates top-down (impact/status before details); route delegations via ego route / ego lane run; tag code-only negative claims UNVERIFIED until runtime-probed; treat external infra boundaries (LB/TLS/ingress/DNS/redirect) as Tier 3 minimum until probed; never push main/develop/release without owner approval; end checkpoints with 4-line Stage/Ball/Blocker/ETA footer.'
  );

  if (options.source === 'compact') {
    lines.push('POST-COMPACT: Context was compacted. Re-verify active item stage and follow EGO rules and delivery profile above before acting.');
  }

  return lines.join('\n');
}

if (import.meta.main) {
  try {
    const raw = await Bun.stdin.text();
    const input = raw.trim() ? JSON.parse(raw) : {};
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw new Error('Expected JSON object.');
    }
    const option = (name: string) => {
      const index = process.argv.indexOf(name);
      if (index < 0) return undefined;
      const value = process.argv[index + 1];
      if (!value || value.startsWith('--')) throw new Error(`${name} needs a value`);
      return value;
    };
    const rootArg = option('--workspace-root');
    const repo = option('--repo');
    const source = typeof input.source === 'string' ? input.source : undefined;
    if (process.argv.includes('--agy')) {
      const cwd = Array.isArray(input.workspacePaths) ? input.workspacePaths.find((path: unknown) => typeof path === 'string' && path) : undefined;
      const injectSteps = cwd ? [{ systemMessage: { systemMessage: buildBearingContext({ cwd, root: rootArg, repo, source }) } }] : [];
      console.log(JSON.stringify({ injectSteps }));
    } else {
      const cwd = typeof input.cwd === 'string' && input.cwd ? input.cwd : process.cwd();
      console.log(buildBearingContext({ cwd, root: rootArg, repo, source }));
    }
  } catch (error) {
    console.error(`Pointer failed: ${error}`);
    process.exitCode = 2;
  }
}
