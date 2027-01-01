import { test, expect, afterAll } from 'bun:test';
import { existsSync, mkdtempSync, mkdirSync, readdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { adaptTierlist, loadScopesRegistry, renderLocalModelsToml, setup, SUPPORTED_HARNESSES } from '../lib/setup';
import { route, routes } from '../lib/route';
import { doctor } from '../lib/doctor';
import { loadFamilies, resolveModel, type ModelCatalog } from '../lib/models';
import { repoRoot } from '../lib/persona';
import { formatDoctor, stripAnsi } from '../lib/ui';
import { fakeTools, isolatedEnv } from './helpers/fake-tools';
import { codebaseSearchMode, configureCodebaseSearch } from '../lib/codebase-search';

const root = mkdtempSync(join(tmpdir(), 'ego-setup-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

// Every spawned `ego` sees only these fake tools and never the real ego home.
const path = fakeTools(join(root, 'bin'), { codex: null, agy: null, 'kiro-cli': null, opencode: null, claude: '', grok: '' });
const spawnEgo = (args: string[], env = isolatedEnv(path), cwd?: string) =>
  Bun.spawnSync([process.execPath, join(import.meta.dir, '..', 'ego.ts'), ...args], { env, cwd });

const families = loadFamilies(repoRoot);
const adapt = (host: string, availableHarnesses: string[], local: ModelCatalog = {}) =>
  adaptTierlist({ host, availableHarnesses, resolve: (tool, tier) => resolveModel(tool, tier, { families, local, cache: {} }) });
const choices = (a: ReturnType<typeof adaptTierlist>) =>
  Object.values(a.task_routing).flatMap(r => [r.primary, ...r.fallbacks]);

test('global instructions are opt-in, idempotent, short, and reversible in native files', () => {
  const home = join(root, 'global-home');
  const paths = [
    join(home, '.claude', 'CLAUDE.md'), join(home, '.codex', 'AGENTS.override.md'),
    join(home, '.kiro', 'steering', 'AGENTS.md'), join(home, '.config', 'opencode', 'AGENTS.md'),
  ];
  const inactive = join(home, '.codex', 'AGENTS.md');
  mkdirSync(dirname(paths[0]), { recursive: true });
  mkdirSync(dirname(paths[1]), { recursive: true });
  mkdirSync(dirname(paths[3]), { recursive: true });
  const own = '\uFEFF# My Claude rules\r\nKeep these exactly.\r\n';
  writeFileSync(paths[0], own);
  writeFileSync(paths[1], '# Codex override\n');
  writeFileSync(inactive, '# Original Codex rules\n');
  writeFileSync(paths[3], '# OpenCode rules\n');
  const out = join(home, 'models.toml');
  const run = (...args: string[]) => spawnEgo(['setup', '--host', 'codex',
    '--available', 'codex,claude,agy,grok,kiro-cli,opencode', '--home', home, '--out', out, ...args]);
  const preview = run('--global-instructions', 'on', '--dry-run', '--json');
  expect(preview.exitCode).toBe(0);
  expect(JSON.parse(preview.stdout.toString()).host).toBe('codex');
  expect(preview.stderr.toString()).toContain('Would update EGO global instructions');
  expect(existsSync(out)).toBe(false);
  expect(existsSync(paths[2])).toBe(false);
  expect(run().exitCode).toBe(0);
  expect(readFileSync(paths[0], 'utf8')).toBe(own);
  expect(existsSync(paths[2])).toBe(false);
  expect(run('--global-instructions', 'on').exitCode).toBe(0);
  const installed = paths.map(path => readFileSync(path, 'utf8'));
  for (const content of installed) {
    expect(content.match(/global-instructions:start/g)?.length).toBe(1);
    expect(content).toContain('kernel/AGENTS.md');
    expect(content.length).toBeLessThan(550);
  }
  expect(readFileSync(inactive, 'utf8')).toBe('# Original Codex rules\n');
  expect(existsSync(join(home, '.gemini'))).toBe(false);
  expect(existsSync(join(home, '.grok'))).toBe(false);
  expect(run('--global-instructions', 'on').exitCode).toBe(0);
  expect(paths.map(path => readFileSync(path, 'utf8'))).toEqual(installed);
  expect(run('--global-instructions', 'off').exitCode).toBe(0);
  expect(readFileSync(paths[0], 'utf8')).toBe(own);
  expect(readFileSync(paths[1], 'utf8')).toBe('# Codex override\n');
  expect(existsSync(paths[2])).toBe(false);
  expect(readFileSync(paths[3], 'utf8')).toBe('# OpenCode rules\n');
});

test('setup keeps the OpenCode Claude fallback and restores pre-existing empty files', () => {
  const home = join(root, 'global-fallback');
  const claude = join(home, '.claude', 'CLAUDE.md');
  const opencode = join(home, '.config', 'opencode', 'AGENTS.md');
  const kiro = join(home, '.kiro', 'steering', 'AGENTS.md');
  mkdirSync(dirname(claude), { recursive: true });
  mkdirSync(dirname(kiro), { recursive: true });
  writeFileSync(claude, 'Keep my shared rules.');
  writeFileSync(kiro, '');
  const run = (available: string, mode: string) => spawnEgo(['setup', '--host', 'opencode',
    '--available', available, '--home', home, '--out', join(home, 'models.toml'), '--global-instructions', mode]);
  const openCodeOnly = run('opencode', 'on');
  expect(openCodeOnly.exitCode).toBe(2);
  expect(openCodeOnly.stderr.toString()).toContain('OpenCode inherits existing Claude global instructions');
  expect(existsSync(join(home, 'models.toml'))).toBe(false);
  expect(readFileSync(claude, 'utf8')).toBe('Keep my shared rules.');
  expect(run('opencode,claude,kiro-cli', 'on').exitCode).toBe(0);
  expect(existsSync(opencode)).toBe(false);
  expect(readFileSync(claude, 'utf8')).toContain('kernel/AGENTS.md');
  expect(readFileSync(kiro, 'utf8')).toContain('kernel/AGENTS.md');
  expect(run('opencode,claude,kiro-cli', 'off').exitCode).toBe(0);
  expect(readFileSync(claude, 'utf8')).toBe('Keep my shared rules.');
  expect(readFileSync(kiro, 'utf8')).toBe('');
  mkdirSync(dirname(opencode), { recursive: true });
  writeFileSync(opencode, '');
  expect(run('opencode', 'on').exitCode).toBe(0);
  expect(readFileSync(opencode, 'utf8')).toContain('kernel/AGENTS.md');
  expect(run('opencode', 'off').exitCode).toBe(0);
  expect(readFileSync(opencode, 'utf8')).toBe('');
});

test('setup selects and preserves an OpenCode worker while keeping review independent', () => {
  const home = join(root, 'custom-worker');
  const out = join(home, 'models.toml');
  const run = (...args: string[]) => spawnEgo(['setup', '--host', 'codex',
    '--available', 'codex,agy,opencode', '--home', home, '--out', out, '--json', ...args]);
  expect(run('--models', JSON.stringify({ opencode: { mid: 'provider/model;extra' } }))
    .stderr.toString()).toContain('Use the full provider/model ID');
  expect(run('--models', JSON.stringify({ opencode: { cheap: 'bare-model' } }), '--code-worker', 'opencode')
    .stderr.toString()).toContain('Use the full provider/model ID');
  expect(existsSync(out)).toBe(false);
  // No bound mid model is needed any more.
  const unbound = JSON.parse(run('--code-worker', 'opencode', '--dry-run').stdout.toString());
  expect(unbound.task_routing.code_standard.primary).toMatchObject({ harness: 'opencode', model: 'default' });

  const selected = run('--models', JSON.stringify({ opencode: { mid: 'bailian-token-plan/qwen4-max' } }), '--code-worker', 'opencode');
  expect(selected.exitCode).toBe(0);
  const configured = JSON.parse(selected.stdout.toString());
  expect(configured.task_routing.code_standard.primary).toMatchObject({ harness: 'opencode', model: 'bailian-token-plan/qwen4-max' });
  expect(configured.task_routing.code_complex.primary.harness).toBe('agy');
  expect(configured.task_routing.blind_review.primary.harness).not.toBe('opencode');
  expect(configured.task_routing.blind_review.fallbacks.every((choice: { harness: string }) => choice.harness !== 'opencode')).toBe(true);
  const retained = run();
  expect(retained.exitCode).toBe(0);
  expect(JSON.parse(retained.stdout.toString()).task_routing.code_standard.primary).toEqual(configured.task_routing.code_standard.primary);
  expect(JSON.parse(route('code-standard', true, { configPath: out, home, env: {}, lister: () => null, cwd: home })).cli_hint)
    .toBe('opencode --model bailian-token-plan/qwen4-max');
  const reset = run('--code-worker', 'auto');
  expect(reset.exitCode).toBe(0);
  expect(JSON.parse(reset.stdout.toString()).task_routing.code_standard.primary.harness).toBe('agy');
});

test('setup keeps saved overrides and the worker across temporary harness removal', () => {
  const home = join(root, 'saved-models');
  const out = join(home, 'models.toml');
  const run = (available: string, ...args: string[]) => {
    const result = spawnEgo(['setup', '--host', 'codex', '--available', available, '--home', home, '--out', out, '--json', ...args]);
    expect(result.stderr.toString()).toBe('');
    expect(result.exitCode).toBe(0);
    return JSON.parse(result.stdout.toString());
  };
  const models = { codex: { mid: 'saved-codex' }, opencode: { mid: 'provider/saved-worker' } };
  const initial = run('codex,opencode', '--models', JSON.stringify(models), '--code-worker', 'opencode');
  expect(initial.model_overrides).toEqual(models);

  const parked = run('codex');
  expect(parked.model_overrides).toEqual(models);
  expect(parked.code_standard_harness).toBe('opencode');
  expect(parked.task_routing.code_standard.primary).toMatchObject({ harness: 'codex', model: 'saved-codex' });
  expect(run('codex,opencode').task_routing.code_standard.primary).toEqual(initial.task_routing.code_standard.primary);

  const updated = run('codex,opencode', '--models', JSON.stringify({ codex: { mid: 'updated-codex' } }));
  expect(updated.model_overrides).toEqual({ ...models, codex: { mid: 'updated-codex' } });
});

test('setup asks nothing, needs no flags, and uses no second tool on its own', () => {
  const home = join(root, 'fresh');
  const out = join(home, '.egoless-chamber', 'models.local.toml');
  const env = isolatedEnv(path, { CLAUDECODE: '1' });
  const preview = spawnEgo(['setup', '--home', home, '--dry-run'], env);
  expect(preview.stderr.toString()).toBe('');
  expect(preview.exitCode).toBe(0);
  expect(existsSync(join(home, '.egoless-chamber'))).toBe(false);

  const result = spawnEgo(['setup', '--home', home], env);
  expect(result.exitCode).toBe(0);
  const text = result.stdout.toString();
  expect(text).toContain('Host: claude');
  expect(text).toContain('Tools in use: claude\n');
  expect(text).toContain('Found but not used: codex, agy, grok, kiro-cli, opencode. To use them: ego setup --available claude,codex,agy,grok,kiro-cli,opencode');
  expect(text).toContain('Models for claude: cheap haiku, mid sonnet, lead default');
  expect(text).toContain('--codebase-search guide|install');
  expect(Bun.TOML.parse(readFileSync(out, 'utf8'))).toEqual({
    host: 'claude', proof_env: 'local-container', available_harnesses: ['claude'],
  });
  expect(existsSync(`${out}.bak`)).toBe(false);
});

test('--models takes only the three tiers', () => {
  const result = spawnEgo(['setup', '--host', 'claude', '--home', join(root, 'tiers'), '--models', '{"claude":{"light":"haiku"}}']);
  expect(result.exitCode).toBe(2);
  expect(result.stderr.toString()).toContain('--models takes the tiers cheap, mid, lead');
});

// The shape that setup wrote before: computed routes and a catalog beside the choices.
const oldFile = [
  'host = "agy"',
  'secondary_host = "claude"',
  'code_standard_harness = "agy"',
  'host_mode = "host-native-plus-heavy-lanes"',
  'proof_env = "local-device"',
  'available_harnesses = ["agy", "claude", "opencode"]',
  'opencode_confirmed_cheap_model = "provider/auto"',
  '[model_catalog]',
  'agy = { apex = "gemini-carbon-high", mid = "gemini-helium-high", cheap = "gemini-hydrogen-low", lead = "gemini-neon-high", light = "gemini-helium-medium" }',
  'claude = { lead = "sonnet", mid = "sonnet", light = "sonnet" }',
  'opencode = { mid = "provider/flash", cheap = "provider/gone" }',
  'codex = { mid = "gpt-6.1-sol" }',
  '[task_routing.code_standard]',
  'primary = { harness = "agy", model = "gemini-old", effort = "medium" }',
  'fallbacks = []',
  'max_parallel = 4',
  'tier = "mid"',
  '',
].join('\n');
const lists: Record<string, string> = {
  agy: 'gemini-helium-high\tHelium\ngemini-4-hydrogen-low\tHydrogen\ngemini-4-neon-high\tNeon\n',
  opencode: 'provider/flash\nprovider/auto\n',
  codex: JSON.stringify({ models: [{ slug: 'gpt-6.2-sol', visibility: 'list' }, { slug: 'gpt-6.1-sol', visibility: 'list' }] }),
};
const lister = (command: string[]) => lists[command[0]] ?? null;

test('an old file gives working routes without setup; setup migrates it, backs it up and names what it dropped', async () => {
  const home = join(root, 'old-format');
  const out = join(home, '.egoless-chamber', 'models.local.toml');
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, oldFile);
  const env = { PATH: '' };
  const table = routes({ home, env, lister });
  expect(table.code_standard.primary).toMatchObject({ harness: 'agy', model: 'gemini-helium-high' });
  // OpenCode comes first for cheap work, but it has no known cheap model left here.
  expect(table.code_cheap.primary).toMatchObject({ harness: 'claude', model: 'haiku' });
  expect(table.code_cheap.fallbacks).toContainEqual({ harness: 'agy', model: 'gemini-4-hydrogen-low', effort: 'auto' });
  expect(table.stakeholder_docs.primary).toMatchObject({ harness: 'claude', model: 'sonnet' });
  expect(table.frame_grill.primary).toMatchObject({ harness: 'agy', model: 'default' });
  expect(readFileSync(out, 'utf8')).toBe(oldFile);
  expect(doctor(home, root, { env, lister })).toContain('warning: settings file has the old format; run ego setup to rewrite it');

  writeFileSync(`${out}.bak`, 'an earlier backup');
  const text = await setup({ home, env, lister });
  expect(readFileSync(`${out}.bak`, 'utf8')).toBe('an earlier backup');
  expect(readFileSync(`${out}.bak.1`, 'utf8')).toBe(oldFile);
  expect(text).toContain(`Backup: ${out}.bak.1`);
  for (const line of [
    'Kept: host agy', 'Kept: secondary_host claude', 'Kept: code_standard_harness agy', 'Kept: proof_env local-device',
    'Kept: available_harnesses agy,claude,opencode', 'Kept: opencode mid provider/flash as an override',
    'Dropped: agy mid gemini-helium-high (the family gives the same model)',
    'Dropped: agy cheap gemini-hydrogen-low (no longer in the agy model list)',
    'Dropped: claude mid sonnet (the family gives the same model)',
    'Dropped: codex mid gpt-6.1-sol (older version of the family; now follows the newest)',
    'Dropped: opencode cheap provider/gone (no longer in the opencode model list)',
    "Dropped: agy lead gemini-neon-high (lead is now the tool's own default)",
    'Dropped: agy apex gemini-carbon-high (this tier no longer exists)',
    'Dropped: claude light sonnet (this tier no longer exists)',
    'Dropped: task_routing (routes are now computed at each call)',
  ]) expect(text.split('\n')).toContain(line);
  expect(Bun.TOML.parse(readFileSync(out, 'utf8'))).toEqual({
    host: 'agy', secondary_host: 'claude', code_standard_harness: 'agy', proof_env: 'local-device',
    available_harnesses: ['agy', 'claude', 'opencode'], model_overrides: { opencode: { mid: 'provider/flash' } },
  });
  expect(routes({ home, env, lister })).toEqual(table);
});

test('doctor shows each tool in use and warns about what needs attention', () => {
  const home = join(root, 'doctor');
  const ego = join(home, '.egoless-chamber');
  mkdirSync(ego, { recursive: true });
  writeFileSync(join(ego, 'models.local.toml'), [
    'host = "agy"', 'available_harnesses = ["agy", "codex", "claude"]',
    '[model_overrides.agy]', 'cheap = "gemini-removed"',
  ].join('\n'));
  writeFileSync(join(ego, 'persona.toml'), '[model_catalog.claude]\nlight = "haiku"\napex = "opus"\n');
  writeFileSync(join(ego, 'models.cache.json'), JSON.stringify({
    agy: { at: '2027-01-01T00:00:00.000Z', resolved: { mid: 'gemini-helium-high' } },
  }));
  const env = { PATH: '' };
  const lines = doctor(home, root, { env, lister: command => command[0] === 'agy' ? 'gemini-4-hydrogen-low\tH\n' : null });
  expect(lines).toContain("models agy: cheap gemini-removed (local override), mid default (tool default: no match)");
  expect(lines).toContain("models codex: cheap default (tool default: model list not available), mid default (tool default: model list not available)");
  expect(lines).toContain('models claude: cheap haiku (family alias), mid sonnet (family alias)');
  expect(lines).toContain('warning: agy cheap override gemini-removed is not in the agy model list');
  expect(lines).toContain('warning: agy mid: no listed model matches the family gemini-{version}-helium-high');
  expect(lines).toContain('warning: codex model list not available');
  expect(lines).toContain('warning: persona model_catalog.claude.light is ignored; the tiers are cheap, mid, lead');
  expect(lines).toContain('warning: persona model_catalog.claude.apex is ignored; the tiers are cheap, mid, lead');
  expect(lines.some(line => /^warning: agy mid changed on \d{4}-\d\d-\d\d: gemini-helium-high -> default$/.test(line))).toBe(true);
  expect(stripAnsi(formatDoctor(lines, true))).toContain('Models\n');
});

test('codebase search defaults to skip without probing or running any command', () => {
  const unexpected = () => { throw new Error('Skip must leave tools alone'); };
  configureCodebaseSearch(codebaseSearchMode(), false, unexpected, {
    platform: 'win32', arch: 'x64', bun: '/bun', find: unexpected, findBunGlobal: unexpected, nodeMajor: unexpected, run: unexpected,
  });
});

test('codebase search guide and dry-run report platform links and never run installers', () => {
  const host = {
    platform: 'win32' as const,
    arch: 'arm64',
    bun: '/bun',
    find: (name: string) => name === 'repomix' ? '/repomix' : null,
    findBunGlobal: () => null,
    nodeMajor: () => { throw new Error('Preview must not spawn a runtime check'); },
    run: () => { throw new Error('Preview must not spawn an installer'); },
  };
  const messages: string[] = [];
  configureCodebaseSearch('guide', false, line => messages.push(line), host);
  expect(messages).toHaveLength(3);
  expect(messages[0]).toContain('github.com/microsoft/tgrep/releases for Windows (arm64)');
  expect(messages[1]).toContain('install with bun add');
  expect(messages[2]).toBe('repomix: already available');
  messages.length = 0;
  configureCodebaseSearch('install', true, line => messages.push(line), host);
  expect(messages[1]).toContain('would run bun add');
});

test('codebase search installs only missing tools and reports installer or verification failures', () => {
  const messages: string[] = [];
  const commands: string[][] = [];
  let tgrepInstalled = false;
  const host = {
    platform: 'darwin' as const,
    arch: 'arm64',
    bun: '/bun',
    findBunGlobal: () => null,
    nodeMajor: () => 22,
    find(name: string) {
      const tools: Record<string, string | null> = { brew: '/brew', repomix: '/repomix', tgrep: tgrepInstalled ? '/tgrep' : null };
      return tools[name] ?? null;
    },
    run(executable: string, args: string[]) {
      commands.push([executable, ...args]);
      if (executable === '/brew') tgrepInstalled = true;
      return executable !== '/bun';
    },
  };
  configureCodebaseSearch('install', false, line => messages.push(line), host);
  expect(commands).toEqual([
    ['/brew', 'install', 'tgrep'],
    ['/tgrep', '--version'],
    ['/bun', 'add', '-g', '--ignore-scripts', '--registry=https://registry.npmjs.org', '@ast-grep/cli'],
  ]);
  expect(messages).toContain('tgrep: installed and verified on PATH');
  expect(messages).toContain('ast-grep: installation failed. See https://ast-grep.github.io/guide/quick-start.html#installation for macOS (arm64).');
  expect(messages).toContain('repomix: already available');

  messages.length = 0;
  configureCodebaseSearch('install', false, line => messages.push(line), {
    ...host, platform: 'linux', find: () => null, run: () => true,
  });
  expect(messages[0]).toContain('automatic installation unavailable');
  expect(messages[2]).toContain('installer finished but the tool could not be verified on PATH');
});

test('codebase search skips an existing global install and unsupported Node.js', () => {
  const messages: string[] = [];
  configureCodebaseSearch('install', false, line => messages.push(line), {
    platform: 'linux', arch: 'x64', bun: '/bun',
    find: () => null,
    findBunGlobal: (name, checkConfiguredBin) =>
      name === 'ast-grep' && checkConfiguredBin ? '/home/user/custom-bun-bin/ast-grep' : null,
    nodeMajor: () => 20,
    run: () => { throw new Error('No tool should be installed'); },
  });
  expect(messages[1]).toContain('already installed at /home/user/custom-bun-bin/ast-grep. Add its bin directory to PATH');
  expect(messages[2]).toContain('requires Node.js 22 or newer on PATH. See https://repomix.com/guide/installation for Linux');
});

test('setup CLI keeps optional tool messages off JSON stdout and validates the mode before writing', () => {
  const out = join(root, 'search-setup', 'models.toml');
  const run = (...args: string[]) => spawnEgo(['setup', '--host', 'codex', '--available', 'codex',
    '--home', join(root, 'empty-home'), '--out', out, '--json', ...args]);
  const invalid = run('--codebase-search', 'invalid');
  expect(invalid.exitCode).toBe(2);
  expect(invalid.stderr.toString()).toContain('--codebase-search must be skip, guide, or install');
  expect(existsSync(out)).toBe(false);
  const preview = run('--dry-run', '--codebase-search', 'install');
  expect(preview.exitCode).toBe(0);
  expect(JSON.parse(preview.stdout.toString()).host).toBe('codex');
  expect(preview.stderr.toString()).toContain('tgrep:');
  expect(existsSync(out)).toBe(false);
  const skipped = run();
  expect(skipped.exitCode).toBe(0);
  expect(skipped.stderr.toString()).toBe('');
  expect(existsSync(out)).toBe(true);
});

test('core scopes.toml has 14 abstract scopes and zero hardcoded vendor models', () => {
  const reg = loadScopesRegistry();
  expect(Object.keys(reg.scopes)).toHaveLength(14);
  const raw = JSON.stringify(reg);
  for (const vendor of ['gpt-6', 'claude', 'gemini', 'opus', 'sonnet', 'haiku', 'qwen', 'deepseek']) {
    expect(raw.toLowerCase()).not.toContain(vendor);
  }
});

test('multi-harness setup routes prefer_host scopes to host and separates blind_review from code_standard', () => {
  const a = adapt('claude', ['claude', 'codex', 'agy'], {
    codex: { mid: 'codex-mid' },
    agy: { mid: 'agy-mid' },
  });
  expect(a.host_mode).toBe('external-lane-first');
  expect(Object.keys(a.task_routing)).toHaveLength(14);
  expect(a.task_routing.frame_grill.primary).toMatchObject({ harness: 'claude', model: 'default' });
  expect(a.task_routing.code_standard.primary).toMatchObject({ harness: 'codex', model: 'codex-mid' });
  expect(a.task_routing.raw_research.primary).toMatchObject({ harness: 'codex', model: 'codex-mid' });
  const review = a.task_routing.blind_review.primary;
  expect(review.harness).not.toBe('codex');
  expect(review.model).not.toBe('codex-mid');
  expect(a.task_routing.blind_review.adapted_note).toContain('Cross-model review');
});

test('proof_env validates and is kept in the local file', async () => {
  const home = join(root, 'proof');
  const run = (proofEnv?: string) => setup({ host: 'claude', proofEnv, home, env: { PATH: '' } });
  await expect(run('invalid-env')).rejects.toThrow('Invalid proof environment');
  await run('local-device');
  await run();
  expect((Bun.TOML.parse(readFileSync(join(home, '.egoless-chamber', 'models.local.toml'), 'utf8')) as Record<string, unknown>).proof_env).toBe('local-device');
});

test('Claude and OpenCode can separate review and never fall back to the implementer', () => {
  const a = adapt('claude', ['claude', 'opencode'], { opencode: { mid: 'provider/review-model' } });
  expect(a.task_routing.code_standard.primary.harness).toBe('claude');
  expect(a.task_routing.blind_review.primary).toMatchObject({ harness: 'opencode', model: 'provider/review-model' });
  expect(a.task_routing.blind_review.fallbacks).toEqual([]);
  const same = adapt('claude', ['claude', 'opencode'], { claude: { mid: 'shared/model' }, opencode: { mid: 'shared/model' } });
  expect(same.task_routing.blind_review.adapted_note).toContain('same model ID');
});

test('agy host selects host-native-plus-heavy-lanes mode', () => {
  const a = adapt('agy', ['claude', 'codex', 'agy']);
  expect(a.host_mode).toBe('host-native-plus-heavy-lanes');
  for (const name of ['frame_grill', 'just_chatting']) {
    expect(a.task_routing[name].primary.harness).toBe('agy');
  }
});

for (const host of SUPPORTED_HARNESSES) {
  test(`${host} alone handles every route including opencode and grok`, () => {
    const a = adapt(host, [host]);
    expect(a.host_mode).toBe('single-harness');
    expect(Object.keys(a.task_routing)).toHaveLength(14);
    expect(choices(a).every(c => c.harness === host)).toBe(true);
  });
}

test('the local file round trips and a model that is not a safe word gets no command', () => {
  const local = join(root, 'unsafe-route.toml');
  const config = { host: 'opencode', available_harnesses: ['opencode'], model_overrides: { opencode: { mid: 'provider/model;extra' } } };
  writeFileSync(local, renderLocalModelsToml(config));
  expect(Bun.TOML.parse(readFileSync(local, 'utf8'))).toEqual(config);
  const result = JSON.parse(route('code-standard', true, { configPath: local, home: root, env: {}, lister: () => null, cwd: root }));
  expect(result.primary.model).toBe('provider/model;extra');
  expect(result.cli_hint).toBe('Check the harness configuration and select the model in its native CLI.');
});

test('invalid host and empty availability are rejected', () => {
  expect(() => adapt('agy', ['claude'])).toThrow('host must be');
  expect(() => adapt('claude', [])).toThrow('Provide available harnesses');
});

/** Runs `body` as if the shell had EGO_HOME pointing at a directory that holds the user's own files. */
async function withShellEgoHome(name: string, body: () => Promise<void> | void) {
  const shell = join(root, name);
  const marker = 'host = "codex"\navailable_harnesses = ["codex"]\n';
  mkdirSync(shell, { recursive: true });
  writeFileSync(join(shell, 'models.local.toml'), marker);
  writeFileSync(join(shell, 'persona.toml'), '[model_catalog.claude]\nmid = "from-shell-persona"\n');
  const previous = process.env.EGO_HOME;
  process.env.EGO_HOME = shell;
  try {
    await body();
    expect(readdirSync(shell).sort()).toEqual(['models.local.toml', 'persona.toml']);
    expect(readFileSync(join(shell, 'models.local.toml'), 'utf8')).toBe(marker);
  } finally {
    if (previous === undefined) delete process.env.EGO_HOME;
    else process.env.EGO_HOME = previous;
  }
}

test('a home named by the caller and an injected environment win over EGO_HOME of the shell', async () => {
  await withShellEgoHome('shell-ego', async () => {
    for (const [name, env] of [['named-home', undefined], ['injected-env', { PATH: '' }]] as const) {
      const home = join(root, name);
      const ego = join(home, '.egoless-chamber');
      await setup({ host: 'claude', home, env, lister: () => null });
      expect(existsSync(join(ego, 'models.local.toml'))).toBe(true);
      const table = routes({ home, env, lister: () => null });
      expect(table.code_standard.primary).toMatchObject({ harness: 'claude', model: 'sonnet' });
      const lines = doctor(home, root, { env, lister: () => null });
      expect(lines).toContain(`ego home: ${ego}`);
      expect(lines).toContain('models claude: cheap haiku (family alias), mid sonnet (family alias)');
    }
    // The CLI: --home wins; without it EGO_HOME is used.
    const home = join(root, 'cli-home');
    const env = isolatedEnv(path, { EGO_HOME: process.env.EGO_HOME! });
    expect(spawnEgo(['tierlist', '--home', home], { ...env, CLAUDECODE: '1' }).stdout.toString()).toContain('claude sonnet');
    expect(spawnEgo(['tierlist'], env).stdout.toString()).toContain('codex default');
    rmSync(join(process.env.EGO_HOME!, 'models.cache.json'), { force: true });
  });
});

const oldCatalog = (catalog: string) => [
  'host = "agy"', 'secondary_host = "claude"', 'available_harnesses = ["agy", "claude"]', '[model_catalog]', catalog, '',
].join('\n');

function withOldFile(name: string, content: string) {
  const home = join(root, name);
  const out = join(home, '.egoless-chamber', 'models.local.toml');
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, content);
  return { home, out, env: { PATH: '' } };
}

test('a versioned name of a listing tool is dropped also when no list can be read', async () => {
  const { home, out, env } = withOldFile('no-list', oldCatalog('agy = { mid = "gemini-3-helium-high", cheap = "my-own-model" }'));
  const text = await setup({ home, env, lister: () => null });
  expect(text.split('\n')).toContain('Dropped: agy mid gemini-3-helium-high (older version of the family; now follows the newest)');
  expect(text.split('\n')).toContain('Kept: agy cheap my-own-model as an override');
  expect((Bun.TOML.parse(readFileSync(out, 'utf8')) as Record<string, unknown>).model_overrides).toEqual({ agy: { cheap: 'my-own-model' } });
});

test('a catalog without task_routing is the old format too', async () => {
  const { home, out, env } = withOldFile('catalog-only', oldCatalog('agy = { mid = "kept-model", apex = "x" }'));
  expect(doctor(home, root, { env, lister: () => null })).toContain('warning: settings file has the old format; run ego setup to rewrite it');
  const text = await setup({ home, env, lister: () => null });
  expect(text).toContain(`Backup: ${out}.bak`);
  expect((Bun.TOML.parse(readFileSync(out, 'utf8')) as Record<string, unknown>).model_overrides).toEqual({ agy: { mid: 'kept-model' } });
});

test('overrides beside an old catalog are kept and win over it', async () => {
  const { home, out, env } = withOldFile('both', oldCatalog('claude = { mid = "old-mid", cheap = "old-cheap" }') + '\n[model_overrides.claude]\nmid = "opus"\n');
  const text = await setup({ home, env, lister: () => null });
  expect(text).toContain('Dropped: claude mid old-mid (model_overrides defines it)');
  expect((Bun.TOML.parse(readFileSync(out, 'utf8')) as Record<string, unknown>).model_overrides).toEqual({ claude: { mid: 'opus', cheap: 'old-cheap' } });
});

test('persona wins over an entry of the old file', async () => {
  const { home, out, env } = withOldFile('persona-wins', oldCatalog('agy = { mid = "old-model" }'));
  writeFileSync(join(home, '.egoless-chamber', 'persona.toml'), '[model_catalog.agy]\nmid = "persona-model"\n');
  expect(routes({ home, env, lister: () => null }).code_standard.fallbacks.concat(routes({ home, env, lister: () => null }).code_standard.primary))
    .toContainEqual({ harness: 'agy', model: 'persona-model', effort: 'medium' });
  const text = await setup({ home, env, lister: () => null });
  expect(text.split('\n')).toContain('Dropped: agy mid old-model (persona defines it)');
  expect((Bun.TOML.parse(readFileSync(out, 'utf8')) as Record<string, unknown>).model_overrides).toBeUndefined();
});

test('a saved secondary host that is not in use stays in the file, and Kept lines show the final choices', async () => {
  const { home, out, env } = withOldFile('secondary', oldCatalog('agy = { mid = "kept-model" }'));
  const text = await setup({ home, env, available: 'agy', models: '{"agy":{"mid":"new-model"}}', lister: () => null });
  const lines = text.split('\n');
  expect(lines).toContain('Kept: secondary_host claude');
  expect(lines).toContain('Dropped: available_harnesses agy,claude (replaced)');
  expect(lines).toContain('Dropped: agy mid kept-model (replaced)');
  expect(lines.filter(line => line.startsWith('Kept: ') && line.includes('kept-model'))).toEqual([]);
  expect((Bun.TOML.parse(readFileSync(out, 'utf8')) as Record<string, unknown>).secondary_host).toBe('claude');
  await setup({ home, env, available: 'agy', lister: () => null });
  expect((Bun.TOML.parse(readFileSync(out, 'utf8')) as Record<string, unknown>).secondary_host).toBe('claude');
  expect(routes({ home, env, lister: () => null }).code_standard.primary.harness).toBe('agy');
});
