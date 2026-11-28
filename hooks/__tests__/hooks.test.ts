import { test, expect, afterAll } from 'bun:test';
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { evaluateSafety } from '../core/ward';
import { findAuditDirs, inspectHygiene } from '../core/sweep';
import { evaluateEvidence } from '../core/seal';
import { workspacePointer } from '../core/bearing';

const root = mkdtempSync(join(tmpdir(), 'ego-hooks-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const command = (s: string) => evaluateSafety({ tool_name: 'Bash', tool_input: { command: s }, cwd: root });

test('ward blocks dangerous git including develop and permits normal operations', () => {
  expect(command('git checkout --theirs file')).not.toBeNull();
  expect(command('git -C "repo dir" checkout --theirs file')).toContain('--theirs');
  for (const branch of ['main', 'master', 'develop', 'release-v1']) {
    expect(command(`git push --force origin ${branch}`)).not.toBeNull();
  }
  expect(command('git push --force-with-lease origin develop')).not.toBeNull();
  expect(command('git push -f origin HEAD:main')).not.toBeNull();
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

test('ward blocks unapproved online MCP and audit writes', () => {
  expect(evaluateSafety({ tool_name: 'mcp__claude_ai_test' }, {})).not.toBeNull();
  expect(evaluateSafety({ tool_name: 'mcp__claude_ai_test' }, { EGO_ALLOW_ONLINE_MCP: '1' })).toBeNull();
  expect(evaluateSafety({ tool_name: 'Write', tool_input: { file_path: 'x/.audit/out' } })).not.toBeNull();
  expect(evaluateSafety({ tool_name: 'Read', tool_input: { file_path: 'x/.audit/out' } })).toBeNull();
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
