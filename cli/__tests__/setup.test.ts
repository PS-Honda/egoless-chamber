import { test, expect, afterAll } from 'bun:test';
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { adaptTierlist, loadScopesRegistry, renderLocalModelsToml, SUPPORTED_HARNESSES } from '../lib/setup';
import { routes, route, tierlist } from '../lib/route';
import { codebaseSearchMode, configureCodebaseSearch } from '../lib/codebase-search';

const root = mkdtempSync(join(tmpdir(), 'ego-setup-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const adapt = (host: string, availableHarnesses: string[], modelCatalog?: Record<string, Record<string, string>>) =>
  adaptTierlist({ host, availableHarnesses, modelCatalog, home: join(root, 'empty-home') });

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
  const run = (...args: string[]) => Bun.spawnSync([
    process.execPath, join(import.meta.dir, '..', 'ego.ts'), 'setup', '--host', 'codex',
    '--available', 'codex,claude,agy,grok,kiro-cli,opencode', '--home', home, '--out', out, ...args,
  ]);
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
  const run = (available: string, mode: string) => Bun.spawnSync([
    process.execPath, join(import.meta.dir, '..', 'ego.ts'), 'setup', '--host', 'opencode',
    '--available', available, '--home', home, '--out', join(home, 'models.toml'), '--global-instructions', mode,
  ]);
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
  const run = (...args: string[]) => Bun.spawnSync([
    process.execPath, join(import.meta.dir, '..', 'ego.ts'), 'setup', '--host', 'codex',
    '--available', 'codex,agy,opencode', '--home', home, '--out', out, '--json', ...args,
  ]);
  const models = JSON.stringify({ codex: { light: 'review-codex' }, agy: { mid: 'worker-agy', light: 'review-agy' },
    opencode: { mid: 'bailian-token-plan/qwen4-max' } });
  expect(run('--code-worker', 'opencode').stderr.toString()).toContain('Bind a mid-tier model');
  expect(run('--models', JSON.stringify({ opencode: { mid: 'provider/model;extra' } }), '--code-worker', 'opencode')
    .stderr.toString()).toContain('Use the full provider/model ID');
  expect(existsSync(out)).toBe(false);
  const selected = run('--models', models, '--code-worker', 'opencode');
  expect(selected.exitCode).toBe(0);
  const configured = JSON.parse(selected.stdout.toString());
  expect(configured.task_routing.code_standard.primary).toMatchObject({ harness: 'opencode', model: 'bailian-token-plan/qwen4-max' });
  expect(configured.task_routing.code_complex.primary.harness).toBe('agy');
  expect(configured.task_routing.blind_review.primary.harness).not.toBe('opencode');
  expect(configured.task_routing.blind_review.fallbacks.every((choice: { harness: string }) => choice.harness !== 'opencode')).toBe(true);
  const retained = run();
  expect(retained.exitCode).toBe(0);
  expect(JSON.parse(retained.stdout.toString()).task_routing.code_standard.primary).toEqual(configured.task_routing.code_standard.primary);
  expect(JSON.parse(route('code-standard', true, { configPath: out })).cli_hint).toBe('opencode --model bailian-token-plan/qwen4-max');
  const reset = run('--code-worker', 'auto');
  expect(reset.exitCode).toBe(0);
  expect(JSON.parse(reset.stdout.toString()).task_routing.code_standard.primary.harness).toBe('agy');
});

