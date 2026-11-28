import { existsSync, readFileSync, writeFileSync, mkdirSync, unlinkSync } from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { homedir } from 'node:os';
import { createHash } from 'node:crypto';
import { projectRoot } from './doctor';
import { entries, listMemory, stamp, indexMemory, type Entry } from './memory';
import { loadPersona, memoryLayout } from './persona';

const contentDigest = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 12);
const id = (e: Entry) =>
  'memory-' + createHash('sha256').update(`${e.scope}/${e.project ?? ''}/${e.file}/${contentDigest(e.text)}`).digest('hex').slice(0, 20);

function pendingRevision(pending: Entry[]): string {
  const day = new Date().toISOString().slice(0, 10);
  const hash = createHash('sha256')
    .update(pending.map(e => id(e)).sort().join(','))
    .digest('hex')
    .slice(0, 8);
  return `${day}-${hash}`;
}

export function triageHtml(root = homedir(), out = join(process.cwd(), 'memory-triage.html'), locale = loadPersona(root).locale): string {
  const pending = listMemory(root, undefined, true).filter(e => e.scope !== 'standard');
  if (!pending.length) throw new Error('No untriaged memories.');
  const thai = /^th(?:[-_]|$)/i.test(locale ?? '');
  const title = thai ? 'จัดหมวดหมู่ความจำ' : 'Memory triage';
  const choices = [
    ['standard', 'Standard', 'มาตรฐาน'],
    ['project', 'Project', 'โปรเจกต์'],
    ['keep-inbox', 'Keep in inbox', 'เก็บในกล่องรับ'],
    ['drop', 'Archive', 'เก็บเข้าคลัง'],
  ];
  const pack = {
    meta: {
      pageId: 'memory-triage',
      revision: pendingRevision(pending),
      locale: thai ? 'th' : 'en',
      title,
      lead: thai
        ? 'เลือกที่เก็บของแต่ละรายการ ระบุหัวข้อเมื่อย้ายเข้ามาตรฐาน หรือระบุชื่อโปรเจกต์เมื่อย้ายจากกล่องรับเข้าโปรเจกต์'
        : 'Choose where each memory belongs. Add a topic for standard memories or a project name when moving from the inbox to a project.',
    },
    sections: [{ id: 'A', title: thai ? 'ความจำ' : 'Memories' }],
    decided: [],
    informed: [],
    items: [
      {
        id: 'memory-decisions',
        section: 'A',
        status: 'open',
        title,
        ask: thai ? 'เก็บความจำแต่ละรายการไว้ที่ไหน' : 'Where should each memory go?',
        use: thai ? 'นำไฟล์ JSON ที่ส่งออกไปใช้กับ ego memory apply' : 'Apply the exported JSON with ego memory apply.',
        rowHead: thai ? ['ความจำ', 'ขอบเขตและคำอธิบาย'] : ['Memory', 'Scope and description'],
        rowChoices: choices.map(([value, en, th]) => ({ value, label: thai ? th : en })),
        rowNote: true,
        rows: pending.map(e => ({
          id: id(e),
          label: e.meta.name || e.file,
          detail: `${e.scope}${e.project ? ` / ${e.project}` : ''} / ${e.file}: ${e.meta.description || ''}`,
        })),
      },
    ],
  };
  const template = readFileSync(
    join(projectRoot, 'skills', 'standalone', 'pick-and-paste', 'templates', 'pick-and-paste.html'),
    'utf8'
  );
  const html = template.replace(
    /(<script type="application\/json" id="pack">)[\s\S]*?(<\/script>)/,
    () => `<script type="application/json" id="pack">${JSON.stringify(pack, null, 2).replace(/</g, '\\u003c')}</script>`
  );
  mkdirSync(dirname(resolve(out)), { recursive: true });
  writeFileSync(out, html);
  return out;
}

type Decision = { file: string; project?: string; action: string; topic?: string; to_project?: string };

function safeProjectName(value: string, projectsRoot: string): string {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(value) || value === '.' || value === '..') {
    throw new Error(`Invalid project name: ${value}`);
  }
  const rootReal = resolve(projectsRoot);
  const target = resolve(rootReal, value);
  const prefix = rootReal.endsWith(sep) ? rootReal : rootReal + sep;
  if (!target.startsWith(prefix)) throw new Error(`Invalid project path: ${value}`);
  return value;
}

