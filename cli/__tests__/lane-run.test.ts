import { afterAll, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hasRecentRouteReceipt, setActiveItem, worktreeGitDir } from '../lib/active-item';
import { runLane, validateLaneBrief } from '../lib/lane-run';

const root = mkdtempSync(join(tmpdir(), 'ego-lane-run-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

test('validateLaneBrief enforces acceptance criteria, boundaries, and negative-claim evidence', () => {
  const validBrief = [
    '# Lane Brief: test',
    '## Goal and boundaries',
    '- Forbidden paths and unrequested extras: docs/',
    '## Verified facts',
    '| Claim | Evidence class | Verification |',
    '| --- | --- | --- |',
    '| Helper has no callers | UNVERIFIED | grep only |',
    '## Locked acceptance criteria',
    '1. Returns expected JSON',
  ].join('\n');
  expect(validateLaneBrief(validBrief)).toEqual({ ok: true, errors: [] });

  for (const [label, brief, expectedError] of [
    ['empty', '', 'empty'],
    ['missing criteria', '## Goal and boundaries\n- Forbidden paths: none\n', 'Acceptance criteria'],
    ['placeholder criteria', '## Goal and boundaries\n- Forbidden paths: none\n## Locked acceptance criteria\n1. <observable criterion>', 'Acceptance criteria'],
    ['missing boundary', '## Locked acceptance criteria\n1. Works', 'Forbidden paths'],
    ['untagged negative claim', '## Goal and boundaries\n- Forbidden paths: docs/\n## Verified facts\n- V1 has no callers (grep)\n## Locked acceptance criteria\n1. Works', 'UNVERIFIED'],
    ['untagged no live traffic', '## Goal and boundaries\n- Forbidden paths: docs/\n## Verified facts\n- Endpoint has no live traffic (code)\n## Locked acceptance criteria\n1. Works', 'UNVERIFIED'],
    ['untagged not owned by', '## Goal and boundaries\n- Forbidden paths: docs/\n## Verified facts\n- Service is not owned by this repo (guess)\n## Locked acceptance criteria\n1. Works', 'UNVERIFIED'],
    ['runtime in claim with code evidence class', '## Goal and boundaries\n- Forbidden paths: docs/\n## Verified facts\n| Claim | Evidence class | Verification |\n| --- | --- | --- |\n| no runtime traffic | code | grep only |\n## Locked acceptance criteria\n1. Works', 'UNVERIFIED'],
  ] as const) {
    const res = validateLaneBrief(brief);
    expect(res.ok, label).toBe(false);
    expect(res.errors.join('\n'), label).toContain(expectedError);
  }
  const badNegative = validateLaneBrief(
    '## Goal and boundaries\n- Forbidden paths: docs/\n## Verified facts\n- Endpoint has no live traffic (code)\n## Locked acceptance criteria\n1. Works'
  );
  expect(badNegative.ok).toBe(false);
  expect(badNegative.errors[0]).toContain('Endpoint has no live traffic');
});

test('runLane supports dry-run and executes bounded lane with receipt, lanes.jsonl, and EGO_LANE_DISPATCH=1', () => {
  const home = join(root, 'home');
  const repoDir = join(root, 'repo');
  const itemDir = join(home, 'workspaces', 'ws', 'items', 'feat-lane');
  mkdirSync(itemDir, { recursive: true });
  mkdirSync(repoDir, { recursive: true });
  spawnSync('git', ['init', '-q'], { cwd: repoDir });
  spawnSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', 'commit', '--allow-empty', '-qm', 'init'], { cwd: repoDir });

  const configPath = join(home, 'models.local.toml');
  writeFileSync(configPath, [
    'available_harnesses = ["codex"]',
    '[task_routing.blind_review]',
    'tier = "light"',
    'max_parallel = 2',
    'fallbacks = []',
    '[task_routing.blind_review.primary]',
    'harness = "codex"',
    'model = "gpt-6-sol"',
    'effort = "medium"',
  ].join('\n'));

  const briefPath = join(root, 'brief.md');
  writeFileSync(briefPath, '## Goal and boundaries\n- Out of scope: docs/\n## Locked acceptance criteria\n1. Check diff\n');

  const dry = runLane('blind_review', { briefPath, cwd: repoDir, dryRun: true, home, configPath });
  expect(dry.dryRun).toBe(true);
  if (dry.dryRun) {
    expect(dry.command).toBe('codex');
    expect(dry.args).toContain('--model');
    expect(dry.args).toContain('gpt-6-sol');
  }

  const env: NodeJS.ProcessEnv = { ...process.env, EGO_HOME: home };
  setActiveItem(worktreeGitDir(repoDir)!, itemDir, env);

  let seenDispatchFlag: string | undefined;
  const result = runLane('blind_review', {
    briefPath,
    cwd: repoDir,
    home,
    configPath,
    env,
    spawner: (_cmd, _args, opts) => {
      seenDispatchFlag = opts.env.EGO_LANE_DISPATCH;
      return { status: 0, stdout: 'VERDICT: PASS\n', stderr: '' };
    },
  });

  expect(result.dryRun).toBeFalsy();
  if (!result.dryRun) {
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toBe('VERDICT: PASS\n');
    expect(seenDispatchFlag).toBe('1');
  }
  expect(hasRecentRouteReceipt(repoDir, { harness: 'codex', env })).toBe(true);
  const log = readFileSync(join(itemDir, 'lanes.jsonl'), 'utf8');
  expect(log).toContain('"scope":"blind_review"');
  expect(log).toContain('"harness":"codex"');
});
