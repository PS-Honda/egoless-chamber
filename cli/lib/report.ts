import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot } from './persona';

export type Classification =
  | 'REAL-PROVEN'
  | 'LOCAL-CONTAINER-PROVEN'
  | 'LOCAL-DEVICE-PROVEN'
  | 'TEST-ONLY (blocked by external credentials)'
  | 'FAILED'
  | 'INCOMPLETE';

export type VerificationSource = 'self-declared' | 'cli-executed';

export type EvidenceArtifact = { path: string; href: string; openInBrowser: boolean } | { path: string; problem: string };

export type EvidenceRow = {
  title: string;
  classification: Classification;
  evidence: string[];
  artifacts: EvidenceArtifact[];
  reason: string;
  verificationSource: VerificationSource;
};

export type ReportMeta = {
  item: string;
  env: string;
  verificationSource: VerificationSource;
  revision?: string;
  locale?: string;
};

const labels = {
  en: {
    delivery: 'Delivery Report',
    evidence: 'Evidence',
    navigation: 'Item reports',
    skip: 'Skip to report',
    summary: 'Summary',
    environment: 'Environment',
    revision: 'Revision',
    source: 'Verification source',
    criteria: 'Acceptance criteria',
    supported: 'Proof claims',
    needsReview: 'Need attention',
    artifacts: 'Validated files',
    fileGroups: 'Files by criterion',
    invalid: 'Invalid references',
    reportIntro: 'Results and verification scope for the locked acceptance criteria.',
    evidenceIntro: 'Inspect the files cited for each criterion. Check the observed result against the expected behavior before accepting a claim.',
    noArtifacts: 'No file cited.',
    openFromLedger: 'Open this file from the ledger folder.',
    unspecified: 'unspecified',
  },
  th: {
    delivery: 'รายงานส่งมอบ',
    evidence: 'หลักฐาน',
    navigation: 'หน้ารายงานของงานนี้',
    skip: 'ข้ามไปที่รายงาน',
    summary: 'สรุปผล',
    environment: 'สภาพแวดล้อม',
    revision: 'รุ่นที่ตรวจ',
    source: 'ที่มาของผล',
    criteria: 'เกณฑ์การยอมรับ',
    supported: 'ผลที่รายงานว่าพิสูจน์แล้ว',
    needsReview: 'รายการที่ต้องตรวจเพิ่ม',
    artifacts: 'ไฟล์ที่ตรวจได้',
    fileGroups: 'ไฟล์ตามเกณฑ์',
    invalid: 'การอ้างอิงที่ใช้ไม่ได้',
    reportIntro: 'ผลการตรวจและขอบเขตหลักฐานของเกณฑ์การยอมรับที่ตกลงไว้',
    evidenceIntro: 'เปิดไฟล์ที่อ้างอิงในแต่ละเกณฑ์ แล้วเทียบผลที่สังเกตได้กับพฤติกรรมที่คาดไว้ก่อนรับรองผล',
    noArtifacts: 'ยังไม่ได้อ้างอิงไฟล์',
    openFromLedger: 'เปิดไฟล์นี้จากโฟลเดอร์ของงาน',
    unspecified: 'ไม่ระบุ',
  },
};

const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function tone(classification: Classification): string {
  if (classification === 'FAILED') return 'bad';
  if (classification === 'INCOMPLETE' || classification.startsWith('TEST-ONLY')) return 'warn';
  return 'good';
}