test('setup preserves saved bindings over discovery and across temporary harness removal', () => {
  const home = join(root, 'saved-models');
  const out = join(home, 'models.toml');
  mkdirSync(join(home, '.codex'), { recursive: true });
  writeFileSync(join(home, '.codex', 'config.toml'), 'model = "discovered-codex"\n');
  const run = (available: string, ...args: string[]) => {
    const result = Bun.spawnSync([
      process.execPath, join(import.meta.dir, '..', 'ego.ts'), 'setup', '--host', 'codex',
      '--available', available, '--home', home, '--out', out, '--json', ...args,
    ]);
    expect(result.stderr.toString()).toBe('');
    expect(result.exitCode).toBe(0);
    return JSON.parse(result.stdout.toString());
  };

  const models = { codex: { mid: 'saved-codex', light: 'review-codex' }, opencode: { mid: 'provider/saved-worker' } };
  const initial = run('codex,opencode', '--models', JSON.stringify(models), '--code-worker', 'opencode');
  expect(initial.model_catalog).toEqual(models);
  expect(run('codex,opencode').model_catalog).toEqual(models);

  const parked = run('codex');
  expect(parked.model_catalog).toEqual(models);
  expect(parked.task_routing.code_standard.primary).toMatchObject({ harness: 'codex', model: 'saved-codex' });
  expect(run('codex,opencode').task_routing.code_standard.primary).toEqual(initial.task_routing.code_standard.primary);

  const updated = run('codex,opencode', '--models', JSON.stringify({ codex: { mid: 'updated-codex' } }));
  expect(updated.model_catalog).toEqual({ ...models, codex: { ...models.codex, mid: 'updated-codex' } });
  expect(run('codex,opencode').model_catalog).toEqual(updated.model_catalog);
});

test('route omits a CLI command for untrusted model identifiers', () => {
  const configPath = join(root, 'unsafe-route.toml');
  writeFileSync(configPath, '[task_routing.code_standard.primary]\nharness = "opencode"\nmodel = "provider/model;extra"\n');
  const result = JSON.parse(route('code-standard', true, { configPath }));
  expect(result.primary.model).toBe('provider/model;extra');
  expect(result.cli_hint).toBe('Check the harness configuration and select the model in its native CLI.');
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
  const run = (...args: string[]) => Bun.spawnSync([
    process.execPath, join(import.meta.dir, '..', 'ego.ts'), 'setup', '--host', 'codex', '--available', 'codex',
    '--home', join(root, 'empty-home'), '--out', out, '--json', ...args,
  ]);
  const invalid = run('--codebase-search', 'invalid');
  expect(invalid.exitCode).toBe(2);
  expect(invalid.stderr.toString()).toContain('--codebase-search must be skip, guide, or install');
  expect(existsSync(out)).toBe(false);
  const jsonWithoutHost = Bun.spawnSync([process.execPath, join(import.meta.dir, '..', 'ego.ts'), 'setup', '--json']);
  expect(jsonWithoutHost.exitCode).toBe(2);
  expect(jsonWithoutHost.stdout.toString()).toBe('');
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
    claude: { lead: 'claude-lead', mid: 'claude-mid', light: 'claude-light' },
    codex: { lead: 'codex-lead', mid: 'codex-mid', light: 'codex-light' },
    agy: { lead: 'agy-lead', mid: 'agy-mid', light: 'agy-light' },
  });
  expect(a.host_mode).toBe('external-lane-first');
  expect(a.proof_env).toBe('local-container');
  expect(Object.keys(a.task_routing)).toHaveLength(14);
  expect(a.task_routing.frame_grill.primary).toMatchObject({ harness: 'claude', model: 'claude-lead' });
  expect(a.task_routing.code_standard.primary).toMatchObject({ harness: 'codex', model: 'codex-mid' });
  expect(a.task_routing.blind_review.primary.harness).not.toBe(a.task_routing.code_standard.primary.harness);
  expect(a.task_routing.blind_review.adapted_note).toContain('Cross-model review');
});

test('proof_env validates and round-trips through local TOML', () => {
  const a = adaptTierlist({ host: 'claude', availableHarnesses: ['claude'], proofEnv: 'local-device', home: join(root, 'empty-home') });
  expect(a.proof_env).toBe('local-device');
  expect(Bun.TOML.parse(renderLocalModelsToml(a)).proof_env).toBe('local-device');
  expect(() => adaptTierlist({ host: 'claude', availableHarnesses: ['claude'], proofEnv: 'invalid-env', home: join(root, 'empty-home') })).toThrow('Invalid proof environment');
});

