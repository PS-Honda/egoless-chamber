#!/usr/bin/env bun
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

type StepResult = {
  name: string;
  status: 'PASS' | 'FAIL' | 'SKIP';
  ms: number;
  detail?: string;
  retry?: string;
};

const ROOT = join(import.meta.dir, '..');
const args = process.argv.slice(2);
const staticOnly = args.includes('--static-only');
const fastOnly = args.includes('--fast');
const unitOnly = args.includes('--unit-only');
const integrationOnly = args.includes('--integration-only');
const jsonOut = args.includes('--json');

const UNIT_TESTS = [
  'cli/__tests__/lane-run.test.ts',
  'cli/__tests__/ui.test.ts',
  'cli/__tests__/tracker.test.ts',
  'cli/__tests__/sync-triage.test.ts',
  'cli/__tests__/setup.test.ts',
  'cli/__tests__/models.test.ts',
  'cli/__tests__/property.test.ts',
  'hooks/__tests__/hooks.test.ts',
  'hooks/__tests__/ward.property.test.ts',
];

const INTEGRATION_TESTS = [
  'cli/__tests__/ego.test.ts',
  'cli/__tests__/lane.test.ts',
  'cli/__tests__/workspace-resolver.test.ts',
  'cli/__tests__/plugin-and-security.test.ts',
];

const STATIC_ENTRYPOINTS = [
  'cli/ego.ts',
  'hooks/core/ward.ts',
  'hooks/core/seal.ts',
  'hooks/core/sweep.ts',
  'hooks/core/bearing.ts',
  'skills/standalone/service-blueprint/scripts/render-blueprint.ts',
];

const JSON_MANIFESTS = [
  'package.json',
  'tsconfig.json',
  '.agents/plugins/marketplace.json',
  '.claude-plugin/marketplace.json',
  '.grok-plugin/marketplace.json',
];

const results: StepResult[] = [];

function log(line: string): void {
  if (!jsonOut) console.log(line);
}