export function renderReport(rows: EvidenceRow[], meta: ReportMeta): { markdown: string; html: string; evidenceHtml: string } {
  const lang = /^th(?:[-_]|$)/i.test(meta.locale ?? '') ? 'th' : 'en';
  const t = labels[lang];
  const markdown =
    `# ${t.delivery} · ${meta.item}\n\n` +
    `${t.environment}: ${meta.env} · ${t.revision}: ${meta.revision || t.unspecified} · ${t.source}: ${meta.verificationSource}\n\n` +
    `[${t.evidence}](EVIDENCE.html)\n\n` +
    rows.map(row => `## ${row.title}\n\n**${row.classification}** (${row.verificationSource})\n\n${row.reason}\n\n${row.evidence
      .map(path => `- ${t.evidence}: ${path}`)
      .join('\n')}\n`).join('\n');

  const templates = join(repoRoot, 'templates', 'delivery-report');
  const shell = readFileSync(join(templates, 'report.template.html'), 'utf8');
  const style = readFileSync(join(templates, 'paper-theme.css'), 'utf8');
  const facts = [
    [t.environment, meta.env === 'unspecified' ? t.unspecified : meta.env],
    [t.revision, meta.revision || t.unspecified],
    [t.source, meta.verificationSource],
  ].map(([key, value]) => `<div><dt>${escapeHtml(key)}</dt><dd>${escapeHtml(value)}</dd></div>`).join('');
  const needsReview = rows.filter(row => tone(row.classification) !== 'good').length;
  const allArtifacts = rows.flatMap(row => row.artifacts);
  const validCount = new Set(allArtifacts.flatMap(file => 'href' in file ? [file.href] : [])).size;
  const invalidCount = new Set(allArtifacts.flatMap(file => 'problem' in file ? [file.path] : [])).size;
  const metric = (label: string, count: number) =>
    `<div class="metric"><strong>${count}</strong><span>${escapeHtml(label)}</span></div>`;

  const render = (page: 'delivery' | 'evidence') => {
    const evidence = page === 'evidence';
    const links = [
      { label: t.delivery, file: 'DELIVERY-REPORT.html', key: 'delivery' },
      { label: t.evidence, file: 'EVIDENCE.html', key: 'evidence' },
    ].map(link => `<a href="${link.file}"${page === link.key ? ' aria-current="page"' : ''}>${escapeHtml(link.label)}</a>`).join('');
    const metrics = metric(t.criteria, rows.length) + (evidence
      ? metric(t.artifacts, validCount) + metric(t.invalid, invalidCount)
      : metric(t.supported, rows.length - needsReview) + metric(t.needsReview, needsReview));
    const content = rows.map(row => {
      const note = row.reason && !evidence ? `<p class="note">${escapeHtml(row.reason)}</p>` : '';
      const artifacts = evidence && row.artifacts.length
        ? `<ul class="artifact-list">${row.artifacts.map(artifact => {
          const path = escapeHtml(artifact.path);
          if ('problem' in artifact) return `<li><span class="path">${path}</span><small class="file-problem">${escapeHtml(artifact.problem)}</small></li>`;
          if (!artifact.openInBrowser) return `<li><span class="path">${path}</span><small>${escapeHtml(t.openFromLedger)}</small></li>`;
          return `<li><a href="${escapeHtml(artifact.href)}" download rel="noopener">${path}</a></li>`;
        }).join('')}</ul>`
        : evidence ? `<p class="empty">${escapeHtml(t.noArtifacts)}</p>` : '';
      return `<article class="proof"><h3>${escapeHtml(row.title)}</h3><span class="badge ${tone(row.classification)}">${escapeHtml(row.classification)}</span>${note}${artifacts}</article>`;
    }).join('\n');
    const fields: Record<string, string> = {
      lang, facts, links, metrics, content, style,
      item: escapeHtml(meta.item),
      title: escapeHtml(t[page]),
      intro: escapeHtml(evidence ? t.evidenceIntro : t.reportIntro),
      heading: escapeHtml(evidence ? t.fileGroups : t.criteria),
      skip: escapeHtml(t.skip),
      navigation: escapeHtml(t.navigation),
      summary: escapeHtml(t.summary),
    };
    return shell.replace(/\{\{(\w+)\}\}/g, (_, key) => fields[key] ?? '');
  };

  return { markdown, html: render('delivery'), evidenceHtml: render('evidence') };
}
