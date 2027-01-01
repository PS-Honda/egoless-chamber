import { test, expect, afterAll } from 'bun:test';
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { evaluateSafety, evaluateWard } from '../core/ward';
import { findAuditDirs, inspectHygiene } from '../core/sweep';
import { evaluateEvidence, evaluateStopChecks } from '../core/seal';
import { buildBearingContext, workspacePointer } from '../core/bearing';
import { hasRecentRouteReceipt, recordRouteReceipt, setActiveItem, setItemStage, worktreeGitDir } from '../../cli/lib/active-item';
import { shipCheck } from '../../cli/lib/ship-check';

const root = mkdtempSync(join(tmpdir(), 'ego-hooks-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const command = (s: string) => evaluateSafety({ tool_name: 'Bash', tool_input: { command: s }, cwd: root });

test('ward blocks dangerous git including develop and permits normal operations', () => {
  expect(command('git checkout --theirs file')).not.toBeNull();
  expect(command('git -C "repo dir" checkout --theirs file')).toContain('--theirs');
  for (const branch of ['main', 'master', 'develop', 'release-v1']) {
    expect(command(`git push --force origin ${branch}`)).not.toBeNull();
  }
  expect(command('git push --force-with-lease origin develop')).toContain('develop');
  expect(command('git push -f origin HEAD:main')).toContain('HEAD:main');
  expect(command('git push origin main --force')).not.toBeNull();
  expect(command('git -C repo -c core.abbrev=8 push --force origin main')).not.toBeNull();
  expect(command('git --git-dir=repo/.git push origin "+HEAD:refs/heads/develop"')).not.toBeNull();
  expect(command('git -C repo push origin feature; echo main --force')).toBeNull();
  expect(command('git push -f origin feature')).toBeNull();
  expect(command('git status')).toBeNull();
});

test('ward fails closed on non-object JSON payloads and interpreter writes to .audit', () => {
  expect(evaluateSafety(null)).not.toBeNull();
  expect(evaluateSafety([])).not.toBeNull();
  expect(evaluateSafety('bad')).not.toBeNull();
  expect(evaluateSafety({ tool_name: 'Bash', tool_input: [] })).not.toBeNull();
  expect(command('python -c "open(\'.audit/x\',\'w\').write(\'1\')"')).not.toBeNull();
  expect(command('node -e "fs.writeFileSync(\'.audit/x\',\'1\')"')).not.toBeNull();
  expect(command('ls .audit')).toBeNull();
});

test('ward keeps audit writes blocked', () => {
  expect(evaluateSafety({ tool_name: 'Write', tool_input: { file_path: 'x/.audit/out' } })).not.toBeNull();
  expect(evaluateSafety({ tool_name: 'Read', tool_input: { file_path: 'x/.audit/out' } })).toBeNull();
});

test('ward MCP policy is opt-in and scoped, with explicit mode overriding legacy flags', () => {
  const home = join(root, 'mcp-policy');
  mkdirSync(home);
  const env = { EGO_HOME: home };
  const config = join(home, 'persona.toml');
  const claude = { tool_name: 'mcp__claude_ai_test' };
  const scoped = { tool_name: 'MCP__SHARED__List' };
  expect(evaluateWard(claude, env)).toEqual({ decision: 'allow' });
  expect(evaluateWard(scoped, { ...env, EGO_ONLINE_MCP_PREFIX: 'mcp__shared__' }).decision).toBe('deny');
  expect(evaluateWard(scoped, { ...env, EGO_ONLINE_MCP_PREFIX: 'mcp__shared__', EGO_ALLOW_ONLINE_MCP: '1' }).decision).toBe('allow');
  expect(evaluateWard(scoped, { ...env, EGO_ONLINE_MCP_PREFIX: 'mcp_', EGO_ALLOW_ONLINE_MCP: '1' }).decision).toBe('allow');

  writeFileSync(config, '[policy]\nonline_mcp_prefixes = ["mcp__claude_ai_"]\n');
  expect(evaluateWard(scoped, { ...env, EGO_ONLINE_MCP_PREFIX: 'mcp__shared__' }).decision).toBe('deny');
  expect(evaluateWard(claude, { ...env, EGO_ONLINE_MCP_PREFIX: 'mcp__shared__' }).decision).toBe('allow');

  writeFileSync(config, '[policy]\nonline_mcp_mode = "ask"\nonline_mcp_prefixes = ["mcp__shared__", "mcp_team_"]\n');
  expect(evaluateWard(claude, env).decision).toBe('allow');
  expect(evaluateWard(scoped, { ...env, EGO_ALLOW_ONLINE_MCP: '1' }).decision).toBe('ask');
  expect(evaluateWard({ tool_name: 'mcp_team_list' }, env).decision).toBe('ask');

  writeFileSync(config, '[policy]\nonline_mcp_mode = "blocker"\n');
  expect(evaluateWard(scoped, env).decision).toBe('allow');
  expect(evaluateWard(claude, { ...env, EGOLESS_ALLOW_ONLINE_MCP: '1' }).decision).toBe('deny');
  expect(evaluateWard(claude, { ...env, EGO_ONLINE_MCP_PREFIX: 'mcp__shared__' }).decision).toBe('deny');

  writeFileSync(config, '[policy]\nonline_mcp_mode = "allowed"\n');
  expect(evaluateWard(claude, { ...env, EGO_ONLINE_MCP_PREFIX: 'mcp__claude_ai_' }).decision).toBe('allow');

  for (const invalid of [
    '[policy]\nonline_mcp_mode = [',
    '[policy]\nonline_mcp_mode = "invalid"',
    '[policy]\nonline_mcp_mode = "allowed"\nonline_mcp_prefixes = [""]',
    '[policy]\nonline_mcp_mode = "ask"\nonline_mcp_prefixes = ["mcp__claude_ai_*"]',
  ]) {
    writeFileSync(config, invalid);
    expect(evaluateWard(claude, env).decision).toBe('deny');
    expect(evaluateWard({ tool_name: 'Read' }, env).decision).toBe('allow');
  }
});

test('ward refuses forced removal of linked worktrees', () => {
  mkdirSync(join(root, 'linked'));
  mkdirSync(join(root, 'target'));
  symlinkSync(join(root, 'target'), join(root, 'linked', 'link'), process.platform === 'win32' ? 'junction' : 'dir');
  expect(command('git worktree remove --force linked')).not.toBeNull();
  mkdirSync(join(root, 'plain'));
  expect(command('git worktree remove --force plain')).toBeNull();
});

test('sweep detects audit folders without deleting them', () => {
  mkdirSync(join(root, 'plain', '.audit'));
  expect(findAuditDirs(root)).toContain(join(root, 'plain', '.audit'));
  expect(inspectHygiene(root).some(line => line.includes('.audit'))).toBe(true);
});

test('sweep --hook suppresses worktree spam and deduplicates audit warnings per session', () => {
  const auditName = '.' + 'audit';
  const repoDir = join(root, 'sweep-hook-repo');
  mkdirSync(join(repoDir, 'node_modules', '.bin'), { recursive: true });
  mkdirSync(join(repoDir, auditName), { recursive: true });
  spawnSync('git', ['init', '-q'], { cwd: repoDir });
  spawnSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', 'commit', '--allow-empty', '-qm', 'init'], { cwd: repoDir });
  symlinkSync(join(repoDir, auditName), join(repoDir, 'node_modules', '.bin', 'link'), process.platform === 'win32' ? 'junction' : 'dir');

  const runHook = (session_id: string) =>
    spawnSync(process.execPath, ['run', join(import.meta.dir, '..', 'core', 'sweep.ts'), '--hook'], {
      input: JSON.stringify({ cwd: repoDir, session_id }),
      encoding: 'utf8',
    });

  const sid = `test-sweep-${Date.now()}`;
  const first = JSON.parse(runHook(sid).stdout);
  expect(first.systemMessage).toContain(`leftover ${auditName} directory`);
  expect(first.systemMessage).not.toContain('skipping linked worktree');

  const second = JSON.parse(runHook(sid).stdout);
  expect(second).toEqual({});

  mkdirSync(join(repoDir, 'node_modules', 'pkg', auditName), { recursive: true });
  expect(findAuditDirs(repoDir)).toEqual([join(repoDir, auditName)]);
});

test('seal checks command, result, and incomplete reason', () => {
  const file = join(root, 'REPORT.md');
  expect(evaluateEvidence(file)).not.toBeNull();
  writeFileSync(file, '- `bun test` PASS\n');
  expect(evaluateEvidence(file)).toBeNull();
  writeFileSync(file, '- `bun test` PASS\nINCOMPLETE\n');
  expect(evaluateEvidence(file)).not.toBeNull();
  writeFileSync(file, '- `bun test` N/A\nINCOMPLETE: reason blocked by credentials\n');
  expect(evaluateEvidence(file)).toBeNull();
});

test('seal treats PR and security verdicts as distinct from delivery evidence', () => {
  const file = join(root, 'review-report.md');
  const review = '## PR & Security Review\r\n- PR: PASS at `a3f894`\r\n### Security verdict\r\n- INCOMPLETE\r\n';
  writeFileSync(file, '# Report\r\n\r\n' + review);
  expect(evaluateEvidence(file)).toContain('needs a command');
  writeFileSync(file, '# Report\r\n\r\n' + review + '\r\n## Delivery results\r\n- `bun test` PASS\r\n');
  expect(evaluateEvidence(file)).toBeNull();
  writeFileSync(file, '# Report\n```markdown\n## PR & Security Review\n```\n- `bun test` PASS\n');
  expect(evaluateEvidence(file)).toBeNull();
  writeFileSync(file, '# Report\n\n## PR &amp; Security Review\n\n<!--\n## Delivery results\n-->\n\n- PR: PASS at `a3f894`\n');
  expect(evaluateEvidence(file)).toContain('needs a command');
  writeFileSync(file, '# Report\n\n' + review + '\nDelivery results\n----------------\n\n- `bun test` PASS\n');
  expect(evaluateEvidence(file)).toBeNull();
  writeFileSync(file, '# Report\n\n- `bun test`\n  - PASS\n');
  expect(evaluateEvidence(file)).toContain('needs a command');
});

test('bearing includes existing memory and uses portable default root', () => {
  const home = join(root, 'home');
  mkdirSync(join(home, '.agents', 'projects', 'repo', 'memory'), { recursive: true });
  writeFileSync(join(home, '.agents', 'projects', 'repo', 'memory', 'MEMORY.md'), '');
  const pointer = workspacePointer(join(root, 'repo'), undefined, home);
  expect(pointer).toContain(join(home, '.egoless-chamber', 'workspaces', 'repo', 'STATUS.md'));
  expect(pointer).toContain('MEMORY:');
});

test('ward entrypoint returns block exit code on array or blocked command', () => {
  const result = spawnSync(process.execPath, ['run', join(import.meta.dir, '..', 'core', 'ward.ts')], {
    input: JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'git checkout --theirs file' } }),
    encoding: 'utf8',
  });
  expect(result.status).toBe(2);
  expect(result.stderr).toContain('--theirs');

  const arrayRes = spawnSync(process.execPath, ['run', join(import.meta.dir, '..', 'core', 'ward.ts')], {
    input: '[]',
    encoding: 'utf8',
  });
  expect(arrayRes.status).toBe(2);
});

