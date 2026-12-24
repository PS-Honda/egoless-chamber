import { test, expect } from 'bun:test';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { projectRoot } from '../lib/doctor';
import { buildPlugin, verifyPluginBundle } from '../lib/build-plugin';
import { renderBlueprint, type BlueprintConfig } from '../../skills/standalone/service-blueprint/scripts/render-blueprint';

test('build-plugin produces valid zero-symlink 4-harness bundle with /ego aliases', () => {
  const temp = mkdtempSync(join(tmpdir(), 'ego-installed-plugin-'));
  try {
    const source = join(temp, 'build-source');
    mkdirSync(join(source, 'cli', 'lib'), { recursive: true });
    for (const path of ['hooks', 'kernel', 'skills', 'templates', 'package.json', 'cli/lib']) {
      cpSync(join(projectRoot, path), join(source, path), { recursive: true });
    }
    const summary = buildPlugin({ root: source });
    expect(summary).toContain('10 skills');
    expect(summary).toContain('8 command aliases');
    expect(summary).toContain('4 hooks');
    expect(verifyPluginBundle(source)).toEqual([]);
    expect(existsSync(join(source, 'plugins', 'ego', 'plugin.json'))).toBe(false);
    const codexManifest = JSON.parse(readFileSync(join(source, 'plugins', 'ego', '.codex-plugin', 'plugin.json'), 'utf8'));
    expect(codexManifest.hooks).toBe('./hooks/codex-hooks.json');
    const agyManifest = JSON.parse(readFileSync(join(source, 'plugins', 'ego', '.antigravity-plugin', 'plugin.json'), 'utf8'));
    expect(agyManifest.name).toBe('ego');
    writeFileSync(join(source, 'plugins', 'ego', 'plugin.json'), JSON.stringify({ name: 'ego' }));
    expect(verifyPluginBundle(source).some(err => err.includes('Unexpected root plugin.json'))).toBe(true);
    rmSync(join(source, 'plugins', 'ego', 'plugin.json'));
    const bundle = join(temp, 'installed ego');
    cpSync(join(source, 'plugins', 'ego'), bundle, { recursive: true });
    expect(readFileSync(join(bundle, 'commands', 'cor.md'), 'utf8')).toContain('skills/coring/SKILL.md');
    expect(readFileSync(join(bundle, 'skills', 'coring', 'SKILL.md'), 'utf8')).toContain('name: coring');
    expect(existsSync(join(bundle, 'commands', 'drl.md'))).toBe(false);
    expect(existsSync(join(bundle, 'skills', 'drilling'))).toBe(false);
    expect(readFileSync(join(bundle, 'kernel', 'DELEGATION.md'), 'utf8')).toContain('Risk tiers');
    expect(readFileSync(join(bundle, 'templates', 'lane-brief.md'), 'utf8')).toContain('Locked acceptance criteria');
    expect(readFileSync(join(bundle, 'templates', 'item', 'QA.md'), 'utf8')).toContain('Verification cases');
    expect(readFileSync(join(bundle, 'templates', 'delivery-report', 'report.template.html'), 'utf8')).toContain('{{content}}');
    expect(readFileSync(join(bundle, 'skills', 'ambient', 'SKILL.md'), 'utf8')).toContain('Use divide and conquer when');
    const pluginManifest = join(source, 'plugins', 'ego', '.codex-plugin', 'plugin.json');
    const marketplace = join(source, '.grok-plugin', 'marketplace.json');
    const { version } = JSON.parse(readFileSync(join(source, 'package.json'), 'utf8'));
    writeFileSync(pluginManifest, JSON.stringify({ version: '0.0.0' }));
    writeFileSync(marketplace, JSON.stringify({ plugins: [{ name: 'ego', version: '0.0.0' }] }));
    expect(() => buildPlugin({ root: source, check: true })).toThrow(`Expected plugin version ${version} in ${pluginManifest}`);
    expect(verifyPluginBundle(source)).toContain(`Expected plugin version ${version} in ${marketplace}`);
    rmSync(join(source, 'plugins', 'ego', 'kernel', 'DELEGATION.md'));
    expect(verifyPluginBundle(source)).toContain('Missing, empty, or unreadable bundle resource: kernel/DELEGATION.md');
    const cwd = join(temp, 'product');
    mkdirSync(cwd);
    const egoHome = join(temp, 'ego-home');
    const env: NodeJS.ProcessEnv = { ...process.env, EGO_HOME: egoHome };
    delete env.EGO_ONLINE_MCP_PREFIX;
    delete env.EGO_ALLOW_ONLINE_MCP;
    delete env.EGOLESS_ALLOW_ONLINE_MCP;
    const run = (hook: string, payload: object, ...args: string[]) => spawnSync(process.execPath, [
      'run', join(bundle, 'hooks', 'core', hook + '.ts'), ...args,
    ], { cwd, input: JSON.stringify(payload), encoding: 'utf8', env });
    const bearing = run('bearing', { cwd });
    expect(bearing.status).toBe(0);
    expect(bearing.stdout).toContain(join('workspaces', 'product', 'STATUS.md'));
    const ordinaryStop = run('seal', { cwd });
    expect(ordinaryStop.status).toBe(0);
    expect(JSON.parse(ordinaryStop.stdout)).toEqual({});
    expect(run('seal', { cwd }, join(temp, 'absent-report.md')).status).toBe(2);
    writeFileSync(join(cwd, 'REPORT.md'), '# Evidence pending');
    expect(run('seal', { cwd }).status).toBe(2);
    expect(run('seal', { cwd, stop_hook_active: true }).status).toBe(0);
    writeFileSync(join(cwd, 'REPORT.md'), '## PR & Security Review\n\n<!--\n## Delivery results\n-->\n\n- PR: PASS at `a3f894`\n');
    expect(run('seal', { cwd }).status).toBe(2);
    writeFileSync(join(cwd, 'REPORT.md'), '- bun test PASS\n');
    expect(run('seal', { cwd }).status).toBe(0);
    const agyStart = run('bearing', { workspacePaths: [cwd] }, '--agy');
    expect(agyStart.status).toBe(0);
    expect(JSON.parse(agyStart.stdout).injectSteps[0].systemMessage.systemMessage).toContain('STATUS:');
    const agyGuard = run('ward', {
      toolCall: { name: 'run_command', args: { CommandLine: 'git status', Cwd: cwd } },
      workspacePaths: [cwd],
    }, '--agy');
    expect(agyGuard.status).toBe(0);
    expect(JSON.parse(agyGuard.stdout)).toEqual({ decision: 'allow' });
    const agyReject = run('ward', {
      toolCall: { name: 'edit_file', args: { TargetFile: '.audit/output.log' } },
      workspacePaths: [cwd],
    }, '--agy');
    expect(agyReject.status).toBe(0);
    expect(JSON.parse(agyReject.stdout).decision).toBe('deny');
    const claudeManifest = JSON.parse(readFileSync(join(bundle, 'hooks', 'hooks.json'), 'utf8'));
    expect(claudeManifest.hooks.PreToolUse[0].hooks[0].command).toEndWith(' --claude');
    const connector = { tool_name: 'mcp__claude_ai_example' };
    expect(run('ward', connector, '--claude').status).toBe(0);
    mkdirSync(egoHome);
    writeFileSync(join(egoHome, 'persona.toml'), '[policy]\nonline_mcp_mode = "ask"\n');
    const askClaude = run('ward', connector, '--claude');
    expect(askClaude.status).toBe(0);
    const hookOutput = JSON.parse(askClaude.stdout).hookSpecificOutput;
    expect(hookOutput.hookEventName).toBe('PreToolUse');
    expect(hookOutput.permissionDecision).toBe('ask');
    const askCodex = run('ward', connector);
    expect(askCodex.status).toBe(2);
    expect(askCodex.stdout).toBe('');
    expect(askCodex.stderr).toContain('cannot request MCP approval');
    const askAgy = run('ward', { toolCall: { name: connector.tool_name, args: {} } }, '--agy');
    expect(askAgy.status).toBe(0);
    expect(JSON.parse(askAgy.stdout).decision).toBe('force_ask');

    const git = (...args: string[]) => spawnSync('git', args, { cwd, encoding: 'utf8' });
    const cli = (dir: string, ...args: string[]) => spawnSync(process.execPath, [
      'run', join(projectRoot, 'cli', 'ego.ts'), ...args,
    ], { cwd: dir, encoding: 'utf8', env });
    const subdir = join(cwd, 'src');
    const second = join(temp, process.platform === 'win32' ? 'second worktree' : 'second\nworktree');
    const ledger = join(temp, 'external ledger');
    mkdirSync(subdir);
    expect(git('init', '-q').status).toBe(0);
    expect(git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.com', '-c', 'commit.gpgsign=false',
      'commit', '--allow-empty', '-qm', 'fixture').status).toBe(0);
    expect(git('worktree', 'add', '--detach', second, 'HEAD').status).toBe(0);
    const created = cli(cwd, 'item', 'new', 'bug', 'proof', '--root', ledger);
    expect(created.status).toBe(0);
    expect(cli(subdir, 'item', 'activate', 'proof', '--root', ledger).status).toBe(0);
    const activeStop = run('seal', { cwd: subdir });
    expect(activeStop.status).toBe(2);
    expect(activeStop.stderr).toContain('REPORT.md needs a command');
    expect(run('seal', { cwd: second }).status).toBe(0);
    const linked = cli(second, 'item', 'new', 'bug', 'other', '--repo', 'product', '--root', ledger);
    expect(linked.status).toBe(0);
    expect(cli(second, 'item', 'activate', 'other', '--repo', 'product', '--root', ledger).status).toBe(0);
    const report = join(created.stdout.trim(), 'REPORT.md');
    writeFileSync(report, '- bun test PASS\n');
    expect(run('seal', { cwd: subdir }).status).toBe(0);
    expect(run('seal', { cwd: second }).status).toBe(2);
    rmSync(report);
    expect(run('seal', { cwd: subdir }).stderr).toContain('REPORT.md is missing');
    expect(run('seal', { cwd }, join(cwd, 'REPORT.md')).status).toBe(0);
    expect(cli(subdir, 'item', 'deactivate').status).toBe(0);
    rmSync(join(cwd, 'REPORT.md'));
    expect(run('seal', { cwd }).status).toBe(0);
    expect(run('seal', { cwd: second }).status).toBe(2);

    // A new checkout at the same path must not inherit the previous item's passing report.
    writeFileSync(join(linked.stdout.trim(), 'REPORT.md'), '- bun test PASS\n');
    expect(run('seal', { cwd: second }).status).toBe(0);
    const previousGitDir = git('-C', second, 'rev-parse', '--absolute-git-dir').stdout.trim();
    expect(previousGitDir).not.toBe('');
    expect(git('worktree', 'remove', second).status).toBe(0);
    expect(git('worktree', 'add', '--detach', second, 'HEAD').status).toBe(0);
    expect(git('-C', second, 'rev-parse', '--absolute-git-dir').stdout.trim()).toBe(previousGitDir);
    writeFileSync(join(second, 'REPORT.md'), '# New worktree evidence pending');
    const recreatedStop = run('seal', { cwd: second });
    expect(recreatedStop.status).toBe(2);
    expect(recreatedStop.stderr).toContain('REPORT.md needs a command');
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

test('pick-and-paste template validates section IDs, escapes s.id, and sanitizes SVG url() and root attrs', () => {
  const template = readFileSync(
    join(projectRoot, 'skills', 'standalone', 'pick-and-paste', 'templates', 'pick-and-paste.html'),
    'utf8'
  );
  expect(template).toContain('/^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/');
  expect(template).toContain('var sid = esc(s.id);');
  expect(template).toContain('cleanAttrs(root)');
  expect(template).toContain('image.src = "data:image/svg+xml,"');
  expect(template).not.toContain('return document.importNode(root, true)');
  expect(template).toContain('document.documentElement.lang = locale');
  expect(template).toContain("replace(/url\\(\\s*(?!['\"]?#)[^)]*\\)/gi, \"none\")");
  expect(Buffer.byteLength(template, 'utf8')).toBeLessThan(100_000);
  const demo = readFileSync(
    join(projectRoot, 'skills', 'standalone', 'pick-and-paste', 'examples', 'demo-pack.html'),
    'utf8'
  );
  expect(Buffer.byteLength(demo, 'utf8')).toBeLessThan(100_000);
});

test('service-blueprint renders generic example cleanly offline and detects geometry issues', () => {
  const examplePath = join(
    projectRoot,
    'skills',
    'standalone',
    'service-blueprint',
    'examples',
    'order-fulfillment.json'
  );
  const cfg = JSON.parse(readFileSync(examplePath, 'utf8')) as BlueprintConfig;
  const result = renderBlueprint(cfg);
  expect(result.issues).toEqual([]);
  expect(result.html).not.toMatch(/https?:\/\/(?!www\.w3\.org\/2000\/svg)/i);
  expect(result.html).toContain('download-svg');
  expect(result.svg).toContain('LINE OF INTERACTION');

  const colliding = renderBlueprint({
    title: 'Collision <Test>',
    cols: [{ label: 'Step 1', width: 220 }, { label: 'Step 2', width: 220 }],
    rows: ['Customer', 'Staff'],
    nodes: [
      { id: 'a', col: 1, row: 'Customer', frac: 0.5, label: 'Start' },
      { id: 'b', col: 1, row: 'Customer', frac: 0.6, label: 'Overlap' },
      { id: 'c', col: 2, row: 'Customer', frac: 0.5, label: 'Target' },
    ],
    arrows: [
      { from: 'a', to: 'c', type: 'flow' },
    ],
  });
  expect(colliding.html).toContain('Collision &lt;Test&gt;');
  expect(colliding.issues.some(i => i.type === 'node-overlap')).toBe(true);
  expect(colliding.issues.some(i => i.type === 'through' && i.nodeId === 'b')).toBe(true);
});

test('service-blueprint rejects non-numeric arrow width and flags same-endpoint overlaps', () => {
  const base = {
    title: 'T',
    cols: [{ label: 'A', width: 220 }, { label: 'B', width: 220 }],
    rows: ['Customer'],
    nodes: [
      { id: 'a', col: 1, row: 'Customer', frac: 0.5, label: 'A' },
      { id: 'c', col: 2, row: 'Customer', frac: 0.5, label: 'C' },
    ],
  };
  expect(() => renderBlueprint({
    ...base,
    arrowTypes: { flow: { name: 'x', color: '#000', w: '2" onmouseover="alert(1)' as unknown as number } },
    arrows: [{ from: 'a', to: 'c', type: 'flow' }],
  } as BlueprintConfig)).toThrow(/positive number/);
  const twin = renderBlueprint({ ...base, arrows: [{ from: 'a', to: 'c' }, { from: 'a', to: 'c' }] } as BlueprintConfig);
  expect(twin.issues.some(i => i.type === 'overlap-h' || i.type === 'overlap-v')).toBe(true);
});

const injected = '2" onmouseover="alert(1)';
test.each([
  ['nodeW', { nodeW: injected }],
  ['headerH', { headerH: injected }],
  ['colGap', { colGap: injected }],
  ['cols[0].width', { cols: [{ label: 'A', width: injected }, { label: 'B', width: 220 }] }],
  ['arrow type w', { arrowTypes: { flow: { name: 'x', color: '#000', w: injected } } }],
  ['node frac', { nodes: [{ id: 'a', col: 1, row: 'Customer', frac: injected, label: 'A' }, { id: 'c', col: 2, row: 'Customer', label: 'C' }] }],
])('service-blueprint rejects non-numeric %s', (_name, override) => {
  const config = {
    title: 'T',
    cols: [{ label: 'A', width: 220 }, { label: 'B', width: 220 }],
    rows: ['Customer'],
    nodes: [
      { id: 'a', col: 1, row: 'Customer', label: 'A' },
      { id: 'c', col: 2, row: 'Customer', label: 'C' },
    ],
    arrows: [{ from: 'a', to: 'c' }],
    ...override,
  } as unknown as BlueprintConfig;
  expect(() => renderBlueprint(config)).toThrow(/must be (a positive|a finite) number/);
});