import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { defaultWorkspaceRoot } from './persona';

export const defaultRoot = defaultWorkspaceRoot();

function safeName(value: string): string {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(value) || value === '.' || value === '..') {
    throw new Error(`Invalid name: ${value}`);
  }
  return value;
}

export function initWorkspace(repo: string, root = defaultWorkspaceRoot()): string {
  const dir = join(root, safeName(repo));
  mkdirSync(join(dir, 'items'), { recursive: true });
  mkdirSync(join(dir, 'archive'), { recursive: true });
  for (const [name, content] of Object.entries({
    'STATUS.md': `# ${repo} status\n\n## Items\n`,
    'SUMMARY.md': `# ${repo} summary\n`,
    'proof.config.json': '{\n  "acceptanceCriteria": []\n}\n',
  })) {
    const path = join(dir, name);
    if (!existsSync(path)) writeFileSync(path, content);
  }
  return dir;
}

export function newItem(
  type: string,
  slug: string,
  repo = basename(resolve(process.cwd())),
  root = defaultWorkspaceRoot()
): string {
  if (!['feat', 'bug', 'improve', 'spike'].includes(type)) {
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

  mkdirSync(join(item, 'evidence'), { recursive: true });
  writeFileSync(join(item, 'SPEC.md'), `# ${name}\n\n## Acceptance criteria\n`);
  writeFileSync(join(item, 'TASKS.md'), '# Tasks\n');
  writeFileSync(join(item, 'REPORT.md'), '# Report\n\nINCOMPLETE: reason pending\n');
  if (archived.length) {
    writeFileSync(join(dir, 'SUMMARY.md'), readFileSync(join(dir, 'SUMMARY.md'), 'utf8') + `\n${archived.join('\n')}\n`);
  }
  writeFileSync(statusPath, `${lines.join('\n')}\n`);
  return item;
}
