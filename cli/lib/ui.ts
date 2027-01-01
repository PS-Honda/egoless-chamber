export type UiFlags = {
  color?: boolean;
  plain?: boolean;
  noColor?: boolean;
};

const VALUE_OPTIONS = new Set([
  '--repo',
  '--root',
  '--home',
  '--target',
  '--skills',
  '--mcp-file',
  '--profile',
  '--config',
  '--host',
  '--available',
  '--secondary',
  '--models',
  '--proof-env',
  '--out',
  '--codebase-search',
  '--global-instructions',
  '--code-worker',
  '--lane-auto-clean',
  '--worktree',
  '--landed',
  '--summary-file',
  '--site',
  '--project',
  '--cloud-id',
  '--issue',
  '--title',
  '--type-id',
  '--details-file',
  '--note-file',
  '--dir',
  '--scope',
  '--locale',
  '--topic',
  '--env',
  '--mode',
  '--ball',
  '--note',
  '--brief',
  '--cwd',
  '--timeout',
]);

/**
 * Strip global UI display flags (--color, --plain, --no-color) from argv
 * without consuming option values that happen to match a flag name.
 */
export function stripGlobalUiFlags(argv: string[]): { args: string[]; flags: UiFlags } {
  const args: string[] = [];
  const flags: UiFlags = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    const prev = i > 0 ? argv[i - 1] : undefined;
    if (prev && VALUE_OPTIONS.has(prev)) {
      args.push(token);
      continue;
    }
    if (token === '--plain') {
      flags.plain = true;
    } else if (token === '--no-color') {
      flags.noColor = true;
    } else if (token === '--color') {
      flags.color = true;
    } else {
      args.push(token);
    }
  }
  return { args, flags };
}

/**
 * Resolve whether rich ANSI formatting is enabled.
 * Precedence: --plain/--no-color > --color > NO_COLOR > FORCE_COLOR > (isTTY && TERM !== 'dumb').
 */
export function resolveUiMode(
  flags: UiFlags,
  env: Record<string, string | undefined> = process.env,
  stream?: { isTTY?: boolean }
): boolean {
  if (flags.plain || flags.noColor) return false;
  if (flags.color) return true;
  if (env.NO_COLOR !== undefined && env.NO_COLOR !== '') return false;
  if (env.FORCE_COLOR !== undefined && env.FORCE_COLOR !== '' && env.FORCE_COLOR !== '0') return true;
  return Boolean(stream?.isTTY) && env.TERM !== 'dumb';
}

