import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setActiveItem, setItemStage, worktreeGitDir } from './active-item';
import { defaultWorkspaceRoot, repoRoot } from './persona';
import { resolveWorkspace, safeName } from './workspace-resolver';

export const defaultRoot = defaultWorkspaceRoot();
export const ITEM_TEMPLATES = ['BIZ.md', 'DDD.md', 'SPEC.md', 'TASKS.md', 'QA.md', 'REPORT.md'];
const itemTypes = ['feat', 'bug', 'improve', 'spike'];
const typePrefix = /^(feat|bug|improve|spike)-/;

export type WorkspaceOptions = { repo?: string; root?: string };

export function workspacePath(options: WorkspaceOptions = {}): string {
  return resolveWorkspace(options).path;
}

export function findItem(slug: string, options: WorkspaceOptions = {}) {
  safeName(slug);
  const workspace = workspacePath(options);
  const dir = join(workspace, 'items');
  if (!existsSync(dir)) throw new Error('Workspace has no items. Run ego item new first.');
  const matches = readdirSync(dir, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && (
      entry.name === slug || (typePrefix.test(entry.name) && entry.name.replace(typePrefix, '') === slug)
    ));
  if (matches.length !== 1) throw new Error(`Expected one matching item for ${slug}, found ${matches.length}.`);
  const name = matches[0].name;
  return { workspace, name, dir: join(dir, name) };
}

function writeMissing(path: string, content: string): boolean {
  try {
    writeFileSync(path, content, { flag: 'wx' });
    return true;
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'EEXIST') return false;
    throw error;
  }
}

function scaffold(dir: string, name: string, templates = ITEM_TEMPLATES): string[] {
  const documents = templates.map(file => ({
    file,
    content: readFileSync(join(repoRoot, 'templates', 'item', file), 'utf8').replaceAll('{{item}}', name),
  }));
  mkdirSync(join(dir, 'evidence'), { recursive: true });
  return documents.filter(({ file, content }) => writeMissing(join(dir, file), content)).map(({ file }) => file);
}

export function scaffoldItem(slug: string, options: WorkspaceOptions = {}): string[] {
  const item = findItem(slug, options);
  return scaffold(item.dir, item.name);
}

export function initWorkspace(repo?: string, root?: string): string {
  const { name, path: dir } = resolveWorkspace({ repo, root, initialize: true });
  mkdirSync(join(dir, 'items'), { recursive: true });
  mkdirSync(join(dir, 'archive'), { recursive: true });
  for (const [file, content] of Object.entries({
    'STATUS.md': `# ${name} status\n\n## Items\n`,
    'SUMMARY.md': `# ${name} summary\n`,
    'proof.config.json': '{\n  "acceptanceCriteria": []\n}\n',
  })) {
    const path = join(dir, file);
    writeMissing(path, content);
  }
  return dir;
}

function appendStatusEntry(dir: string, name: string): void {
  const statusPath = join(dir, 'STATUS.md');
  const lines = readFileSync(statusPath, 'utf8')
    .split(/\r?\n/)
    .filter((line, i, all) => !(i === all.length - 1 && line === ''));
  lines.push(`- [ ] [${name}](items/${name}/SPEC.md)`);

  const archived: string[] = [];
  while (lines.length >= 100) {
    const index = lines.findIndex(line => /^\s*- \[x\]/i.test(line));
    if (index < 0) throw new Error('STATUS.md is full and has no completed items to compact.');
    archived.push(lines.splice(index, 1)[0]);
  }
  if (archived.length) {
    writeFileSync(join(dir, 'SUMMARY.md'), readFileSync(join(dir, 'SUMMARY.md'), 'utf8') + `\n${archived.join('\n')}\n`);
  }
  writeFileSync(statusPath, `${lines.join('\n')}\n`);
}

