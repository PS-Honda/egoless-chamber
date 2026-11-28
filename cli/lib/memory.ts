import { existsSync, readdirSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { homedir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { defaultMemoryRoot, memoryLayout } from './persona';

export type Entry = { scope: string; project?: string; path: string; file: string; text: string; meta: Record<string, string> };

const dirs = (p: string) =>
  existsSync(p) ? readdirSync(p, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name) : [];

export function parseFront(text: string): Record<string, string> {
  const fm = text.match(/^---\s*\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1];
  if (!fm) return {};
  try {
    const data = Bun.YAML.parse(fm);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(data)) {
      if (k === 'metadata' && v && typeof v === 'object' && !Array.isArray(v)) {
        for (const [key, val] of Object.entries(v)) if (typeof val === 'string') out[`metadata.${key}`] = val;
      } else if (typeof v === 'string') out[k] = v;
      else if (k === 'triaged' && v instanceof Date) out[k] = v.toISOString().slice(0, 10);
    }
    return out;
  } catch {
    return {};
  }
}

export function entries(root = homedir()): Entry[] {
  const { memory, projects } = memoryLayout(root);
  const layers = [
    { scope: 'standard', dir: join(memory, 'standard') },
    { scope: 'inbox', dir: join(memory, 'inbox') },
    ...dirs(projects).map(project => ({ scope: 'project', project, dir: join(projects, project, 'memory') })),
  ];
  return layers.flatMap(({ scope, project, dir }) =>
    existsSync(dir)
      ? readdirSync(dir, { withFileTypes: true })
          .filter(e => e.isFile() && e.name.endsWith('.md') && e.name !== 'MEMORY.md')
          .map(e => {
            const path = join(dir, e.name);
            const text = readFileSync(path, 'utf8');
            return { scope, project, path, file: e.name, text, meta: parseFront(text) };
          })
      : []
  );
}

export function listMemory(root = homedir(), scope?: string, untriaged = false): Entry[] {
  if (scope && !['standard', 'project', 'inbox'].includes(scope)) throw new Error('Invalid scope.');
  return entries(root).filter(e => (!scope || e.scope === scope) && (!untriaged || !e.meta.triaged));
}

const begin = '<!-- memory-standard:begin -->';
const end = '<!-- memory-standard:end -->';

function memoryLink(home: string, path: string): string {
  const local = relative(home, path);
  if (isAbsolute(local) || local === '..' || local.startsWith('..' + sep)) return pathToFileURL(path).href;
  return '~/' + local.split(sep).map(encodeURIComponent).join('/');
}

export function indexMemory(root: string): void {
  const path = join(root, '.claude', 'CLAUDE.md');
  const old = existsSync(path) ? readFileSync(path, 'utf8') : '';
  const a = old.indexOf(begin);
  const b = old.indexOf(end);
  if ((a < 0) !== (b < 0) || (a >= 0 && (b < a || old.indexOf(begin, a + 1) >= 0 || old.indexOf(end, b + 1) >= 0))) {
    throw new Error('Broken standard index markers.');
  }
  const groups = new Map<string, Entry[]>();
  for (const e of listMemory(root, 'standard')) {
    const t = e.meta.topic || 'no topic';
    groups.set(t, [...(groups.get(t) || []), e]);
  }
  const block = [
    begin,
    '## Shared memory',
    ...Array.from(groups)
      .sort(([a], [b]) => a.localeCompare(b))
      .flatMap(([t, es]) => [
        '',
        `### ${t}`,
        ...es.map(e => `- ${e.meta.description || e.meta.name || e.file} ([detail](${memoryLink(root, e.path)}))`),
      ]),
    end,
  ].join('\n');
  const result = a >= 0 ? old.slice(0, a) + block + old.slice(b + end.length) : old.trimEnd() + (old.trim() ? '\n\n' : '') + block + '\n';
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, result);
}