export function applyDecisions(raw: unknown, root = homedir(), apply = false): string[] {
  let decisions: Decision[];
  if (Array.isArray(raw)) {
    decisions = raw;
  } else if (raw && typeof raw === 'object' && 'questions' in raw && Array.isArray((raw as { questions: unknown }).questions)) {
    const payload = raw as { format?: unknown; pageId?: unknown; revision?: unknown; questions: Array<Record<string, unknown>> };
    if (payload.format !== 'plan-review-answers/v1') throw new Error('Invalid triage payload format.');
    if (payload.pageId !== undefined && payload.pageId !== 'memory-triage') {
      throw new Error('Invalid triage payload pageId.');
    }
    const pending = listMemory(root, undefined, true).filter(e => e.scope !== 'standard');
    if (typeof payload.revision === 'string' && payload.revision !== pendingRevision(pending)) {
      throw new Error('Stale triage payload: revision mismatch.');
    }
    const q = payload.questions.find(v => v.id === 'memory-decisions' || v.questionId === 'memory-decisions');
    const answer = q?.answer as { rows?: unknown } | undefined;
    const rows = answer?.rows;
    if (!rows || typeof rows !== 'object' || Array.isArray(rows)) throw new Error('Missing matrix answers.');
    const map = new Map(entries(root).map(e => [id(e), e]));
    decisions = Object.entries(rows).map(([key, value]) => {
      const e = map.get(key);
      if (!e) throw new Error(`Unknown or stale memory row: ${key}`);
      const v = value as { value: string; note?: string };
      return {
        file: e.file,
        project: e.project,
        action: v.value,
        topic: v.value === 'standard' ? v.note : undefined,
        to_project: v.value === 'project' && e.scope === 'inbox' ? v.note : undefined,
      };
    });
  } else {
    throw new Error('Invalid decisions JSON.');
  }

  const all = entries(root);
  const seen = new Set<string>();
  const destinations = new Set<string>();
  const { memory, projects: projectsRoot } = memoryLayout(root);

  const ops = decisions.map(d => {
    if (!d || !['standard', 'project', 'keep-inbox', 'drop'].includes(d.action)) throw new Error('Invalid action.');
    if (typeof d.file !== 'string' || basename(d.file) !== d.file || d.file === '.' || d.file === '..') {
      throw new Error('Invalid memory file.');
    }
    const candidates = all.filter(e => e.file === d.file && (d.project ? e.project === d.project : e.scope === 'inbox'));
    if (candidates.length !== 1) throw new Error(`Cannot find unique memory: ${d.file}`);
    const e = candidates[0];
    if (seen.has(e.path)) throw new Error('Duplicate memory.');
    seen.add(e.path);

    let dir: string;
    if (d.action === 'standard') {
      if (!d.topic?.trim()) throw new Error('Standard requires topic.');
      dir = join(memory, 'standard');
    } else if (d.action === 'project') {
      const pRaw = d.to_project || d.project;
      if (!pRaw) throw new Error('Project action requires an existing project.');
      const p = safeProjectName(pRaw, projectsRoot);
      if (!existsSync(join(projectsRoot, p))) throw new Error('Project action requires an existing project.');
      dir = join(projectsRoot, p, 'memory');
    } else if (d.action === 'drop') {
      dir = join(memory, 'archive', e.project || 'inbox');
    } else {
      if (e.scope !== 'inbox') throw new Error('keep-inbox requires inbox memory.');
      dir = dirname(e.path);
    }

    const dest = join(dir, e.file);
    if (dest !== e.path && (existsSync(dest) || destinations.has(dest))) throw new Error(`Destination exists: ${dest}`);
    destinations.add(dest);

    return {
      e,
      dest,
      text: stamp(e.text, {
        triaged: new Date().toISOString().slice(0, 10),
        ...(d.action === 'standard' && d.topic ? { topic: d.topic.trim() } : {}),
      }),
    };
  });

  const lines = ops.map(o => `${apply ? 'move' : 'would move'} ${o.e.path} -> ${o.dest}`);
  if (apply) {
    const claude = join(root, '.claude', 'CLAUDE.md');
    if (existsSync(claude)) {
      const text = readFileSync(claude, 'utf8');
      const begin = '<!-- memory-standard:begin -->';
      const end = '<!-- memory-standard:end -->';
      const a = text.indexOf(begin);
      const b = text.indexOf(end);
      if ((a < 0) !== (b < 0) || (a >= 0 && (b < a || text.indexOf(begin, a + 1) >= 0 || text.indexOf(end, b + 1) >= 0))) {
        throw new Error('Broken standard index markers.');
      }
    }
    const indexes = new Map<string, string>();
    for (const o of ops) {
      if (o.e.scope === 'project' && o.e.path !== o.dest) {
        const path = join(dirname(o.e.path), 'MEMORY.md');
        if (existsSync(path)) {
          const text = indexes.get(path) ?? readFileSync(path, 'utf8');
          indexes.set(
            path,
            text
              .split(/\r?\n/)
              .filter(line => !line.includes(`](${o.e.file})`) && !line.includes(`](${o.e.file}#`))
              .join('\n')
          );
        }
      }
      if (o.dest !== o.e.path && o.dest.startsWith(projectsRoot + sep) && basename(dirname(o.dest)) === 'memory') {
        const path = join(dirname(o.dest), 'MEMORY.md');
        const text = indexes.get(path) ?? (existsSync(path) ? readFileSync(path, 'utf8') : '# Memory\n');
        indexes.set(path, text.trimEnd() + `\n- [${o.e.meta.name || o.e.file}](${o.e.file}) — ${o.e.meta.description || ''}\n`);
      }
    }
    for (const o of ops) {
      mkdirSync(dirname(o.dest), { recursive: true });
      writeFileSync(o.dest, o.text);
    }
    for (const o of ops) if (o.e.path !== o.dest) unlinkSync(o.e.path);
    for (const [path, text] of indexes) writeFileSync(path, text);
    indexMemory(root);
  }
  return lines;
}

export function promote(file: string, topic: string, root = homedir(), apply = false): string[] {
  const e =
    entries(root).find(e => resolve(e.path) === resolve(file)) ??
    entries(root).find(e => e.file === file && e.scope === 'inbox');
  if (!e || e.scope === 'standard') throw new Error('Memory not found in inbox or project.');
  return applyDecisions([{ file: e.file, project: e.project, action: 'standard', topic }], root, apply);
}