export function newItem(
  type: string,
  slug: string,
  repo?: string,
  root?: string
): string {
  if (!itemTypes.includes(type)) {
    throw new Error('Type must be feat, bug, improve, or spike.');
  }
  safeName(slug);
  const dir = initWorkspace(repo, root);
  const name = `${type}-${slug}`;
  const item = join(dir, 'items', name);
  if (existsSync(item)) throw new Error(`Item already exists: ${name}`);

  mkdirSync(item);
  try {
    scaffold(item, name, type === 'feat' ? ITEM_TEMPLATES : ['SPEC.md', 'TASKS.md', 'QA.md', 'REPORT.md']);
    appendStatusEntry(dir, name);
  } catch (error) {
    rmSync(item, { recursive: true, force: true });
    throw error;
  }
  return item;
}

export type QuickItemResult = {
  dir: string;
  name: string;
  tier: 'Tier 1' | 'Tier 2';
  activated: boolean;
};

/** Create a lean 3-file Tier 1/2 item with stage heartbeat and optional worktree activation. */
export function quickItem(options: {
  type?: string;
  slug: string;
  goal: string;
  tier?: string;
  activate?: boolean;
  repo?: string;
  root?: string;
  cwd?: string;
  env?: NodeJS.ProcessEnv;
}): QuickItemResult {
  const type = options.type ?? 'improve';
  if (!itemTypes.includes(type)) {
    throw new Error('Type must be feat, bug, improve, or spike.');
  }
  safeName(options.slug);
  const rawTier = (options.tier ?? '1').trim().replace(/^tier\s*/i, '');
  if (rawTier === '3') {
    throw new Error('Tier 3 requires full framing and pre-lock review: use ego item new <type> <slug>.');
  }
  if (rawTier !== '1' && rawTier !== '2') {
    throw new Error('Quick item tier must be 1 or 2.');
  }
  const cleanGoal = options.goal.trim();
  if (!cleanGoal || /[\x00-\x1f\x7f]/.test(cleanGoal)) {
    throw new Error('Quick item --goal must be a nonempty single-line string.');
  }

  const cwd = options.cwd ?? process.cwd();
  const env = options.env ?? process.env;
  const resolved = resolveWorkspace({ repo: options.repo, root: options.root, cwd, initialize: true });
  const wsDir = resolved.path;
  mkdirSync(join(wsDir, 'items'), { recursive: true });
  mkdirSync(join(wsDir, 'archive'), { recursive: true });
  for (const [file, content] of Object.entries({
    'STATUS.md': `# ${resolved.name} status\n\n## Items\n`,
    'SUMMARY.md': `# ${resolved.name} summary\n`,
    'proof.config.json': '{\n  "acceptanceCriteria": []\n}\n',
  })) {
    writeMissing(join(wsDir, file), content);
  }

  const name = `${type}-${options.slug}`;
  const itemDir = join(wsDir, 'items', name);
  if (existsSync(itemDir)) throw new Error(`Item already exists: ${name}`);

  const tierLabel: 'Tier 1' | 'Tier 2' = rawTier === '1' ? 'Tier 1' : 'Tier 2';
  mkdirSync(join(itemDir, 'evidence'), { recursive: true });
  try {
    writeFileSync(
      join(itemDir, 'SPEC.md'),
      `# ${name}\n\n## Risk tier\n\n${tierLabel}\n\n## Goal and scope\n\n- ${cleanGoal}\n\n## Acceptance criteria\n\n- AC-1: ${cleanGoal}\n`
    );
    writeFileSync(join(itemDir, 'TASKS.md'), `# Tasks — ${name}\n\n- [ ] ${cleanGoal}\n`);
    writeFileSync(
      join(itemDir, 'REPORT.md'),
      readFileSync(join(repoRoot, 'templates', 'item', 'REPORT.md'), 'utf8').replaceAll('{{item}}', name)
    );
    setItemStage(itemDir, { stage: 'executing', runMode: 'Run-to-Merge-Gate', ballInCourt: 'Agent' });
    appendStatusEntry(wsDir, name);
  } catch (error) {
    rmSync(itemDir, { recursive: true, force: true });
    throw error;
  }

  let activated = false;
  if (options.activate !== false) {
    const gitDir = worktreeGitDir(cwd);
    if (gitDir) {
      setActiveItem(gitDir, itemDir, env);
      activated = true;
    }
  }
  return { dir: itemDir, name, tier: tierLabel, activated };
}
