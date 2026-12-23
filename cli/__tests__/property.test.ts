import { afterAll, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { classify } from '../lib/ship-check-core';
import { validateLaneBrief } from '../lib/lane-run';
import {
  createPalette,
  formatDoctor,
  formatShipCheck,
  stripAnsi,
  stripGlobalUiFlags,
  sanitizeTerminalText,
  visibleWidth,
} from '../lib/ui';
import { forAll } from './helpers/prop';

const root = mkdtempSync(join(tmpdir(), 'ego-prop-'));
const itemDir = join(root, 'item');
mkdirSync(join(itemDir, 'evidence'), { recursive: true });
writeFileSync(join(itemDir, 'evidence', 'ok.txt'), 'ok\n');
afterAll(() => rmSync(root, { recursive: true, force: true }));

const ALPHA = 'abcdefghijklmnopqrstuvwxyz0123456789_-';

test('property: ship-check classify rejects unsafe evidence paths and never emits escaping hrefs', () => {
  forAll(
    'ship-check-unsafe-paths',
    { seed: 601, runs: 120 },
    rng => {
      const name = rng.stringFrom(ALPHA, 1, 8);
      return rng.pick([
        `/${name}/outside.txt`,
        `C:\\${name}\\outside.txt`,
        `../../${name}.txt`,
        `../${name}/ok.txt`,
        `https://example.com/${name}`,
        ' '.repeat(rng.int(0, 5)),
      ]);
    },
    evidencePath => {
      const row = classify(
        { title: 'criterion', classification: 'REAL-PROVEN', evidence: [evidencePath] },
        itemDir,
        { env: 'staging', revision: 'rev-1' }
      );
      expect(row.classification).toBe('INCOMPLETE');
      for (const art of row.artifacts) {
        expect('problem' in art).toBe(true);
      }
    }
  );
});

test('property: ship-check never keeps REAL-PROVEN under non-real environments', () => {
  forAll(
    'ship-check-env-downgrade',
    { seed: 602, runs: 90 },
    rng => ({
      env: rng.pick(['local', 'local-container', 'local-device']),
      revision: `rev-${rng.stringFrom(ALPHA, 3, 10)}`,
      title: `AC-${rng.int(1, 50)} ${rng.stringFrom(ALPHA, 2, 10)}`,
    }),
    ({ env, revision, title }) => {
      const row = classify(
        { title, classification: 'REAL-PROVEN', evidence: ['evidence/ok.txt'] },
        itemDir,
        { env, revision }
      );
      expect(row.classification).not.toBe('REAL-PROVEN');
    }
  );
});

test('property: validateLaneBrief blocks code-only negative claims and allows runtime/UNVERIFIED', () => {
  const NEGATIVE_PHRASES = [
    'no callers',
    'no live traffic',
    'unused',
    'not called',
    'no references',
    'not owned by this repo',
    'ไม่มีผู้เรียก',
    'ไม่ได้ใช้งาน',
  ];
  forAll(
    'lane-brief-negative-claims',
    { seed: 603, runs: 100 },
    rng => {
      const phrase = rng.pick(NEGATIVE_PHRASES);
      const subject = rng.stringFrom(ALPHA, 2, 10);
      const badClass = rng.pick(['code', 'doc', 'git']);
      const goodClass = rng.pick(['runtime', 'UNVERIFIED']);
      const makeBrief = (evidenceClass: string) =>
        [
          '## Goal and boundaries',
          '- Forbidden paths: docs/',
          '## Verified facts',
          '| Claim | Evidence class | Verification |',
          '| --- | --- | --- |',
          `| ${subject} has ${phrase} | ${evidenceClass} | checked |`,
          '## Locked acceptance criteria',
          '1. Works as specified',
        ].join('\n');
      return { bad: makeBrief(badClass), good: makeBrief(goodClass), subject };
    },
    ({ bad, good, subject }) => {
      const badRes = validateLaneBrief(bad);
      expect(badRes.ok).toBe(false);
      expect(badRes.errors.join('\n')).toContain('UNVERIFIED');
      expect(badRes.errors.join('\n')).toContain(subject);
      expect(validateLaneBrief(good)).toEqual({ ok: true, errors: [] });
    }
  );
});

test('property: ui sanitizers strip escape sequences and preserve visibleWidth across Unicode/Thai', () => {
  const SAFE_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789 กขคงจฉชซญฎฏฐฑฒณดตถทธนบปผฝพฟภมยรลวศษสหฬอฮ';
  const ESC_SEQS = ['\x1b[31m', '\x1b[0m', '\x1b[1;36m', '\x1b]0;title\x07', '\x1b[2J', '\x00', '\x08'];
  const p = createPalette(true);

  forAll(
    'ui-sanitize-and-width',
    { seed: 604, runs: 120 },
    rng => {
      const base = rng.stringFrom(SAFE_CHARS, 1, 20);
      const injected = `${rng.pick(ESC_SEQS)}${base}${rng.pick(ESC_SEQS)}`;
      return { base, injected };
    },
    ({ base, injected }) => {
      const clean = stripAnsi(sanitizeTerminalText(injected));
      expect(clean).not.toContain('\x1b');
      expect(clean).not.toContain('\x07');
      expect(visibleWidth(p.cyan(p.bold(base)))).toBe(visibleWidth(base));
      expect(formatShipCheck([{ title: base, classification: 'FAILED', verificationSource: 'self-declared' }], false)).not.toContain('\x1b');
      expect(formatDoctor([`${base}: available`], false)).not.toContain('\x1b');
    }
  );
});

test('property: stripGlobalUiFlags preserves flag-like values of value options', () => {
  const VALUE_OPTS = ['--note', '--title', '--repo', '--env', '--locale', '--brief'];
  const UI_FLAGS = ['--color', '--plain', '--no-color'];
  forAll(
    'ui-strip-flags',
    { seed: 605, runs: 100 },
    rng => ({
      opt: rng.pick(VALUE_OPTS),
      val: rng.pick(UI_FLAGS),
      standalone: rng.pick(UI_FLAGS),
    }),
    ({ opt, val, standalone }) => {
      const { args, flags } = stripGlobalUiFlags(['item', 'stage', 'x', 'y', opt, val, standalone]);
      expect(args).toEqual(['item', 'stage', 'x', 'y', opt, val]);
      if (standalone === '--color') expect(flags.color).toBe(true);
      if (standalone === '--plain') expect(flags.plain).toBe(true);
      if (standalone === '--no-color') expect(flags.noColor).toBe(true);
    }
  );
});