test('ward write_gate defaults to off, blocks/asks without gated active item, allows ledger writes and gated items', () => {
  const home = join(root, 'write-gate-home');
  const repoDir = join(root, 'write-gate-repo');
  mkdirSync(home, { recursive: true });
  mkdirSync(repoDir, { recursive: true });
  spawnSync('git', ['init', '-q'], { cwd: repoDir });
  spawnSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', 'commit', '--allow-empty', '-qm', 'init'], { cwd: repoDir });

  const env: NodeJS.ProcessEnv = { ...process.env, EGO_HOME: home };
  const productEdit = { tool_name: 'Edit', tool_input: { file_path: join(repoDir, 'src', 'app.ts') }, cwd: repoDir };
  const ledgerEdit = { tool_name: 'Write', tool_input: { file_path: join(home, 'workspaces', 'repo', 'SPEC.md') }, cwd: repoDir };

  // Default off -> allow
  expect(evaluateWard(productEdit, env)).toEqual({ decision: 'allow' });

  // ask mode -> asks for product edit, allows ledger edit
  writeFileSync(join(home, 'persona.toml'), '[policy]\nwrite_gate = "ask"\n');
  expect(evaluateWard(productEdit, env).decision).toBe('ask');
  expect(evaluateWard(ledgerEdit, env)).toEqual({ decision: 'allow' });

  // block mode -> denies without active item, including persona.toml and shell commands
  writeFileSync(join(home, 'persona.toml'), '[policy]\nwrite_gate = "block"\n');
  expect(evaluateWard(productEdit, env).decision).toBe('deny');
  expect(evaluateWard({ tool_name: 'Edit', tool_input: { file_path: join(home, 'persona.toml') }, cwd: repoDir }, env).decision).toBe('deny');
  expect(evaluateWard({ tool_name: 'search_replace', tool_input: { file_path: join(repoDir, 'a.ts') }, cwd: repoDir }, env).decision).toBe('deny');
  expect(evaluateWard({ tool_name: 'Bash', tool_input: { command: 'git apply x.patch' }, cwd: repoDir }, env).decision).toBe('deny');

  // Create & activate item without Risk tier -> still denies
  const itemDir = join(home, 'workspaces', 'write-gate-repo', 'items', 'feat-test');
  mkdirSync(itemDir, { recursive: true });
  writeFileSync(join(itemDir, 'SPEC.md'), '# feat-test\n\n## Risk tier\n<!-- blank -->\n');
  writeFileSync(join(itemDir, 'TASKS.md'), '# Tasks\n');
  setActiveItem(worktreeGitDir(repoDir)!, itemDir, env);
  expect(evaluateWard(productEdit, env).decision).toBe('deny');

  // Fill Risk tier -> allows
  writeFileSync(join(itemDir, 'SPEC.md'), '# feat-test\n\n## Risk tier\nTier 1\n');
  expect(evaluateWard(productEdit, env)).toEqual({ decision: 'allow' });
});

