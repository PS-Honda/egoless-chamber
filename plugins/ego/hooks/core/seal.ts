import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep, win32 } from 'node:path';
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

function extractEvidencePaths(entry: Record<string, unknown>): string[] {
  const paths: string[] = [];
  for (const key of ['evidence', 'evidencePath', 'artifact', 'artifacts']) {
    const val = entry[key];
    if (typeof val === 'string' && val.trim()) {
      paths.push(val.trim());
    } else if (Array.isArray(val)) {
      for (const item of val) {
        if (typeof item === 'string' && item.trim()) {
          paths.push(item.trim());
        } else if (item && typeof item === 'object' && typeof (item as Record<string, unknown>).path === 'string') {
          const p = ((item as Record<string, unknown>).path as string).trim();
          if (p) paths.push(p);
        }
      }
    }
  }
  return paths;
}

function extractLockedSpecCriteria(specText: string): { ids: string[]; count: number } {
  const sectionMatch = specText.match(/^##\s+Acceptance criteria\b[^\r\n]*\r?\n([\s\S]*?)(?=^##\s|(?![\s\S]))/im);
  const block = sectionMatch ? sectionMatch[1] : specText;
  const lines = block.split(/\r?\n/).filter(l => /^(?:[-*]|\d+[.)]|###)\s+/.test(l.trim()));
  const ids: string[] = [];
  for (const line of lines) {
    const idMatch = line.match(/\b(AC-\d+)\b/i);
    if (idMatch) ids.push(idMatch[1].toUpperCase());
  }
  return { ids, count: Math.max(lines.length, ids.length) };
}

function verifyEvidenceFile(activeDir: string, relPath: string, deliveryMtime: number): boolean {
  const trimmed = relPath.trim();
  if (!trimmed || isAbsolute(trimmed) || win32.parse(trimmed).root) return false;
  const candidate = resolve(activeDir, trimmed);
  try {
    if (!existsSync(candidate)) return false;
    const baseReal = realpathSync(activeDir);
    const candReal = realpathSync(candidate);
    const inside = relative(baseReal, candReal);
    if (inside === '..' || inside.startsWith('..' + sep) || isAbsolute(inside)) return false;
    const st = statSync(candReal);
    return st.isFile() && st.size > 0 && st.mtimeMs <= deliveryMtime;
  } catch {
    return false;
  }
}

function verifyFreshShipCheck(activeDir: string): string | null {
  const failMsg = 'Claiming Proven requires a fresh passing ego ship-check <slug> (DELIVERY-REPORT.md, proof-report.json, SPEC.md, or cited evidence is missing, stale, or has FAILED/INCOMPLETE rows).';
  const deliveryReport = join(activeDir, 'DELIVERY-REPORT.md');
  const proofReport = join(activeDir, 'proof-report.json');
  const specFile = join(activeDir, 'SPEC.md');
  if (!existsSync(deliveryReport) || !existsSync(proofReport) || !existsSync(specFile)) return failMsg;

  const deliveryMtime = statSync(deliveryReport).mtimeMs;
  if (deliveryMtime < statSync(proofReport).mtimeMs || deliveryMtime < statSync(specFile).mtimeMs) {
    return failMsg;
  }

  let proofData: Record<string, unknown>;
  try {
    const parsed = JSON.parse(readFileSync(proofReport, 'utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return failMsg;
    proofData = parsed as Record<string, unknown>;
  } catch {
    return failMsg;
  }

  const criteriaRaw = Array.isArray(proofData.acceptanceCriteria)
    ? proofData.acceptanceCriteria
    : Array.isArray(proofData.acs)
      ? proofData.acs
      : [];
  const criteria = criteriaRaw.filter((c): c is Record<string, unknown> => Boolean(c) && typeof c === 'object' && !Array.isArray(c));
  if (criteria.length === 0) return failMsg;

  for (const row of criteria) {
    const cls = typeof row.classification === 'string' ? row.classification : '';
    if (/\b(?:FAILED|INCOMPLETE)\b/i.test(cls)) return failMsg;
    const evPaths = extractEvidencePaths(row);
    if (evPaths.length === 0) return failMsg;
    if (evPaths.some(p => !verifyEvidenceFile(activeDir, p, deliveryMtime))) return failMsg;
  }

  const spec = extractLockedSpecCriteria(readFileSync(specFile, 'utf8'));
  const tableRows = readFileSync(deliveryReport, 'utf8')
    .split(/\r?\n/)
    .filter(line => line.trimStart().startsWith('|'));
  const dataRows = tableRows.filter(row => {
    const trimmed = row.trim();
    return !/^\|\s*[-:|\s]+\|$/.test(trimmed) && !/^\|\s*Criterion\s*\|/i.test(trimmed);
  });
  const hasProvenRow = dataRows.some(row => /\b(?:REAL-PROVEN|LOCAL-CONTAINER-PROVEN|LOCAL-DEVICE-PROVEN)\b/.test(row));
  if (!hasProvenRow || dataRows.some(row => /\b(?:FAILED|INCOMPLETE)\b/.test(row))) return failMsg;
  if (spec.count > 0 && dataRows.length < spec.count) return failMsg;
  for (const id of spec.ids) {
    if (!dataRows.some(row => new RegExp(`\\b${id}\\b`, 'i').test(row))) return failMsg;
  }
  for (const row of dataRows) {
    for (const match of row.matchAll(/\]\(\.\/([^)]+)\)/g)) {
      const decoded = decodeURIComponent(match[1]);
      if (!verifyEvidenceFile(activeDir, decoded, deliveryMtime)) return failMsg;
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
  const reportClaimsProven = resolvedReport && existsSync(resolvedReport)
    ? deliveryEvidenceLines(readFileSync(resolvedReport, 'utf8')).some(claimsProven)
    : false;

  if (reportClaimsProven || (lastMessage.trim().length > 0 && claimsProven(lastMessage))) {
    const shipCheckError = verifyFreshShipCheck(activeDir);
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
