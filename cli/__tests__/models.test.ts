import { afterAll, expect, test } from 'bun:test';
import { chmodSync, existsSync, linkSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadFamilies, matchFamily, parseModelList, refreshModels, resolveModel, runList } from '../lib/models';
import { repoRoot } from '../lib/persona';
import { route, routes, tierlist } from '../lib/route';
import { doctor } from '../lib/doctor';
import { fakeTools, isolatedEnv } from './helpers/fake-tools';

const root = mkdtempSync(join(tmpdir(), 'ego-models-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const families = loadFamilies(repoRoot);

const codexList = (...slugs: Array<[string, string]>) =>
  JSON.stringify({ models: slugs.map(([slug, visibility]) => ({ slug, visibility, supported_reasoning_levels: [] })) });
const agyList = (...ids: string[]) => ['Fetching available models...', ...ids.map(id => `${id}\tLabel of ${id}`)].join('\r\n');
const kiroList = (...ids: string[]) => JSON.stringify({ models: ids.map(id => ({ model_id: id, model_name: id })), default_model: 'auto' });

for (const [label, tool, output, cheap, mid] of [
  ['codex: 6.10 over 6.9, hidden entries skipped', 'codex',
    codexList(['gpt-6.9-sol', 'list'], ['gpt-6.10-sol', 'list'], ['gpt-9-sol', 'hide'], ['gpt-6-luna', 'list'], ['gpt-7-luna', 'hide']),
    'gpt-6-luna', 'gpt-6.10-sol'],
  ['agy: tab lines only, versionless last', 'agy',
    agyList('gemini-helium-high', 'gemini-4-helium-high', 'gemini-4-hydrogen-low', 'gemini-5-hydrogen-high'),
    'gemini-4-hydrogen-low', 'gemini-4-helium-high'],
  ['agy: versionless when no versioned name matches', 'agy', agyList('gemini-helium-high', 'gemini-hydrogen-low'),
    'gemini-hydrogen-low', 'gemini-helium-high'],
  ['kiro-cli: JSON, - and . are the same separator', 'kiro-cli',
    kiroList('claude-sonnet-4-5', 'claude-sonnet-4.10', 'claude-haiku-4.5', 'claude-haiku-4-6'),
    'claude-haiku-4-6', 'claude-sonnet-4.10'],
  ['no match gives the default, never a similar name', 'agy', agyList('gemini-4-helium-low', 'gemini-4-hydrogen-lower'),
    'default', 'default'],
] as const) {
  test(`newest version: ${label}`, () => {
    const ids = parseModelList(output);
    const context = { families, cache: { [tool]: { at: '', ids } } };
    for (const [tier, expected] of [['cheap', cheap], ['mid', mid]] as const) {
      const result = resolveModel(tool, tier, context);
      expect(result.model).toBe(expected);
      expect(result.reason).toBe(expected === 'default' ? 'no match' : undefined);
    }
  });
}

test('a list of plain ids is read one per line and a version must be digits', () => {
  expect(parseModelList('provider/a\nprovider/b-1\n')).toEqual(['provider/a', 'provider/b-1']);
  expect(matchFamily('gpt-{version}-sol', ['gpt-x-sol', 'gpt-6-solar', 'my-gpt-6-sol'])).toBeUndefined();
});

const day = (n: number) => new Date(Date.UTC(2027, 0, n));

function fixture(name: string, local: string[]) {
  const home = join(root, name);
  mkdirSync(join(home, '.egoless-chamber'), { recursive: true });
  writeFileSync(join(home, '.egoless-chamber', 'models.local.toml'), local.join('\n'));
  return home;
}

test('agy rename changes the route at the next listing with one line; a failed listing keeps the answer', () => {
  const home = fixture('rename', ['host = "agy"', 'available_harnesses = ["agy"]']);
  let output: string | null = agyList('gemini-helium-high', 'gemini-hydrogen-low');
  let calls = 0;
  const lines: string[] = [];
  const env = {};
  const refresh = (now: Date) => refreshModels({
    tools: ['agy'], overrides: [], families, home, env, now, report: line => lines.push(line),
    lister: () => { calls++; return output; },
  });
  const mid = (cache: ReturnType<typeof refresh>) => resolveModel('agy', 'mid', { families, cache }).model;

  expect(mid(refresh(day(1)))).toBe('gemini-helium-high');
  output = agyList('gemini-5-helium-high', 'gemini-hydrogen-low');
  // Under 24 hours old: not listed again.
  expect(mid(refresh(new Date(day(2).getTime() - 1000)))).toBe('gemini-helium-high');
  expect(calls).toBe(1);
  expect(lines).toEqual([]);
  expect(mid(refresh(day(3)))).toBe('gemini-5-helium-high');
  expect(lines).toEqual(['agy mid: gemini-helium-high -> gemini-5-helium-high']);

  output = null;
  const failed = refresh(day(5));
  expect(mid(failed)).toBe('gemini-5-helium-high');
  expect(failed.agy).toMatchObject({ failed: true, at: day(5).toISOString() });
  expect(failed.agy.change).toMatchObject({ tier: 'mid', from: 'gemini-helium-high', to: 'gemini-5-helium-high', at: day(3).toISOString() });
  // A failed try counts: the next call within the day does not list.
  refresh(new Date(day(5).getTime() + 1000));
  expect(calls).toBe(3);
  expect(lines).toHaveLength(1);
});

test('route uses the injected lister, notes a list that is not available, and --abstract never lists', () => {
  const home = fixture('unavailable', ['host = "codex"', 'available_harnesses = ["codex"]']);
  const options = { home, env: {}, lister: () => null, cwd: root };
  const result = JSON.parse(route('code_standard', true, options));
  expect(result.primary.model).toBe('default');
  expect(result.adapted_note).toContain('model list not available');
  expect(result.cli_hint).toBe('codex -c model_reasoning_effort=medium');
  const never = () => { throw new Error('--abstract must not list'); };
  expect(Object.keys(routes({ abstract: true, home, lister: never }))).toHaveLength(14);
  expect(tierlist({ abstract: true, home, lister: never })).toContain('<cheap>');
});

for (const [tool, hint] of [
  ['claude', 'claude'], ['codex', 'codex'], ['agy', 'agy'], ['grok', 'grok'], ['kiro-cli', 'kiro-cli'], ['opencode', 'opencode'],
] as const) {
  test(`${tool}: the default model and effort auto put no flag in the hint`, () => {
    const home = fixture(`hint-${tool}`, [
      `host = "${tool}"`, `available_harnesses = ["${tool}"]`,
      `[model_overrides.${tool}]`, 'cheap = "default"',
    ]);
    const result = JSON.parse(route('code_cheap', true, { home, env: {}, lister: () => null, cwd: root }));
    expect(result.primary).toEqual({ harness: tool, model: 'default', effort: 'auto' });
    expect(result.cli_hint).toBe(hint);
  });
}

test('the local override wins over persona, persona over the family', () => {
  const home = fixture('order', [
    'host = "claude"', 'available_harnesses = ["claude"]',
    '[model_overrides.claude]', 'mid = "from-local"',
  ]);
  writeFileSync(join(home, '.egoless-chamber', 'persona.toml'),
    '[model_catalog.claude]\nmid = "from-persona"\nlead = "persona-lead"\n');
  const table = routes({ home, env: {} });
  expect(table.code_standard.primary.model).toBe('from-local');
  expect(table.frame_grill.primary.model).toBe('persona-lead');
  expect(table.code_cheap.primary.model).toBe('haiku');
});

test('an empty home with Claude only shows all 14 scopes without setup and lists nothing', () => {
  const home = join(root, 'empty');
  const lister = () => { throw new Error('claude aliases need no listing'); };
  const table = routes({ home, env: { CLAUDECODE: '1', PATH: fakeTools(join(root, 'none'), {}) }, lister });
  expect(Object.keys(table)).toHaveLength(14);
  for (const item of Object.values(table)) {
    expect(item.primary.harness).toBe('claude');
    expect(item.primary.model).toBe({ cheap: 'haiku', mid: 'sonnet', lead: 'default' }[item.tier]);
  }
  expect(existsSync(join(home, '.egoless-chamber'))).toBe(false);
});

test('without a file the host is the first tool on PATH, alone; no tool is a clear error', () => {
  const path = fakeTools(join(root, 'two'), { agy: agyList('gemini-helium-high'), 'kiro-cli': null });
  const listed: string[] = [];
  const table = routes({ home: join(root, 'first'), env: { PATH: path }, lister: command => (listed.push(command[0]), null) });
  expect(Object.values(table).every(item => item.primary.harness === 'agy' && item.fallbacks.length === 0)).toBe(true);
  expect(listed).toEqual(['agy']);
  expect(() => routes({ home: join(root, 'nothing'), env: { PATH: fakeTools(join(root, 'no-tools'), {}) } }))
    .toThrow('Install one of: claude, codex, agy, grok, kiro-cli, opencode');
});

test('the default lister starts the executable found on PATH and reports failure as null', () => {
  const path = fakeTools(join(root, 'with space', 'bin'), { agy: agyList('gemini-helium-high'), codex: null });
  const env = isolatedEnv(path);
  expect(parseModelList(runList(['agy', 'models'], env, root)!)).toEqual(['gemini-helium-high']);
  expect(runList(['codex', 'debug', 'models'], env, root)).toBeNull();
  expect(runList(['kiro-cli'], env, root)).toBeNull();
});

test('a listing leaves its cache under the given home', () => {
  const home = join(root, 'cache');
  refreshModels({ tools: ['agy'], overrides: [], families, home, env: {}, now: day(1), lister: () => agyList('gemini-helium-high') });
  const cache = JSON.parse(readFileSync(join(home, '.egoless-chamber', 'models.cache.json'), 'utf8'));
  expect(cache.agy).toMatchObject({ at: day(1).toISOString(), ids: ['gemini-helium-high'], resolved: { mid: 'gemini-helium-high' } });
});

test('a listing that only printed a message counts as failed and keeps the ids; a renamed family stays visible', () => {
  const home = fixture('message', ['host = "agy"', 'available_harnesses = ["agy"]']);
  const env = { PATH: '' };
  const refresh = (output: string) =>
    refreshModels({ tools: ['agy'], overrides: [], families, home, env, force: true, lister: () => output });
  for (const message of ['Fetching available models...\nUnauthorized', 'Unauthorized', 'https://example.invalid/login']) {
    expect(parseModelList(message)).toEqual([]);
  }
  refresh(agyList('gemini-helium-high'));
  const cache = refresh('Fetching available models...\r\nUnauthorized\r\n');
  expect(cache.agy).toMatchObject({ failed: true, ids: ['gemini-helium-high'], resolved: { mid: 'gemini-helium-high' } });
  const lines = doctor(home, root, { env, lister: () => agyList('gemini-5-argon-high') });
  expect(lines).toContain('warning: agy mid: no listed model matches the family gemini-{version}-helium-high');
});

test('the cache is replaced as a whole, never written in place', () => {
  const home = join(root, 'atomic');
  const ego = join(home, '.egoless-chamber');
  const refresh = (id: string) =>
    refreshModels({ tools: ['agy'], overrides: [], families, home, env: {}, force: true, report: () => {}, lister: () => agyList(id) });
  refresh('gemini-helium-high');
  const before = readFileSync(join(ego, 'models.cache.json'), 'utf8');
  // A second name for the same file: writing in place would change it too.
  linkSync(join(ego, 'models.cache.json'), join(root, 'atomic-old.json'));
  refresh('gemini-5-helium-high');
  expect(readFileSync(join(root, 'atomic-old.json'), 'utf8')).toBe(before);
  expect(readFileSync(join(ego, 'models.cache.json'), 'utf8')).toContain('gemini-5-helium-high');
  expect(readdirSync(ego)).toEqual(['models.cache.json']);
});

test('a listing runs in the ego directory, or in the home when there is none', () => {
  const dirs: string[] = [];
  const run = (name: string, write?: boolean) => refreshModels({
    tools: ['agy'], overrides: [], families, home: join(root, name), env: {}, write,
    lister: (_command, _env, cwd) => (dirs.push(cwd), null),
  });
  run('cwd');
  run('cwd-dry', false);
  writeFileSync(join(root, 'cwd-file'), 'a file where the home should be');
  run('cwd-file');
  expect(dirs).toEqual([join(root, 'cwd', '.egoless-chamber'), join(root, 'cwd-dry'), join(root, 'cwd-file')]);
  expect(existsSync(join(root, 'cwd-dry'))).toBe(false);

  // The real lister starts the tool there, so a project's own settings are not loaded.
  const bin = join(root, 'where-bin');
  mkdirSync(bin, { recursive: true });
  const windows = process.platform === 'win32';
  const tool = join(bin, windows ? 'where-am-i.cmd' : 'where-am-i');
  writeFileSync(tool, windows ? '@echo off\r\necho here> ran-here.txt\r\n' : '#!/bin/sh\necho here > ran-here.txt\n');
  chmodSync(tool, 0o755);
  const cwd = join(root, 'where-cwd');
  mkdirSync(cwd);
  runList(['where-am-i'], isolatedEnv(bin), cwd);
  expect(existsSync(join(cwd, 'ran-here.txt'))).toBe(true);
  expect(existsSync(join(process.cwd(), 'ran-here.txt'))).toBe(false);
});
