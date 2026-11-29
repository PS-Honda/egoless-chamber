import { existsSync, lstatSync, readlinkSync, unlinkSync, symlinkSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, toNamespacedPath } from 'node:path';
import { homedir } from 'node:os';
import { getContextPolicy, projectRoot } from './doctor';
import { skillAliases } from './skill-aliases';

const targets = ['claude', 'codex', 'agy', 'kiro', 'grok', 'opencode'];
const skillLinkTargets = new Set(['kiro', 'opencode']);
const commandMarker = '---\n# Managed by ego sync\n';

function isLink(path: string): boolean {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw error;
  }
}

function pointsToSkill(path: string, source: string): boolean {
  try {
    if (!lstatSync(path).isSymbolicLink()) return false;
    const destination = readlinkSync(path);
    return destination === source || (process.platform === 'win32' && destination === toNamespacedPath(source));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return false;
  }
}

function syncSkills(target: string, skills: string, apply: boolean, lines: string[], inherited: string[]): void {
  for (const category of ['core', 'standalone']) {
    for (const name of readdirSync(join(projectRoot, 'skills', category))) {
      const source = join(projectRoot, 'skills', category, name);
      const dest = join(skills, name);
      if (inherited.some(dir => pointsToSkill(join(dir, name), source))) {
        lines.push(`${target}: skipped ${name} (already loaded from a shared skills directory).`);
        continue;
      }
      lines.push(`${target}: ${source} -> ${dest}`);
      if (!apply) continue;
      if (pointsToSkill(dest, source)) continue;
      mkdirSync(skills, { recursive: true });
      try {
        const existing = lstatSync(dest).isSymbolicLink();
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
  const obsolete = join(skills, 'drilling');
  if (pointsToSkill(obsolete, join(projectRoot, 'skills', 'core', 'drilling'))) {
    lines.push(`${target}: remove obsolete skill link ${obsolete}`);
    if (apply) unlinkSync(obsolete);
  }
}

function syncOpenCodeCommands(base: string, apply: boolean, lines: string[]): void {
  const commands = join(base, 'commands');
  const folder = join(commands, 'ego');
  if ([commands, folder].some(path => isLink(path) || (existsSync(path) && !lstatSync(path).isDirectory()))) {
    lines.push('opencode: skipped /ego commands (commands directory is linked or occupied).');
    return;
  }
  const aliases = [...skillAliases, { alias: 'pap', skill: 'pick-and-paste', summary: 'Build an offline decision form' }];
  for (const { alias, skill, summary } of aliases) {
    const dest = join(folder, `${alias}.md`);
    const content = `${commandMarker}description: ${JSON.stringify(summary)}\n---\n\nLoad and follow the \`${skill}\` skill using the skill tool.\n\n$ARGUMENTS\n`;
    if (isLink(dest)) {
      lines.push(`opencode: kept unmanaged command ${dest}`);
      continue;
    }
    if (existsSync(dest)) {
      if (!lstatSync(dest).isFile()) {
        lines.push(`opencode: kept unmanaged command ${dest}`);
        continue;
      }
      const current = readFileSync(dest, 'utf8').replace(/\r\n/g, '\n');
      if (current === content) continue;
      if (!current.startsWith(commandMarker)) {
        lines.push(`opencode: kept unmanaged command ${dest}`);
        continue;
      }
    }
    lines.push(`opencode: /ego/${alias} -> ${dest}`);
    if (apply) {
      mkdirSync(folder, { recursive: true });
      writeFileSync(dest, content);
    }
  }
}

export function sync(options: { target?: string; skills?: string; apply?: boolean; home?: string } = {}): string[] {
  const home = options.home ?? homedir();
  const selected = options.target ?? 'all';
  if (selected !== 'all' && !targets.includes(selected)) throw new Error(`Unknown target: ${selected}`);
  const skillMode = options.skills ?? 'auto';
  if (skillMode !== 'auto' && skillMode !== 'link' && skillMode !== 'skip') throw new Error('--skills must be auto, link, or skip.');
  const policy = getContextPolicy(home);
  if (!Number.isSafeInteger(policy.max_context_window) || policy.max_context_window <= 0 || policy.max_context_window > 450000 ||
      !Number.isSafeInteger(policy.auto_compact_tokens) || policy.auto_compact_tokens <= 0 || policy.auto_compact_tokens > policy.max_context_window) {
    throw new Error('Invalid context policy.');
  }
  const lines = [`${options.apply ? 'Apply' : 'Dry run'}: context policy max ${policy.max_context_window}, compact ${policy.auto_compact_tokens}`];

  for (const target of targets.filter(name => selected === 'all' || selected === name)) {
    const base = target === 'opencode'
      ? join((options.home === undefined && process.env.XDG_CONFIG_HOME) || join(home, '.config'), 'opencode')
      : target === 'agy' ? join(home, '.agents') : join(home, `.${target}`);
    const skills = join(base, 'skills');
    if (skillMode === 'link' || (skillMode === 'auto' && skillLinkTargets.has(target) && !isLink(dirname(base)) && !isLink(base) && !isLink(skills))) {
      const inherited = skillMode === 'auto' && target === 'opencode'
        ? [join(home, '.agents', 'skills'), ...(process.env.OPENCODE_DISABLE_CLAUDE_CODE === '1' ? [] : [join(home, '.claude', 'skills')])]
        : [];
      syncSkills(target, skills, options.apply ?? false, lines, inherited);
      if (target === 'opencode') syncOpenCodeCommands(base, options.apply ?? false, lines);
    } else {
      lines.push(`${target}: skipped skill links (${skillMode === 'skip' ? 'explicit skip' : skillLinkTargets.has(target) ? 'linked skills directory' : 'use the plugin'}).`);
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
        settings.env = {
          ...settings.env,
          CLAUDE_CODE_AUTO_COMPACT_WINDOW: String(policy.max_context_window),
          CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: String(Math.max(1, Math.floor(policy.auto_compact_tokens * 100 / policy.max_context_window))),
        };
        writeFileSync(config, JSON.stringify(settings, null, 2) + '\n');
      }
    } else {
      lines.push(`${target}: context policy requires native configuration (manual)`);
    }
  }
  return lines;
}
