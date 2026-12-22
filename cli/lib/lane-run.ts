import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { activeItemDir, recordRouteReceipt } from './active-item';
import { routes } from './route';
import { isUnboundModel, type Choice } from './setup';

export type LaneBriefValidation = {
  ok: boolean;
  errors: string[];
};

function stripHtmlComments(text: string): string {
  return text.replace(/<!--[\s\S]*?-->/g, '');
}

function sectionContent(markdown: string, headingRegex: RegExp): string {
  const lines = markdown.split(/\r?\n/);
  let capture = false;
  const body: string[] = [];
  for (const line of lines) {
    if (/^##\s+/.test(line)) {
      if (capture) break;
      if (headingRegex.test(line)) capture = true;
      continue;
    }
    if (capture) body.push(line);
  }
  return stripHtmlComments(body.join('\n')).trim();
}

function isPlaceholderOnly(value: string): boolean {
  const stripped = value.replace(/^[-*\d.)\s]+/, '').trim();
  return !stripped || /^<[^>]+>$/.test(stripped);
}

/** Validate that a lane brief defines locked acceptance criteria, exclusions, and safe negative claims. */
export function validateLaneBrief(text: string): LaneBriefValidation {
  const errors: string[] = [];
  const clean = stripHtmlComments(text).trim();
  if (!clean) {
    return { ok: false, errors: ['Lane brief is empty.'] };
  }

  const acBody = sectionContent(text, /^##\s+(?:Locked\s+)?Acceptance\s+criteria\b/i);
  const acItems = acBody
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(l => /^(?:[-*]|\d+[.)])\s+/.test(l) && !isPlaceholderOnly(l));
  if (!acBody || acItems.length === 0) {
    errors.push('Lane brief must include a "## Locked acceptance criteria" (or "## Acceptance criteria") section with at least one concrete criterion.');
  }

  const boundaryLine = clean
    .split(/\r?\n/)
    .find(l => /(?:Forbidden\s+paths(?:\s+and\s+unrequested\s+extras)?|Out[- ]of[- ]scope)\s*:/i.test(l));
  const outOfScopeSection = sectionContent(text, /^##\s+Out[- ]of[- ]scope\b/i);
  const boundaryValue = boundaryLine ? boundaryLine.replace(/^[^:]+:\s*/, '').trim() : outOfScopeSection;
  if (!boundaryValue || isPlaceholderOnly(boundaryValue)) {
    errors.push('Lane brief must specify Forbidden paths or Out-of-scope exclusions.');
  }

  const verifiedFacts = sectionContent(text, /^##\s+Verified\s+facts\b/i);
  if (verifiedFacts) {
    const negativeClaimRe = /\b(?:no\s+callers?|no\s+(?:live\s+)?(?:runtime\s+)?traffic|unused|not\s+called|never\s+called|no\s+references?|not\s+used|not\s+owned\s+by|no\s+owner)\b|ไม่มีผู้เรียก|ไม่มีคนเรียก|ไม่มีการใช้งาน|ไม่ได้ใช้งาน/i;
    for (const row of verifiedFacts.split(/\r?\n/)) {
      if (!negativeClaimRe.test(row)) continue;
      const trimmed = row.trim();
      const snippet = trimmed.length > 80 ? trimmed.slice(0, 77) + '...' : trimmed;
      if (trimmed.startsWith('|')) {
        const cells = trimmed.split('|').slice(1, -1).map(c => c.trim());
        const evidenceClass = cells[1] ?? '';
        if (!/^(?:`?(?:runtime|UNVERIFIED)`?)$/i.test(evidenceClass)) {
          errors.push(`Code-only negative claim in Verified facts must include runtime evidence or be tagged UNVERIFIED: "${snippet}".`);
          break;
        }
      } else if (!/\bUNVERIFIED\b/i.test(trimmed) && !/\[\s*runtime\s*\]|\bevidence\s*:\s*runtime\b/i.test(trimmed)) {
        errors.push(`Code-only negative claim in Verified facts must include runtime evidence or be tagged UNVERIFIED: "${snippet}".`);
        break;
      }
    }
  }

  return { ok: errors.length === 0, errors };
}

/** Build the non-interactive CLI invocation for a routed harness choice. */
export function buildHarnessCommand(choice: Choice, promptText: string): { command: string; args: string[] } {
  const effort = choice.effort || 'medium';
  switch (choice.harness) {
    case 'codex':
      return { command: 'codex', args: ['exec', '--model', choice.model, '-c', `model_reasoning_effort=${effort}`, promptText] };
    case 'claude':
      return { command: 'claude', args: ['-p', '--model', choice.model, '--effort', effort, promptText] };
    case 'kiro-cli':
      return { command: 'kiro-cli', args: ['chat', '--no-interactive', '--model', choice.model, promptText] };
    case 'opencode':
      return { command: 'opencode', args: ['run', '--model', choice.model, promptText] };
    case 'agy':
      return { command: 'agy', args: ['run', '--model', choice.model, promptText] };
    default:
      throw new Error(`Unsupported harness for ego lane run: ${choice.harness}`);
  }
}

export type LaneRunDryResult = {
  dryRun: true;
  scope: string;
  harness: string;
  model: string;
  effort?: string;
  briefPath: string;
  command: string;
  args: string[];
};

export type LaneRunResult = {
  dryRun?: false;
  scope: string;
  harness: string;
  model: string;
  effort?: string;
  exitCode: number;
  stdout: string;
  stderr: string;
  startedAt: string;
  finishedAt: string;
  elapsedSeconds: number;
};

export type LaneSpawner = (
  command: string,
  args: string[],
  options: { cwd: string; env: NodeJS.ProcessEnv; timeout?: number }
) => Pick<SpawnSyncReturns<string>, 'status' | 'stdout' | 'stderr' | 'error'>;

/** Validate a lane brief, resolve the configured route, and execute (or preview) a bounded lane. */
export function runLane(
  scope: string,
  options: {
    briefPath: string;
    cwd?: string;
    dryRun?: boolean;
    timeoutSec?: number;
    home?: string;
    configPath?: string;
    env?: NodeJS.ProcessEnv;
    spawner?: LaneSpawner;
  }
): LaneRunDryResult | LaneRunResult {
  if (!existsSync(options.briefPath)) {
    throw new Error(`Lane brief not found: ${options.briefPath}`);
  }
  const briefText = readFileSync(options.briefPath, 'utf8');
  const validation = validateLaneBrief(briefText);
  if (!validation.ok) {
    throw new Error(`Lane brief validation failed:\n- ${validation.errors.join('\n- ')}`);
  }

  const normalized = scope.replaceAll('-', '_');
  const routing = routes({ home: options.home, configPath: options.configPath })[normalized];
  if (!routing) throw new Error(`Unknown scope: ${scope}`);
  const choice = routing.primary;
  if (choice.harness === 'setup-required' || isUnboundModel(choice)) {
    throw new Error(`Scope ${normalized} is not bound to a verified model. Run ego setup first.`);
  }

  const { command, args } = buildHarnessCommand(choice, briefText);
  if (options.dryRun) {
    return {
      dryRun: true,
      scope: normalized,
      harness: choice.harness,
      model: choice.model,
      effort: choice.effort,
      briefPath: options.briefPath,
      command,
      args,
    };
  }

  const cwd = options.cwd ?? process.cwd();
  const env: NodeJS.ProcessEnv = { ...(options.env ?? process.env), EGO_LANE_DISPATCH: '1' };

  try {
    recordRouteReceipt(
      cwd,
      {
        scope: normalized,
        harness: choice.harness,
        fallbacks: routing.fallbacks.map(f => f.harness),
        model: choice.model,
        effort: choice.effort,
        at: new Date().toISOString(),
      },
      env
    );
  } catch {
    // Outside git or read-only gitDir should not abort lane execution.
  }

  const startedMs = Date.now();
  const startedAt = new Date(startedMs).toISOString();
  const timeoutMs = options.timeoutSec && options.timeoutSec > 0 ? options.timeoutSec * 1000 : undefined;

  const result = options.spawner
    ? options.spawner(command, args, { cwd, env, timeout: timeoutMs })
    : spawnSync(command, args, {
        cwd,
        env,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        ...(timeoutMs ? { timeout: timeoutMs } : {}),
      });

  const finishedMs = Date.now();
  const finishedAt = new Date(finishedMs).toISOString();
  const elapsedSeconds = Math.round(((finishedMs - startedMs) / 1000) * 100) / 100;
  const exitCode = result.status ?? 1;

  try {
    const activeDir = activeItemDir(cwd, env);
    if (activeDir && existsSync(activeDir)) {
      appendFileSync(
        join(activeDir, 'lanes.jsonl'),
        JSON.stringify({
          scope: normalized,
          harness: choice.harness,
          model: choice.model,
          effort: choice.effort,
          briefPath: options.briefPath,
          exitCode,
          startedAt,
          finishedAt,
          elapsedSeconds,
        }) + '\n'
      );
    }
  } catch {
    // Ledger logging failure should not mask lane output.
  }

  if (result.error) {
    throw new Error(`Lane launch failed (${command}): ${result.error.message}`);
  }

  return {
    scope: normalized,
    harness: choice.harness,
    model: choice.model,
    effort: choice.effort,
    exitCode,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
    startedAt,
    finishedAt,
    elapsedSeconds,
  };
}