test('Claude and OpenCode can separate review and never fall back to the implementer', () => {
  const a = adapt('claude', ['claude', 'opencode'], {
    claude: { mid: 'implementation-model' },
    opencode: { light: 'review-model' },
  });
  expect(a.task_routing.code_standard.primary.harness).toBe('claude');
  expect(a.task_routing.blind_review.primary).toMatchObject({ harness: 'opencode', model: 'review-model' });
  expect(a.task_routing.blind_review.fallbacks).toEqual([]);
  const same = adapt('claude', ['claude', 'opencode'], {
    claude: { mid: 'shared-model' },
    opencode: { light: 'shared-model' },
  });
  expect(same.task_routing.blind_review.adapted_note).toContain('same model ID');
});

test('unbound review model displays setup guidance instead of an invocation', () => {
  const a = adapt('claude', ['claude', 'opencode']);
  const local = join(root, 'unbound.toml');
  writeFileSync(local, renderLocalModelsToml(a));
  const result = JSON.parse(route('blind_review', true, { configPath: local }));
  expect(result.primary.harness).toBe('opencode');
  expect(result.adapted_note).toContain('bind the missing model IDs');
  expect(result.cli_hint).not.toContain('--model ');
});

test('raw research ranks explicit light then cheap across available harnesses', () => {
  const a = adapt('codex', ['codex', 'agy', 'opencode'], {
    codex: { lead: 'parent-model', cheap: 'economy-model' },
    agy: { mid: 'regular-model' },
    opencode: { light: 'provider/light-model', cheap: 'provider/economy-model' },
    grok: { light: 'unavailable-model' },
  });
  const local = join(root, 'research-models.toml');
  writeFileSync(local, renderLocalModelsToml(a));
  const research = JSON.parse(route('raw-research', true, { configPath: local }));
  expect(research.primary).toMatchObject({ harness: 'opencode', model: 'provider/light-model', model_tier: 'light' });
  expect(research.fallbacks.map(({ model }: { model: string }) => model)).toEqual(['economy-model', 'provider/economy-model']);
  expect(research.cli_hint).toBe('opencode --model provider/light-model');
});

test('raw research asks the owner when only native defaults or mid and lead are present', () => {
  const home = join(root, 'research-home');
  const native = join(home, '.config', 'opencode', 'opencode.json');
  const local = join(home, 'models.toml');
  mkdirSync(dirname(native), { recursive: true });
  writeFileSync(native, JSON.stringify({ model: 'provider/parent' }));
  const runSetup = (...args: string[]) => Bun.spawnSync([
    process.execPath, join(import.meta.dir, '..', 'ego.ts'), 'setup', '--host', 'opencode',
    '--available', 'opencode', '--json', '--home', home, '--out', local, ...args,
  ]);
  const runRoute = () => Bun.spawnSync([
    process.execPath, join(import.meta.dir, '..', 'ego.ts'), 'route', 'raw_research', '--config', local, '--json',
  ]);
  expect(runSetup('--models', JSON.stringify({ opencode: { mid: 'provider/regular', lead: 'provider/parent' } })).exitCode).toBe(0);
  const blocked = runRoute();
  expect(blocked.exitCode).toBe(2);
  expect(blocked.stdout.toString()).toBe('');
  expect(blocked.stderr.toString()).toContain('Ask the owner which model to use before delegating');

  const saved = Bun.TOML.parse(readFileSync(local, 'utf8')) as ReturnType<typeof adaptTierlist>;
  saved.task_routing.raw_research.primary.model = 'provider/regular';
  writeFileSync(local, renderLocalModelsToml(saved));
  expect(runRoute().exitCode).toBe(2);

  expect(runSetup('--models', JSON.stringify({ opencode: { cheap: 'provider/explicit-cheap' } })).exitCode).toBe(0);
  expect(runSetup().exitCode).toBe(0);
  expect(JSON.parse(runRoute().stdout.toString()).primary).toMatchObject({
    harness: 'opencode', model: 'provider/explicit-cheap', model_tier: 'cheap',
  });
});

