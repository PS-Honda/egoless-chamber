import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { activeItemDir, activeReport } from '../../cli/lib/active-item';
import { loadPersona } from '../../cli/lib/persona';
import { deliveryEvidenceLines } from '../../cli/lib/report-markdown';
import { evaluateShipCheckDir } from '../../cli/lib/ship-check-core';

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

function verifyFreshShipCheck(activeDir: string, claimText: string): string | null {
  const failMsg = 'Claiming Proven requires a fresh passing ego ship-check <slug> (DELIVERY-REPORT.md, proof-report.json, SPEC.md, or cited evidence is missing, stale, or has FAILED/INCOMPLETE rows).';
  const deliveryReport = join(activeDir, 'DELIVERY-REPORT.md');
  const proofReport = join(activeDir, 'proof-report.json');
  const specFile = join(activeDir, 'SPEC.md');
  if (!existsSync(deliveryReport) || !existsSync(proofReport) || !existsSync(specFile)) return failMsg;

  const deliveryMtime = statSync(deliveryReport).mtimeMs;
  for (const dep of [proofReport, specFile, join(activeDir, 'proof.config.json')]) {
    if (existsSync(dep) && deliveryMtime < statSync(dep).mtimeMs) {
      return failMsg;
    }
  }

  const deliveryText = readFileSync(deliveryReport, 'utf8').replace(/\r\n/g, '\n');
  if (/\*\*(?:FAILED|INCOMPLETE)\*\*/.test(deliveryText)) return failMsg;

  const envMatch = deliveryText.match(/^(?:Environment|สภาพแวดล้อม):\s*([^\s·]+)/m);
  const rawEnv = envMatch?.[1]?.trim();
  const env = rawEnv && !['unspecified', 'ไม่ระบุ'].includes(rawEnv) ? rawEnv : undefined;

  let rows: ReturnType<typeof evaluateShipCheckDir>['rows'];
  let revision: string | undefined;
  try {
    ({ rows, revision } = evaluateShipCheckDir(activeDir, dirname(dirname(activeDir)), { env }));
  } catch {
    return failMsg;
  }

  const explicitMatches = [...claimText.matchAll(/\b(REAL-PROVEN|LOCAL-CONTAINER-PROVEN|LOCAL-DEVICE-PROVEN)\b/gi)]
    .map(m => m[1].toUpperCase());
  const provenClasses = new Set(
    rows
      .filter(row =>
        row.classification === 'REAL-PROVEN' ||
        row.classification === 'LOCAL-CONTAINER-PROVEN' ||
        row.classification === 'LOCAL-DEVICE-PROVEN'
      )
      .map(row => row.classification)
  );
  if (provenClasses.size === 0 || rows.some(row => row.classification === 'FAILED' || row.classification === 'INCOMPLETE')) {
    return failMsg;
  }
  if (explicitMatches.some(cls => !provenClasses.has(cls as (typeof rows)[number]['classification']))) {
    return failMsg;
  }
  if (revision && !deliveryText.includes(revision)) {
    return failMsg;
  }

  for (const row of rows) {
    if (!deliveryText.includes(`## ${row.title}\n\n**${row.classification}**`)) {
      return failMsg;
    }
    for (const rel of row.evidence) {
      const full = resolve(activeDir, rel);
      if (!existsSync(full) || statSync(full).mtimeMs > deliveryMtime) {
        return failMsg;
      }
    }
  }
  return null;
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
  const reportProvenLines = resolvedReport && existsSync(resolvedReport)
    ? deliveryEvidenceLines(readFileSync(resolvedReport, 'utf8')).filter(claimsProven)
    : [];
  const messageClaimsProven = lastMessage.trim().length > 0 && claimsProven(lastMessage);

  if (reportProvenLines.length > 0 || messageClaimsProven) {
    const claimText = [lastMessage, ...reportProvenLines].filter(Boolean).join('\n');
    const shipCheckError = verifyFreshShipCheck(activeDir, claimText);
    if (shipCheckError) return shipCheckError;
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