export function auditMemory(root = homedir()): string[] {
  const problems: string[] = [];
  for (const e of entries(root)) {
    for (const key of ['name', 'description', 'metadata.type']) {
      if (!e.meta[key]) problems.push(`${e.path}: missing ${key}`);
    }
    if (e.scope === 'project') {
      const index = join(dirname(e.path), 'MEMORY.md');
      if (!existsSync(index) || !readFileSync(index, 'utf8').includes(e.file)) problems.push(`${e.path}: orphan`);
    }
  }
  const { projects } = memoryLayout(root);
  for (const p of dirs(projects)) {
    const path = join(projects, p, 'memory', 'MEMORY.md');
    if (!existsSync(path)) continue;
    const text = readFileSync(path, 'utf8');
    if (text.split(/\r?\n/).length - (text.endsWith('\n') ? 1 : 0) > 200) problems.push(`${path}: over 200 lines`);
    for (const m of text.matchAll(/\]\(([^)]+\.md)(?:#[^)]*)?\)/g)) {
      if (!existsSync(resolve(dirname(path), decodeURIComponent(m[1])))) problems.push(`${path}: broken link ${m[1]}`);
    }
  }
  const claude = join(root, '.claude', 'CLAUDE.md');
  if (existsSync(claude)) {
    const text = readFileSync(claude, 'utf8');
    const a = text.indexOf(begin);
    const b = text.indexOf(end);
    if ((a < 0) !== (b < 0) || (a >= 0 && b < a)) problems.push(`${claude}: broken markers`);
    else if (a >= 0 && text.slice(a, b + end.length).split(/\r?\n/).length > 60) {
      problems.push(`${claude}: standard block over 60 lines`);
    }
    if (a >= 0 && b > a) {
      const block = text.slice(a, b + end.length);
      const links = new Set(Array.from(block.matchAll(/\[detail\]\(([^)]+)\)/g), match => match[1]));
      for (const link of links) {
        try {
          const path = link.startsWith('~/') ? join(root, decodeURIComponent(link.slice(2))) : fileURLToPath(link);
          if (existsSync(path)) continue;
        } catch {
          // A malformed link is reported alongside missing targets.
        }
        problems.push(`${claude}: broken link ${link}`);
      }
      for (const e of listMemory(root, 'standard')) {
        if (!links.has(memoryLink(root, e.path))) problems.push(`${e.path}: orphan`);
      }
    }
  }
  return problems;
}

export function stamp(text: string, updates: Record<string, string>): string {
  if (!/^---\s*\r?\n/.test(text) || !/^---\s*$/m.test(text.slice(4))) throw new Error('Missing frontmatter.');
  const match = text.match(/^---\s*\r?\n([\s\S]*?)\r?\n---/);
  if (!match) throw new Error('Missing frontmatter.');
  let fm = match[1];
  for (const [k, v] of Object.entries(updates)) {
    const line = `${k}: ${JSON.stringify(v)}`;
    const re = new RegExp(`^${k}:.*$`, 'm');
    fm = re.test(fm) ? fm.replace(re, line) : fm + '\n' + line;
  }
  return text.replace(match[0], `---\n${fm}\n---`);
}

export function syncMemory(dir = defaultMemoryRoot(), options: { apply?: boolean } = {}): string {
  function git(...args: string[]): string {
    const r = spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error(r.stderr.trim() || `git ${args.join(' ')} failed`);
    return r.stdout.trim();
  }
  try {
    git('rev-parse', '--show-toplevel');
  } catch {
    throw new Error(`Not a git repository: ${dir}`);
  }
  const dirty = git('status', '--porcelain', '--', '.');
  const remote = git('remote');

  if (!options.apply) return `Dry run: memory sync preview (${dirty ? 'changes present' : 'clean'}).`;

  const preStaged = git('diff', '--cached', '--name-only');
  if (preStaged) {
    throw new Error('Refusing to commit: unrelated staged changes exist in git index.');
  }

  if (remote) git('pull', '--rebase', '--autostash');
  if (dirty) {
    git('add', '--', '.');
    git('commit', '-m', `chore: sync memory ${new Date().toISOString()}`);
  }
  if (remote) {
    git('push');
    return 'Memory synced.';
  }
  return dirty ? 'Memory committed; no remote configured.' : 'Memory repository is clean; no changes.';
}
