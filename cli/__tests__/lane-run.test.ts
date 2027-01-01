import { afterAll, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hasRecentRouteReceipt, setActiveItem, worktreeGitDir } from '../lib/active-item';
import { buildHarnessCommand, runLane, validateLaneBrief, type LaneChecker, type LaneSpawner } from '../lib/lane-run';

const root = mkdtempSync(join(tmpdir(), 'ego-lane-run-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
// No vendor tool is asked for its models here.
const noList = () => null;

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
    'host = "codex"',
    'available_harnesses = ["codex"]',
    '[model_overrides.codex]',
    'mid = "gpt-6-sol"',
  ].join('\n'));

  const briefPath = join(root, 'brief.md');
  writeFileSync(briefPath, '## Goal and boundaries\n- Out of scope: docs/\n## Locked acceptance criteria\n1. Check diff\n');

  const env: NodeJS.ProcessEnv = { ...process.env, EGO_HOME: home };
  const dry = runLane('blind_review', { briefPath, cwd: repoDir, dryRun: true, home, configPath, env, lister: noList });
  expect(dry.dryRun).toBe(true);
  if (dry.dryRun) {
    expect(dry.command).toBe('codex');
    expect(dry.args).toContain('--model');
    expect(dry.args).toContain('gpt-6-sol');
  }

  setActiveItem(worktreeGitDir(repoDir)!, itemDir, env);

  let seenDispatchFlag: string | undefined;
  const result = runLane('blind_review', {
    briefPath,
    cwd: repoDir,
    home,
    configPath,
    env,
    lister: noList,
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

const checkBrief = '## Goal and boundaries\n- Out of scope: docs/\n## Locked acceptance criteria\n1. The total is shown\n';

/** A home with codex only, and a repository with an active item. */
function checkLane(name: string) {
  const home = join(root, name, 'home');
  const repoDir = join(root, name, 'repo');
  const itemDir = join(home, 'workspaces', 'ws', 'items', name);
  mkdirSync(itemDir, { recursive: true });
  mkdirSync(repoDir, { recursive: true });
  spawnSync('git', ['init', '-q'], { cwd: repoDir });
  const configPath = join(home, 'models.local.toml');
  writeFileSync(configPath, [
    'host = "codex"',
    'available_harnesses = ["codex"]',
    '[model_overrides.codex]',
    'cheap = "small-model"',
    'mid = "middle-model"',
  ].join('\n'));
  const briefPath = join(root, name, 'brief.md');
  writeFileSync(briefPath, checkBrief);
  const env: NodeJS.ProcessEnv = { ...process.env, EGO_HOME: home };
  setActiveItem(worktreeGitDir(repoDir)!, itemDir, env);
  const ledger = () =>
    readFileSync(join(itemDir, 'lanes.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line));
  return { options: { briefPath, cwd: repoDir, home, configPath, env, lister: noList }, ledger };
}

/** Fake worker and check: workers exit with workerStatus, checks take the given statuses in turn. */
function fake(checks: number[], workerStatus = 0) {
  const calls: { check: boolean; command: string; args: string[] }[] = [];
  const spawner: LaneSpawner = (command, args) => {
    calls.push({ check: false, command, args });
    return { status: workerStatus, stdout: 'done\n', stderr: '' };
  };
  const checker: LaneChecker = command => {
    calls.push({ check: true, command, args: [] });
    const status = checks.shift()!;
    return { status, stdout: 'x'.repeat(5000) + '\nexpected 3, got 2\n', stderr: status ? 'FAIL total\n' : '' };
  };
  return { calls, spawner, checker };
}

const models = (calls: { check: boolean; args: string[] }[]) =>
  calls.filter(c => !c.check).map(c => c.args[c.args.indexOf('--model') + 1]);

test('a passing check stops after one worker', () => {
  const { options, ledger } = checkLane('pass');
  const { calls, spawner, checker } = fake([0]);
  const result = runLane('code_cheap', { ...options, check: 'run-tests', spawner, checker });
  if (result.dryRun) throw new Error('not a dry run');
  expect(calls.map(c => c.check)).toEqual([false, true]);
  expect(result.exitCode).toBe(0);
  expect(result.check).toEqual({ command: 'run-tests', passed: true });
  expect(result.stdout).toBe('done\n');
  expect(ledger().map(e => [e.step, e.model, e.exitCode])).toEqual([['worker', 'small-model', 0], ['check', undefined, 0]]);
  expect(ledger().every(e => typeof e.elapsedSeconds === 'number')).toBe(true);
});

test('a failing check on code_cheap gives exactly one code_standard run with the failure in its brief', () => {
  const { options, ledger } = checkLane('retry');
  const { calls, spawner, checker } = fake([1, 0]);
  const result = runLane('code_cheap', { ...options, check: 'run-tests', spawner, checker });
  if (result.dryRun) throw new Error('not a dry run');
  expect(calls.map(c => c.check)).toEqual([false, true, false, true]);
  expect(models(calls)).toEqual(['small-model', 'middle-model']);
  const prompt = calls[2]!.args.at(-1)!;
  expect(prompt.startsWith(checkBrief)).toBe(true);
  expect(prompt).toContain('already holds the changes of a first worker, and this check still fails: run-tests');
  expect(prompt).toMatch(/\n(output-[0-9a-f-]{36})\nx[^]*FAIL total\n\n\1$/);
  expect(prompt).toContain('expected 3, got 2\nFAIL total');
  expect(prompt).toContain('x'.repeat(3900));
  expect(prompt).not.toContain('x'.repeat(4000));
  expect(result.exitCode).toBe(0);
  expect(result.check?.passed).toBe(true);
  expect(ledger().map(e => [e.step, e.scope])).toEqual([
    ['worker', 'code_cheap'], ['check', 'code_cheap'], ['worker', 'code_standard'], ['check', 'code_cheap'],
  ]);
});

test('a check that still fails gives a non-zero exit, and other scopes get no second run', () => {
  const both = fake([1, 7]);
  const failed = runLane('code_cheap', { ...checkLane('still').options, check: 'run-tests', ...both });
  if (failed.dryRun) throw new Error('not a dry run');
  expect(failed.exitCode).toBe(7);
  expect(failed.check?.passed).toBe(false);
  expect(both.calls.length).toBe(4);

  const once = fake([1]);
  const standard = runLane('code_standard', { ...checkLane('standard').options, check: 'run-tests', ...once });
  if (standard.dryRun) throw new Error('not a dry run');
  expect(standard.exitCode).toBe(1);
  expect(once.calls.length).toBe(2);
});

test('a failed worker is not saved by a check that an untouched tree passes', () => {
  const crashed = fake([0, 0], 2);
  const result = runLane('code_cheap', { ...checkLane('crash').options, check: 'run-tests', ...crashed });
  if (result.dryRun) throw new Error('not a dry run');
  expect(crashed.calls.map(c => c.check)).toEqual([false, false]);
  expect(crashed.calls[1]!.args.at(-1)).toContain('A first worker ended with exit 2');
  expect(result.exitCode).toBe(2);
  expect(result.check?.passed).toBe(false);
});

test('a time limit ends the lane as failed, without a second run', () => {
  const expired = { status: null, stdout: '', stderr: '', error: Object.assign(new Error('spawn ETIMEDOUT'), { code: 'ETIMEDOUT' }) };
  for (const late of ['worker', 'check']) {
    let workers = 0;
    const result = runLane('code_cheap', {
      ...checkLane(`late-${late}`).options,
      check: 'run-tests',
      spawner: () => (workers++, late === 'worker' ? expired : { status: 0, stdout: '', stderr: '' }),
      checker: () => (late === 'check' ? expired : { status: 0, stdout: '', stderr: '' }),
    });
    if (result.dryRun) throw new Error('not a dry run');
    expect(workers, late).toBe(1);
    expect(result.exitCode, late).not.toBe(0);
    expect(result.notes?.[0], late).toContain('no second run');
  }
});

test('without a check the result has no steps, and a dry run shows the check and runs nothing', () => {
  const { options } = checkLane('plain');
  const { calls, spawner, checker } = fake([]);
  const dry = runLane('code_cheap', { ...options, check: 'run-tests', dryRun: true, spawner, checker });
  expect(dry.dryRun && dry.check).toBe('run-tests');
  expect(calls.length).toBe(0);

  const plain = runLane('code_cheap', { ...options, spawner });
  expect(Object.keys(plain)).not.toContain('steps');
  expect(Object.keys(plain)).not.toContain('check');
  expect(() => runLane('code_cheap', { ...options, check: '  ', spawner, checker })).toThrow('--check needs a command');
});

test('the real check runs through the shell in the lane directory, with its output and time limit', async () => {
  const { options } = checkLane('shell');
  writeFileSync(join(options.cwd, 'marker.txt'), 'here');
  // Only the worker is faked: the check goes through the default shell path.
  const run = (check: string, timeoutSec?: number) => {
    const result = runLane('code_standard', {
      ...options,
      check,
      timeoutSec,
      spawner: () => ({ status: 0, stdout: '', stderr: '' }),
    });
    if (result.dryRun) throw new Error('not a dry run');
    return result;
  };

  // The mark that frees the worker from the route gate must not reach the check.
  expect(run('bun -e "process.exit(process.env.EGO_LANE_DISPATCH ? 1 : 0)"').exitCode).toBe(0);

  const passed = run('bun -e "require(\'node:fs\').readFileSync(\'marker.txt\')" && echo found');
  expect(passed.exitCode).toBe(0);
  expect(passed.steps?.[1]?.output).toContain('found');

  const failed = run('echo out && echo err 1>&2 && exit 3');
  expect(failed.exitCode).toBe(3);
  expect(failed.steps?.[1]?.output).toContain('out');
  expect(failed.steps?.[1]?.output).toContain('err');

  const slow = run('bun -e "setTimeout(() => {}, 2000)"', 0.5);
  expect(slow.exitCode).not.toBe(0);
  expect(slow.steps?.[1]?.timedOut).toBe(true);
  // On Windows the shell's child outlives the time limit and holds the directory until it ends.
  await Bun.sleep(2000);
});

test('the tool default model and effort auto put no flag in the command, for every tool', () => {
  for (const harness of ['codex', 'claude', 'kiro-cli', 'opencode', 'agy']) {
    const { args } = buildHarnessCommand({ harness, model: 'default', effort: 'auto' }, 'brief');
    expect(args.join(' '), harness).not.toMatch(/--model|--effort|model_reasoning_effort|default|auto/);
    expect(args.at(-1)).toBe('brief');
  }
  expect(buildHarnessCommand({ harness: 'claude', model: 'haiku', effort: 'low' }, 'brief').args)
    .toEqual(['-p', '--model', 'haiku', '--effort', 'low', 'brief']);
});
