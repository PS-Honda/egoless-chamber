import { test, expect, afterAll } from 'bun:test';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, lstatSync, symlinkSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { mcpSync } from '../lib/mcp-sync';
import { sync } from '../lib/sync';
import { listMemory, auditMemory, syncMemory } from '../lib/memory';
import { triageHtml, applyDecisions } from '../lib/triage';
import { routes, route } from '../lib/route';
import { doctor, projectRoot } from '../lib/doctor';

const root = mkdtempSync(join(tmpdir(), 'ego-full-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const read = (p: string) => readFileSync(p, 'utf8');
const put = (p: string, s: string) => {
  mkdirSync(join(p, '..'), { recursive: true });
  writeFileSync(p, s);
};

test('MCP renderers preview, apply, back up six harnesses, and reject malformed schemas', () => {
  const home = join(root, 'mcp');
  const file = join(root, 'mcp.json');
  put(
    file,
    JSON.stringify({
      mcpServers: {
        local: { command: 'bun', args: ['run'], env: { A: 'b' } },
        remote: { type: 'http', url: 'https://example.com' },
        secure: { type: 'http', url: 'https://example.com/s', headers: { Authorization: 'Bearer x' } },
      },
    })
  );
  put(join(home, '.claude.json'), '{"other":true}');
  put(join(home, '.codex', 'config.toml'), 'model = "x"\n[mcp_servers.old]\ncommand = "old"\n[projects.test]\ntrust = true\n');
  put(join(home, '.grok', 'config.toml'), '[cli]\ntheme = "dark"\n[session]\nauto = true\n');
  expect(mcpSync({ home, file }).length).toBe(6);
  expect(existsSync(join(home, '.kiro'))).toBe(false);
  mcpSync({ home, file, apply: true });
  expect(JSON.parse(read(join(home, '.claude.json'))).other).toBe(true);
  expect(existsSync(join(home, '.claude.json.bak-ego'))).toBe(true);
  const codex = read(join(home, '.codex', 'config.toml'));
  expect(codex).toContain('[projects.test]');
  expect(Bun.TOML.parse(codex).mcp_servers).toMatchObject({ old: { command: 'old' }, local: { command: 'bun' } });
  expect(read(join(home, '.grok', 'config.toml'))).toContain('[session]');
  const agy = JSON.parse(read(join(home, '.gemini', 'config', 'mcp_config.json'))).mcpServers;
  expect(agy.remote.serverUrl).toBe('https://example.com');
  expect(agy.secure.args).toEqual(['-y', 'mcp-remote', 'https://example.com/s', '--header', 'Authorization: Bearer x']);
  expect(JSON.parse(read(join(home, '.kiro', 'settings', 'mcp.json'))).mcpServers.local.command).toBe('bun');
  expect(JSON.parse(read(join(home, '.config', 'opencode', 'opencode.json'))).mcp.secure.type).toBe('remote');

  const badEmpty = join(root, 'bad-empty.json');
  put(badEmpty, JSON.stringify({ mcpServers: { bad: { command: '   ' } } }));
  expect(() => mcpSync({ home, file: badEmpty })).toThrow('non-empty command or url');

  const badArgs = join(root, 'bad-args.json');
  put(badArgs, JSON.stringify({ mcpServers: { bad: { command: 'bun', args: 'run' } } }));
  expect(() => mcpSync({ home, file: badArgs })).toThrow('args must be an array');

  const badEnv = join(root, 'bad-env.json');
  put(badEnv, JSON.stringify({ mcpServers: { bad: { command: 'bun', env: { PORT: 3000 } } } }));
  expect(() => mcpSync({ home, file: badEnv })).toThrow('env.PORT must be a string');
});

test('MCP sync adds selected servers without overwriting existing names or unrelated settings', () => {
  const home = join(root, 'mcp-preserve');
  const file = join(root, 'mcp-preserve.json');
  put(file, JSON.stringify({ mcpServers: {
    existing: { command: 'replace-attempt' },
    incoming: { command: 'bun', profile: 'core' },
    workOnly: { command: 'work', profile: 'work' },
  } }));
  const paths = [
    ['.claude.json', 'mcpServers'],
    ['.gemini/config/mcp_config.json', 'mcpServers'],
    ['.kiro/settings/mcp.json', 'mcpServers'],
    ['.config/opencode/opencode.json', 'mcp'],
  ];
  for (const [path, key] of paths) {
    put(join(home, path), JSON.stringify({ keep: true, [key]: { existing: { enabled: false }, unrelated: { settings: 1 } } }));
  }
  for (const dir of ['.codex', '.grok']) {
    put(join(home, dir, 'config.toml'), '[mcp_servers."existing"]\ncommand = "keep"\n[mcp_servers."unrelated".env]\nVAR = "value"\n');
  }
  mcpSync({ home, file, apply: true, profile: 'core' });
  for (const [path, key] of paths) {
    const config = JSON.parse(read(join(home, path)));
    expect(config.keep).toBe(true);
    expect(config[key].existing).toEqual({ enabled: false });
    expect(config[key].unrelated).toEqual({ settings: 1 });
    expect(Object.keys(config[key])).toEqual(['existing', 'unrelated', 'incoming']);
  }
  for (const dir of ['.codex', '.grok']) {
    const config = Bun.TOML.parse(read(join(home, dir, 'config.toml')));
    expect(config.mcp_servers).toEqual({
      existing: { command: 'keep' },
      unrelated: { env: { VAR: 'value' } },
      incoming: { command: 'bun' },
    });
  }
  expect(mcpSync({ home, file, apply: true, profile: 'core' }).every(line => line.startsWith('no new servers'))).toBe(true);
});

test('explicit skill sync makes links under isolated home using renamed echo-chamber skill', () => {
  const home = join(root, 'skills');
  sync({ home, skills: 'link', apply: true });
  for (const path of ['.claude/skills', '.codex/skills', '.agents/skills', '.kiro/skills', '.grok/skills', '.config/opencode/skills']) {
    expect(lstatSync(join(home, path, 'echo-chamber')).isSymbolicLink()).toBe(true);
  }
});

test('auto sync keeps plugin skills out of shared directories and preserves Claude approval hooks', () => {
  const home = join(root, 'plugin-sync');
  const shared = join(home, '.agents', 'skills');
  const claudeSkills = join(home, '.claude', 'skills');
  const opencodeSkills = join(home, '.config', 'opencode', 'skills');
  const claudeSettings = join(home, '.claude', 'settings.json');
  const hooks = { PreToolUse: [{ matcher: 'mcp__claude_ai_.*', hooks: [{ type: 'command', command: 'ask-locally' }] }] };
  put(claudeSettings, JSON.stringify({ hooks, env: { EGO_ALLOW_ONLINE_MCP: '1' } }));
  put(join(shared, 'user-skill', 'SKILL.md'), 'Local skill');
  mkdirSync(dirname(opencodeSkills), { recursive: true });
  const linkType = process.platform === 'win32' ? 'junction' : 'dir';
  symlinkSync(shared, claudeSkills, linkType);
  symlinkSync(shared, opencodeSkills, linkType);

  const lines = sync({ home, apply: true });
  expect(lines).toContain('claude: skipped skill links (use the plugin).');
  expect(lines).toContain('opencode: skipped skill links (linked skills directory).');
  expect(existsSync(join(shared, 'ambient'))).toBe(false);
  expect(existsSync(join(home, '.codex', 'skills'))).toBe(false);
  expect(existsSync(join(home, '.grok', 'skills'))).toBe(false);
  expect(lstatSync(join(home, '.kiro', 'skills', 'ambient')).isSymbolicLink()).toBe(true);
  expect(read(join(shared, 'user-skill', 'SKILL.md'))).toBe('Local skill');
  expect(JSON.parse(read(claudeSettings))).toEqual({ hooks, env: {
    EGO_ALLOW_ONLINE_MCP: '1', CLAUDE_CODE_AUTO_COMPACT_WINDOW: '400000', CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '95',
  } });
  expect(sync({ home, target: 'kiro', skills: 'skip' })).toContain('kiro: skipped skill links (explicit skip).');
});

test('OpenCode auto sync links only skills missing from its shared compatibility directories', () => {
  const home = join(root, 'opencode-compatibility');
  const shared = join(home, '.agents', 'skills');
  const native = join(home, '.config', 'opencode', 'skills');
  mkdirSync(shared, { recursive: true });
  symlinkSync(join(projectRoot, 'skills', 'core', 'coring'), join(shared, 'coring'), process.platform === 'win32' ? 'junction' : 'dir');
  const lines = sync({ home, target: 'opencode', apply: true });
  expect(lines).toContain('opencode: skipped coring (already loaded from a shared skills directory).');
  expect(existsSync(join(native, 'coring'))).toBe(false);
  expect(existsSync(join(native, 'ambient'))).toBe(true);
});

test('OpenCode sync installs native slash commands and preserves user commands', () => {
  const home = join(root, 'opencode-native-commands');
  const commands = join(home, '.config', 'opencode', 'commands', 'ego');
  const amb = join(commands, 'amb.md');
  const cor = join(commands, 'cor.md');
  const pap = join(commands, 'pap.md');
  mkdirSync(commands, { recursive: true });
  writeFileSync(amb, 'Personal command\n');
  const preview = sync({ home, target: 'opencode' });
  expect(preview).toContain(`opencode: /ego/cor -> ${cor}`);
  expect(existsSync(cor)).toBe(false);
  sync({ home, target: 'opencode', apply: true, skills: 'skip' });
  expect(existsSync(cor)).toBe(false);
  expect(sync({ home, target: 'opencode', apply: true })).toContain(`opencode: kept unmanaged command ${amb}`);
  expect(read(amb)).toBe('Personal command\n');
  expect(read(cor)).toContain('Load and follow the `coring` skill using the skill tool.\n\n$ARGUMENTS');
  expect(read(pap)).toContain('Load and follow the `pick-and-paste` skill using the skill tool.');
  expect(sync({ home, target: 'opencode', apply: true })).not.toContain(`opencode: /ego/cor -> ${cor}`);
});

test('skill sync previews and removes only this checkout’s obsolete drilling link', () => {
  const home = join(root, 'coring-migration');
  const managed = join(home, '.config', 'opencode', 'skills', 'drilling');
  const unmanaged = join(home, '.kiro', 'skills', 'drilling');
  const ordinary = join(home, '.grok', 'skills', 'drilling', 'SKILL.md');
  const otherCheckout = join(root, 'other-checkout', 'skills', 'core', 'drilling');
  const oldSource = join(projectRoot, 'skills', 'core', 'drilling');
  const linkType = process.platform === 'win32' ? 'junction' : 'dir';
  mkdirSync(join(managed, '..'), { recursive: true });
  mkdirSync(join(unmanaged, '..'), { recursive: true });
  symlinkSync(oldSource, managed, linkType);
  symlinkSync(otherCheckout, unmanaged, linkType);
  put(ordinary, 'A user skill');

  expect(sync({ home, target: 'opencode' })).toContain('opencode: remove obsolete skill link ' + managed);
  expect(lstatSync(managed).isSymbolicLink()).toBe(true);
  expect(existsSync(join(managed, '..', 'coring'))).toBe(false);
  sync({ home, target: 'opencode', apply: true });
  expect(() => lstatSync(managed)).toThrow(/ENOENT/);
  expect(existsSync(join(managed, '..', 'coring', 'SKILL.md'))).toBe(true);
  expect(sync({ home, target: 'opencode', apply: true }).some(line => line.includes('obsolete skill link'))).toBe(false);
  sync({ home, target: 'kiro', apply: true });
  sync({ home, target: 'grok', skills: 'link', apply: true });
  expect(lstatSync(unmanaged).isSymbolicLink()).toBe(true);
  expect(read(ordinary)).toBe('A user skill');

  if (process.platform !== 'win32') {
    const userLink = join(home, '.config', 'opencode', 'skills', 'drilling');
    symlinkSync(relative(dirname(userLink), oldSource), userLink, 'dir');
    sync({ home, target: 'opencode', apply: true });
    expect(lstatSync(userLink).isSymbolicLink()).toBe(true);
  }
});

test('configured memory root drives listing, triage, indexes, and audit', () => {
  const home = join(root, 'configured-memory');
  const memory = join(home, 'shared store');
  put(join(home, '.egoless-chamber', 'persona.toml'), 'memory_root = "~/shared store"\n');
  const source = '---\nname: Example\ndescription: Example memory\nmetadata:\n  type: project\n---\n';
  put(join(memory, 'inbox', 'configured.md'), source);
  put(join(memory, 'projects', 'repo', 'memory', 'project.md'), source);
  put(join(memory, 'projects', 'repo', 'memory', 'MEMORY.md'), '# Memory\n- [Example](project.md)\n');
  put(join(home, '.agents', 'memory', 'inbox', 'legacy.md'), source);
  expect(listMemory(home).map(entry => entry.file)).toEqual(['configured.md', 'project.md']);
  const form = triageHtml(home, join(home, 'triage.html'));
  expect(read(form)).toContain('configured.md');
  expect(read(form)).not.toContain('legacy.md');
  applyDecisions([{ file: 'configured.md', action: 'standard', topic: 'checks' }], home, true);
  expect(existsSync(join(memory, 'standard', 'configured.md'))).toBe(true);
  expect(read(join(home, '.claude', 'CLAUDE.md'))).toContain('~/shared%20store/standard/configured.md');
  expect(auditMemory(home)).toEqual([]);
});

test('triage form export applies, indexes, and rejects stale revisions or modified files', () => {
  const home = join(root, 'memory');
  const memory = join(home, '.agents', 'memory', 'inbox', 'a.md');
  put(memory, '---\nname: A\ndescription: A rule\nmetadata:\n  type: feedback\n---\nBody\n');
  expect(listMemory(home, undefined, true)).toHaveLength(1);
  const out = join(home, 'form.html');
  triageHtml(home, out);
  const pack = JSON.parse(read(out).match(/<script type="application\/json" id="pack">([\s\S]*?)<\/script>/)![1]);
  expect(pack.items[0].rowNote).toBe(true);
  const id = pack.items[0].rows[0].id;
  const stalePayload = {
    format: 'plan-review-answers/v1',
    pageId: 'memory-triage',
    revision: '1999-01-01-deadbeef',
    questions: [{ questionId: 'memory-decisions', answer: { rows: { [id]: { value: 'standard', note: 'tooling' } } } }],
  };
  expect(() => applyDecisions(stalePayload, home)).toThrow('Stale triage payload');

  const payload = {
    format: 'plan-review-answers/v1',
    pageId: 'memory-triage',
    revision: pack.meta.revision,
    questions: [{ questionId: 'memory-decisions', answer: { rows: { [id]: { value: 'standard', note: 'tooling' } } } }],
  };
  applyDecisions(payload, home);
  expect(existsSync(memory)).toBe(true);
  applyDecisions(payload, home, true);
  const moved = join(home, '.agents', 'memory', 'standard', 'a.md');
  expect(read(moved)).toContain('triaged:');
  expect(read(join(home, '.claude', 'CLAUDE.md'))).toContain('A rule');
  expect(auditMemory(home)).toEqual([]);
});

test('routing registry resolves every abstract scope and errors on unknown', () => {
  expect(Object.keys(routes({ abstract: true }))).toHaveLength(14);
  for (const name of Object.keys(routes({ abstract: true }))) {
    expect(JSON.parse(route(name, true, { abstract: true })).tier).toBeTruthy();
    expect(JSON.parse(route(name.replaceAll('_', '-'), true, { abstract: true }))).toEqual(
      JSON.parse(route(name, true, { abstract: true }))
    );
  }
  expect(() => route('unknown')).toThrow('Unknown scope');
});

test('memory sync defaults to preview, refuses unrelated staged files, and commits scoped subdir with --apply', () => {
  const repoDir = join(root, 'git');
  const memDir = join(repoDir, 'memory');
  mkdirSync(memDir, { recursive: true });
  const git = (...args: string[]) => {
    const p = spawnSync('git', ['-C', repoDir, ...args], { encoding: 'utf8' });
    if (p.status !== 0) throw Error(p.stderr);
  };
  git('init');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'user.name', 'Test');
  put(join(repoDir, 'unrelated.txt'), 'other');
  git('add', 'unrelated.txt');
  put(join(memDir, 'a.md'), 'hello');

  expect(syncMemory(memDir)).toContain('Dry run');
  expect(() => syncMemory(memDir, { apply: true })).toThrow('unrelated staged changes');

  git('commit', '-m', 'init');
  expect(syncMemory(memDir, { apply: true })).toContain('committed');
  expect(spawnSync('git', ['-C', repoDir, 'status', '--porcelain'], { encoding: 'utf8' }).stdout.trim()).toBe('');
});

test('project triage maintains project index and rejects dot/traversal and collisions', () => {
  const home = join(root, 'projects');
  const project = join(home, '.agents', 'projects', 'repo');
  mkdirSync(join(project, 'memory'), { recursive: true });
  const inbox = join(home, '.agents', 'memory', 'inbox');
  put(join(inbox, 'one.md'), '---\nname: One\ndescription: A project fact\nmetadata:\n  type: project\n---\ntext\n');

  expect(() => applyDecisions([{ file: 'one.md', action: 'project', to_project: '..' }], home, true)).toThrow('Invalid project');
  expect(() => applyDecisions([{ file: 'one.md', action: 'project', to_project: '.' }], home, true)).toThrow('Invalid project');

  applyDecisions([{ file: 'one.md', action: 'project', to_project: 'repo' }], home, true);
  expect(read(join(project, 'memory', 'MEMORY.md'))).toContain('one.md');
  expect(auditMemory(home)).toEqual([]);
  put(join(inbox, 'one.md'), '---\nname: Duplicate\ndescription: duplicate\nmetadata:\n  type: project\n---\n');
  expect(() => applyDecisions([{ file: 'one.md', action: 'project', to_project: 'repo' }], home, true)).toThrow('Destination exists');
  expect(existsSync(join(inbox, 'one.md'))).toBe(true);
});

test('profile selection and memory promotion and archive', () => {
  const home = join(root, 'extra');
  const file = join(root, 'profile.json');
  put(
    file,
    JSON.stringify({
      mcpServers: {
        common: { command: 'a' },
        core: { command: 'b', profile: 'core' },
        work: { command: 'c', profile: 'work' },
      },
    })
  );
  mcpSync({ home, file, profile: 'core', apply: true });
  const servers = JSON.parse(read(join(home, '.claude.json'))).mcpServers;
  expect(Object.keys(servers).sort()).toEqual(['common', 'core']);
  const box = join(home, '.agents', 'memory', 'inbox');
  for (const n of ['promote', 'drop']) {
    put(join(box, `${n}.md`), `---\nname: ${n}\ndescription: Example\nmetadata:\n  type: feedback\n---\n`);
  }
  applyDecisions(
    [
      { file: 'promote.md', action: 'standard', topic: 'tooling' },
      { file: 'drop.md', action: 'drop' },
    ],
    home,
    true
  );
  expect(existsSync(join(home, '.agents', 'memory', 'standard', 'promote.md'))).toBe(true);
  expect(existsSync(join(home, '.agents', 'memory', 'archive', 'inbox', 'drop.md'))).toBe(true);
  expect(auditMemory(home)).toEqual([]);
});

test('sync applies context policy to grok, opencode, kiro and reports agy manual guidance', () => {
  const home = join(root, 'harness-context-sync');
  const grokConfig = join(home, '.grok', 'config.toml');
  const opencodeConfig = join(home, '.config', 'opencode', 'opencode.json');
  const kiroConfig = join(home, '.kiro', 'settings', 'cli.json');
  const agySettings = join(home, '.gemini', 'antigravity-cli', 'settings.json');

  put(
    grokConfig,
    [
      '[cli]',
      'installer = "internal"',
      '',
      '[session]',
      'auto_compact_threshold_percent = 93',
      '',
      '[model."grok-4.7"]',
      'context_window = 450000',
      '',
      '[ui]',
      'permission_mode = "always-approve"',
      '',
    ].join('\n')
  );
  put(
    opencodeConfig,
    JSON.stringify({
      provider: {
        p: {
          options: { apiKey: 'secret-token' },
          models: {
            big: { name: 'big', limit: { context: 1000000, output: 131072 } },
            small: { name: 'small', limit: { context: 128000, output: 32768 } },
          },
        },
      },
    })
  );
  put(
    kiroConfig,
    JSON.stringify({
      'chat.agentEngine': 'v3',
      'chat.enableContextUsageIndicator': false,
      'chat.disableAutoCompaction': true,
    })
  );
  put(agySettings, JSON.stringify({ colorScheme: 'dark' }));

  const lines = sync({ home, skills: 'skip', apply: true });
  expect(lines).toContain('agy: no native context-window cap in Antigravity CLI (use /context and /compact at 350000-380000)');

  const grokParsed = Bun.TOML.parse(read(grokConfig)) as {
    cli: { installer: string };
    session: { auto_compact_threshold_percent: number };
    model: Record<string, { context_window: number }>;
    ui: { permission_mode: string };
  };
  expect(grokParsed.cli.installer).toBe('internal');
  expect(grokParsed.session.auto_compact_threshold_percent).toBe(95);
  expect(grokParsed.model['grok-4.7'].context_window).toBe(400000);
  expect(grokParsed.ui.permission_mode).toBe('always-approve');

  const opencodeParsed = JSON.parse(read(opencodeConfig));
  expect(opencodeParsed.provider.p.options.apiKey).toBe('secret-token');
  expect(opencodeParsed.provider.p.models.big.limit.context).toBe(400000);
  expect(opencodeParsed.provider.p.models.small.limit.context).toBe(128000);
  expect(opencodeParsed.compaction.auto).toBe(true);

  const kiroParsed = JSON.parse(read(kiroConfig));
  expect(kiroParsed['chat.agentEngine']).toBe('v3');
  expect(kiroParsed['chat.enableContextUsageIndicator']).toBe(true);
  expect(kiroParsed['chat.disableAutoCompaction']).toBe(false);

  expect(JSON.parse(read(agySettings))).toEqual({ colorScheme: 'dark' });
});

test('sync applies the agy context warn hook without clobbering hooks.json', () => {
  const home = join(root, 'agy-context-warn');
  const hooksJson = join(home, '.gemini', 'config', 'hooks.json');
  const hookScript = join(home, '.gemini', 'config', 'hooks', 'ego-context-warn.ts');
  put(hooksJson, JSON.stringify({ 'existing-hook': { enabled: true } }, null, 2) + '\n');

  const lines = sync({ home, skills: 'skip', apply: true, target: 'agy' });
  expect(lines).toContain(`agy: context warn hook -> ${hooksJson} (warn 350000, compact 380000)`);

  const merged = JSON.parse(read(hooksJson)) as {
    'existing-hook': { enabled: boolean };
    'ego-context-warn': { enabled: boolean; PreInvocation: Array<{ type: string; command: string; timeout: number }> };
  };
  expect(merged['existing-hook']).toEqual({ enabled: true });
  expect(merged['ego-context-warn']).toEqual({
    enabled: true,
    PreInvocation: [{ type: 'command', command: 'bun ./hooks/ego-context-warn.ts', timeout: 5 }],
  });
  expect(read(hooksJson).endsWith('\n')).toBe(true);
  expect(read(hookScript)).toContain('const WARN_TOKENS = 350000;');
  expect(read(hookScript)).toContain('const COMPACT_TOKENS = 380000;');
  expect(read(hookScript)).toContain('const MAX_TOKENS = 400000;');

  const runHook = (name: string, record: { input_tokens: number; cache_read_tokens: number }) => {
    const transcriptPath = join(home, `${name}.jsonl`);
    put(transcriptPath, JSON.stringify({ type: 'PLANNER_RESPONSE', ...record }) + '\n');
    const result = spawnSync('bun', [hookScript], {
      input: JSON.stringify({ transcriptPath }),
      encoding: 'utf8',
    });
    expect(result.status).toBe(0);
    return JSON.parse(result.stdout) as {
      injectSteps?: Array<{ systemMessage: { systemMessage: string; metadata: { user_markdown: string } } }>;
      terminationBehavior?: string;
    };
  };

  expect(runHook('under', { input_tokens: 10000, cache_read_tokens: 40000 })).toEqual({});

  const warning = runHook('warn', { input_tokens: 10000, cache_read_tokens: 350000 });
  expect(warning.injectSteps?.[0]?.systemMessage.systemMessage).toBe('');
  expect(warning.injectSteps?.[0]?.systemMessage.metadata.user_markdown).toContain('Context Warning');
  expect(warning.injectSteps?.[0]?.systemMessage.metadata.user_markdown).toContain('360k');
  expect(warning.terminationBehavior).toBeUndefined();
  expect(JSON.stringify(warning)).not.toContain('terminationBehavior');

  const alert = runHook('alert', { input_tokens: 10000, cache_read_tokens: 380000 });
  expect(alert.injectSteps?.[0]?.systemMessage.systemMessage).toBe('');
  expect(alert.injectSteps?.[0]?.systemMessage.metadata.user_markdown).toContain('Context Alert');
  expect(alert.injectSteps?.[0]?.systemMessage.metadata.user_markdown).toContain('390k');
  expect(alert.terminationBehavior).toBeUndefined();
  expect(JSON.stringify(alert)).not.toContain('terminationBehavior');

  expect(doctor(home, root, { env: { PATH: '' } })).toContain('agy context warn hook: OK');
});

test('sync reports AGY_CLI_AUTO_COMPACT_OVERRIDE and doctor reads it from the process env', () => {
  const home = join(root, 'agy-auto-compact');
  const previous = process.env.AGY_CLI_AUTO_COMPACT_OVERRIDE;
  delete process.env.AGY_CLI_AUTO_COMPACT_OVERRIDE;
  try {
    const lines = sync({ home, skills: 'skip', apply: true, target: 'agy' });
    expect(lines.some(line => line.includes('AGY_CLI_AUTO_COMPACT_OVERRIDE='))).toBe(true);
    expect(doctor(home, root, { env: { PATH: '' } }).join('\n')).toContain(
      'agy auto-compact env (AGY_CLI_AUTO_COMPACT_OVERRIDE): unset (set 380000 or run ego sync --apply)'
    );
    process.env.AGY_CLI_AUTO_COMPACT_OVERRIDE = '380000';
    expect(doctor(home, root, { env: { PATH: '' } })).toContain('agy auto-compact env (AGY_CLI_AUTO_COMPACT_OVERRIDE): 380000 OK');
  } finally {
    if (previous === undefined) delete process.env.AGY_CLI_AUTO_COMPACT_OVERRIDE;
    else process.env.AGY_CLI_AUTO_COMPACT_OVERRIDE = previous;
  }
});
