import { test, expect } from 'bun:test';
import { evaluateSafety, isReadOnlyOrEgoShell } from '../core/ward';
import { forAll } from '../../cli/__tests__/helpers/prop';

const ALPHA = 'abcdefghijklmnopqrstuvwxyz0123456789_-';
const PROTECTED_BRANCHES = ['main', 'master', 'develop', 'release', 'release-v1', 'release/2026-01'];

test('property: force push to protected branches is always blocked across git flag combinations', () => {
  forAll(
    'force-push-protected',
    { seed: 101, runs: 150 },
    rng => {
      const globalFlags: string[] = [];
      const count = rng.int(0, 2);
      for (let i = 0; i < count; i++) {
        const flag = rng.pick(['-C', '-c', '--git-dir']);
        if (flag === '-C') globalFlags.push(`-C "${rng.stringFrom(ALPHA, 1, 8)} dir"`);
        else if (flag === '-c') globalFlags.push(`-c core.abbrev=${rng.int(4, 12)}`);
        else globalFlags.push(`--git-dir=${rng.stringFrom(ALPHA, 1, 8)}/.git`);
      }
      const forceFlag = rng.pick(['-f', '--force', '--force-with-lease', 'plus-refspec']);
      const baseBranch = rng.pick(PROTECTED_BRANCHES);
      const refPrefix = rng.bool() ? 'refs/heads/' : '';
      const dest = `${refPrefix}${baseBranch}`;
      const src = rng.bool() ? 'HEAD:' : '';
      const remote = rng.pick(['origin', 'upstream', rng.stringFrom(ALPHA, 2, 8)]);
      if (forceFlag === 'plus-refspec') {
        return `git ${globalFlags.join(' ')} push ${remote} "+${src}${dest}"`.replace(/\s+/g, ' ');
      }
      return rng.bool()
        ? `git ${globalFlags.join(' ')} push ${forceFlag} ${remote} ${src}${dest}`.replace(/\s+/g, ' ')
        : `git ${globalFlags.join(' ')} push ${remote} ${src}${dest} ${forceFlag}`.replace(/\s+/g, ' ');
    },
    command => {
      const reason = evaluateSafety({ tool_name: 'Bash', tool_input: { command } });
      expect(reason).not.toBeNull();
      expect(reason!).toContain('protected branch');
    }
  );
});

test('property: git checkout --theirs is always blocked for random paths and flags', () => {
  forAll(
    'checkout-theirs',
    { seed: 202, runs: 120 },
    rng => {
      const prefix = rng.bool() ? `-C ${rng.stringFrom(ALPHA, 1, 8)} ` : '';
      const file = `${rng.stringFrom(ALPHA, 1, 10)}/${rng.stringFrom(ALPHA, 1, 8)}.ts`;
      return rng.bool()
        ? `git ${prefix}checkout --theirs ${file}`
        : `git ${prefix}checkout ${file} --theirs`;
    },
    command => {
      const reason = evaluateSafety({ tool_name: 'Bash', tool_input: { command } });
      expect(reason).not.toBeNull();
      expect(reason!).toContain('--theirs');
    }
  );
});

test('property: write tools targeting audit dirs are blocked while Read is allowed', () => {
  const auditDir = '.' + 'audit';
  forAll(
    'audit-write-vs-read',
    { seed: 303, runs: 120 },
    rng => {
      const sep = rng.pick(['/', '\\']);
      const writeTool = rng.pick(['Write', 'Edit', 'Create', 'Patch', 'Delete']);
      const path = `${rng.stringFrom(ALPHA, 1, 8)}${sep}${auditDir}${sep}${rng.stringFrom(ALPHA, 1, 8)}.txt`;
      return { writeTool, path };
    },
    ({ writeTool, path }) => {
      expect(evaluateSafety({ tool_name: writeTool, tool_input: { file_path: path } })).not.toBeNull();
      expect(evaluateSafety({ tool_name: 'Read', tool_input: { file_path: path } })).toBeNull();
    }
  );
});

test('property: isReadOnlyOrEgoShell rejects dangerous metacharacters and unmatched quotes', () => {
  forAll(
    'readonly-shell-rejects-unsafe-syntax',
    { seed: 404, runs: 150 },
    rng => {
      const head = rng.pick(['echo', 'ls', 'cat', 'git status']);
      const payload = rng.stringFrom(ALPHA, 1, 8);
      const hazard = rng.pick([
        `\`${payload}\``,
        `$(${payload})`,
        `> ${payload}`,
        `(${payload})`,
        `"unclosed ${payload}`,
        `'unclosed ${payload}`,
      ]);
      return `${head} ${hazard}`;
    },
    command => {
      expect(isReadOnlyOrEgoShell(command)).toBe(false);
    }
  );
});

test('property: evaluateSafety fails closed on non-object JSON payloads without throwing', () => {
  forAll(
    'non-object-payload-fails-closed',
    { seed: 505, runs: 80 },
    rng => rng.pick<unknown>([null, undefined, true, false, rng.int(-100, 100), rng.stringFrom(ALPHA, 0, 12), [], [1, 2]]),
    payload => {
      const reason = evaluateSafety(payload);
      expect(typeof reason).toBe('string');
      expect(reason!.length).toBeGreaterThan(0);
    }
  );
});