test('bearing resolves active item first, emits anchor/delivery, and adds POST-COMPACT on compact', () => {
  const home = join(root, 'bearing-anchor-home');
  const repoDir = join(root, 'bearing-anchor-repo');
  const itemDir = join(home, 'workspaces', 'custom-ws', 'items', 'improve-anchor');
  mkdirSync(itemDir, { recursive: true });
  mkdirSync(repoDir, { recursive: true });
  spawnSync('git', ['init', '-q'], { cwd: repoDir });
  spawnSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', 'commit', '--allow-empty', '-qm', 'init'], { cwd: repoDir });

  writeFileSync(join(home, 'persona.toml'), 'locale = "th"\nreport_theme = "paper-theme"\n[delivery]\npap_single_page = true\n');
  writeFileSync(join(itemDir, 'SPEC.md'), '# improve-anchor\n\n## Risk tier\nTier 2\n');
  writeFileSync(join(itemDir, 'TASKS.md'), '# Tasks\n');

  const env: NodeJS.ProcessEnv = { ...process.env, EGO_HOME: home };
  setActiveItem(worktreeGitDir(repoDir)!, itemDir, env);
  setItemStage(itemDir, { stage: 'grounding', runMode: 'Run-to-Merge-Gate', ballInCourt: 'Agent' });

  const normal = buildBearingContext({ cwd: repoDir, home, env, source: 'startup' });
  expect(normal).toContain(join(home, 'workspaces', 'custom-ws', 'STATUS.md'));
  expect(normal).toContain('ACTIVE ITEM: improve-anchor | Tier: Tier 2 | Stage: grounding | Mode: Run-to-Merge-Gate | Ball: Agent');
  expect(normal).toContain('DELIVERY: locale=th | theme=paper-theme | pap_single_page=true');
  expect(normal).toContain('EGO RULES:');
  expect(normal).toContain('Lead updates top-down');
  expect(normal).not.toContain('POST-COMPACT:');

  const compacted = buildBearingContext({ cwd: repoDir, home, env, source: 'compact' });
  expect(compacted).toContain('POST-COMPACT:');
  expect(normal).toContain('TIER RAIL: Focused medium blind_review + ego item review required');
});

