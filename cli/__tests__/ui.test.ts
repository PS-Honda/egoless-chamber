import { test, expect } from 'bun:test';
import { join } from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { afterAll } from 'bun:test';
import { isolatedEnv } from './helpers/fake-tools';
import {
  formatDoctor,
  formatError,
  formatMainHelp,
  formatMemoryList,
  formatRoute,
  formatSetup,
  formatShipCheck,
  formatStatusLine,
  formatSubcommandHelp,
  formatSync,
  formatTierlist,
  renderTable,
  resolveUiMode,
  stripAnsi,
  stripGlobalUiFlags,
  visibleWidth,
} from '../lib/ui';

const egoPath = join(import.meta.dir, '..', 'ego.ts');
// An empty home that is also the PATH: setup finds no real tool and reads no real file.
const home = mkdtempSync(join(tmpdir(), 'ego-ui-'));
afterAll(() => rmSync(home, { recursive: true, force: true }));

function runEgo(args: string[], env: Record<string, string | undefined> = {}, base: NodeJS.ProcessEnv = process.env) {
  return spawnSync(process.execPath, [egoPath, ...args], {
    encoding: 'utf8',
    env: { ...base, ...env },
  });
}

test('resolveUiMode respects flag and env precedence', () => {
  expect(resolveUiMode({ plain: true, color: true }, { FORCE_COLOR: '1' }, { isTTY: true })).toBe(false);
  expect(resolveUiMode({ noColor: true, color: true }, { FORCE_COLOR: '1' }, { isTTY: true })).toBe(false);
  expect(resolveUiMode({ color: true }, { NO_COLOR: '1' }, { isTTY: false })).toBe(true);
  expect(resolveUiMode({}, { NO_COLOR: '1', FORCE_COLOR: '1' }, { isTTY: true })).toBe(false);
  expect(resolveUiMode({}, { FORCE_COLOR: '1' }, { isTTY: false })).toBe(true);
  expect(resolveUiMode({}, { FORCE_COLOR: '0' }, { isTTY: false })).toBe(false);
  expect(resolveUiMode({}, { TERM: 'dumb' }, { isTTY: true })).toBe(false);
  expect(resolveUiMode({}, { TERM: 'xterm-256color' }, { isTTY: true })).toBe(true);
  expect(resolveUiMode({}, {}, { isTTY: false })).toBe(false);
});

test('stripGlobalUiFlags extracts display flags while preserving positional args and option values', () => {
  const res = stripGlobalUiFlags(['lane', 'open', 'feat/x', '--worktree', '/tmp/wt', '--color']);
  expect(res.flags.color).toBe(true);
  expect(res.args).toEqual(['lane', 'open', 'feat/x', '--worktree', '/tmp/wt']);

  const valuePreserved = stripGlobalUiFlags(['tracker', 'create', 'slug', '--title', '--plain', '--color']);
  expect(valuePreserved.flags.plain).toBeUndefined();
  expect(valuePreserved.flags.color).toBe(true);
  expect(valuePreserved.args).toEqual(['tracker', 'create', 'slug', '--title', '--plain']);
});

