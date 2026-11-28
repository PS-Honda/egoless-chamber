import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { defaultWorkspaceRoot, repoRoot } from './persona';

export const defaultRoot = defaultWorkspaceRoot();
export const ITEM_TEMPLATES = ['BIZ.md', 'DDD.md', 'SPEC.md', 'TASKS.md', 'QA.md'];
const itemTypes = ['feat', 'bug', 'improve', 'spike'];
const typePrefix = /^(feat|bug|improve|spike)-/;

export type WorkspaceOptions = { repo?: string; root?: string };

function safeName(value: string): string {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(value) || value === '.' || value === '..') {
    throw new Error(`Invalid name: ${value}`);
  }
  return value;
}

export function workspacePath({ repo = basename(resolve(process.cwd())), root = defaultWorkspaceRoot() }: WorkspaceOptions = {}): string {
  return join(root, safeName(repo));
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
  documents.push({ file: 'REPORT.md', content: '# Report\n\nINCOMPLETE: reason pending\n' });
  mkdirSync(join(dir, 'evidence'), { recursive: true });
  return documents.filter(({ file, content }) => writeMissing(join(dir, file), content)).map(({ file }) => file);
}

export function scaffoldItem(slug: string, options: WorkspaceOptions = {}): string[] {
  const item = findItem(slug, options);
  return scaffold(item.dir, item.name);
}

export function initWorkspace(repo: string, root = defaultWorkspaceRoot()): string {
  const dir = workspacePath({ repo, root });
  mkdirSync(join(dir, 'items'), { recursive: true });
  mkdirSync(join(dir, 'archive'), { recursive: true });
  for (const [name, content] of Object.entries({
    'STATUS.md': `# ${repo} status\n\n## Items\n`,
    'SUMMARY.md': `# ${repo} summary\n`,
    'proof.config.json': '{\n  "acceptanceCriteria": []\n}\n',
  })) {
    const path = join(dir, name);
    writeMissing(path, content);
  }
  return dir;
}

export function newItem(
  type: string,
  slug: string,
  repo = basename(resolve(process.cwd())),
  root = defaultWorkspaceRoot()
): string {
  if (!itemTypes.includes(type)) {
    throw new Error('Type must be feat, bug, improve, or spike.');
  }
  safeName(slug);
  const dir = initWorkspace(repo, root);
  const name = `${type}-${slug}`;
  const item = join(dir, 'items', name);
  if (existsSync(item)) throw new Error(`Item already exists: ${name}`);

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

  mkdirSync(item);
  scaffold(item, name, type === 'feat' ? ITEM_TEMPLATES : ['SPEC.md', 'TASKS.md', 'QA.md']);
  if (archived.length) {
    writeFileSync(join(dir, 'SUMMARY.md'), readFileSync(join(dir, 'SUMMARY.md'), 'utf8') + `\n${archived.join('\n')}\n`);
  }
  writeFileSync(statusPath, `${lines.join('\n')}\n`);
  return item;
}