test('seal enforces Tier 2/3 review gate on PROVEN claims while ignoring legacy items without Risk tier', () => {
  const home = join(root, 'seal-review-gate-home');
  const repoDir = join(root, 'seal-review-gate-repo');
  const itemDir = join(home, 'workspaces', 'seal-review-gate-repo', 'items', 'improve-rev');
  mkdirSync(join(itemDir, 'evidence'), { recursive: true });
  mkdirSync(repoDir, { recursive: true });
  spawnSync('git', ['init', '-q'], { cwd: repoDir });
  spawnSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', 'commit', '--allow-empty', '-qm', 'init'], { cwd: repoDir });

  const env: NodeJS.ProcessEnv = { ...process.env, EGO_HOME: home };
  setActiveItem(worktreeGitDir(repoDir)!, itemDir, env);
  const validFooter = 'Done.\n\nStage: verify -> done\nBall in court: Owner\nBlocker: None\nRemaining & ETA: 0m';

  writeFileSync(join(itemDir, 'evidence', 'ok.txt'), 'ok\n');
  writeFileSync(join(itemDir, 'SPEC.md'), '# improve-rev\n\n## Risk tier\n\nTier 2\n\n## Acceptance criteria\n- AC-1: Checked\n');
  writeFileSync(join(itemDir, 'TASKS.md'), '# Tasks\n');
  writeFileSync(join(itemDir, 'REPORT.md'), '# Report\n\n- `bun test` PASS\n');
  writeFileSync(
    join(itemDir, 'proof-report.json'),
    JSON.stringify({
      revision: 'abc1234',
      acceptanceCriteria: [
        { id: 'AC-1', title: 'Checked', classification: 'LOCAL-CONTAINER-PROVEN', evidence: ['evidence/ok.txt'], checks: [{ title: 'Checked', result: 'PASS', evidence: ['evidence/ok.txt'] }] },
      ],
    })
  );
  shipCheck('improve-rev', { repo: 'seal-review-gate-repo', root: join(home, 'workspaces'), env: 'local-container', locale: 'en' });

  // Unreviewed Tier 2 claiming PROVEN -> blocked by review gate
  expect(
    evaluateStopChecks({ cwd: repoDir, last_assistant_message: `LOCAL-CONTAINER-PROVEN\n\n${validFooter}` }, { env })
  ).toContain('Tier 2');

  // Record approved review -> passes
  writeFileSync(
    join(itemDir, 'REPORT.md'),
    '# Report\n\n- `bun test` PASS\n\n## PR & Security Review\n\n- PR: approved\n- Security: no findings\n- Reviewed: main..head\n- Open: none\n'
  );
  expect(
    evaluateStopChecks({ cwd: repoDir, last_assistant_message: `LOCAL-CONTAINER-PROVEN\n\n${validFooter}` }, { env })
  ).toBeNull();
});

