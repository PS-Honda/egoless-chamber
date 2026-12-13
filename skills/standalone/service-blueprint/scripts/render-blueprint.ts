#!/usr/bin/env bun
/**
 * Service Blueprint renderer and geometry linter.
 * Renders a horizontal workflow-by-actor Service Design Blueprint to self-contained offline HTML + SVG.
 * Usage: bun run scripts/render-blueprint.ts <config.json> <output.html> [--check]
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export type Side = 'T' | 'B' | 'L' | 'R';
export type Locale = 'en' | 'th';

export interface BlueprintCol {
  label: string;
  width: number;
}

export interface BlueprintLine {
  afterRow: string;
  label: string;
  color?: string;
}

export interface ArrowTypeSpec {
  name?: string;
  nameTh?: string;
  color: string;
  dash?: string;
  w?: number;
}

export interface BlueprintNode {
  id: string;
  col: number;
  row: string;
  frac?: number;
  label: string;
  kind?: 'box' | 'diamond';
  style?: string;
  sys?: string;
}

export interface BlueprintArrow {
  from: string;
  to: string;
  type?: string;
  label?: string;
  fs?: Side;
  ts?: Side;
  sx?: number;
  tx?: number;
  via?: string[];
  lp?: number;
  onlong?: boolean;
  lat?: string;
}

export interface BlueprintNote {
  heading: string;
  text: string;
}

export interface BlueprintConfig {
  title: string;
  subtitle?: string;
  locale?: Locale;
  headerH?: number;
  labelW?: number;
  rowH?: number;
  nodeW?: number;
  nodeH?: number;
  diamondW?: number;
  diamondH?: number;
  colGap?: number;
  cols: BlueprintCol[];
  rows: string[];
  lines?: BlueprintLine[];
  systems?: Record<string, string>;
  styleFill?: Record<string, [string, string, string]>;
  dashedStyles?: string[];
  arrowTypes?: Record<string, ArrowTypeSpec>;
  nodes: BlueprintNode[];
  arrows: BlueprintArrow[];
  notes?: BlueprintNote[];
}

export type GeometryIssue =
  | { type: 'through'; from: string; to: string; nodeId: string }
  | { type: 'overlap-h'; arrow1: string; arrow2: string }
  | { type: 'overlap-v'; arrow1: string; arrow2: string }
  | { type: 'node-overlap'; node1: string; node2: string }
  | { type: 'under-label'; nodeId: string };

export interface RenderResult {
  html: string;
  svg: string;
  width: number;
  height: number;
  issues: GeometryIssue[];
}

interface PositionedNode extends BlueprintNode {
  cx: number;
  cy: number;
  w: number;
  h: number;
}

interface Point {
  x: number;
  y: number;
}

interface Segment {
  a: Point;
  b: Point;
  key: string;
  id: number;
}

const DEFAULT_STYLE_FILL: Record<string, [string, string, string]> = {
  evidence: ['#ffffff', '#9aa3b5', '#374151'],
  customer: ['#dcfce7', '#16a34a', '#052e16'],
  staff: ['#fffdf0', '#c9b44a', '#241f00'],
  system: ['#eef2ff', '#818cf8', '#1e1b4b'],
};

const DEFAULT_STYLE_LABELS: Record<string, { en: string; th: string }> = {
  evidence: { en: 'Physical Evidence', th: 'หลักฐาน / เอกสาร' },
  customer: { en: 'Customer Action', th: 'ลูกค้า' },
  staff: { en: 'Staff Action', th: 'พนักงาน' },
  system: { en: 'Support System', th: 'ระบบสนับสนุน' },
};

const DEFAULT_ARROW_TYPES: Record<string, ArrowTypeSpec> = {
  flow: { name: 'Normal Flow', nameTh: 'ลำดับงานปกติ', color: '#1e3a8a', w: 2 },
  approve: { name: 'Approved', nameTh: 'อนุมัติ', color: '#15803d', w: 2.2 },
  reject: { name: 'Rejected / Return', nameTh: 'ไม่อนุมัติ / ส่งกลับ', color: '#dc2626', dash: '8 5', w: 2.4 },
  revise: { name: 'Revise / Negotiate', nameTh: 'แก้ไข / ต่อรอง', color: '#d97706', dash: '6 4', w: 2.2 },
  option: { name: 'Optional / Bypass', nameTh: 'ทางเลือก / ข้ามขั้น', color: '#7c3aed', dash: '4 4', w: 2 },
  alert: { name: 'Alert / Escalate', nameTh: 'แจ้งเตือน', color: '#db2777', dash: '3 3', w: 2 },
  manual: { name: 'Manual Re-key', nameTh: 'คีย์ข้อมูลซ้ำ', color: '#6b7280', dash: '5 3', w: 1.8 },
};

const FONT_STACK =
  "'Sarabun', 'Noto Sans Thai', 'IBM Plex Sans Thai', system-ui, -apple-system, 'Segoe UI', Arial, sans-serif";
const MONO_STACK = "'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

function escapeXml(value: string | undefined | null): string {
  return (value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function estimateTextWidth(text: string, pxPerChar: number): number {
  return text.length * pxPerChar;
}

function sidePoint(node: PositionedNode, side: Side, offset = 0): Point {
  const { cx, cy, w, h } = node;
  switch (side) {
    case 'T':
      return { x: cx + offset, y: cy - h / 2 };
    case 'B':
      return { x: cx + offset, y: cy + h / 2 };
    case 'L':
      return { x: cx - w / 2, y: cy + offset };
    case 'R':
      return { x: cx + w / 2, y: cy + offset };
  }
}

function segmentHitsNode(p: Point, q: Point, node: PositionedNode): boolean {
  const x0 = node.cx - node.w / 2 + 2;
  const x1 = node.cx + node.w / 2 - 2;
  const y0 = node.cy - node.h / 2 + 2;
  const y1 = node.cy + node.h / 2 - 2;
  if (Math.abs(p.y - q.y) < 0.5) {
    return y0 < p.y && p.y < y1 && Math.max(Math.min(p.x, q.x), x0) < Math.min(Math.max(p.x, q.x), x1);
  }
  if (Math.abs(p.x - q.x) < 0.5) {
    return x0 < p.x && p.x < x1 && Math.max(Math.min(p.y, q.y), y0) < Math.min(Math.max(p.y, q.y), y1);
  }
  return true;
}

export function renderBlueprint(config: BlueprintConfig): RenderResult {
  if (!config || typeof config !== 'object') {
    throw new Error('Config must be a JSON object.');
  }
  if (!config.title?.trim()) throw new Error('Config requires a non-empty "title".');
  if (!Array.isArray(config.cols) || config.cols.length === 0) {
    throw new Error('Config requires a non-empty "cols" array.');
  }
  if (!Array.isArray(config.rows) || config.rows.length === 0) {
    throw new Error('Config requires a non-empty "rows" array.');
  }
  if (!Array.isArray(config.nodes)) throw new Error('Config requires a "nodes" array.');
  if (!Array.isArray(config.arrows)) throw new Error('Config requires an "arrows" array.');

  const locale: Locale = config.locale === 'th' ? 'th' : 'en';
  // Seam blocker: every number below is written into SVG attributes, so reject anything but finite positive numbers.
  const positive = (value: unknown, name: string, fallback: number): number => {
    const v = value ?? fallback;
    if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) throw new Error(`"${name}" must be a positive number.`);
    return v;
  };
  const headerH = positive(config.headerH, 'headerH', 62);
  const labelW = positive(config.labelW, 'labelW', 175);
  const x0 = labelW + 24;
  const rowH = positive(config.rowH, 'rowH', 130);
  const top = headerH + 16;
  const nodeW = positive(config.nodeW, 'nodeW', 170);
  const nodeH = positive(config.nodeH, 'nodeH', 70);
  const diamondW = positive(config.diamondW, 'diamondW', 104);
  const diamondH = positive(config.diamondH, 'diamondH', 92);
  const colGap = positive(config.colGap, 'colGap', 40);
  config.cols.forEach((col, i) => positive(col.width, `cols[${i}].width`, 1));
  config.nodes.forEach(n => {
    if (n.frac !== undefined && (typeof n.frac !== 'number' || !Number.isFinite(n.frac))) {
      throw new Error(`Node "${n.id}" frac must be a finite number.`);
    }
  });

  const styleFill: Record<string, [string, string, string]> = {
    ...DEFAULT_STYLE_FILL,
    ...(config.styleFill ?? {}),
  };
  const arrowTypes: Record<string, ArrowTypeSpec> = {
    ...DEFAULT_ARROW_TYPES,
    ...(config.arrowTypes ?? {}),
  };
  const systems = config.systems ?? {};
  const dashedStyles = new Set(config.dashedStyles ?? []);

  const cols: Array<{ label: string; x: number; width: number }> = [];
  let cursorX = x0;
  for (const col of config.cols) {
    cols.push({ label: col.label, x: cursorX, width: col.width });
    cursorX += col.width + colGap;
  }

  const width = cursorX + 20;
  const bottom = top + config.rows.length * rowH;
  const height = bottom + 30;
  const rowCenterY = (idx: number) => top + idx * rowH + rowH / 2;

  const nodes = new Map<string, PositionedNode>();
  for (const n of config.nodes) {
    if (!n.id) throw new Error('Every node requires a non-empty "id".');
    if (nodes.has(n.id)) throw new Error(`Duplicate node id: "${n.id}".`);
    if (n.col < 1 || n.col > cols.length) {
      throw new Error(`Node "${n.id}" has invalid col ${n.col} (must be 1..${cols.length}).`);
    }
    const rowIdx = config.rows.indexOf(n.row);
    if (rowIdx === -1) {
      throw new Error(`Node "${n.id}" references unknown row "${n.row}".`);
    }
    const styleKey = n.style ?? 'staff';
    if (n.kind !== 'diamond' && !styleFill[styleKey]) {
      throw new Error(`Node "${n.id}" uses unknown style "${styleKey}".`);
    }
    const colMeta = cols[n.col - 1]!;
    const isDiamond = n.kind === 'diamond';
    nodes.set(n.id, {
      ...n,
      style: styleKey,
      cx: colMeta.x + colMeta.width * (n.frac ?? 0.5),
      cy: rowCenterY(rowIdx),
      w: isDiamond ? diamondW : nodeW,
      h: isDiamond ? diamondH : nodeH,
    });
  }

  const resolveX = (tok: string): number => {
    const colon = tok.indexOf(':');
    if (colon <= 1) throw new Error(`Invalid x lane token "${tok}".`);
    const prefix = tok[0];
    const key = tok.slice(1, colon);
    const val = Number(tok.slice(colon + 1));
    if (Number.isNaN(val)) throw new Error(`Invalid numeric value in x token "${tok}".`);
    if (prefix === 'c') {
      const colIdx = Number(key) - 1;
      const col = cols[colIdx];
      if (!col) throw new Error(`Column out of range in x token "${tok}".`);
      return col.x + col.width * val;
    }
    if (prefix === 'g') {
      const colIdx = Number(key) - 1;
      const col = cols[colIdx];
      if (!col) throw new Error(`Column out of range in x token "${tok}".`);
      return col.x + col.width + colGap / 2 + val;
    }
    if (prefix === 'n') {
      const target = nodes.get(key);
      if (!target) throw new Error(`Unknown node "${key}" in x token "${tok}".`);
      return target.cx + val;
    }
    throw new Error(`Unknown x token prefix in "${tok}" (expected c, g, or n).`);
  };

  const resolveY = (tok: string): number => {
    const colon = tok.indexOf(':');
    if (colon <= 1) throw new Error(`Invalid y lane token "${tok}".`);
    const prefix = tok[0];
    const key = tok.slice(1, colon);
    const val = Number(tok.slice(colon + 1));
    if (Number.isNaN(val)) throw new Error(`Invalid numeric value in y token "${tok}".`);
    if (prefix === 'r') {
      const rowIdx = Number(key);
      if (!Number.isInteger(rowIdx) || rowIdx < 0 || rowIdx >= config.rows.length) {
        throw new Error(`Row index out of range in y token "${tok}".`);
      }
      return top + rowIdx * rowH + rowH * val;
    }
    if (prefix === 'm') {
      const target = nodes.get(key);
      if (!target) throw new Error(`Unknown node "${key}" in y token "${tok}".`);
      return target.cy + val;
    }
    throw new Error(`Unknown y token prefix in "${tok}" (expected r or m).`);
  };

  const parsePair = (pair: string): Point => {
    const parts = pair.split(',');
    if (parts.length !== 2) throw new Error(`Invalid lane point "${pair}" (expected "xTok,yTok").`);
    return { x: resolveX(parts[0]!.trim()), y: resolveY(parts[1]!.trim()) };
  };

  const buildArrowPoints = (arrow: BlueprintArrow): Point[] => {
    const fromNode = nodes.get(arrow.from);
    const toNode = nodes.get(arrow.to);
    if (!fromNode) throw new Error(`Arrow references unknown "from" node "${arrow.from}".`);
    if (!toNode) throw new Error(`Arrow references unknown "to" node "${arrow.to}".`);

    const fs: Side =
      arrow.fs ??
      (Math.abs(fromNode.cy - toNode.cy) < 4
        ? toNode.cx > fromNode.cx
          ? 'R'
          : 'L'
        : toNode.cy > fromNode.cy
          ? 'B'
          : 'T');
    const ts: Side =
      arrow.ts ??
      (Math.abs(fromNode.cy - toNode.cy) < 4
        ? toNode.cx > fromNode.cx
          ? 'L'
          : 'R'
        : toNode.cy > fromNode.cy
          ? 'T'
          : 'B');

    const pts: Point[] = [sidePoint(fromNode, fs, arrow.sx ?? 0)];
    let vertical = fs === 'T' || fs === 'B';
    const viaPts = (arrow.via ?? []).map(parsePair);
    const endPt = sidePoint(toNode, ts, arrow.tx ?? 0);

    for (const q of [...viaPts, endPt]) {
      const cur = pts[pts.length - 1]!;
      if (Math.abs(cur.x - q.x) > 0.5 && Math.abs(cur.y - q.y) > 0.5) {
        pts.push(vertical ? { x: cur.x, y: q.y } : { x: q.x, y: cur.y });
        vertical = !vertical;
      } else if (Math.abs(cur.x - q.x) > 0.5) {
        vertical = false;
      } else {
        vertical = true;
      }
      pts.push(q);
    }
    return pts;
  };

  const issues: GeometryIssue[] = [];
  const segments: Segment[] = [];
  const usedArrowTypes = new Set<string>();
  const usedNodeStyles = new Set<string>();
  let edgesSvg = '';
  let labelsSvg = '';

  for (const [arrowId, arrow] of config.arrows.entries()) {
    const typeKey = arrow.type ?? 'flow';
    const spec = arrowTypes[typeKey];
    if (!spec) throw new Error(`Arrow ${arrow.from}->${arrow.to} uses unknown type "${typeKey}".`);
    usedArrowTypes.add(typeKey);

    const pts = buildArrowPoints(arrow);
    const arrowKey = `${arrow.from}>${arrow.to}`;

    for (let i = 0; i < pts.length - 1; i++) {
      const p = pts[i]!;
      const q = pts[i + 1]!;
      for (const node of nodes.values()) {
        if (node.id !== arrow.from && node.id !== arrow.to && segmentHitsNode(p, q, node)) {
          issues.push({ type: 'through', from: arrow.from, to: arrow.to, nodeId: node.id });
        }
      }
      segments.push({ a: p, b: q, key: arrowKey, id: arrowId });
    }

    const pointsAttr = pts.map(p => `${p.x.toFixed(0)},${p.y.toFixed(0)}`).join(' ');
    const strokeWidth = spec.w ?? 2;
    if (typeof strokeWidth !== 'number' || !Number.isFinite(strokeWidth) || strokeWidth <= 0) {
      throw new Error(`Arrow type "${typeKey}" w must be a positive number.`);
    }
    const dashAttr = spec.dash ? ` stroke-dasharray="${escapeXml(spec.dash)}"` : '';
    edgesSvg += `<polyline points="${pointsAttr}" fill="none" stroke="${escapeXml(spec.color)}" stroke-width="${strokeWidth}"${dashAttr} marker-end="url(#m_${escapeXml(typeKey)})"/>`;

    if (arrow.label) {
      let lx: number;
      let ly: number;
      if (arrow.lat) {
        const pt = parsePair(arrow.lat);
        lx = pt.x;
        ly = pt.y;
      } else {
        let segIdx = 0;
        if (arrow.onlong && pts.length > 2) {
          let bestLen = -1;
          for (let i = 0; i < pts.length - 1; i++) {
            const len = Math.abs(pts[i + 1]!.x - pts[i]!.x) + Math.abs(pts[i + 1]!.y - pts[i]!.y);
            if (len > bestLen) {
              bestLen = len;
              segIdx = i;
            }
          }
        }
        const p1 = pts[segIdx]!;
        const p2 = pts[segIdx + 1]!;
        const lp = arrow.lp ?? 0.5;
        lx = p1.x + (p2.x - p1.x) * lp;
        ly = p1.y + (p2.y - p1.y) * lp;
      }
      const tw = 12 + estimateTextWidth(arrow.label, 6.4);
      labelsSvg +=
        `<rect x="${(lx - tw / 2).toFixed(0)}" y="${(ly - 9).toFixed(0)}" width="${tw.toFixed(0)}" height="17" rx="8" fill="#ffffff" stroke="${escapeXml(spec.color)}" stroke-width="1"/>` +
        `<text x="${lx.toFixed(0)}" y="${(ly + 4).toFixed(0)}" text-anchor="middle" font-size="10.5" font-weight="700" fill="${escapeXml(spec.color)}">${escapeXml(arrow.label)}</text>`;
    }
  }

  for (let i = 0; i < segments.length; i++) {
    for (let j = i + 1; j < segments.length; j++) {
      const s1 = segments[i]!;
      const s2 = segments[j]!;
      if (s1.id === s2.id) continue;
      if (
        Math.abs(s1.a.y - s1.b.y) < 0.5 &&
        Math.abs(s2.a.y - s2.b.y) < 0.5 &&
        Math.abs(s1.a.y - s2.a.y) < 3
      ) {
        if (
          Math.max(Math.min(s1.a.x, s1.b.x), Math.min(s2.a.x, s2.b.x)) <
          Math.min(Math.max(s1.a.x, s1.b.x), Math.max(s2.a.x, s2.b.x)) - 2
        ) {
          issues.push({ type: 'overlap-h', arrow1: s1.key, arrow2: s2.key });
        }
      }
      if (
        Math.abs(s1.a.x - s1.b.x) < 0.5 &&
        Math.abs(s2.a.x - s2.b.x) < 0.5 &&
        Math.abs(s1.a.x - s2.a.x) < 3
      ) {
        if (
          Math.max(Math.min(s1.a.y, s1.b.y), Math.min(s2.a.y, s2.b.y)) <
          Math.min(Math.max(s1.a.y, s1.b.y), Math.max(s2.a.y, s2.b.y)) - 2
        ) {
          issues.push({ type: 'overlap-v', arrow1: s1.key, arrow2: s2.key });
        }
      }
    }
  }

  const nodeList = Array.from(nodes.values());
  let nodesSvg = '';
  for (const n of nodeList) {
    let textColor: string;
    if (n.kind === 'diamond') {
      nodesSvg += `<polygon points="${n.cx},${n.cy - n.h / 2} ${n.cx + n.w / 2},${n.cy} ${n.cx},${n.cy + n.h / 2} ${n.cx - n.w / 2},${n.cy}" fill="#ffffff" stroke="#6b7280" stroke-width="1.6"/>`;
      textColor = '#111827';
    } else {
      const styleKey = n.style ?? 'staff';
      usedNodeStyles.add(styleKey);
      const [fill, stroke, fc] = styleFill[styleKey]!;
      const dash = dashedStyles.has(styleKey) ? ' stroke-dasharray="5 4"' : '';
      nodesSvg += `<rect x="${(n.cx - n.w / 2).toFixed(0)}" y="${(n.cy - n.h / 2).toFixed(0)}" width="${n.w}" height="${n.h}" rx="8" fill="${escapeXml(fill)}" stroke="${escapeXml(stroke)}" stroke-width="1.4"${dash}/>`;
      textColor = fc;
    }

    const lines = n.label.split('\n');
    const sysLabel = n.kind === 'diamond' ? undefined : n.sys;
    const fsz = n.kind === 'diamond' ? 10.6 : 11.2;
    const textY0 = n.cy - (sysLabel ? 6 : 0) - (lines.length - 1) * 6.8 + 4;
    nodesSvg +=
      `<text text-anchor="middle" font-size="${fsz}" font-weight="600" fill="${escapeXml(textColor)}">` +
      lines
        .map((line, idx) => `<tspan x="${n.cx.toFixed(0)}" y="${(textY0 + idx * 13.6).toFixed(0)}">${escapeXml(line)}</tspan>`)
        .join('') +
      '</text>';
    if (sysLabel) {
      const sysColor = systems[sysLabel] ?? '#6b7280';
      nodesSvg += `<text x="${n.cx.toFixed(0)}" y="${(n.cy + n.h / 2 - 8).toFixed(0)}" text-anchor="middle" font-size="9" font-weight="700" fill="${escapeXml(sysColor)}" font-family="${MONO_STACK}">${escapeXml(sysLabel)}</text>`;
    }

    if (n.cx - n.w / 2 < labelW + 6) {
      issues.push({ type: 'under-label', nodeId: n.id });
    }
  }

  for (let i = 0; i < nodeList.length; i++) {
    for (let j = i + 1; j < nodeList.length; j++) {
      const a = nodeList[i]!;
      const b = nodeList[j]!;
      if (Math.abs(a.cy - b.cy) < 60 && Math.abs(a.cx - b.cx) < (a.w + b.w) / 2 + 6) {
        issues.push({ type: 'node-overlap', node1: a.id, node2: b.id });
      }
    }
  }

  let headersSvg = '';
  let gridSvg = '';
  for (let i = 0; i <= config.rows.length; i++) {
    const y = top + i * rowH;
    gridSvg += `<line x1="0" y1="${y}" x2="${width}" y2="${y}" stroke="#e5e7eb"/>`;
  }
  for (const col of cols) {
    const ls = col.label.split('\n');
    const y0 = headerH / 2 + 5 - (ls.length - 1) * 9;
    headersSvg +=
      `<rect x="${col.x}" y="0" width="${col.width}" height="${headerH}" rx="4" fill="#f6d24a"/>` +
      '<text text-anchor="middle" font-size="14" font-weight="700" fill="#1a1a2e">' +
      ls
        .map((line, idx) => `<tspan x="${(col.x + col.width / 2).toFixed(0)}" y="${(y0 + idx * 18).toFixed(0)}">${escapeXml(line)}</tspan>`)
        .join('') +
      '</text>';
    gridSvg += `<rect x="${col.x}" y="${top}" width="${col.width}" height="${bottom - top}" fill="#fafafa"/>`;
  }

  let linesSvg = '';
  for (const line of config.lines ?? []) {
    const rowIdx = config.rows.indexOf(line.afterRow);
    if (rowIdx === -1) {
      throw new Error(`Blueprint line "${line.label}" references unknown afterRow "${line.afterRow}".`);
    }
    const y = top + (rowIdx + 1) * rowH;
    const color = line.color ?? '#0b6e6e';
    const badgeW = Math.round(14 + estimateTextWidth(line.label, 6.8));
    linesSvg +=
      `<line x1="${labelW}" y1="${y}" x2="${width}" y2="${y}" stroke="${escapeXml(color)}" stroke-width="2" stroke-dasharray="10 6"/>` +
      `<rect x="${labelW + 6}" y="${y - 9}" width="${badgeW}" height="18" rx="9" fill="${escapeXml(color)}"/>` +
      `<text x="${labelW + 13}" y="${y + 4}" font-size="10.5" font-weight="700" fill="#ffffff">${escapeXml(line.label)}</text>`;
  }

  let rowLabelsSvg =
    `<rect x="0" y="${top}" width="${labelW}" height="${bottom - top}" fill="#f3f4f6"/>` +
    `<line x1="${labelW}" y1="${top}" x2="${labelW}" y2="${bottom}" stroke="#d1d5db" stroke-width="1.4"/>`;
  for (let i = 0; i < config.rows.length; i++) {
    const ls = config.rows[i]!.split('\n');
    const y0 = rowCenterY(i) - (ls.length - 1) * 7 + 4;
    rowLabelsSvg +=
      '<text font-size="12.5" font-weight="700" fill="#1f2a5a">' +
      ls.map((line, idx) => `<tspan x="14" y="${(y0 + idx * 15).toFixed(0)}">${escapeXml(line)}</tspan>`).join('') +
      '</text>';
  }

  const markersSvg = Object.entries(arrowTypes)
    .filter(([key]) => usedArrowTypes.has(key))
    .map(
      ([key, spec]) =>
        `<marker id="m_${escapeXml(key)}" markerWidth="9" markerHeight="9" refX="7" refY="3.5" orient="auto" markerUnits="strokeWidth"><path d="M0,0 L7,3.5 L0,7 Z" fill="${escapeXml(spec.color)}"/></marker>`
    )
    .join('');

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width.toFixed(0)} ${height.toFixed(0)}" width="${width.toFixed(0)}" height="${height.toFixed(0)}" font-family="${FONT_STACK}" role="img" aria-label="${escapeXml(config.title)}">` +
    `<defs>${markersSvg}</defs>` +
    `<rect width="${width.toFixed(0)}" height="${height.toFixed(0)}" fill="#ffffff"/>` +
    `${gridSvg}${headersSvg}${linesSvg}${edgesSvg}${nodesSvg}${labelsSvg}${rowLabelsSvg}` +
    '</svg>';

  const arrowLegendLabel = locale === 'th' ? 'ลูกศร:' : 'Arrows:';
  const nodeLegendLabel = locale === 'th' ? 'กล่อง:' : 'Nodes:';
  const downloadLabel = locale === 'th' ? 'ดาวน์โหลด SVG' : 'Download SVG';

  const arrowLegendHtml = Array.from(usedArrowTypes)
    .map(key => {
      const spec = arrowTypes[key]!;
      const label = locale === 'th' ? spec.nameTh ?? spec.name ?? key : spec.name ?? spec.nameTh ?? key;
      const dash = spec.dash ? ` stroke-dasharray="${escapeXml(spec.dash)}"` : '';
      return `<span class="leg-item"><svg width="34" height="10" aria-hidden="true"><line x1="0" y1="5" x2="34" y2="5" stroke="${escapeXml(spec.color)}" stroke-width="2.4"${dash}/></svg>${escapeXml(label)}</span>`;
    })
    .join('');

  const nodeLegendHtml = Array.from(usedNodeStyles)
    .map(key => {
      const [fill, stroke] = styleFill[key]!;
      const labels = DEFAULT_STYLE_LABELS[key];
      const label = labels ? (locale === 'th' ? labels.th : labels.en) : key;
      return `<span class="leg-item"><span class="sw" style="background:${escapeXml(fill)};border-color:${escapeXml(stroke)}"></span>${escapeXml(label)}</span>`;
    })
    .join('');

  const notesHtml =
    config.notes && config.notes.length > 0
      ? `<section class="notes">${config.notes
          .map(n => `<p><b>${escapeXml(n.heading)}:</b> ${escapeXml(n.text)}</p>`)
          .join('')}</section>`
      : '';

  const subtitleHtml = config.subtitle ? `<p class="subtitle">${escapeXml(config.subtitle)}</p>` : '';

  const html = `<!DOCTYPE html>
<html lang="${locale}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeXml(config.title)}</title>
<style>
  :root {
    --paper-bg: #faf8f4;
    --paper-card: #ffffff;
    --paper-border: #dfd8cb;
    --ink: #1f2328;
    --muted: #59606a;
    --maroon: #7a1f2b;
    --teal: #0b6e6e;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    background: var(--paper-bg);
    color: var(--ink);
    font-family: ${FONT_STACK};
    padding: 24px 28px 48px;
  }
  .header {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 12px;
  }
  .title {
    margin: 0 0 4px;
    font-size: 24px;
    font-weight: 700;
    color: var(--maroon);
  }
  .subtitle {
    margin: 0;
    font-size: 14px;
    color: var(--muted);
  }
  .btn {
    background: var(--paper-card);
    color: var(--teal);
    border: 1px solid var(--teal);
    border-radius: 6px;
    padding: 6px 12px;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    font-family: inherit;
  }
  .btn:hover { background: #eef6f6; }
  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 10px 20px;
    margin: 8px 0 12px;
    font-size: 13px;
    align-items: center;
  }
  .leg-item {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .sw {
    display: inline-block;
    width: 14px;
    height: 14px;
    border-radius: 3px;
    border: 1.5px solid;
  }
  .wrap {
    overflow: auto;
    background: var(--paper-card);
    border: 1px solid var(--paper-border);
    border-radius: 8px;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.04);
  }
  .notes {
    margin-top: 14px;
    padding: 12px 16px;
    background: var(--paper-card);
    border: 1px solid var(--paper-border);
    border-radius: 8px;
    font-size: 13px;
    line-height: 1.65;
    max-width: 1200px;
  }
  .notes p { margin: 4px 0; }
  .notes b { color: var(--maroon); }
</style>
</head>
<body>
<div class="header">
  <div>
    <h1 class="title">${escapeXml(config.title)}</h1>
    ${subtitleHtml}
  </div>
  <button type="button" class="btn" id="download-svg">${escapeXml(downloadLabel)}</button>
</div>
<div class="legend"><b>${escapeXml(arrowLegendLabel)}</b>${arrowLegendHtml}</div>
<div class="legend"><b>${escapeXml(nodeLegendLabel)}</b>${nodeLegendHtml}</div>
<div class="wrap">${svg}</div>
${notesHtml}
<script>
document.getElementById('download-svg').addEventListener('click', function () {
  var svgEl = document.querySelector('.wrap svg');
  if (!svgEl) return;
  var blob = new Blob([svgEl.outerHTML], { type: 'image/svg+xml;charset=utf-8' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = 'service-blueprint.svg';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
});
</script>
</body>
</html>
`;

  return { html, svg, width: Math.round(width), height: Math.round(height), issues };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const check = args.includes('--check');
  const positional = args.filter(arg => arg !== '--check');
  if (positional.length < 2) {
    console.error('Usage: bun run scripts/render-blueprint.ts <config.json> <output.html> [--check]');
    process.exit(1);
  }
  const [configPath, outputPath] = positional as [string, string];
  const config = JSON.parse(readFileSync(configPath, 'utf8')) as BlueprintConfig;
  const result = renderBlueprint(config);
  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, result.html, 'utf8');
  console.log(`wrote ${outputPath} ${result.width}x${result.height} issues: ${JSON.stringify(result.issues)}`);
  if (check && result.issues.length > 0) {
    process.exit(1);
  }
}
