import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { activeItemDir, activeReport, evaluateReviewGate } from '../../cli/lib/active-item';
import { loadPersona } from '../../cli/lib/persona';
import { deliveryEvidenceLines } from '../../cli/lib/report-markdown';
import { evaluateShipCheckDir } from '../../cli/lib/ship-check-core';

export function evaluateEvidence(path: string): string | null {
  const report = existsSync(path) && statSync(path).isDirectory() ? join(path, 'REPORT.md') : path;
  if (!existsSync(report)) return 'REPORT.md is missing. Create REPORT.md with at least one command and PASS/FAIL/N/A line.';
  const deliveryLines = deliveryEvidenceLines(readFileSync(report, 'utf8'));
  if (
    !deliveryLines.some(
      line =>
        /\b(?:PASS|FAIL|N\/A)\b/i.test(line) &&
        /(?:`[^`]+`|\b(?:bun|git|npm|curl|python|node|docker|pytest|go|cargo)\s+\S+)/i.test(line)
    )
  ) {
    return 'REPORT.md needs a command and PASS, FAIL, or N/A evidence on one line. Example: - `bun test` PASS';
  }
  if (deliveryLines.some(line => /\bINCOMPLETE\b/i.test(line) && !/\b(?:because|reason|blocked|due to)\b\s*[:\-]?\s*\S+/i.test(line))) {
    return 'INCOMPLETE requires a reason. Example: INCOMPLETE: blocked by missing staging credentials';
  }
  return null;
}

function claimsProven(text: string): boolean {
  return /\b(?:REAL-PROVEN|LOCAL-CONTAINER-PROVEN|LOCAL-DEVICE-PROVEN)\b/i.test(text) ||
    /(?<!\bnot\s+)\bPROVEN\b/i.test(text);
}

function missingFooterFields(message: string): string[] {
  const expected: Array<[string, RegExp]> = [
    ['Stage', /^(?:[-*]\s*)?\*{0,2}Stage\*{0,2}\s*:\s*\S+/i],
    ['Ball in court', /^(?:[-*]\s*)?\*{0,2}Ball in court\*{0,2}\s*:\s*\S+/i],
    ['Blocker', /^(?:[-*]\s*)?\*{0,2}Blocker\*{0,2}\s*:\s*\S+/i],
    ['Remaining & ETA', /^(?:[-*]\s*)?\*{0,2}Remaining(?:\s*&\s*ETA)?\*{0,2}\s*:\s*\S+/i],
  ];
  const tail = message.trim().split(/\r?\n/).map(line => line.trim()).filter(Boolean).slice(-4);
  if (tail.length !== 4) return expected.map(([name]) => name);
  return expected.filter(([, re], idx) => !re.test(tail[idx])).map(([name]) => name);
}

function verifyFreshShipCheck(activeDir: string, claimText: string): string | null {
  const prefix = 'Claiming Proven requires a fresh passing ego ship-check <slug>:';
  const required = ['DELIVERY-REPORT.md', 'proof-report.json', 'SPEC.md'];
  const missingFiles = required.filter(name => !existsSync(join(activeDir, name)));
  if (missingFiles.length > 0) {
    return `${prefix} missing ${missingFiles.join(', ')}.`;
  }

  const deliveryReport = join(activeDir, 'DELIVERY-REPORT.md');
  const deliveryMtime = statSync(deliveryReport).mtimeMs;
  for (const name of ['proof-report.json', 'SPEC.md', 'proof.config.json']) {
    const dep = join(activeDir, name);
    if (existsSync(dep) && deliveryMtime < statSync(dep).mtimeMs) {
      return `${prefix} DELIVERY-REPORT.md is stale (${name} was modified after it). Re-run ego ship-check <slug>.`;
    }
  }

  const deliveryText = readFileSync(deliveryReport, 'utf8').replace(/\r\n/g, '\n');
  if (/\*\*(?:FAILED|INCOMPLETE)\*\*/.test(deliveryText)) {
    return `${prefix} DELIVERY-REPORT.md contains FAILED or INCOMPLETE criteria.`;
  }

  const envMatch = deliveryText.match(/^(?:Environment|สภาพแวดล้อม):\s*([^\s·]+)/m);
  const rawEnv = envMatch?.[1]?.trim();
  const env = rawEnv && !['unspecified', 'ไม่ระบุ'].includes(rawEnv) ? rawEnv : undefined;

  let rows: ReturnType<typeof evaluateShipCheckDir>['rows'];
  let revision: string | undefined;
  try {
    ({ rows, revision } = evaluateShipCheckDir(activeDir, dirname(dirname(activeDir)), { env }));
  } catch (error) {
    return `${prefix} failed to evaluate proof-report.json (${error instanceof Error ? error.message : String(error)}).`;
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
  const badRows = rows.filter(row => row.classification === 'FAILED' || row.classification === 'INCOMPLETE');
  if (badRows.length > 0) {
    const sample = badRows
      .slice(0, 3)
      .map(r => {
        const missing = r.evidence.filter(rel => !existsSync(resolve(activeDir, rel)));
        const detail = missing.length > 0
          ? `missing ${missing.join(', ')}`
          : r.reason || '';
        return `${r.title} (${r.classification}${detail ? `: ${detail}` : ''})`;
      })
      .join('; ');
    const more = badRows.length > 3 ? ` (+${badRows.length - 3} more)` : '';
    return `${prefix} evaluated rows not passing: ${sample}${more}.`;
  }
  if (provenClasses.size === 0) {
    return `${prefix} no criteria are classified as Proven.`;
  }
  const mismatched = explicitMatches.find(cls => !provenClasses.has(cls as (typeof rows)[number]['classification']));
  if (mismatched) {
    return `${prefix} claimed ${mismatched}, but report only proves ${[...provenClasses].join(', ')}.`;
  }
  if (revision && !deliveryText.includes(revision)) {
    return `${prefix} DELIVERY-REPORT.md does not match proof revision "${revision}". Re-run ego ship-check <slug>.`;
  }

  for (const row of rows) {
    if (!deliveryText.includes(`## ${row.title}\n\n**${row.classification}**`)) {
      return `${prefix} DELIVERY-REPORT.md is missing section "## ${row.title}" with **${row.classification}**. Re-run ego ship-check <slug>.`;
    }
    for (const rel of row.evidence) {
      const full = resolve(activeDir, rel);
      if (!existsSync(full)) {
        return `${prefix} cited evidence file is missing: ${rel}.`;
      }
      if (statSync(full).mtimeMs > deliveryMtime) {
        return `${prefix} cited evidence file was modified after DELIVERY-REPORT.md: ${rel}. Re-run ego ship-check <slug>.`;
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
  if (footerGate === 'on' && hasLastMessageField) {
    const missing = missingFooterFields(lastMessage);
    if (missing.length > 0) {
      return `Active EGO item requires the 4-line Ball-in-Court footer (missing or blank: ${missing.join(', ')}). Run ego item stage if the stage changed.`;
    }
  }

  const resolvedReport = report && existsSync(report) && statSync(report).isDirectory() ? join(report, 'REPORT.md') : report;
  const reportProvenLines = resolvedReport && existsSync(resolvedReport)
    ? deliveryEvidenceLines(readFileSync(resolvedReport, 'utf8')).filter(claimsProven)
    : [];
  const messageClaimsProven = lastMessage.trim().length > 0 && claimsProven(lastMessage);

  if (reportProvenLines.length > 0 || messageClaimsProven) {
    const reviewError = evaluateReviewGate(activeDir);
    if (reviewError) return reviewError;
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
