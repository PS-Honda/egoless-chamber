import { existsSync, lstatSync, readlinkSync, unlinkSync, symlinkSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, toNamespacedPath } from 'node:path';
import { homedir } from 'node:os';
import { getContextPolicy, projectRoot } from './doctor';

const targets = ['claude', 'codex', 'agy', 'kiro', 'grok', 'opencode'];

function isObsoleteDrillingLink(path: string): boolean {
  try {
    if (!lstatSync(path).isSymbolicLink()) return false;
    const destination = resolve(dirname(path), readlinkSync(path));
    const oldSource = join(projectRoot, 'skills', 'core', 'drilling');
    return process.platform === 'win32'
      ? toNamespacedPath(destination).toLowerCase() === toNamespacedPath(oldSource).toLowerCase()
      : destination === oldSource;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return false;
  }
}

export function sync(options: { target?: string; apply?: boolean; home?: string } = {}): string[] {
  const home = options.home ?? homedir();
  const selected = options.target ?? 'all';
  if (selected !== 'all' && !targets.includes(selected)) throw new Error(`Unknown target: ${selected}`);
  const policy = getContextPolicy(home);
  if (typeof policy?.max_context_window !== 'number' || policy.max_context_window > 450000 || typeof policy.auto_compact_tokens !== 'number') {
    throw new Error('Invalid context policy.');
  }
  const lines = [`${options.apply ? 'Apply' : 'Dry run'}: context policy max ${policy.max_context_window}, compact ${policy.auto_compact_tokens}`];

  for (const target of targets.filter(name => selected === 'all' || selected === name)) {
    const base = target === 'opencode' ? join(home, '.config', 'opencode') : target === 'agy' ? join(home, '.agents') : join(home, `.${target}`);
    const skills = join(base, 'skills');
    for (const category of ['core', 'standalone']) {
      for (const name of readdirSync(join(projectRoot, 'skills', category))) {
        const source = join(projectRoot, 'skills', category, name);
        const dest = join(skills, name);
        lines.push(`${target}: ${source} -> ${dest}`);
        if (options.apply) {
          mkdirSync(skills, { recursive: true });
          try {
            const existing = lstatSync(dest).isSymbolicLink();
            if (existing && readlinkSync(dest) === source) continue;
            if (!existing) throw new Error(`Refusing to replace non-link: ${dest}`);
            const previous = readlinkSync(dest).replace(/\\/g, '/');
            const skillsRoot = join(projectRoot, 'skills').replace(/\\/g, '/') + '/';
            if (!previous.startsWith(skillsRoot)) throw new Error(`Refusing to replace unmanaged link: ${dest}`);
            unlinkSync(dest);
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
          }
          symlinkSync(source, dest, process.platform === 'win32' ? 'junction' : 'dir');
        }
      }
    }
    const obsolete = join(skills, 'drilling');
    if (isObsoleteDrillingLink(obsolete)) {
      lines.push(`${target}: remove obsolete skill link ${obsolete}`);
      if (options.apply) unlinkSync(obsolete);
    }
    if (target === 'codex') {
      const config = join(base, 'config.toml');
      lines.push(`${target}: context policy -> ${config}`);
      if (options.apply) {
        mkdirSync(base, { recursive: true });
        const content = existsSync(config) ? readFileSync(config, 'utf8') : '';
        const allLines = content.split(/\r?\n/);
        const firstTable = allLines.findIndex(line => /^\s*\[/.test(line));
        const top = allLines
          .slice(0, firstTable < 0 ? allLines.length : firstTable)
          .filter(line => !/^\s*(?:model_context_window|model_auto_compact_token_limit)\s*=/.test(line));
        const rest = firstTable < 0 ? [] : allLines.slice(firstTable);
        writeFileSync(
          config,
          [`model_context_window = ${policy.max_context_window}`, `model_auto_compact_token_limit = ${policy.auto_compact_tokens}`, ...top, ...rest].join('\n')
        );
      }
    } else if (target === 'claude') {
      const config = join(base, 'settings.json');
      lines.push(`${target}: context policy -> ${config}`);
      if (options.apply) {
        mkdirSync(base, { recursive: true });
        const settings = existsSync(config) ? JSON.parse(readFileSync(config, 'utf8')) : {};
        settings.env = { ...settings.env, CLAUDE_CODE_AUTO_COMPACT_WINDOW: String(policy.max_context_window) };
        writeFileSync(config, JSON.stringify(settings, null, 2) + '\n');
      }
    } else {
      lines.push(`${target}: context policy requires native configuration (manual)`);
    }
  }
  return lines;
}
