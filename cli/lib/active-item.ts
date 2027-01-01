import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { egoHome } from './persona';
import { reviewSectionLines } from './report-markdown';

export function worktreeGitDir(cwd: string): string | undefined {
  const git = spawnSync('git', ['-C', cwd, 'rev-parse', '--is-inside-work-tree', '--absolute-git-dir'], { encoding: 'utf8' });
  if (git.status !== 0) return undefined;
  // The first line is a boolean. The directory can contain newlines on POSIX.
  const inside = /^true\r?\n/.exec(git.stdout);
  if (!inside) return undefined;
  return realpathSync(git.stdout.slice(inside[0].length).replace(process.platform === 'win32' ? /\r?\n$/ : /\n$/, ''));
}

function bindingPath(gitDir: string, env: NodeJS.ProcessEnv = process.env): string {
  const home = resolve(egoHome(undefined, env));
  const key = createHash('sha256').update(process.platform === 'win32' ? home.toLowerCase() : home).digest('hex');
  // Git removes the binding with the worktree metadata, even when a new worktree reuses the path.
  return join(gitDir, 'egoless-chamber', 'active-items', key + '.json');
}

export function writeJsonAtomic(path: string, data: unknown): void {
  const temporary = path + '.' + randomUUID() + '.tmp';
  mkdirSync(dirname(path), { recursive: true });
  try {
    writeFileSync(temporary, JSON.stringify(data, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    renameSync(temporary, path);
  } finally {
    rmSync(temporary, { force: true });
  }
}

export function setActiveItem(gitDir: string, itemDir: string, env: NodeJS.ProcessEnv = process.env): void {
  writeJsonAtomic(bindingPath(gitDir, env), { itemDir: realpathSync(itemDir) });
}

export function clearActiveItem(gitDir: string, env: NodeJS.ProcessEnv = process.env): void {
  rmSync(bindingPath(gitDir, env), { force: true });
}

export function activeItemDir(cwd: string, env: NodeJS.ProcessEnv = process.env): string | undefined {
  const gitDir = worktreeGitDir(cwd);
  if (!gitDir) return undefined;
  let text: string;
  try {
    text = readFileSync(bindingPath(gitDir, env), 'utf8');
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') return undefined;
    throw error;
  }
  const binding: unknown = JSON.parse(text);
  if (!binding || typeof binding !== 'object' || !('itemDir' in binding) ||
      typeof binding.itemDir !== 'string' || !isAbsolute(binding.itemDir)) {
    throw new Error('Invalid active item binding. Run ego item activate to replace it or ego item deactivate to clear it.');
  }
  return binding.itemDir;
}

export function activeReport(cwd: string, env: NodeJS.ProcessEnv = process.env): string | undefined {
  const dir = activeItemDir(cwd, env);
  return dir ? join(dir, 'REPORT.md') : undefined;
}

export type RiskTier = 'Tier 1' | 'Tier 2' | 'Tier 3';

function stripComments(markdown: string): string {
  return markdown.replace(/<!--[\s\S]*?-->/g, '');
}

function sectionBody(markdown: string, heading: string): string {
  const match = new RegExp(`^##\\s+${heading}\\s*\\r?\\n([\\s\\S]*?)(?=^##\\s+|(?![\\s\\S]))`, 'im').exec(markdown);
  return match ? stripComments(match[1]).trim() : '';
}

export function evaluateItemGate(
  itemDir: string,
  options: { cwd?: string; requireActive?: boolean; env?: NodeJS.ProcessEnv } = {}
): { ok: boolean; riskTier?: RiskTier; reasons: string[] } {
  const reasons: string[] = [];
  const specPath = join(itemDir, 'SPEC.md');
  let specText = '';
  let riskTier: RiskTier | undefined;

  if (!existsSync(specPath)) {
    reasons.push('SPEC.md is missing. Run ego item scaffold <slug> or create SPEC.md with ## Risk tier.');
  } else {
    specText = readFileSync(specPath, 'utf8');
    const tierBody = sectionBody(specText, 'Risk tier');
    const tierMatches = [...tierBody.matchAll(/^\s*(?:[-*]\s*)?(?:Selected\s*:\s*)?\*{0,2}Tier\s*([123])\b/gim)].map(m => m[1]);
    const uniqueTiers = [...new Set(tierMatches)];
    if (uniqueTiers.length === 0) {
      reasons.push('SPEC.md ## Risk tier is blank or missing Tier 1/2/3. Add exactly one line such as "Tier 1", "Tier 2", or "Tier 3".');
    } else if (uniqueTiers.length > 1) {
      reasons.push(`SPEC.md ## Risk tier lists multiple tiers (${uniqueTiers.map(t => `Tier ${t}`).join(', ')}); keep exactly one.`);
    } else {
      riskTier = `Tier ${uniqueTiers[0]}` as RiskTier;
    }
  }

  if (!existsSync(join(itemDir, 'TASKS.md'))) {
    reasons.push('TASKS.md is missing. Run ego item scaffold <slug> to create it.');
  }

  if (options.requireActive !== false) {
    const cwd = options.cwd ?? process.cwd();
    const active = activeItemDir(cwd, options.env);
    if (!active || !existsSync(active) || realpathSync(active) !== realpathSync(itemDir)) {
      reasons.push('Item is not active in this worktree. Run ego item activate <slug>.');
    }
  }

  if (riskTier === 'Tier 3') {
    const reportPath = join(itemDir, 'REPORT.md');
    const reportText = existsSync(reportPath) ? readFileSync(reportPath, 'utf8') : '';
    const approvalRe = /^\s*(?:[-*]\s*)?(?:Pre-lock|Contract)\s+review\s*:\s*(?:approved|passed|done)\b/im;
    const hasPreLockReview =
      approvalRe.test(stripComments(specText)) ||
      approvalRe.test(stripComments(reportText));
    if (!hasPreLockReview) {
      reasons.push('Tier 3 requires a recorded pre-lock/contract review (e.g. "Pre-lock review: approved") in SPEC.md or REPORT.md.');
    }
  }

  return { ok: reasons.length === 0, ...(riskTier ? { riskTier } : {}), reasons };
}

/** Verify that Tier 2/3 items have an approved independent review recorded in REPORT.md. */
export function evaluateReviewGate(itemDir: string): string | null {
  const gate = evaluateItemGate(itemDir, { requireActive: false });
  if (gate.riskTier !== 'Tier 2' && gate.riskTier !== 'Tier 3') return null;

  const hint = 'Run ego route blind_review and record verdicts with ego item review <slug> --summary-file <json>.';
  const reportPath = join(itemDir, 'REPORT.md');
  if (!existsSync(reportPath)) {
    return `${gate.riskTier} requires an independent review in REPORT.md. ${hint}`;
  }
  const lines = reviewSectionLines(readFileSync(reportPath, 'utf8')).map(l => l.trim()).filter(Boolean);
  if (!lines.length) {
    return `${gate.riskTier} is missing review verdicts in ## PR & Security Review. ${hint}`;
  }

  const problems: string[] = [];
  const prLines = lines.filter(l => /^(?:[-*]\s*)?PR\s*:/i.test(l));
  if (prLines.length !== 1 || !/^(?:[-*]\s*)?PR:\s*approved$/i.test(prLines[0])) {
    problems.push(prLines.length > 1 ? 'conflicting/duplicate PR verdict lines' : 'PR verdict must be "approved"');
  }
  const secLines = lines.filter(l => /^(?:[-*]\s*)?Security\s*:/i.test(l));
  const secRe = gate.riskTier === 'Tier 3'
    ? /^(?:[-*]\s*)?Security:\s*no findings$/i
    : /^(?:[-*]\s*)?Security:\s*(?:no findings|not assessed)$/i;
  if (secLines.length !== 1 || !secRe.test(secLines[0])) {
    problems.push(
      secLines.length > 1
        ? 'conflicting/duplicate Security verdict lines'
        : gate.riskTier === 'Tier 3' ? 'Security verdict must be "no findings"' : 'Security verdict must be "no findings" or "not assessed"'
    );
  }
  const openLines = lines.filter(l => /^(?:[-*]\s*)?Open\s*:/i.test(l));
  if (openLines.length !== 1 || !/^(?:[-*]\s*)?Open:\s*none$/i.test(openLines[0])) {
    problems.push(openLines.length > 1 ? 'conflicting/duplicate Open lines' : 'Open items must be "none"');
  }
  if (!lines.some(l => /^(?:[-*]\s*)?Reviewed:\s*\S+/i.test(l))) {
    problems.push('at least one Reviewed ref is required');
  }
  if (problems.length) {
    return `${gate.riskTier} review gate failed (${problems.join('; ')}). ${hint}`;
  }
  return null;
}

export type RunMode = 'Step-Gate' | 'Run-to-Merge-Gate';
export type BallInCourt = 'Owner' | 'Agent';

export type ItemState = {
  stage: string;
  runMode?: RunMode;
  ballInCourt?: BallInCourt;
  note?: string;
  updatedAt: string;
};

/** Read persisted stage/mode state from `<itemDir>/state.json`, if present. */
export function readItemState(itemDir: string): ItemState | undefined {
  const path = join(itemDir, 'state.json');
  if (!existsSync(path)) return undefined;
  const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'));
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined;
  const record = parsed as Record<string, unknown>;
  if (typeof record.stage !== 'string' || !record.stage.trim()) return undefined;
  return {
    stage: record.stage,
    ...(record.runMode === 'Step-Gate' || record.runMode === 'Run-to-Merge-Gate' ? { runMode: record.runMode } : {}),
    ...(record.ballInCourt === 'Owner' || record.ballInCourt === 'Agent' ? { ballInCourt: record.ballInCourt } : {}),
    ...(typeof record.note === 'string' && record.note.trim() ? { note: record.note } : {}),
    updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : '',
  };
}

const stageMarkerStart = '<!-- ego:stage:start -->';
const stageMarkerEnd = '<!-- ego:stage:end -->';

function updateTasksHeartbeat(itemDir: string, state: ItemState): void {
  const tasksPath = join(itemDir, 'TASKS.md');
  if (!existsSync(tasksPath)) return;
  const raw = readFileSync(tasksPath, 'utf8');
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const block = [
    stageMarkerStart,
    `Stage: ${state.stage} | Mode: ${state.runMode ?? 'unset'} | Ball: ${state.ballInCourt ?? 'unset'} | Updated: ${state.updatedAt}${state.note ? ` | Note: ${state.note}` : ''}`,
    stageMarkerEnd,
  ].join(eol);
  const startIdx = raw.indexOf(stageMarkerStart);
  const endIdx = raw.indexOf(stageMarkerEnd);
  let next: string;
  if (startIdx >= 0 && endIdx > startIdx) {
    next = raw.slice(0, startIdx) + block + raw.slice(endIdx + stageMarkerEnd.length);
  } else {
    const firstNewline = raw.search(/\r?\n/);
    if (firstNewline >= 0 && raw.startsWith('#')) {
      next = raw.slice(0, firstNewline) + eol + eol + block + raw.slice(firstNewline);
    } else {
      next = block + eol + eol + raw;
    }
  }
  const temporary = tasksPath + '.' + randomUUID() + '.tmp';
  try {
    writeFileSync(temporary, next, { flag: 'wx' });
    renameSync(temporary, tasksPath);
  } finally {
    rmSync(temporary, { force: true });
  }
}

/** Persist item stage, optional run mode and ball-in-court, and update TASKS.md heartbeat. */
export function setItemStage(
  itemDir: string,
  input: { stage: string; runMode?: string; ballInCourt?: string; note?: string }
): ItemState {
  const stage = input.stage.trim();
  if (!stage || /[\r\n]/.test(stage) || stage.length > 120) {
    throw new Error('Stage must be a non-empty single line of at most 120 characters.');
  }
  const previous = readItemState(itemDir);
  let runMode: RunMode | undefined = previous?.runMode;
  if (input.runMode !== undefined) {
    if (input.runMode !== 'Step-Gate' && input.runMode !== 'Run-to-Merge-Gate') {
      throw new Error('Run mode must be Step-Gate or Run-to-Merge-Gate.');
    }
    runMode = input.runMode;
  }
  let ballInCourt: BallInCourt | undefined = previous?.ballInCourt;
  if (input.ballInCourt !== undefined) {
    if (input.ballInCourt !== 'Owner' && input.ballInCourt !== 'Agent') {
      throw new Error('Ball in court must be Owner or Agent.');
    }
    ballInCourt = input.ballInCourt;
  }
  const note = input.note !== undefined ? input.note.trim().replace(/[\r\n]+/g, ' ') : previous?.note;
  const state: ItemState = {
    stage,
    ...(runMode ? { runMode } : {}),
    ...(ballInCourt ? { ballInCourt } : {}),
    ...(note ? { note } : {}),
    updatedAt: new Date().toISOString(),
  };
  writeJsonAtomic(join(itemDir, 'state.json'), state);
  updateTasksHeartbeat(itemDir, state);
  return state;
}

/** Extract locked decisions and constraints from `<itemDir>/SPEC.md`. */
export function listItemDecisions(itemDir: string): string[] {
  const specPath = join(itemDir, 'SPEC.md');
  if (!existsSync(specPath)) return [];
  const specText = readFileSync(specPath, 'utf8');
  const body = sectionBody(specText, 'Decisions and constraints') || sectionBody(specText, 'Decisions');
  if (!body) return [];
  return body
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
    .map(line => line.replace(/^[-*]\s+/, ''));
}

export type RouteReceipt = {
  scope: string;
  harness: string;
  fallbacks?: string[];
  model: string;
  effort?: string;
  at: string;
};

function receiptPath(gitDir: string, env: NodeJS.ProcessEnv = process.env): string {
  const home = resolve(egoHome(undefined, env));
  const key = createHash('sha256').update(process.platform === 'win32' ? home.toLowerCase() : home).digest('hex');
  return join(gitDir, 'egoless-chamber', 'route-receipts', key + '.json');
}

/** Record a recent `ego route` resolution for the current worktree (no-op outside git). */
export function recordRouteReceipt(cwd: string, receipt: RouteReceipt, env: NodeJS.ProcessEnv = process.env): void {
  const gitDir = worktreeGitDir(cwd);
  if (!gitDir) return;
  const path = receiptPath(gitDir, env);
  let existing: RouteReceipt[] = [];
  try {
    if (existsSync(path)) {
      const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'));
      if (Array.isArray(parsed)) existing = parsed.filter((r): r is RouteReceipt => !!r && typeof r === 'object');
    }
  } catch {
    existing = [];
  }
  const next = [receipt, ...existing].slice(0, 10);
  writeJsonAtomic(path, next);
}

/** Return whether an unexpired `ego route` receipt exists for the worktree (optionally matching a harness). */
export function hasRecentRouteReceipt(
  cwd: string,
  options: { harness?: string; maxAgeMs?: number; now?: number; env?: NodeJS.ProcessEnv } = {}
): boolean {
  const gitDir = worktreeGitDir(cwd);
  if (!gitDir) return false;
  const path = receiptPath(gitDir, options.env);
  if (!existsSync(path)) return false;
  let list: unknown;
  try {
    list = JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return false;
  }
  if (!Array.isArray(list)) return false;
  const maxAgeMs = options.maxAgeMs ?? 15 * 60 * 1000;
  const now = options.now ?? Date.now();
  return list.some(item => {
    if (!item || typeof item !== 'object') return false;
    const r = item as Partial<RouteReceipt>;
    if (typeof r.at !== 'string' || typeof r.harness !== 'string') return false;
    const timestamp = Date.parse(r.at);
    if (!Number.isFinite(timestamp) || now - timestamp > maxAgeMs || timestamp - now > 60_000) return false;
    if (!options.harness) return true;
    return r.harness === options.harness || (Array.isArray(r.fallbacks) && r.fallbacks.includes(options.harness));
  });
}
