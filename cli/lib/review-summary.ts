import { randomUUID } from 'node:crypto';
import { lstatSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot } from './persona';
import { replaceReviewSection } from './report-markdown';
import { findItem, type WorkspaceOptions } from './workspace';

const prVerdicts = ['approved', 'changes requested', 'not assessed'];
const securityVerdicts = ['no findings', 'changes requested', 'not assessed'];

function list(input: unknown, field: string): string[] {
  if (!Array.isArray(input) || input.some(value => typeof value !== 'string' || !value.trim() || /[\x00-\x1f\x7f]/.test(value))) {
    throw new Error(`Review ${field} must be an array of nonempty single-line strings.`);
  }
  return [...new Set(input.map(value => value.trim()))];
}

function inline(text: string): string {
  return text.replace(/[&<>]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[char]!)
    .replace(/[\\`*_\[\]]/g, '\\$&');
}

function summaryLines(value: unknown): string[] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected a review summary JSON object.');
  const { pr, security, reviewed, open, evidence } = value as Record<string, unknown>;
  if (typeof pr !== 'string' || !prVerdicts.includes(pr)) throw new Error(`Review pr must be ${prVerdicts.join(', ')}.`);
  if (typeof security !== 'string' || !securityVerdicts.includes(security)) {
    throw new Error(`Review security must be ${securityVerdicts.join(', ')}.`);
  }
  const refs = list(reviewed, 'reviewed');
  if (!refs.length) throw new Error('Review must identify at least one reviewed ref.');
  const openItems = list(open, 'open');
  const links = list(evidence, 'evidence').map((link, index) => {
    if (/[<>\\]/.test(link) || link.startsWith('/') || (/^[a-z][a-z0-9+.-]*:/i.test(link) && !/^https?:\/\//i.test(link))) {
      throw new Error('Review evidence links must be relative paths or HTTP(S) URLs.');
    }
    return `[${index + 1}](<${link.replace(/&/g, '&amp;').replace(/ /g, '%20')}>)`;
  });
  return [
    `- PR: ${pr}`,
    `- Security: ${security}`,
    ...refs.map(ref => `- Reviewed: ${inline(ref)}`),
    `- Open: ${openItems.length ? openItems.map(inline).join(' · ') : 'none'}`,
    `- Evidence: ${links.length ? links.join(' · ') : 'none recorded'}`,
  ];
}

export function recordReviewSummary(slug: string, input: unknown, options: WorkspaceOptions = {}): string {
  const summary = summaryLines(input);
  const path = join(findItem(slug, options).dir, 'REPORT.md');
  const state = lstatSync(path, { throwIfNoEntry: false });
  if (state && !state.isFile()) throw new Error('REPORT.md must be a regular file.');
  const original = state ? readFileSync(path, 'utf8') : readFileSync(join(repoRoot, 'templates', 'item', 'REPORT.md'), 'utf8');
  const updated = replaceReviewSection(original, summary);
  if (state && original === updated) return path;

  const temporary = path + '.' + randomUUID() + '.tmp';
  try {
    writeFileSync(temporary, updated, { flag: 'wx', mode: state?.mode ?? 0o600 });
    const current = lstatSync(path, { throwIfNoEntry: false });
    if (state ? !current?.isFile() || readFileSync(path, 'utf8') !== original : !!current) {
      throw new Error('REPORT.md changed while recording the review. Retry with the latest report.');
    }
    renameSync(temporary, path);
  } finally {
    rmSync(temporary, { force: true });
  }
  return path;
}