test('ward guards non-force protected branch pushes and allows read-only shell under write_gate', () => {
  const home = join(root, 'ward-push-home');
  const repoDir = join(root, 'ward-push-repo');
  mkdirSync(home, { recursive: true });
  mkdirSync(repoDir, { recursive: true });
  spawnSync('git', ['init', '-q', '-b', 'main'], { cwd: repoDir });
  spawnSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', 'commit', '--allow-empty', '-qm', 'init'], { cwd: repoDir });

  const env: NodeJS.ProcessEnv = { ...process.env, EGO_HOME: home };
  expect(evaluateWard({ tool_name: 'Bash', tool_input: { command: 'git push origin feat/my-branch' }, cwd: repoDir }, env).decision).toBe('allow');

  writeFileSync(join(home, 'persona.toml'), '[policy]\nwrite_gate = "block"\n');

  for (const [cmd, expected] of [
    ['git push origin main', 'ask'],
    ['git push origin HEAD:develop', 'ask'],
    ['git push origin --all', 'ask'],
    ['git push origin --matching', 'ask'],
    ['git push origin :', 'ask'],
    ['git push --repo=origin HEAD:main', 'ask'],
    ['git -c push.default=matching push origin', 'ask'],
    ['git push origin HEAD', 'ask'],
    ['git push', 'ask'],
    ['git status && git diff --stat', 'allow'],
    ['git branch --show-current', 'allow'],
    ['git remote -v', 'allow'],
    ['git tag -l', 'allow'],
    ['bun run cli/ego.ts route raw_research --json', 'allow'],
    ['git apply x.patch', 'deny'],
    ['git diff --output=target.patch', 'deny'],
    ['git -c diff.external=sh diff --ext-diff', 'deny'],
    ['rg --pre=sh pattern', 'deny'],
    ['rg --pre sh pattern', 'deny'],
    ['ast-grep -r x -U foo', 'deny'],
    ['git remote add evil https://example.com/repo.git', 'deny'],
    ['git branch new-branch', 'deny'],
    ['git tag v1.0', 'deny'],
    ['bun run cli/ego.ts item stage feat-x grounding', 'deny'],
    ['echo "$(touch marker)"', 'deny'],
    ['echo hi > file.txt', 'deny'],
    ['echo hi & touch marker', 'deny'],
    ['echo (Set-Content file text)', 'deny'],
  ] as const) {
    expect(evaluateWard({ tool_name: 'Bash', tool_input: { command: cmd }, cwd: repoDir }, env).decision).toBe(expected);
  }

  writeFileSync(join(home, 'persona.toml'), '[policy]\nprotected_branch_push = "block"\n');
  expect(evaluateWard({ tool_name: 'Bash', tool_input: { command: 'git push origin release-1.0' }, cwd: repoDir }, env).decision).toBe('deny');

  // Feature branch tracking origin/main: upstream mode guards, current mode allows
  writeFileSync(join(home, 'persona.toml'), '[policy]\nprotected_branch_push = "ask"\n');
  spawnSync('git', ['checkout', '-qb', 'feat/upstream-main'], { cwd: repoDir });
  spawnSync('git', ['config', 'push.default', 'upstream'], { cwd: repoDir });
  spawnSync('git', ['config', 'branch.feat/upstream-main.merge', 'refs/heads/main'], { cwd: repoDir });
  expect(evaluateWard({ tool_name: 'Bash', tool_input: { command: 'git push' }, cwd: repoDir }, env).decision).toBe('ask');
  expect(evaluateWard({ tool_name: 'Bash', tool_input: { command: 'git push origin' }, cwd: repoDir }, env).decision).toBe('ask');
  spawnSync('git', ['config', 'push.default', 'current'], { cwd: repoDir });
  expect(evaluateWard({ tool_name: 'Bash', tool_input: { command: 'git push origin' }, cwd: repoDir }, env).decision).toBe('allow');
});

