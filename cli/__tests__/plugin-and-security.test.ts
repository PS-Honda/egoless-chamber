import { test, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { projectRoot } from '../lib/doctor';
import { buildPlugin, verifyPluginBundle } from '../lib/build-plugin';

test('build-plugin produces valid zero-symlink 4-harness bundle with /ego aliases', () => {
  const summary = buildPlugin({ root: projectRoot });
  expect(summary).toContain('9 skills');
  expect(summary).toContain('8 command aliases');
  expect(summary).toContain('4 hooks');
  expect(verifyPluginBundle(projectRoot)).toEqual([]);
});

test('pick-and-paste template validates section IDs, escapes s.id, and sanitizes SVG url() and root attrs', () => {
  const template = readFileSync(
    join(projectRoot, 'skills', 'standalone', 'pick-and-paste', 'templates', 'pick-and-paste.html'),
    'utf8'
  );
  expect(template).toContain('/^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/');
  expect(template).toContain('var sid = esc(s.id);');
  expect(template).toContain('cleanAttrs(root)');
  expect(template).toContain("replace(/url\\(\\s*(?!['\"]?#)[^)]*\\)/gi, \"none\")");
});