const ANSI_SGR_RE = /\x1b\[[0-9;]*m/g;
const TERMINAL_CONTROL_RE =
  /(?:\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x9d[^\x07\x9c]*(?:\x07|\x9c)|(?:\x1b\[|\x9b)[\x30-\x3f]*[\x20-\x2f]*[\x40-\x7e]|\x1b[@-Z\\-_]|[\x00-\x08\x0b-\x1f\x7f-\x9f])/g;

/** Strip ANSI SGR escape sequences from text. */
export function stripAnsi(text: string): string {
  return text.replace(ANSI_SGR_RE, '');
}

/** Strip terminal escape and control sequences (preserving newlines and tabs) from untrusted text. */
export function sanitizeTerminalText(text: string): string {
  return text.replace(TERMINAL_CONTROL_RE, '');
}

/** Return the visible character width of text, ignoring ANSI SGR escape codes. */
export function visibleWidth(text: string): number {
  return [...stripAnsi(text)].length;
}

export type Palette = {
  enabled: boolean;
  bold: (s: string) => string;
  dim: (s: string) => string;
  cyan: (s: string) => string;
  green: (s: string) => string;
  yellow: (s: string) => string;
  red: (s: string) => string;
  magenta: (s: string) => string;
  gray: (s: string) => string;
  white: (s: string) => string;
  bgRed: (s: string) => string;
};

/** Create an ANSI styling palette; returns passthrough functions when disabled. */
export function createPalette(enabled: boolean): Palette {
  const wrap = (open: string, close = '\x1b[0m') =>
    enabled ? (s: string) => `${open}${s}${close}` : (s: string) => s;
  return {
    enabled,
    bold: wrap('\x1b[1m'),
    dim: wrap('\x1b[2m'),
    cyan: wrap('\x1b[36m'),
    green: wrap('\x1b[32m'),
    yellow: wrap('\x1b[33m'),
    red: wrap('\x1b[31m'),
    magenta: wrap('\x1b[35m'),
    gray: wrap('\x1b[90m'),
    white: wrap('\x1b[37m'),
    bgRed: wrap('\x1b[41;37m'),
  };
}

function padEndVisible(text: string, width: number): string {
  const diff = width - visibleWidth(text);
  return diff > 0 ? text + ' '.repeat(diff) : text;
}

function truncateVisible(text: string, maxWidth: number): string {
  if (maxWidth <= 0) return '';
  if (visibleWidth(text) <= maxWidth) return text;
  if (maxWidth === 1) return '…';
  // Strip ANSI and iterate by Unicode code points to avoid splitting surrogate pairs (e.g. emojis).
  const chars = [...stripAnsi(text)];
  return chars.slice(0, maxWidth - 1).join('') + '…';
}

/** Render a top-level title banner. */
export function banner(title: string, subtitle?: string, pretty = true): string {
  const p = createPalette(pretty);
  if (!pretty) return subtitle ? `${title} — ${subtitle}` : title;
  const head = p.bold(p.cyan(title));
  return subtitle ? `${head} ${p.dim('— ' + subtitle)}` : head;
}

/** Render a section heading. */
export function section(title: string, pretty = true): string {
  const p = createPalette(pretty);
  return pretty ? p.bold(p.white(title)) : title;
}

export type TableOptions = {
  pretty?: boolean;
  maxWidth?: number;
  maxColWidths?: number[];
};

/**
 * Render an aligned Unicode box-drawn table (when pretty=true) or pipe-delimited Markdown table (when pretty=false).
 */
export function renderTable(headers: string[], rows: string[][], options: TableOptions = {}): string {
  const pretty = options.pretty ?? true;
  if (!pretty) {
    return [
      headers.join(' | '),
      headers.map(() => '---').join(' | '),
      ...rows.map(r => r.join(' | ')),
    ].join('\n');
  }

  const p = createPalette(true);
  const colCount = headers.length;
  const termCols = options.maxWidth ?? (process.stdout.columns || 120);
  const widths = headers.map((h, i) => {
    const maxData = rows.reduce((m, r) => Math.max(m, visibleWidth(r[i] ?? '')), 0);
    let w = Math.max(visibleWidth(h), maxData);
    const cap = options.maxColWidths?.[i];
    if (cap && w > cap) w = cap;
    return w;
  });

  // Shrink widest columns if total table width exceeds terminal width (3 chars per col padding/border + 1 final border).
  const overhead = colCount * 3 + 1;
  while (widths.reduce((a, b) => a + b, 0) + overhead > termCols) {
    let widestIdx = 0;
    for (let i = 1; i < widths.length; i++) {
      if (widths[i] > widths[widestIdx]) widestIdx = i;
    }
    if (widths[widestIdx] <= 8) break;
    widths[widestIdx] -= 1;
  }

  const border = (left: string, mid: string, right: string) =>
    p.gray(left + widths.map(w => '─'.repeat(w + 2)).join(mid) + right);
  const pipe = p.gray('│');
  const formatRow = (cells: string[], isHeader = false) => {
    const formatted = widths.map((w, i) => {
      const cell = truncateVisible(cells[i] ?? '', w);
      const padded = padEndVisible(cell, w);
      return isHeader ? p.bold(p.cyan(padded)) : padded;
    });
    return `${pipe} ${formatted.join(` ${pipe} `)} ${pipe}`;
  };

  return [
    border('┌', '┬', '┐'),
    formatRow(headers, true),
    border('├', '┼', '┤'),
    ...rows.map(r => formatRow(r, false)),
    border('└', '┴', '┘'),
  ].join('\n');
}

function badge(kind: 'ok' | 'fail' | 'warn' | 'muted', p: Palette): string {
  switch (kind) {
    case 'ok':
      return p.green('✓');
    case 'fail':
      return p.red('✗');
    case 'warn':
      return p.yellow('!');
    case 'muted':
      return p.dim('○');
  }
}

function tierBadge(tier: string, p: Palette): string {
  switch (tier.trim().toLowerCase()) {
    case 'lead':
      return p.cyan(p.bold(tier));
    case 'mid':
      return p.green(tier);
    case 'cheap':
      return p.yellow(tier);
    default:
      return tier;
  }
}

/** Format main `ego --help` output. */
export function formatMainHelp(pretty: boolean): string {
  const p = createPalette(pretty);
  const groups: Array<{ title: string; items: Array<[string, string]> }> = [
    {
      title: 'Setup & Health',
      items: [
        ['doctor [--home <path>]', 'Check harnesses, models, context policy, and config/hooks'],
        ['setup [options]', 'Save host, tools, and options; asks nothing'],
        ['sync [--target <h>] [--apply]', 'Sync skills and context policy (dry-run by default)'],
        ['mcp sync [--profile <p>] [--apply]', 'Sync MCP server configurations across harnesses'],
      ],
    },
    {
      title: 'Routing',
      items: [
        ['tierlist [--abstract]', 'List all scopes and their model routing'],
        ['route <scope> [--json] [--abstract]', 'Show routing and CLI hint for a scope'],
      ],
    },
    {
      title: 'Workspace & Items',
      items: [
        ['workspace init|use|clear|storage', 'Manage ledger workspace and storage mode'],
        ['item new <type> <slug>', 'Create a new tracked item (feat|bug|improve|spike)'],
        ['item quick [type] <slug> --goal <text>', 'Create and activate a lean Tier 1/2 item'],
        ['item scaffold|activate|deactivate <slug>', 'Scaffold templates or bind active item'],
        ['item gate <slug> [--review]', 'Verify risk tier, TASKS.md, active binding, and review'],
        ['item stage <slug> <stage>', 'Persist item stage, run mode, and TASKS.md heartbeat'],
        ['item decisions <slug>', 'List locked decisions from SPEC.md'],
        ['item review <slug> --summary-file <json>', 'Record PR & Security review verdicts'],
      ],
    },
    {
      title: 'Tracker & Memory',
      items: [
        ['tracker configure|link|status|check|create|comment', 'Manage local or Jira issue tracking'],
        ['memory list|audit|promote|triage-html|apply|sync', 'Inspect, audit, and triage shared memory'],
      ],
    },
    {
      title: 'Delivery, Lanes & Plugins',
      items: [
        ['ship-check <item> [--env <e>] [--dry-run]', 'Verify acceptance criteria and render report'],
        ['lane open|close <branch>', 'Manage isolated worktree lanes and cleanup'],
        ['lane run <scope> --brief <file>', 'Validate brief, route, and execute a bounded lane'],
        ['build-plugin [--root <path>] [--check]', 'Build or verify the 4-harness plugin bundle'],
      ],
    },
  ];

  const cmdWidth = Math.max(...groups.flatMap(g => g.items.map(([c]) => c.length))) + 2;
  const lines: string[] = [
    banner('EGOLESS//CHAMBER', 'Lean, harness-agnostic engineering workflow CLI', pretty),
    '',
  ];
  for (const group of groups) {
    lines.push(section(group.title, pretty));
    for (const [cmd, desc] of group.items) {
      const paddedCmd = cmd.padEnd(cmdWidth);
      lines.push(`  ${p.cyan(paddedCmd)}${p.dim(desc)}`);
    }
    lines.push('');
  }
  lines.push(section('Display Options', pretty));
  lines.push(`  ${p.cyan('--color'.padEnd(cmdWidth))}${p.dim('Force ANSI colors even when piped')}`);
  lines.push(`  ${p.cyan('--plain, --no-color'.padEnd(cmdWidth))}${p.dim('Disable ANSI colors and box borders')}`);
  return lines.join('\n');
}

/** Format subcommand `--help` output while preserving `Usage:`. */
export function formatSubcommandHelp(command: string, rawUsage: string, pretty: boolean): string {
  if (!pretty) return rawUsage;
  const p = createPalette(true);
  const lines = rawUsage.split(/\r?\n/);
  const out: string[] = [banner(`ego ${command}`, 'Command usage', true), ''];
  for (const line of lines) {
    if (line.trim() === 'Usage:') {
      out.push(p.bold(line));
    } else {
      const highlighted = line
        .replace(/(\bego\s+[a-z0-9-]+(?:\s+[a-z0-9-]+)?)/i, m => p.cyan(m))
        .replace(/(<[^>]+>)/g, m => p.yellow(m))
        .replace(/(\[--[^\]]+\])/g, m => p.dim(m));
      out.push(highlighted);
    }
  }
  return out.join('\n');
}

/** Format `ego doctor` output into grouped sections with status badges. */
export function formatDoctor(lines: string[], pretty: boolean): string {
  if (!pretty) return lines.join('\n');
  const p = createPalette(true);
  const tools: string[] = [];
  const policy: string[] = [];
  const configs: string[] = [];
  const models: string[] = [];
  let okCount = 0;
  let missingCount = 0;
  let issueCount = 0;

  for (const rawLine of lines) {
    const line = sanitizeTerminalText(rawLine);
    if (line.startsWith('models ')) {
      models.push(`  ${badge('ok', p)} ${line.slice('models '.length)}`);
      continue;
    }
    if (line.startsWith('warning: ')) {
      issueCount++;
      models.push(`  ${badge('warn', p)} ${p.yellow(line.slice('warning: '.length))}`);
      continue;
    }
    if (line.endsWith(': available') || line.includes(': missing')) {
      const idx = line.indexOf(': ');
      const name = line.slice(0, idx);
      const status = line.slice(idx + 2);
      if (status === 'available') {
        okCount++;
        tools.push(`  ${badge('ok', p)} ${name.padEnd(12)} ${p.green('available')}`);
      } else if (
        status === 'missing' &&
        !name.includes('/') &&
        !name.includes('\\') &&
        !name.includes('.')
      ) {
        missingCount++;
        tools.push(`  ${badge('muted', p)} ${name.padEnd(12)} ${p.dim('missing')}`);
      } else {
        missingCount++;
        configs.push(`  ${badge('muted', p)} ${name}: ${p.dim(status)}`);
      }
      continue;
    }

    if (
      line.startsWith('ego home:') ||
      line.startsWith('context policy:') ||
      line.startsWith('registry max context:')
    ) {
      const idx = line.indexOf(':');
      const label = line.slice(0, idx);
      const val = line.slice(idx + 1).trim();
      const isOk = val.endsWith(' OK');
      if (isOk) okCount++;
      else if (val.includes('OVER LIMIT')) issueCount++;
      const styledVal = isOk
        ? val.replace(/OK$/, p.green('OK'))
        : val.includes('OVER LIMIT')
          ? p.red(val)
          : p.cyan(val);
      policy.push(`  ${badge(val.includes('OVER LIMIT') ? 'fail' : 'ok', p)} ${p.dim(label + ':')} ${styledVal}`);
      continue;
    }

    if (
      line.includes('OVER LIMIT') ||
      line.includes('hook missing') ||
      /\bINVALID\b/i.test(line)
    ) {
      issueCount++;
      configs.push(`  ${badge('fail', p)} ${p.red(line)}`);
    } else if (line.endsWith(': OK')) {
      okCount++;
      const idx = line.lastIndexOf(': OK');
      configs.push(`  ${badge('ok', p)} ${line.slice(0, idx)}: ${p.green('OK')}`);
    } else {
      configs.push(`  ${badge('warn', p)} ${p.yellow(line)}`);
    }
  }

  const out: string[] = [banner('ego doctor', 'Environment & harness diagnostics', true), ''];
  if (tools.length) {
    out.push(section('Harnesses & Tools', true), ...tools, '');
  }
  if (models.length) {
    out.push(section('Models', true), ...models, '');
  }
  if (policy.length) {
    out.push(section('Environment & Policy', true), ...policy, '');
  }
  if (configs.length) {
    out.push(section('Config & Hooks', true), ...configs, '');
  }
  const summaryParts = [
    p.green(`${okCount} OK`),
    p.dim(`${missingCount} missing`),
    issueCount > 0 ? p.red(`${issueCount} issues`) : p.dim('0 issues'),
  ];
  out.push(`${p.bold('Summary:')} ${summaryParts.join(p.dim(' · '))}`);
  return out.join('\n');
}

/** Format `ego tierlist` Markdown pipe table into a Unicode box-drawn table. */
export function formatTierlist(rawTable: string, pretty: boolean): string {
  if (!pretty) return rawTable;
  const p = createPalette(true);
  const lines = rawTable.split(/\r?\n/).filter(Boolean);
  if (lines.length < 3) return rawTable;
  const headers = lines[0].split('|').map(s => s.trim());
  const rows = lines.slice(2).map(line => {
    const cells = line.split('|').map(s => s.trim());
    if (cells[1]) cells[1] = tierBadge(cells[1], p);
    return cells;
  });
  return [
    banner('ego tierlist', 'Task routing table', true),
    '',
    renderTable(headers, rows, { pretty: true, maxColWidths: [18, 8, 36, 44, 12] }),
  ].join('\n');
}

/** Format `ego route <scope>` output. */
export function formatRoute(rawText: string, pretty: boolean): string {
  if (!pretty) return rawText;
  const p = createPalette(true);
  const lines = rawText.split(/\r?\n/);
  if (!lines.length) return rawText;
  const out: string[] = [banner(`route: ${lines[0]}`, undefined, true)];
  for (const line of lines.slice(1)) {
    const match = /^(Tier|Primary|Fallbacks|Max parallel|Hint):\s*(.*)$/.exec(line);
    if (match) {
      const [, key, val] = match;
      const styledVal =
        key === 'Tier'
          ? tierBadge(val, p)
          : key === 'Hint'
            ? p.cyan(val)
            : key === 'Primary'
              ? p.green(val)
              : val;
      out.push(`  ${p.bold(key.padEnd(13))} ${styledVal}`);
    } else {
      out.push(`  ${p.dim(line)}`);
    }
  }
  return out.join('\n');
}

export type ShipCheckRow = {
  title: string;
  classification: string;
  verificationSource: string;
  reason?: string;
};

/** Format `ego ship-check` rows. Preserves exact plain output when pretty=false. */
export function formatShipCheck(rows: ShipCheckRow[], pretty: boolean): string {
  if (!pretty) {
    return rows
      .map(row => `${row.title}: ${row.classification} (${row.verificationSource})${row.reason ? ` — ${row.reason}` : ''}`)
      .join('\n');
  }
  const p = createPalette(true);
  let proven = 0;
  let failed = 0;
  let incomplete = 0;

  const lines: string[] = [banner('ego ship-check', 'Acceptance criteria verification', true), ''];
  for (const row of rows) {
    const cls = row.classification;
    let icon = badge('warn', p);
    let styledCls = p.yellow(cls);
    if (cls.includes('PROVEN')) {
      proven++;
      icon = badge('ok', p);
      styledCls = p.green(cls);
    } else if (cls === 'FAILED') {
      failed++;
      icon = badge('fail', p);
      styledCls = p.red(cls);
    } else {
      incomplete++;
    }
    const reason = row.reason ? p.dim(` — ${row.reason}`) : '';
    lines.push(`  ${icon} ${p.bold(row.title)}: ${styledCls} ${p.dim(`(${row.verificationSource})`)}${reason}`);
  }
  lines.push('');
  lines.push(
    `${p.bold('Summary:')} ${p.green(`${proven} proven`)}${p.dim(' · ')}${
      incomplete > 0 ? p.yellow(`${incomplete} incomplete`) : p.dim('0 incomplete')
    }${p.dim(' · ')}${failed > 0 ? p.red(`${failed} failed`) : p.dim('0 failed')}`
  );
  return lines.join('\n');
}

/** Format `ego sync`, `ego mcp sync`, or `ego memory promote|apply` output. */
export function formatSync(title: string, lines: string[], pretty: boolean, apply = false): string {
  if (!pretty) return lines.join('\n');
  const p = createPalette(true);
  const isDry = !apply || lines.some(l => /dry run|would\s+/i.test(l));
  const out: string[] = [
    banner(title, isDry ? 'Dry run preview (pass --apply to write)' : 'Applied', true),
    '',
  ];
  for (const rawLine of lines) {
    const line = sanitizeTerminalText(rawLine);
    if (/dry run|would\s+/i.test(line)) {
      out.push(`  ${badge('warn', p)} ${p.yellow(line)}`);
    } else if (/manual|skip|unchanged/i.test(line)) {
      out.push(`  ${badge('muted', p)} ${p.dim(line)}`);
    } else if (/removed|delete|error|fail/i.test(line)) {
      out.push(`  ${badge('fail', p)} ${p.red(line)}`);
    } else {
      out.push(`  ${badge('ok', p)} ${line}`);
    }
  }
  return out.join('\n');
}

/** Format non-JSON `ego setup` output. */
export function formatSetup(rawText: string, pretty: boolean): string {
  if (!pretty) return rawText;
  const p = createPalette(true);
  const lines = rawText.split(/\r?\n/);
  const out: string[] = [banner('ego setup', 'Harness & model routing configuration', true), ''];
  for (const line of lines) {
    const kv = /^([^:]+):\s+(.+)$/.exec(line);
    if (kv) {
      out.push(`  ${p.bold(kv[1] + ':')} ${p.cyan(kv[2])}`);
    } else if (line.trim()) {
      out.push(`  ${line}`);
    }
  }
  return out.join('\n');
}

export type MemoryListEntry = {
  scope: string;
  project?: string;
  path: string;
  meta: { description?: string };
};

/** Format `ego memory list` output. */
export function formatMemoryList(entries: MemoryListEntry[], pretty: boolean): string {
  if (!pretty) {
    return entries
      .map(e => `${e.scope}${e.project ? `/${e.project}` : ''}: ${e.path} — ${e.meta.description || ''}`)
      .join('\n');
  }
  const p = createPalette(true);
  if (entries.length === 0) {
    return p.dim('No memory entries found.');
  }
  const rows = entries.map(e => [
    `${e.scope}${e.project ? `/${e.project}` : ''}`,
    e.path,
    e.meta.description || '',
  ]);
  return [
    banner('ego memory list', `${entries.length} entries`, true),
    '',
    renderTable(['Scope', 'Path', 'Description'], rows, { pretty: true, maxColWidths: [20, 44, 48] }),
  ].join('\n');
}

/** Format a single status line with an optional badge in pretty mode. */
export function formatStatusLine(kind: 'ok' | 'info' | 'warn' | 'fail', text: string, pretty: boolean): string {
  if (!pretty) return text;
  const p = createPalette(true);
  const icon = kind === 'info' ? p.cyan('•') : badge(kind, p);
  const body = kind === 'fail' ? p.red(text) : kind === 'warn' ? p.yellow(text) : text;
  return `${icon} ${body}`;
}

/** Format an error message for stderr, stripping unsafe terminal control sequences. */
export function formatError(message: string, pretty: boolean): string {
  const safe = sanitizeTerminalText(message);
  if (!pretty) return safe;
  const p = createPalette(true);
  const [first, ...rest] = safe.split(/\r?\n/);
  const lines = [`${p.bold(p.red('✗ Error:'))} ${p.red(first)}`];
  for (const r of rest) {
    lines.push(`  ${r}`);
  }
  return lines.join('\n');
}
