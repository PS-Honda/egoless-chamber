import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { activeReport } from '../../cli/lib/active-item';
import { deliveryEvidenceLines } from '../../cli/lib/report-markdown';

export function evaluateEvidence(path: string): string | null {
  const report = existsSync(path) && statSync(path).isDirectory() ? join(path, 'REPORT.md') : path;
  if (!existsSync(report)) return 'REPORT.md is missing.';
  const deliveryLines = deliveryEvidenceLines(readFileSync(report, 'utf8'));
  if (
    !deliveryLines.some(
      line =>
        /\b(?:PASS|FAIL|N\/A)\b/i.test(line) &&
        /(?:`[^`]+`|\b(?:bun|git|npm|curl|python|node|docker|pytest|go|cargo)\s+\S+)/i.test(line)
    )
  ) {
    return 'REPORT.md needs a command and PASS, FAIL, or N/A evidence on one line.';
  }
  if (deliveryLines.some(line => /\bINCOMPLETE\b/i.test(line) && !/\b(?:because|reason|blocked|due to)\b\s*[:\-]?\s*\S+/i.test(line))) {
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
    if (input.stop_hook_active === true) {
      console.log('{}');
      process.exit(0);
    }
    const cwd = typeof input.cwd === 'string' && input.cwd ? input.cwd : process.cwd();
    const defaultReport = join(cwd, 'REPORT.md');
    const report = process.argv[2] ?? (typeof input.path === 'string' && input.path ? input.path : undefined)
      ?? activeReport(cwd)
      ?? (existsSync(defaultReport) ? defaultReport : undefined);
    const reason = report ? evaluateEvidence(report) : null;
    if (reason) {
      console.error(reason);
      process.exitCode = 2;
    } else {
      console.log('{}');
    }
  } catch (error) {
    console.error(`Evidence check failed: ${error}`);
    process.exitCode = 2;
  }
}
