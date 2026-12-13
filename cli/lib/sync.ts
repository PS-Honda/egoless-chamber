import { existsSync, lstatSync, readlinkSync, unlinkSync, symlinkSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, toNamespacedPath } from 'node:path';
import { homedir } from 'node:os';
import { spawnSync } from 'node:child_process';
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

/** Sets the User env var only for the real home directory, never a test temp home. */
export function syncAgyAutoCompactEnv(limitTokens: number, home: string): void {
  if (process.platform !== 'win32') return;
  if (resolve(home) !== resolve(homedir())) return;
  const value = String(limitTokens);
  spawnSync(
    'powershell',
    ['-NoProfile', '-Command', `[Environment]::SetEnvironmentVariable('AGY_CLI_AUTO_COMPACT_OVERRIDE','${value}','User')`],
    { encoding: 'utf8' }
  );
}

function renderAgyContextWarn(warnTokens: number, compactTokens: number, maxTokens: number): string {
  return `import { closeSync, existsSync, openSync, readSync, statSync } from 'node:fs';

const WARN_TOKENS = ${warnTokens};
const COMPACT_TOKENS = ${compactTokens};
const MAX_TOKENS = ${maxTokens};
const TAIL_BYTES = 65536;

function emit(payload: unknown): void {
  process.stdout.write(JSON.stringify(payload));
}

try {
  const input = JSON.parse(await new Response(Bun.stdin.stream()).text()) as { transcriptPath?: unknown };
  const transcriptPath = input.transcriptPath;
  if (typeof transcriptPath !== 'string' || transcriptPath.length === 0 || !existsSync(transcriptPath)) {
    emit({});
    process.exit(0);
  }
  const size = statSync(transcriptPath).size;
  const length = Math.min(TAIL_BYTES, size);
  const buffer = Buffer.alloc(length);
  const start = size - length;
  const fd = openSync(transcriptPath, 'r');
  try {
    if (length > 0) readSync(fd, buffer, 0, length, start);
  } finally {
    closeSync(fd);
  }
  let text = buffer.toString('utf8');
  if (start > 0) {
    const newline = text.indexOf('\\n');
    text = newline >= 0 ? text.slice(newline + 1) : '';
  }
  let totalTokens: number | null = null;
  const lines = text.split(/\\r?\\n/);
  for (let index = lines.length - 1; index >= 0; index--) {
    const line = lines[index]?.trim() ?? '';
    if (!line.startsWith('{')) continue;
    let parsed: { input_tokens?: unknown; cache_read_tokens?: unknown };
    try {
      parsed = JSON.parse(line) as { input_tokens?: unknown; cache_read_tokens?: unknown };
    } catch {
      continue;
    }
    if (typeof parsed.input_tokens !== 'number' || !Number.isFinite(parsed.input_tokens)) continue;
    const cache = typeof parsed.cache_read_tokens === 'number' && Number.isFinite(parsed.cache_read_tokens) ? parsed.cache_read_tokens : 0;
    totalTokens = parsed.input_tokens + cache;
    break;
  }
  if (totalTokens === null) {
    emit({});
  } else if (totalTokens >= COMPACT_TOKENS) {
    emit({
      injectSteps: [{
        systemMessage: {
          systemMessage: '',
          metadata: {
            user_markdown: '⚠️ **Context Alert (ego policy):** ~' + Math.round(totalTokens / 1000) + 'k / ' + Math.round(MAX_TOKENS / 1000) + 'k tokens — แนะนำพิมพ์ \`/compact\` ตอนนี้เพื่อประหยัด quota',
          },
        },
      }],
    });
  } else if (totalTokens >= WARN_TOKENS) {
    emit({
      injectSteps: [{
        systemMessage: {
          systemMessage: '',
          metadata: {
            user_markdown: '⚠️ **Context Warning (ego policy):** ~' + Math.round(totalTokens / 1000) + 'k / ' + Math.round(MAX_TOKENS / 1000) + 'k tokens (เตือนที่ ' + Math.round(WARN_TOKENS / 1000) + 'k, แนะนำ \`/compact\` ที่ ' + Math.round(COMPACT_TOKENS / 1000) + 'k)',
          },
        },
      }],
    });
  } else {
    emit({});
  }
} catch {
  emit({});
}
process.exit(0);
`;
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
  const compactPct = Math.max(1, Math.floor(policy.auto_compact_tokens * 100 / policy.max_context_window));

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
          CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: String(compactPct),
        };
        writeFileSync(config, JSON.stringify(settings, null, 2) + '\n');
      }
    } else if (target === 'grok') {
      const config = join(base, 'config.toml');
      lines.push(`${target}: context policy -> ${config}`);
      if (options.apply) {
        mkdirSync(base, { recursive: true });
        const content = existsSync(config) ? readFileSync(config, 'utf8') : '';
        const allLines = content ? content.split(/\r?\n/) : [];
        let inModelSection = false;
        const updated = allLines.map(line => {
          if (/^\s*\[/.test(line)) {
            inModelSection = /^\s*\[model\b/.test(line);
            return line;
          }
          if (inModelSection && /^\s*context_window\s*=\s*\d+/.test(line)) {
            return `context_window = ${policy.max_context_window}`;
          }
          return line;
        });
        const sessionStart = updated.findIndex(line => /^\s*\[session\]\s*(?:#.*)?$/.test(line));
        const thresholdLine = `auto_compact_threshold_percent = ${compactPct}`;
        if (sessionStart >= 0) {
          let sessionEnd = updated.findIndex((line, idx) => idx > sessionStart && /^\s*\[/.test(line));
          if (sessionEnd < 0) sessionEnd = updated.length;
          const thresholdIdx = updated.findIndex(
            (line, idx) => idx > sessionStart && idx < sessionEnd && /^\s*auto_compact_threshold_percent\s*=/.test(line)
          );
          if (thresholdIdx >= 0) {
            updated[thresholdIdx] = thresholdLine;
          } else {
            updated.splice(sessionStart + 1, 0, thresholdLine);
          }
        } else {
          if (updated.length > 0 && updated[updated.length - 1] !== '') updated.push('');
          updated.push('[session]', thresholdLine);
        }
        const output = updated.join('\n');
        writeFileSync(config, output.endsWith('\n') ? output : `${output}\n`);
      }
    } else if (target === 'opencode') {
      const config = join(base, 'opencode.json');
      if (!existsSync(config)) {
        lines.push(`${target}: context policy skipped (no opencode.json)`);
      } else {
        lines.push(`${target}: context policy -> ${config}`);
        if (options.apply) {
          const settings = JSON.parse(readFileSync(config, 'utf8')) as {
            provider?: Record<string, { models?: Record<string, { limit?: { context?: unknown } }> }>;
            compaction?: Record<string, unknown>;
          };
          if (settings.provider && typeof settings.provider === 'object') {
            for (const provider of Object.values(settings.provider)) {
              if (!provider?.models || typeof provider.models !== 'object') continue;
              for (const model of Object.values(provider.models)) {
                if (model?.limit && typeof model.limit === 'object' && typeof model.limit.context === 'number' && model.limit.context > policy.max_context_window) {
                  model.limit.context = policy.max_context_window;
                }
              }
            }
          }
          settings.compaction = { ...(settings.compaction ?? {}), auto: true };
          writeFileSync(config, JSON.stringify(settings, null, 2) + '\n');
        }
      }
    } else if (target === 'kiro') {
      const config = join(base, 'settings', 'cli.json');
      if (!existsSync(config)) {
        lines.push(`${target}: context policy skipped (no settings/cli.json; no native token cap)`);
      } else {
        lines.push(`${target}: context policy -> ${config} (auto-compaction enabled; no native token cap)`);
        if (options.apply) {
          const settings = JSON.parse(readFileSync(config, 'utf8')) as Record<string, unknown>;
          settings['chat.enableContextUsageIndicator'] = true;
          settings['chat.disableAutoCompaction'] = false;
          writeFileSync(config, JSON.stringify(settings, null, 2) + '\n');
        }
      }
    } else if (target === 'agy') {
      lines.push(`agy: no native context-window cap in Antigravity CLI (use /context and /compact at ${policy.warn_tokens}-${policy.auto_compact_tokens})`);
      lines.push(
        process.platform === 'win32'
          ? `agy: AGY_CLI_AUTO_COMPACT_OVERRIDE=${policy.auto_compact_tokens}`
          : `agy: export AGY_CLI_AUTO_COMPACT_OVERRIDE=${policy.auto_compact_tokens}`
      );
      const geminiConfigDir = join(home, '.gemini', 'config');
      const hooksDir = join(geminiConfigDir, 'hooks');
      const hookScriptPath = join(hooksDir, 'ego-context-warn.ts');
      const hooksJsonPath = join(geminiConfigDir, 'hooks.json');
      lines.push(`agy: context warn hook -> ${hooksJsonPath} (warn ${policy.warn_tokens}, compact ${policy.auto_compact_tokens})`);
      if (options.apply) {
        if (!Number.isSafeInteger(policy.warn_tokens) || policy.warn_tokens <= 0) {
          throw new Error('Invalid context policy.');
        }
        mkdirSync(hooksDir, { recursive: true });
        writeFileSync(hookScriptPath, renderAgyContextWarn(policy.warn_tokens, policy.auto_compact_tokens, policy.max_context_window));
        let hooks: Record<string, unknown> = {};
        if (existsSync(hooksJsonPath)) {
          const raw = readFileSync(hooksJsonPath, 'utf8').trim();
          if (raw.length > 0) {
            const parsed: unknown = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
              throw new Error(`Refusing to replace non-object hooks config: ${hooksJsonPath}`);
            }
            hooks = parsed as Record<string, unknown>;
          }
        }
        hooks['ego-context-warn'] = {
          enabled: true,
          PreInvocation: [
            {
              type: 'command',
              command: 'bun ./hooks/ego-context-warn.ts',
              timeout: 5,
            },
          ],
        };
        writeFileSync(hooksJsonPath, JSON.stringify(hooks, null, 2) + '\n');
        syncAgyAutoCompactEnv(policy.auto_compact_tokens, home);
      }
    } else {
      lines.push(`${target}: context policy requires native configuration (manual)`);
    }
  }
  return lines;
}