test('ANSI and table helpers handle width, padding, and truncation cleanly', () => {
  const colored = '\x1b[32m✓ ok\x1b[0m';
  expect(stripAnsi(colored)).toBe('✓ ok');
  expect(visibleWidth(colored)).toBe(4);

  const table = renderTable(
    ['Name', 'Status'],
    [['codex', '\x1b[32mavailable\x1b[0m'], ['very-long-harness-name', 'missing'], ['😀abc', 'ok']],
    { pretty: true, maxColWidths: [12, 10] }
  );
  expect(table).toContain('┌');
  expect(table).toContain('└');
  expect(stripAnsi(table)).toContain('very-long-h…');
  const emojiTable = renderTable(['X'], [['😀abc']], { pretty: true, maxColWidths: [2] });
  expect(stripAnsi(emojiTable)).toContain('😀…');

  const plainTable = renderTable(['Name', 'Status'], [['codex', 'available']], { pretty: false });
  expect(plainTable).not.toMatch(/\x1b\[/);
  expect(plainTable).toContain('Name | Status');
});

test('formatters emit zero ANSI codes in plain mode and preserve key info in pretty mode', () => {
  const helpPlain = formatMainHelp(false);
  const helpPretty = formatMainHelp(true);
  expect(helpPlain).not.toMatch(/\x1b\[/);
  expect(helpPretty).toMatch(/\x1b\[/);
  expect(stripAnsi(helpPretty)).toContain('EGOLESS//CHAMBER');
  expect(stripAnsi(helpPretty)).toContain('--plain, --no-color');

  const subPlain = formatSubcommandHelp('doctor', 'Usage:\n  ego doctor [--home <path>]', false);
  const subPretty = formatSubcommandHelp('doctor', 'Usage:\n  ego doctor [--home <path>]', true);
  expect(subPlain).toBe('Usage:\n  ego doctor [--home <path>]');
  expect(subPretty).toMatch(/\x1b\[/);
  expect(stripAnsi(subPretty)).toContain('Usage:');

  const docLines = [
    'codex: available',
    'grok: missing',
    'ego home: C:\\Users\\test\\.egoless-chamber',
    'context policy: warn 350000, compact 380000, max 400000',
    'C:\\Users\\test\\.codex\\config.toml: OK',
    'C:\\Users\\test\\.claude\\settings.json: OVER LIMIT',
    'hook config (settings.json): INVALID JSON',
    'C:\\Users\\test\\config.toml: missing (skipped)',
  ];
  expect(formatDoctor(docLines, false)).toBe(docLines.join('\n'));
  const docPretty = formatDoctor(docLines, true);
  expect(docPretty).toMatch(/\x1b\[/);
  expect(stripAnsi(docPretty)).toContain('Harnesses & Tools');
  expect(stripAnsi(docPretty)).toContain('Summary: 2 OK · 2 missing · 2 issues');

  const rawTier = 'Scope | Tier | Primary | Fallbacks | Max parallel\n--- | --- | --- | --- | ---\nraw_research | mid | codex gpt-6-sol | - | 3';
  expect(formatTierlist(rawTier, false)).toBe(rawTier);
  const tierPretty = formatTierlist(rawTier, true);
  expect(tierPretty).toContain('┌');
  expect(stripAnsi(tierPretty)).toContain('raw_research');

  const rawRoute = 'code_standard\nTier: mid\nPrimary: agy gemini-4\nFallbacks: (none)\nMax parallel: 4\nHint: agy --model gemini-4';
  expect(formatRoute(rawRoute, false)).toBe(rawRoute);
  expect(stripAnsi(formatRoute(rawRoute, true))).toContain('route: code_standard');

  const shipRows = [
    { title: 'AC-1', classification: 'LOCAL-DEVICE-PROVEN', verificationSource: 'evidence/a.log' },
    { title: 'AC-2', classification: 'FAILED', verificationSource: 'evidence/b.log', reason: 'exit 1' },
  ];
  expect(formatShipCheck(shipRows, false)).toBe(
    'AC-1: LOCAL-DEVICE-PROVEN (evidence/a.log)\nAC-2: FAILED (evidence/b.log) — exit 1'
  );
  expect(stripAnsi(formatShipCheck(shipRows, true))).toContain('Summary: 1 proven · 0 incomplete · 1 failed');

  expect(formatSync('ego sync', ['Dry run: preview'], false)).toBe('Dry run: preview');
  expect(stripAnsi(formatSync('ego mcp sync', ['would write C:/x/config.json'], true, false))).toContain('Dry run preview');
  expect(stripAnsi(formatSync('ego mcp sync', ['wrote C:/x/config.json'], true, true))).toContain('Applied');

  expect(formatSetup('Host: agy', false)).toBe('Host: agy');
  expect(stripAnsi(formatSetup('Host: agy', true))).toContain('Host: agy');

  const memEntries = [{ scope: 'project', project: 'ego', path: 'note.md', meta: { description: 'desc' } }];
  expect(formatMemoryList(memEntries, false)).toBe('project/ego: note.md — desc');
  expect(stripAnsi(formatMemoryList(memEntries, true))).toContain('project/ego');
  expect(stripAnsi(formatMemoryList([], true))).toContain('No memory entries found.');

  expect(formatStatusLine('ok', 'Gate OK (Tier 2): feat-x', false)).toBe('Gate OK (Tier 2): feat-x');
  expect(stripAnsi(formatStatusLine('ok', 'Gate OK (Tier 2): feat-x', true))).toBe('✓ Gate OK (Tier 2): feat-x');

  expect(formatError('boom', false)).toBe('boom');
  expect(formatError('bad \x1b[2J', false)).toBe('bad ');
  expect(formatError('c1 \x9b2J\x9d0;title\x9c', false)).toBe('c1 ');
  expect(formatError('ext \x1b[>4;2m\x1b[38:2::255:0:0m', false)).toBe('ext ');
  expect(stripAnsi(formatError('boom\ndetail', true))).toBe('✗ Error: boom\n  detail');
});

test('CLI subprocess defaults to plain when piped, honors --color/--plain/NO_COLOR/FORCE_COLOR, and keeps --json pure', () => {
  const pipedHelp = runEgo(['--help']);
  expect(pipedHelp.status).toBe(0);
  expect(pipedHelp.stdout).not.toMatch(/\x1b\[/);
  expect(pipedHelp.stdout).toContain('EGOLESS//CHAMBER');

  const forcedColor = runEgo(['--help'], { FORCE_COLOR: '1', NO_COLOR: '' });
  expect(forcedColor.status).toBe(0);
  expect(forcedColor.stdout).toMatch(/\x1b\[/);

  const overriddenByPlain = runEgo(['--help', '--plain'], { FORCE_COLOR: '1' });
  expect(overriddenByPlain.status).toBe(0);
  expect(overriddenByPlain.stdout).not.toMatch(/\x1b\[/);

  const overriddenByNoColorEnv = runEgo(['--help'], { FORCE_COLOR: '1', NO_COLOR: '1' });
  expect(overriddenByNoColorEnv.status).toBe(0);
  expect(overriddenByNoColorEnv.stdout).not.toMatch(/\x1b\[/);

  const coloredTierlist = runEgo(['tierlist', '--abstract', '--color']);
  expect(coloredTierlist.status).toBe(0);
  expect(coloredTierlist.stdout).toMatch(/\x1b\[/);
  expect(coloredTierlist.stdout).toContain('┌');

  const routeJson = runEgo(['route', 'code_standard', '--abstract', '--json', '--color'], { FORCE_COLOR: '1' });
  expect(routeJson.status).toBe(0);
  expect(routeJson.stdout).not.toMatch(/\x1b\[/);
  expect(JSON.parse(routeJson.stdout).scope).toBe('code_standard');

  const setupJson = runEgo(['setup', '--host', 'agy', '--available', 'agy', '--home', home, '--dry-run', '--json', '--color'], { FORCE_COLOR: '1' }, isolatedEnv(home));
  expect(setupJson.status).toBe(0);
  expect(setupJson.stdout).not.toMatch(/\x1b\[/);
  expect(JSON.parse(setupJson.stdout).host).toBe('agy');

  const errColor = runEgo(['unknown-command', '--color']);
  expect(errColor.status).toBe(2);
  expect(errColor.stderr).toMatch(/\x1b\[/);
  expect(stripAnsi(errColor.stderr)).toContain('✗ Error:');

  const errPlain = runEgo(['unknown-command', '--plain'], { FORCE_COLOR: '1' });
  expect(errPlain.status).toBe(2);
  expect(errPlain.stderr).not.toMatch(/\x1b\[/);

  const routeJsonErr = runEgo(['route', 'no-such-scope', '--json', '--color'], { FORCE_COLOR: '1' });
  expect(routeJsonErr.status).toBe(2);
  expect(routeJsonErr.stderr).not.toMatch(/\x1b\[/);
});
