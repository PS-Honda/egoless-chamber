import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { egoHome } from './persona';

export function worktreeGitDir(cwd: string): string | undefined {
  const git = spawnSync('git', ['-C', cwd, 'rev-parse', '--is-inside-work-tree', '--absolute-git-dir'], { encoding: 'utf8' });
  if (git.status !== 0) return undefined;
  // The first line is a boolean. The directory can contain newlines on POSIX.
  const inside = /^true\r?\n/.exec(git.stdout);
  if (!inside) return undefined;
  return realpathSync(git.stdout.slice(inside[0].length).replace(process.platform === 'win32' ? /\r?\n$/ : /\n$/, ''));
}

function bindingPath(gitDir: string): string {
  const home = resolve(egoHome());
  const key = createHash('sha256').update(process.platform === 'win32' ? home.toLowerCase() : home).digest('hex');
  // Git removes the binding with the worktree metadata, even when a new worktree reuses the path.
  return join(gitDir, 'egoless-chamber', 'active-items', key + '.json');
}

export function setActiveItem(gitDir: string, itemDir: string): void {
  const path = bindingPath(gitDir);
  const temporary = path + '.' + randomUUID() + '.tmp';
  mkdirSync(dirname(path), { recursive: true });
  try {
    writeFileSync(temporary, JSON.stringify({ itemDir: realpathSync(itemDir) }) + '\n', { flag: 'wx', mode: 0o600 });
    renameSync(temporary, path);
  } finally {
    rmSync(temporary, { force: true });
  }
}

export function clearActiveItem(gitDir: string): void {
  rmSync(bindingPath(gitDir), { force: true });
}

export function activeItemDir(cwd: string): string | undefined {
  const gitDir = worktreeGitDir(cwd);
  if (!gitDir) return undefined;
  let text: string;
  try {
    text = readFileSync(bindingPath(gitDir), 'utf8');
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

export function activeReport(cwd: string): string | undefined {
  const dir = activeItemDir(cwd);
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
  options: { cwd?: string; requireActive?: boolean } = {}
): { ok: boolean; riskTier?: RiskTier; reasons: string[] } {
  const reasons: string[] = [];
  const specPath = join(itemDir, 'SPEC.md');
  let specText = '';
  let riskTier: RiskTier | undefined;

  if (!existsSync(specPath)) {
    reasons.push('SPEC.md is missing.');
  } else {
    specText = readFileSync(specPath, 'utf8');
    const tierBody = sectionBody(specText, 'Risk tier');
    const tierMatches = [...tierBody.matchAll(/^\s*(?:[-*]\s*)?(?:Selected\s*:\s*)?\*{0,2}Tier\s*([123])\b/gim)].map(m => m[1]);
    const uniqueTiers = [...new Set(tierMatches)];
    if (uniqueTiers.length === 0) {
      reasons.push('SPEC.md ## Risk tier is blank or missing Tier 1/2/3.');
    } else if (uniqueTiers.length > 1) {
      reasons.push('SPEC.md ## Risk tier lists multiple tiers; specify exactly one.');
    } else {
      riskTier = `Tier ${uniqueTiers[0]}` as RiskTier;
    }
  }

  if (!existsSync(join(itemDir, 'TASKS.md'))) {
    reasons.push('TASKS.md is missing.');
  }

  if (options.requireActive !== false) {
    const cwd = options.cwd ?? process.cwd();
    const active = activeItemDir(cwd);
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
