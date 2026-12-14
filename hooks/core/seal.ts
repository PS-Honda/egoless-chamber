import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { activeItemDir, activeReport } from '../../cli/lib/active-item';
import { loadPersona } from '../../cli/lib/persona';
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

function claimsProven(text: string): boolean {
  return /\b(?:REAL-PROVEN|LOCAL-CONTAINER-PROVEN|LOCAL-DEVICE-PROVEN)\b/i.test(text) ||
    /(?<!\bnot\s+)\bPROVEN\b/i.test(text);
}

function hasFooter(message: string): boolean {
  const tail = message.trim().split(/\r?\n/).map(line => line.trim()).filter(Boolean).slice(-4);
  if (tail.length !== 4) return false;
  return /^(?:[-*]\s*)?\*{0,2}Stage\*{0,2}\s*:\s*\S+/i.test(tail[0]) &&
    /^(?:[-*]\s*)?\*{0,2}Ball in court\*{0,2}\s*:\s*\S+/i.test(tail[1]) &&
    /^(?:[-*]\s*)?\*{0,2}Blocker\*{0,2}\s*:\s*\S+/i.test(tail[2]) &&
    /^(?:[-*]\s*)?\*{0,2}Remaining(?:\s*&\s*ETA)?\*{0,2}\s*:\s*\S+/i.test(tail[3]);
}

/** Run Stop-hook checks: REPORT.md evidence, Ball-in-Court footer, and Proven ship-check freshness. */
export function evaluateStopChecks(
  input: Record<string, unknown>,
  options: { explicitReport?: string; env?: NodeJS.ProcessEnv } = {}
): string | null {
  if (input.stop_hook_active === true) return null;
  const env = options.env ?? process.env;
  const cwd = typeof input.cwd === 'string' && input.cwd ? input.cwd : process.cwd();
  const activeDir = activeItemDir(cwd, env);
  const defaultReport = join(cwd, 'REPORT.md');
  const report = options.explicitReport
    ?? (typeof input.path === 'string' && input.path ? input.path : undefined)
    ?? activeReport(cwd, env)
    ?? (existsSync(defaultReport) ? defaultReport : undefined);

  if (report) {
    const evidenceError = evaluateEvidence(report);
    if (evidenceError) return evidenceError;
  }

  if (!activeDir) return null;

  let footerGate: unknown = 'on';
  try {
    const policy = loadPersona(undefined, null, { env, strict: true }).policy;
    if (policy !== undefined && (policy === null || typeof policy !== 'object' || Array.isArray(policy))) {
      throw new Error('Expected a policy table.');
    }
    footerGate = policy?.footer_gate ?? 'on';
  } catch {
    return 'Cannot verify footer_gate policy. Check [policy] in persona.toml.';
  }
  if (footerGate !== 'on' && footerGate !== 'off') {
    return 'Invalid footer_gate in [policy]. Expected on or off.';
  }

  // Claude Code Stop payloads include last_assistant_message; legacy/CLI callers without it still run REPORT.md + Proven checks.
  const hasLastMessageField = 'last_assistant_message' in input;
  const lastMessage = typeof input.last_assistant_message === 'string' ? input.last_assistant_message : '';
  if (footerGate === 'on' && hasLastMessageField && !hasFooter(lastMessage)) {
    return 'Active EGO item requires the 4-line Ball-in-Court footer (Stage, Ball in court, Blocker, Remaining & ETA). Run ego item stage if the stage changed.';
  }

  const resolvedReport = report && existsSync(report) && statSync(report).isDirectory() ? join(report, 'REPORT.md') : report;
  const reportClaimsProven = resolvedReport && existsSync(resolvedReport)
    ? deliveryEvidenceLines(readFileSync(resolvedReport, 'utf8')).some(claimsProven)
    : false;

  if (reportClaimsProven || (lastMessage.trim().length > 0 && claimsProven(lastMessage))) {
    const deliveryReport = join(activeDir, 'DELIVERY-REPORT.md');
    if (!existsSync(deliveryReport)) {
      return 'Claiming Proven requires a fresh passing ego ship-check <slug> (DELIVERY-REPORT.md missing, stale, or has FAILED/INCOMPLETE rows).';
    }
    const deliveryMtime = statSync(deliveryReport).mtimeMs;
    for (const dep of ['proof-report.json', 'SPEC.md']) {
      const depPath = join(activeDir, dep);
      if (existsSync(depPath) && deliveryMtime < statSync(depPath).mtimeMs) {
        return 'Claiming Proven requires a fresh passing ego ship-check <slug> (DELIVERY-REPORT.md missing, stale, or has FAILED/INCOMPLETE rows).';
      }
    }
    const tableRows = readFileSync(deliveryReport, 'utf8')
      .split(/\r?\n/)
      .filter(line => line.trimStart().startsWith('|'));
    const hasProvenRow = tableRows.some(row => /\b(?:REAL-PROVEN|LOCAL-CONTAINER-PROVEN|LOCAL-DEVICE-PROVEN)\b/.test(row));
    if (!hasProvenRow || tableRows.some(row => /\b(?:FAILED|INCOMPLETE)\b/.test(row))) {
      return 'Claiming Proven requires a fresh passing ego ship-check <slug> (DELIVERY-REPORT.md missing, stale, or has FAILED/INCOMPLETE rows).';
    }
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
    const reason = evaluateStopChecks(input as Record<string, unknown>, { explicitReport: process.argv[2] });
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