async function runStaticCheck(): Promise<StepResult> {
  const start = performance.now();
  const failures: string[] = [];

  try {
    const build = await Bun.build({
      entrypoints: STATIC_ENTRYPOINTS.map(p => join(ROOT, p)),
      target: 'bun',
    });
    if (!build.success) {
      for (const msg of build.logs) failures.push(`Bun.build: ${msg.message}`);
    }
  } catch (err) {
    failures.push(`Bun.build threw: ${err instanceof Error ? err.message : String(err)}`);
  }

  for (const rel of JSON_MANIFESTS) {
    const full = join(ROOT, rel);
    if (!existsSync(full)) {
      failures.push(`Missing JSON manifest: ${rel}`);
      continue;
    }
    try {
      JSON.parse(readFileSync(full, 'utf8'));
    } catch (err) {
      failures.push(`Invalid JSON in ${rel}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  const egoPath = join(ROOT, 'cli', 'ego.ts');
  const firstLine = readFileSync(egoPath, 'utf8').split(/\r?\n/, 1)[0];
  if (firstLine !== '#!/usr/bin/env bun') {
    failures.push(`cli/ego.ts must start with "#!/usr/bin/env bun" (got ${JSON.stringify(firstLine)})`);
  }

  const listedTests = [...UNIT_TESTS, ...INTEGRATION_TESTS];
  const listedSet = new Set(listedTests);
  for (const rel of listedTests) {
    if (!existsSync(join(ROOT, rel))) {
      failures.push(`Listed test file does not exist: ${rel}`);
    }
  }
  const trackedRes = spawnSync('git', ['ls-files', '*.test.ts'], { cwd: ROOT, encoding: 'utf8' });
  if (trackedRes.status !== 0) {
    failures.push(`git ls-files '*.test.ts' failed: ${(trackedRes.stderr || trackedRes.stdout).trim()}`);
  } else {
    const trackedTests = trackedRes.stdout
      .split(/\r?\n/)
      .map(line => line.trim().replaceAll('\\', '/'))
      .filter(Boolean);
    const missingFromVerify = trackedTests.filter(file => !listedSet.has(file));
    if (missingFromVerify.length > 0) {
      failures.push(
        `Tracked test files missing from scripts/verify.ts UNIT_TESTS/INTEGRATION_TESTS: ${missingFromVerify.join(', ')}`
      );
    }
  }

  const localTsc = join(ROOT, 'node_modules', '.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc');
  let tscNote = 'tsc: skipped (no local node_modules/.bin/tsc; zero-dependency mode)';
  if (existsSync(localTsc)) {
    const tscRes = spawnSync(localTsc, ['--noEmit'], { cwd: ROOT, encoding: 'utf8' });
    if (tscRes.status === 0) {
      tscNote = 'tsc --noEmit: OK';
    } else {
      failures.push(`tsc --noEmit failed:\n${(tscRes.stdout + tscRes.stderr).trim()}`);
    }
  }

  const ms = Math.round(performance.now() - start);
  if (failures.length > 0) {
    return {
      name: 'static',
      status: 'FAIL',
      ms,
      detail: failures.join('\n'),
      retry: 'bun run check:static',
    };
  }
  return {
    name: 'static',
    status: 'PASS',
    ms,
    detail: `Bun.build (${STATIC_ENTRYPOINTS.length} entrypoints) + ${JSON_MANIFESTS.length} JSON manifests + shebang OK; ${tscNote}`,
  };
}

function runCommandStep(name: string, cmd: string[], retry: string): StepResult {
  const start = performance.now();
  const res = spawnSync(cmd[0], cmd.slice(1), {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: jsonOut ? 'pipe' : 'inherit',
  });
  const ms = Math.round(performance.now() - start);
  if (res.status !== 0) {
    const detail = jsonOut ? (res.stdout + '\n' + res.stderr).trim() : `Exited with code ${res.status ?? 1}`;
    return { name, status: 'FAIL', ms, detail, retry };
  }
  return { name, status: 'PASS', ms };
}

const totalStart = performance.now();

if (unitOnly) {
  const unitResult = runCommandStep('test:unit', [process.execPath, 'test', ...UNIT_TESTS], 'bun run test:unit');
  results.push(unitResult);
  log(`[${unitResult.status}] ${unitResult.name} (${unitResult.ms}ms)`);
} else if (integrationOnly) {
  const intResult = runCommandStep('test:integration', [process.execPath, 'test', ...INTEGRATION_TESTS], 'bun run test:integration');
  results.push(intResult);
  log(`[${intResult.status}] ${intResult.name} (${intResult.ms}ms)`);
} else {
  const staticResult = await runStaticCheck();
  results.push(staticResult);
  log(`[${staticResult.status}] ${staticResult.name} (${staticResult.ms}ms)${staticResult.detail ? ` — ${staticResult.detail}` : ''}`);

  if (!staticOnly) {
    const unitResult = runCommandStep('test:unit', [process.execPath, 'test', ...UNIT_TESTS], 'bun run test:unit');
    results.push(unitResult);
    log(`[${unitResult.status}] ${unitResult.name} (${unitResult.ms}ms)`);
  }

  if (!staticOnly && !fastOnly) {
    const intResult = runCommandStep('test:integration', [process.execPath, 'test', ...INTEGRATION_TESTS], 'bun run test:integration');
    results.push(intResult);
    log(`[${intResult.status}] ${intResult.name} (${intResult.ms}ms)`);

    const bundleResult = runCommandStep(
      'build:plugin --check',
      [process.execPath, 'run', 'cli/ego.ts', 'build-plugin', '--check'],
      'bun run build:plugin --check'
    );
    results.push(bundleResult);
    log(`[${bundleResult.status}] ${bundleResult.name} (${bundleResult.ms}ms)`);
  }
}

const totalMs = Math.round(performance.now() - totalStart);
const failed = results.filter(r => r.status === 'FAIL');

if (jsonOut) {
  console.log(JSON.stringify({ ok: failed.length === 0, totalMs, steps: results }, null, 2));
} else if (failed.length > 0) {
  console.error(`\nVERIFY FAILED (${failed.length}/${results.length} steps failed in ${totalMs}ms):`);
  for (const step of failed) {
    console.error(`  - ${step.name}: re-run with \`${step.retry}\``);
  }
} else {
  console.log(`\nVERIFY PASS (${results.length}/${results.length} steps passed in ${totalMs}ms)`);
}

if (failed.length > 0) process.exitCode = 1;