test('ward route_gate intercepts unrouted lane launches and Agent calls until routed or dispatched', () => {
  const home = join(root, 'ward-route-home');
  const repoDir = join(root, 'ward-route-repo');
  mkdirSync(home, { recursive: true });
  mkdirSync(repoDir, { recursive: true });
  spawnSync('git', ['init', '-q'], { cwd: repoDir });
  spawnSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', 'commit', '--allow-empty', '-qm', 'init'], { cwd: repoDir });

  const env: NodeJS.ProcessEnv = { ...process.env, EGO_HOME: home };

  for (const cmd of [
    'kiro-cli chat "inspect"',
    'codex exec "review"',
    'opencode run "check"',
    'claude -p "plan"',
    'agy run "check"',
    'bash scripts/run-lane.sh',
    'ego route bogus; codex exec "review"',
    'ego route bogus $(codex exec "review")',
    'ego route bogus <(codex exec "review")',
    'ego route bogus & codex exec "review"',
  ]) {
    expect(evaluateWard({ tool_name: 'Bash', tool_input: { command: cmd }, cwd: repoDir }, env).decision).toBe('ask');
  }

  expect(evaluateWard({ tool_name: 'Agent', tool_input: { model: 'opus' }, cwd: repoDir }, env).decision).toBe('ask');
  expect(evaluateWard({ tool_name: 'Agent', tool_input: { model: 'sonnet' }, cwd: repoDir }, env).decision).toBe('ask');
  expect(evaluateWard({ tool_name: 'Bash', tool_input: { command: 'bun run cli/ego.ts lane run raw_research --brief b.md' }, cwd: repoDir }, env).decision).toBe('allow');
  for (const [check, decision] of [['bun test', 'allow'], ['codex exec review', 'ask'], ['git push origin main', 'ask']] as const) {
    for (const flag of ['--check', '"--check"', '--ch""eck']) {
      const command = `ego lane run code_cheap --brief b.md ${flag} "${check}"`;
      expect(evaluateWard({ tool_name: 'Bash', tool_input: { command }, cwd: repoDir }, env).decision, command).toBe(decision);
    }
  }
  expect(evaluateWard({ tool_name: 'Bash', tool_input: { command: 'codex exec "review"' }, cwd: repoDir }, { ...env, EGO_LANE_DISPATCH: '1' }).decision).toBe('allow');

  recordRouteReceipt(repoDir, { scope: 'blind_review', harness: 'codex', fallbacks: ['opencode'], model: 'gpt-6-sol', at: new Date().toISOString() }, env);
  expect(hasRecentRouteReceipt(repoDir, { harness: 'codex', env })).toBe(true);
  expect(evaluateWard({ tool_name: 'Bash', tool_input: { command: 'codex exec "review"' }, cwd: repoDir }, env).decision).toBe('allow');
  expect(evaluateWard({ tool_name: 'Bash', tool_input: { command: 'opencode run "check"' }, cwd: repoDir }, env).decision).toBe('allow');
  expect(evaluateWard({ tool_name: 'Bash', tool_input: { command: 'kiro-cli chat "inspect"' }, cwd: repoDir }, env).decision).toBe('ask');
  expect(evaluateWard({ tool_name: 'Agent', tool_input: { model: 'sonnet' }, cwd: repoDir }, env).decision).toBe('allow');
  expect(evaluateWard({ tool_name: 'Agent', tool_input: { model: 'opus' }, cwd: repoDir }, env).decision).toBe('ask');

  writeFileSync(join(home, 'persona.toml'), '[policy]\nroute_gate = "off"\n');
  expect(evaluateWard({ tool_name: 'Bash', tool_input: { command: 'kiro-cli chat "inspect"' }, cwd: repoDir }, env).decision).toBe('allow');
});

