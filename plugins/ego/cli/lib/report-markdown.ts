export const reviewHeading = 'PR & Security Review';

type MarkdownNode = string | { type: string | symbol; props: { children?: MarkdownNode | MarkdownNode[] } };

function childrenOf(node: MarkdownNode): MarkdownNode[] {
  if (typeof node === 'string' || node.props.children === undefined) return [];
  const children = node.props.children;
  return Array.isArray(children) ? children : [children];
}

const tagOf = (node: MarkdownNode) => typeof node === 'string' ? '' : node.type;
const isSection = (node: MarkdownNode) => tagOf(node) === 'h1' || tagOf(node) === 'h2';

function blocks(text: string): MarkdownNode[] {
  if (!Bun.markdown?.react) throw new Error('Reading REPORT.md requires Bun 1.3.8 or newer.');
  return childrenOf(Bun.markdown.react(text) as MarkdownNode);
}

function plainText(node: MarkdownNode): string {
  if (typeof node === 'string') return node;
  if (node.type === 'br') return '\n';
  if (node.type === 'html') return '';
  return childrenOf(node).map(plainText).join('');
}

function isReview(node: MarkdownNode): boolean {
  return tagOf(node) === 'h2' && plainText(node).trim().replace(/\s+/g, ' ').toLowerCase() === reviewHeading.toLowerCase();
}

function deliveryBlocks(document: MarkdownNode[]): MarkdownNode[] {
  let inReview = false;
  return document.filter(block => {
    if (isSection(block)) inReview = isReview(block);
    return !inReview;
  });
}

function evidenceText(node: MarkdownNode): string {
  if (typeof node === 'string') return node;
  if (node.type === 'html' || node.type === 'br') return '\n';
  const text = childrenOf(node).map(evidenceText).join('');
  if (node.type === 'code') return '`' + text + '`';
  if (typeof node.type === 'string' && /^(?:h[1-6]|p|li|ul|ol|td|th|tr|pre|blockquote)$/.test(node.type)) return '\n' + text + '\n';
  return text;
}

export function deliveryEvidenceLines(text: string): string[] {
  return deliveryBlocks(blocks(text)).map(evidenceText).join('\n').split(/\r?\n/);
}

export function reviewSectionLines(text: string): string[] {
  const document = blocks(text);
  let inReview = false;
  const collected: MarkdownNode[] = [];
  for (const block of document) {
    if (isSection(block)) {
      inReview = isReview(block);
      continue;
    }
    if (inReview) collected.push(block);
  }
  return collected.map(evidenceText).join('\n').split(/\r?\n/);
}

function reviewRanges(text: string, headings: MarkdownNode[]): Array<{ start: number; end: number }> {
  const ranges: Array<{ start: number; end: number }> = [];
  const lines = [...text.matchAll(/[^\r\n]*(?:\r\n|[\r\n]|$)/g)];
  let headingIndex = 0;
  let reviewStart: number | undefined;
  for (const [index, line] of lines.entries()) {
    if (headingIndex === headings.length) break;
    const value = line[0].replace(/[\r\n]+$/, '');
    const atx = /^\uFEFF? {0,3}#{1,2}(?:[ \t]|$)/.test(value);
    if (!atx && !/^ {0,3}(?:=+|-+)[ \t]*$/.test(value)) continue;
    const end = line.index + line[0].length;
    const prefix = text.slice(0, end);
    const parsed = blocks(prefix);
    const heading = parsed.at(-1);
    if (!heading || !isSection(heading) || parsed.filter(isSection).length !== headingIndex + 1) continue;

    const review = isReview(headings[headingIndex++]);
    if (reviewStart === undefined && !review) continue;
    let start = line.index + (line[0].startsWith('\uFEFF') ? 1 : 0);
    if (!atx) {
      // Find the first line of a setext heading without guessing how many lines its inline syntax spans.
      const expected = JSON.stringify(heading);
      const first = lines.slice(0, index).findLast(candidate =>
        JSON.stringify(blocks(prefix.slice(0, candidate.index) + '\n\n' + prefix.slice(candidate.index)).at(-1)) === expected
      );
      if (!first) throw new Error('Could not locate a REPORT.md heading in the source.');
      start = first.index;
    }
    if (reviewStart !== undefined) ranges.push({ start: reviewStart, end: start });
    reviewStart = review ? start : undefined;
  }
  if (headingIndex !== headings.length) throw new Error('Could not locate all REPORT.md headings in the source.');
  if (reviewStart !== undefined) ranges.push({ start: reviewStart, end: text.length });
  return ranges;
}

export function replaceReviewSection(text: string, lines: string[]): string {
  const document = blocks(text);
  const headings = document.filter(isSection);
  const ranges = headings.some(isReview) ? reviewRanges(text, headings) : [];
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  const section = [`## ${reviewHeading}`, '', ...lines, ''].join(newline);
  let updated = '';
  let offset = 0;
  for (const [index, range] of ranges.entries()) {
    updated += text.slice(offset, range.start);
    if (index === 0) updated += section + (range.end < text.length ? newline : '');
    offset = range.end;
  }
  updated += text.slice(offset);
  if (ranges.length === 0) {
    const gap = !text || text.endsWith(newline.repeat(2)) ? '' : text.endsWith(newline) ? newline : newline.repeat(2);
    updated = text + gap + section;
  }

  const result = blocks(updated);
  if (result.filter(isReview).length !== 1 ||
      JSON.stringify(deliveryBlocks(result)) !== JSON.stringify(deliveryBlocks(document))) {
    throw new Error('Replacing the review would change Markdown outside its section. REPORT.md was not written.');
  }
  return updated;
}