test('OpenCode research confirmation stays with the stored cheap model across disable and re-enable', () => {
  const home = join(root, 'research-reenable-home');
  const native = join(home, '.config', 'opencode', 'opencode.json');
  const local = join(home, 'models.toml');
  mkdirSync(dirname(native), { recursive: true });
  writeFileSync(native, JSON.stringify({ model: 'provider/parent' }));
  const runSetup = (harness: string, cheap?: string) => Bun.spawnSync([
    process.execPath, join(import.meta.dir, '..', 'ego.ts'), 'setup', '--host', harness,
    '--available', harness, '--json', '--home', home, '--out', local,
    ...(cheap ? ['--models', JSON.stringify({ opencode: { cheap } })] : []),
  ]);
  const runRoute = () => Bun.spawnSync([
    process.execPath, join(import.meta.dir, '..', 'ego.ts'), 'route', 'raw_research', '--config', local, '--json',
  ]);

  expect(runSetup('opencode').exitCode).toBe(0);
  expect(runSetup('codex', 'provider/requested-cheap').exitCode).toBe(0);
  expect(runSetup('opencode').exitCode).toBe(0);
  const blocked = runRoute();
  expect(blocked.exitCode).toBe(2);
  expect(blocked.stderr.toString()).toContain('Ask the owner which model to use before delegating');

  expect(runSetup('opencode', 'provider/confirmed-cheap').exitCode).toBe(0);
  expect(runSetup('codex').exitCode).toBe(0);
  expect(runSetup('opencode').exitCode).toBe(0);
  expect(JSON.parse(runRoute().stdout.toString()).primary.model).toBe('provider/confirmed-cheap');

  const saved = Bun.TOML.parse(readFileSync(local, 'utf8')) as ReturnType<typeof adaptTierlist>;
  expect(saved.opencode_confirmed_cheap_model).toBe('provider/confirmed-cheap');
  saved.model_catalog.opencode.cheap = 'provider/unconfirmed-replacement';
  writeFileSync(local, renderLocalModelsToml(saved));
  expect(runRoute().exitCode).toBe(2);
  expect(runSetup('opencode').exitCode).toBe(0);
  expect(runRoute().exitCode).toBe(2);

  delete saved.model_catalog.opencode.cheap;
  writeFileSync(local, renderLocalModelsToml(saved));
  writeFileSync(native, JSON.stringify({ model: 'provider/confirmed-cheap' }));
  expect(runSetup('opencode').exitCode).toBe(0);
  expect(runRoute().exitCode).toBe(2);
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

test('local TOML round trips and routing selects it unless --abstract requested', () => {
  const a = adapt('grok', ['grok'], { grok: { lead: 'grok-lead', mid: 'grok-mid', light: 'grok-light' } });
  const local = join(root, 'models.local.toml');
  writeFileSync(local, renderLocalModelsToml(a));
  expect(Bun.TOML.parse(readFileSync(local, 'utf8'))).toEqual(a);
  expect(JSON.parse(route('code-standard', true, { configPath: local })).primary).toMatchObject({
    harness: 'grok',
    model: 'grok-mid',
  });
  expect(JSON.parse(route('code_standard', true, { abstract: true })).primary.harness).toBe('setup-required');
  expect(tierlist({ abstract: true })).toContain('setup-required');
});

test('invalid host and empty availability are rejected', () => {
  expect(() => adapt('agy', ['claude'])).toThrow('host must be');
  expect(() => adapt('claude', [])).toThrow('Provide available harnesses');
});
