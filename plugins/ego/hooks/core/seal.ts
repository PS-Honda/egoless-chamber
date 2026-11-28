import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

export function evaluateEvidence(path: string): string | null {
  const report = existsSync(path) && statSync(path).isDirectory() ? join(path, 'REPORT.md') : path;
  if (!existsSync(report)) return 'REPORT.md is missing.';
  const text = readFileSync(report, 'utf8');
  if (
    !text
      .split(/\r?\n/)
      .some(
        line =>
          /\b(?:PASS|FAIL|N\/A)\b/i.test(line) &&
          /(?:`[^`]+`|\b(?:bun|git|npm|curl|python|node|docker|pytest|go|cargo)\s+\S+)/i.test(line)
      )
  ) {
    return 'REPORT.md needs a command and PASS, FAIL, or N/A evidence on one line.';
  }
  if (
    text
      .split(/\r?\n/)
      .some(line => /\bINCOMPLETE\b/i.test(line) && !/\b(?:because|reason|blocked|due to)\b\s*[:\-]?\s*\S+/i.test(line))
  ) {
    return 'INCOMPLETE requires a reason.';
  }
  return null;
}

if (import.meta.main) {
  try {
    const raw = await Bun.stdin.text();
    const input = raw.trim() ? JSON.parse(raw) : {};
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw new Error('Expected JSON object.');
    }
    const reason = evaluateEvidence(process.argv[2] ?? (input.path as string | undefined) ?? (input.cwd as string | undefined) ?? process.cwd());
    if (reason) {
      console.error(reason);
      process.exitCode = 2;
    }
  } catch (error) {
    console.error(`Evidence check failed: ${error}`);
    process.exitCode = 2;
  }
}