test('seal enforces Ball-in-Court footer and fresh ship-check for Proven claims', () => {
  const home = join(root, 'seal-checks-home');
  const repoDir = join(root, 'seal-checks-repo');
  const itemDir = join(home, 'workspaces', 'seal-checks-repo', 'items', 'feat-seal');
  mkdirSync(itemDir, { recursive: true });
  mkdirSync(repoDir, { recursive: true });
  spawnSync('git', ['init', '-q'], { cwd: repoDir });
  spawnSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', 'commit', '--allow-empty', '-qm', 'init'], { cwd: repoDir });
  writeFileSync(join(itemDir, 'REPORT.md'), '- `bun test` PASS\n');

  const env: NodeJS.ProcessEnv = { ...process.env, EGO_HOME: home };
  setActiveItem(worktreeGitDir(repoDir)!, itemDir, env);

  // Missing footer, empty last_assistant_message, empty values, or incomplete 2-line footer -> blocks
  expect(evaluateStopChecks({ cwd: repoDir, last_assistant_message: '' }, { env })).toContain('Ball-in-Court footer');
  expect(evaluateStopChecks({ cwd: repoDir, last_assistant_message: 'All done.' }, { env })).toContain('Ball-in-Court footer');
  expect(evaluateStopChecks({ cwd: repoDir, last_assistant_message: 'Stage:\nBall in court:\nBlocker:\nRemaining:' }, { env })).toContain('Ball-in-Court footer');
  expect(evaluateStopChecks({ cwd: repoDir, last_assistant_message: 'Stage: verify\nBall in court: Owner' }, { env })).toContain('Ball-in-Court footer');
  // Stop hook active -> allows to avoid loop
  expect(evaluateStopChecks({ cwd: repoDir, stop_hook_active: true, last_assistant_message: 'All done.' }, { env })).toBeNull();
  // With footer -> allows
  const validFooter = 'Summary.\n\nStage: verify -> done\nBall in court: Owner\nBlocker: None\nRemaining & ETA: 0m';
  expect(evaluateStopChecks({ cwd: repoDir, last_assistant_message: validFooter }, { env })).toBeNull();

  // Claiming Proven without DELIVERY-REPORT.md -> blocks (both labeled and plain PROVEN)
  expect(
    evaluateStopChecks({ cwd: repoDir, last_assistant_message: `Status: PROVEN\n\n${validFooter}` }, { env })
  ).toContain('missing DELIVERY-REPORT.md, proof-report.json, SPEC.md');
  expect(
    evaluateStopChecks({ cwd: repoDir, last_assistant_message: `This is PROVEN.\n\n${validFooter}` }, { env })
  ).toContain('ship-check');

  // With empty or FAILED DELIVERY-REPORT.md -> blocks
  writeFileSync(join(itemDir, 'DELIVERY-REPORT.md'), '');
  expect(
    evaluateStopChecks({ cwd: repoDir, last_assistant_message: `REAL-PROVEN\n\n${validFooter}` }, { env })
  ).toContain('ship-check');
  writeFileSync(join(itemDir, 'DELIVERY-REPORT.md'), '| AC-1 | FAILED | |\n');
  expect(
    evaluateStopChecks({ cwd: repoDir, last_assistant_message: `REAL-PROVEN\n\n${validFooter}` }, { env })
  ).toContain('ship-check');

  // Forged DELIVERY-REPORT.md (missing revision, checks, and real ship-check output) -> blocks
  mkdirSync(join(itemDir, 'evidence'), { recursive: true });
  writeFileSync(join(itemDir, 'evidence', 'log.txt'), 'ok\n');
  writeFileSync(join(itemDir, 'SPEC.md'), '# feat-seal\n\n## Acceptance criteria\n- AC-1: Verify seal\n- AC-2: Verify proof\n');
  writeFileSync(
    join(itemDir, 'proof-report.json'),
    JSON.stringify({
      acceptanceCriteria: [
        { id: 'AC-1', title: 'Verify seal', classification: 'REAL-PROVEN', evidence: ['evidence/log.txt'] },
        { id: 'AC-2', title: 'Verify proof', classification: 'TEST-ONLY (blocked by external credentials)', evidence: ['evidence/log.txt'] },
      ],
    })
  );
  writeFileSync(join(itemDir, 'DELIVERY-REPORT.md'), '| AC-1 | REAL-PROVEN | evidence/log.txt |\n');
  expect(
    evaluateStopChecks({ cwd: repoDir, last_assistant_message: `REAL-PROVEN\n\n${validFooter}` }, { env })
  ).toContain('ship-check');

  // Complete proof-report.json with revision + passing checks + real shipCheck() output -> allows
  writeFileSync(
    join(itemDir, 'proof-report.json'),
    JSON.stringify({
      revision: 'abc1234',
      acceptanceCriteria: [
        {
          id: 'AC-1',
          title: 'Verify seal',
          classification: 'REAL-PROVEN',
          evidence: ['evidence/log.txt'],
          checks: [{ title: 'Verify seal', result: 'PASS', evidence: ['evidence/log.txt'] }],
        },
        {
          id: 'AC-2',
          title: 'Verify proof',
          classification: 'TEST-ONLY (blocked by external credentials)',
          evidence: ['evidence/log.txt'],
        },
      ],
    })
  );
  shipCheck('feat-seal', { repo: 'seal-checks-repo', root: join(home, 'workspaces'), env: 'staging', locale: 'en' });
  expect(
    evaluateStopChecks({ cwd: repoDir, last_assistant_message: `REAL-PROVEN\n\n${validFooter}` }, { env })
  ).toBeNull();

  // Downgraded local-container ship-check blocks claiming REAL-PROVEN, allows LOCAL-CONTAINER-PROVEN
  shipCheck('feat-seal', { repo: 'seal-checks-repo', root: join(home, 'workspaces'), env: 'local-container', locale: 'en' });
  const mismatchErr = evaluateStopChecks({ cwd: repoDir, last_assistant_message: `REAL-PROVEN\n\n${validFooter}` }, { env });
  expect(mismatchErr).toContain('claimed REAL-PROVEN');
  expect(mismatchErr).toContain('LOCAL-CONTAINER-PROVEN');
  expect(
    evaluateStopChecks({ cwd: repoDir, last_assistant_message: `LOCAL-CONTAINER-PROVEN\n\n${validFooter}` }, { env })
  ).toBeNull();

  // Deleting cited evidence invalidates PROVEN claim -> blocks
  rmSync(join(itemDir, 'evidence', 'log.txt'));
  const missingEvErr = evaluateStopChecks({ cwd: repoDir, last_assistant_message: `REAL-PROVEN\n\n${validFooter}` }, { env });
  expect(missingEvErr).toContain('ship-check');
  expect(missingEvErr).toContain('evidence/log.txt');
});
