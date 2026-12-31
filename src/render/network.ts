import type { Station, TerminalPreset, TrackSegment } from '../types';
import { darken, depthColor, mix, rgba } from '../lib/color';
import { growthAt, statusAt } from '../lib/lifecycle';
import {
  dist,
  lerp,
  makePath,
  norm,
  offsetPath,
  perp,
  pointAt,
  slicePath,
  sub,
  type PolyPath,
  type Pt,
} from '../lib/geometry';
import {
  applyWorldTransform,
  inView,
  layerAlpha,
  visibleWorldRect,
  withScreenSpace,
  type DrawContext,
} from './context';
import { mapFont, roundRectPath, hatchPattern, polygonPath } from './theme';

export const TWIN_BAND = 4.2;
export const SHIELD_BAND = 9.2;
export const TWIN_GAUGE = 6.6;
const MICRO_ZOOM = 1.15;

export function isMicro(d: DrawContext, forStation?: Station): boolean {
  if (d.view.zoom >= MICRO_ZOOM) return true;
  if (forStation && d.selection?.kind === 'station' && d.selection.id === forStation.id) return true;
  if (forStation && d.selection?.kind === 'station') {
    const group = d.net.groupByStation.get(d.selection.id);
    if (group?.stations.some((s) => s.id === forStation.id)) return d.view.zoom > 0.72;
  }
  return false;
}

/* ───────────────────────────── ЗОНЫ ───────────────────────────── */

export function drawZones(d: DrawContext): void {
  const alpha = layerAlpha(d, 'zones');
  if (alpha <= 0) return;
  const { ctx, project } = d;
  ctx.save();
  applyWorldTransform(d);
  const visible = visibleWorldRect(d.view, 200);
  for (const zone of project.zones) {
    if (statusAt(zone.dates, d.year) === 'hidden' || zone.points.length < 3) continue;
    if (!zone.points.some((p) => inView(visible, p, 300))) continue;
    ctx.save();
    ctx.globalAlpha = alpha * (zone.opacity ?? 0.3);
    polygonPath(ctx, zone.points);
    ctx.fillStyle = zone.fill;
    ctx.fill();
    if (zone.hatch !== 'none') {
      const pattern = hatchPattern(ctx, rgba(zone.stroke, 0.55), zone.hatch);
      if (pattern) {
        ctx.fillStyle = pattern;
        ctx.fill();
      }
    }
    ctx.globalAlpha = alpha * 0.85;
    ctx.strokeStyle = rgba(zone.stroke, 0.7);
    ctx.lineWidth = 1.6 / d.view.zoom;
    ctx.setLineDash([9 / d.view.zoom, 7 / d.view.zoom]);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  withScreenSpace(d, (c) => {
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (const zone of project.zones) {
      if (statusAt(zone.dates, d.year) === 'hidden' || zone.points.length < 3) continue;
      const cx = zone.points.reduce((a, p) => a + p.x, 0) / zone.points.length;
      const cy = zone.points.reduce((a, p) => a + p.y, 0) / zone.points.length;
      if (!inView(visible, { x: cx, y: cy }, 100)) continue;
      if (d.project.depots.some((depot) => dist(depot.pos, { x: cx, y: cy }) < 96)) continue;
      const sx = cx * d.view.zoom + d.view.panX;
      const sy = cy * d.view.zoom + d.view.panY;
      c.font = mapFont(d.style.font, 10, 700);
      c.fillStyle = rgba(zone.stroke, 0.75);
      c.fillText(zone.name.toUpperCase(), sx, sy);
    }
  });
}

/* ───────────────────────────── ТОННЕЛИ ───────────────────────────── */

/** Полоса переменной ширины вдоль пути (для огибания островных платформ). */
function variableBand(
  path: PolyPath,
  offsetAt: (s: number) => number,
  band: number,
  sFrom = 0,
  sTo = path.total,
): Pt[] {
  const step = 4;
  const left: Pt[] = [];
  const right: Pt[] = [];
  const count = Math.max(2, Math.ceil((sTo - sFrom) / step));
  for (let i = 0; i <= count; i++) {
    const s = sFrom + (i / count) * (sTo - sFrom);
    const at = pointAt(path, s);
    const t = { x: Math.cos(at.angle), y: Math.sin(at.angle) };
    const n = perp(t);
    const off = offsetAt(s);
    left.push({ x: at.pos.x + n.x * (off + band / 2), y: at.pos.y + n.y * (off + band / 2) });
    right.push({ x: at.pos.x + n.x * (off - band / 2), y: at.pos.y + n.y * (off - band / 2) });
  }
  return [...left, ...right.reverse()];
}

function islandBumps(d: DrawContext, segId: string): Array<{ s: number; half: number; amp: number }> {
  const bumps: Array<{ s: number; half: number; amp: number }> = [];
  if (d.view.zoom < d.style.macroZoom) return bumps; // огибание видно только в микро-режиме
  for (const station of d.project.stations) {
    if (station.platformType !== 'island') continue;
    const pl = d.net.placements.get(station.id);
    if (!pl || pl.segId !== segId) continue;
    if (statusAt(station.dates, d.year) === 'hidden') continue;
    bumps.push({ s: pl.s, half: station.platformLength / 2 + 18, amp: 7 });
  }
  return bumps;
}

function gaugeWithBumps(base: number, s: number, bumps: Array<{ s: number; half: number; amp: number }>): number {
  let gauge = base;
  for (const b of bumps) {
    const t = Math.abs(s - b.s) / b.half;
    if (t < 1) {
      const smooth = 0.5 + 0.5 * Math.cos(Math.PI * Math.min(1, t));
      gauge = Math.max(gauge, base + b.amp * smooth);
    }
  }
  return gauge;
}

export function lineColorFor(d: DrawContext, seg: TrackSegment): { base: string; alt: string } {
  const line = d.net.lines.get(seg.lineId);
  if (!line) return { base: '#8B93A1', alt: '#6B7280' };
  if (d.style.depthMode) {
    const c = depthColor(seg.depth);
    return { base: c, alt: darken(c, 0.25) };
  }
  return { base: line.palette.base, alt: line.palette.sleeve };
}

export function drawTunnels(d: DrawContext): void {
  const alpha = layerAlpha(d, 'tunnels');
  if (alpha <= 0) return;
  const { ctx } = d;
  ctx.save();
  applyWorldTransform(d);
  const visible = visibleWorldRect(d.view, 220);
  const glow = d.style.glowIntensity;
  const sorted = [...d.net.segs].sort((a, b) => a.seg.level - b.seg.level);

  for (const geom of sorted) {
    const seg = geom.seg;
    if (!geom.line.visible) continue;
    if (!geom.center.some((p) => inView(visible, p, 260))) continue;
    const status = statusAt(seg.dates, d.year);
    if (status === 'hidden') continue;
    const colors = lineColorFor(d, seg);
    const line = d.net.lines.get(seg.lineId);
    const lineGlow = glow * (line?.glow ?? 1);
    const isMicroView = d.view.zoom >= d.style.macroZoom;
    const band = seg.tunnelType === 'shield-10m' ? SHIELD_BAND : TWIN_BAND;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Верхний уровень: подложка-касание, чтобы прорисовать разрыв нижнего пути
    if (seg.level > 0 && d.project.segments.some((s) => s.level < seg.level)) {
      ctx.strokeStyle = d.style.ground;
      ctx.lineWidth = band + 10;
      ctx.beginPath();
      ctx.moveTo(geom.center[0].x, geom.center[0].y);
      for (const p of geom.center) ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }

    if (status === 'construction' || status === 'closed') {
      const color = status === 'construction' ? line?.palette.construction ?? '#9CA3AF' : mix(colors.base, '#121316', 0.6);
      ctx.globalAlpha = alpha * (status === 'construction' ? 0.95 : 0.5);
      ctx.strokeStyle = color;
      ctx.lineWidth = seg.tunnelType === 'shield-10m' ? 5 : 3.4;
      ctx.setLineDash(status === 'construction' ? [11, 8] : [3, 7]);
      if (lineGlow > 0.05) {
        ctx.shadowColor = rgba(color, 0.45 * Math.min(1, lineGlow));
        ctx.shadowBlur = 12 * lineGlow;
      }
      ctx.beginPath();
      ctx.moveTo(geom.center[0].x, geom.center[0].y);
      for (const p of geom.center) ctx.lineTo(p.x, p.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
      continue;
    }

    // Активный участок: «прорастание» после открытия
    const g = growthAt(seg.dates, d.year);
    const sFrom = 0;
    const sTo = geom.centerPath.total * Math.min(1, Math.max(0.02, g));

    if (lineGlow > 0.04) {
      const zoomFactor = Math.min(2.1, Math.max(0.62, d.view.zoom));
      ctx.shadowColor = rgba(colors.base, Math.min(0.8, 0.5 * lineGlow));
      ctx.shadowBlur = 26 * lineGlow * zoomFactor;
    }

    if (seg.tunnelType === 'twin-6m') {
      const bumps = islandBumps(d, seg.id);
      const gaugeAt = (s: number) => gaugeWithBumps(TWIN_GAUGE, s, bumps);
      for (const sign of [-1, 1]) {
        const poly = variableBand(
          geom.centerPath,
          (s) => gaugeAt(s) * sign,
          band,
          sFrom,
          sTo,
        );
        polygonPath(ctx, poly);
        ctx.fillStyle = colors.base;
        ctx.fill();
      }
      ctx.shadowBlur = 0;
      // Внутренние рельсы в микро-режиме
      if (isMicroView && d.view.zoom > 1.8) {
        for (const sign of [-1, 1]) {
          const railPts = offsetPath(geom.centerPath, sign * (TWIN_GAUGE + band * 0.18));
          ctx.strokeStyle = rgba('#FFFFFF', 0.22);
          ctx.lineWidth = 0.7;
          ctx.beginPath();
          ctx.moveTo(railPts[0].x, railPts[0].y);
          for (const p of railPts) ctx.lineTo(p.x, p.y);
          ctx.stroke();
        }
      }
    } else {
      // Двухпутный тоннель-гильза 10 м
      const sleeve = variableBand(geom.centerPath, () => 0, band, sFrom, sTo);
      polygonPath(ctx, sleeve);
      ctx.fillStyle = colors.base;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = rgba('#000000', 0.28);
      ctx.lineWidth = 0.8;
      ctx.stroke();
      // два пути внутри гильзы
      for (const sign of [-1, 1]) {
        const rail = offsetPath(geom.centerPath, sign * band * 0.245);
        ctx.strokeStyle = rgba('#FFFFFF', isMicroView ? 0.4 : 0.28);
        ctx.lineWidth = isMicroView ? 1.2 : 1.0;
        ctx.beginPath();
        const cut = Math.max(1, Math.floor((rail.length - 1) * (sTo / geom.centerPath.total)));
        ctx.moveTo(rail[0].x, rail[0].y);
        for (let i = 1; i <= cut; i++) ctx.lineTo(rail[i].x, rail[i].y);
        ctx.stroke();
      }
    }

    // Сварка узлов (разветвления, вилки)
    ctx.shadowBlur = 0;
    const weld = (p: Pt) => {
      ctx.beginPath();
      ctx.arc(p.x, p.y, (band / 2) * (seg.tunnelType === 'shield-10m' ? 1.05 : 1.15), 0, Math.PI * 2);
      ctx.fillStyle = colors.base;
      ctx.fill();
    };
    if (geom.junctionStart && g >= 0.999) weld(geom.centerPath.pts[0]);
    if (geom.junctionEnd && g >= 0.999) weld(geom.centerPath.pts[geom.centerPath.pts.length - 1]);
    ctx.restore();
  }
  ctx.restore();
}

/* ───────────────────────────── ССВ ───────────────────────────── */

export function drawSSVs(d: DrawContext): void {
  const alpha = layerAlpha(d, 'terminals');
  if (alpha <= 0) return;
  const { ctx, project } = d;
  ctx.save();
  applyWorldTransform(d);
  const visible = visibleWorldRect(d.view, 160);
  for (const ssv of project.ssvs) {
    const status = statusAt(ssv.dates, d.year);
    if (status === 'hidden') continue;
    if (!ssv.points.some((p) => inView(visible, p, 200))) continue;
    const fromLine = d.net.lines.get(ssv.fromLineId);
    const toLine = d.net.lines.get(ssv.toLineId);
    const color = mix(fromLine?.palette.base ?? '#8B93A1', toLine?.palette.base ?? '#8B93A1', 0.5);
    const pts = ssv.points;
    ctx.save();
    ctx.globalAlpha = alpha * (status === 'construction' ? 0.6 : 0.85);
    ctx.strokeStyle = mix(color, '#0B0C0E', 0.35);
    ctx.lineWidth = status === 'construction' ? 2.6 : 3.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash(status === 'construction' ? [6, 7] : [12, 7]);
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
    ctx.setLineDash([]);
    // конечные ромбы
    ctx.fillStyle = mix(color, '#FFFFFF', 0.25);
    for (const p of [pts[0], pts[pts.length - 1]]) {
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 3.6);
      ctx.lineTo(p.x + 3.6, p.y);
      ctx.lineTo(p.x, p.y + 3.6);
      ctx.lineTo(p.x - 3.6, p.y);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();

  if (d.view.zoom > 0.85) {
    withScreenSpace(d, (c) => {
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = mapFont(d.style.font, 9, 600);
      for (const ssv of project.ssvs) {
        if (statusAt(ssv.dates, d.year) === 'hidden') continue;
        const mid = ssv.points[Math.floor(ssv.points.length / 2)];
        if (!inView(visible, mid, 120)) continue;
        const sx = mid.x * d.view.zoom + d.view.panX;
        const sy = mid.y * d.view.zoom + d.view.panY;
        c.fillStyle = 'rgba(156,163,175,0.85)';
        c.fillText(ssv.name, sx, sy - 12);
      }
    });
  }
}

/* ───────────────────────────── ТУПИКИ ───────────────────────────── */

function drawCrossover(ctx: CanvasRenderingContext2D, at: Pt, dir: Pt, gauge: number, color: string, span: number): void {
  const n = perp(dir);
  const a1 = { x: at.x + n.x * gauge, y: at.y + n.y * gauge };
  const a2 = { x: at.x + n.x * gauge - dir.x * span, y: at.y + n.y * gauge - dir.y * span };
  const b1 = { x: at.x - n.x * gauge, y: at.y - n.y * gauge };
  const b2 = { x: at.x - n.x * gauge - dir.x * span, y: at.y - n.y * gauge - dir.y * span };
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.moveTo(a1.x, a1.y);
  ctx.lineTo(b2.x, b2.y);
  ctx.moveTo(b1.x, b1.y);
  ctx.lineTo(a2.x, a2.y);
  ctx.stroke();
}

function drawBuffer(ctx: CanvasRenderingContext2D, at: Pt, dir: Pt, color: string): void {
  const n = perp(dir);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(at.x + n.x * 4.4, at.y + n.y * 4.4);
  ctx.lineTo(at.x - n.x * 4.4, at.y - n.y * 4.4);
  ctx.stroke();
}

export function drawTerminals(d: DrawContext): void {
  const alpha = layerAlpha(d, 'terminals');
  if (alpha <= 0) return;
  const { ctx, project } = d;
  ctx.save();
  applyWorldTransform(d);
  const visible = visibleWorldRect(d.view, 160);
  for (const term of project.terminals) {
    const geom = d.net.byId.get(term.segmentId);
    if (!geom) continue;
    const status = statusAt(term.dates, d.year);
    if (status === 'hidden') continue;
    const line = d.net.lines.get(term.lineId);
    if (!line || !line.visible) continue;
    const reversed = term.atEnd === 'end';
    const path = geom.centerPath;
    const end = pointAt(path, reversed ? path.total : 0);
    const dir = { x: Math.cos(end.angle) * (reversed ? 1 : -1), y: Math.sin(end.angle) * (reversed ? 1 : -1) };
    if (!inView(visible, end.pos, 120)) continue;
    const color = mix(line.palette.base, '#FFFFFF', 0.18);
    ctx.save();
    ctx.globalAlpha = alpha * (status === 'construction' ? 0.6 : 1);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const preset: TerminalPreset = term.preset;
    const gauge = TWIN_GAUGE;
    const n = perp(dir);
    const stub = (offset: number, length: number) => {
      const start = { x: end.pos.x + n.x * offset, y: end.pos.y + n.y * offset };
      const stop = { x: start.x + dir.x * length, y: start.y + dir.y * length };
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      ctx.lineTo(stop.x, stop.y);
      ctx.stroke();
      drawBuffer(ctx, stop, dir, mix(color, '#FFFFFF', 0.4));
    };

    if (preset === 'scissors') {
      drawCrossover(ctx, end.pos, dir, gauge, color, 26);
      stub(gauge, 12);
      stub(-gauge, 12);
    } else if (preset === '3-switch') {
      drawCrossover(ctx, end.pos, dir, gauge, color, 22);
      stub(gauge, 30);
    } else {
      drawCrossover(ctx, end.pos, dir, gauge, color, 18);
      const back = { x: end.pos.x - dir.x * 30, y: end.pos.y - dir.y * 30 };
      drawCrossover(ctx, back, dir, gauge, color, 18);
      stub(gauge, 30);
      stub(-gauge + gauge * 2, 14);
    }
    ctx.restore();
  }
  ctx.restore();
}

/* ───────────────────────────── ДЕПО ───────────────────────────── */

export function drawDepots(d: DrawContext): void {
  const alpha = layerAlpha(d, 'depots');
  if (alpha <= 0) return;
  const { ctx, project } = d;
  ctx.save();
  applyWorldTransform(d);
  const visible = visibleWorldRect(d.view, 160);
  for (const depot of project.depots) {
    const status = statusAt(depot.dates, d.year);
    if (status === 'hidden') continue;
    if (!inView(visible, depot.pos, 220)) continue;
    const color = mix(d.net.lines.get(depot.lineIds[0])?.palette.base ?? '#8B93A1', '#C9CDD6', 0.45);
    const dir = { x: Math.cos(depot.angle), y: Math.sin(depot.angle) };
    const n = perp(dir);
    const tracks = Math.max(2, Math.min(12, depot.tracks));
    ctx.save();
    ctx.globalAlpha = alpha * (status === 'construction' ? 0.55 : 1);
    ctx.lineCap = 'round';

    // Корпус депо
    ctx.save();
    ctx.translate(depot.pos.x, depot.pos.y);
    ctx.rotate(depot.angle);
    ctx.fillStyle = '#191C21';
    roundRectPath(ctx, -50, -46, 108, 92, 7);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.09)';
    ctx.lineWidth = 1.1;
    ctx.stroke();
    // световые фонари кровли
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(-40, -26 + i * 26);
      ctx.lineTo(48, -26 + i * 26);
      ctx.stroke();
    }
    ctx.restore();

    // Веер путей поверх корпуса
    const throat = { x: depot.pos.x - dir.x * 74, y: depot.pos.y - dir.y * 74 };
    for (let i = 0; i < tracks; i++) {
      const spread = (i - (tracks - 1) / 2) * 10.5;
      const p1 = { x: depot.pos.x + n.x * spread - dir.x * 34, y: depot.pos.y + n.y * spread - dir.y * 34 };
      const p2 = { x: depot.pos.x + n.x * spread + dir.x * 44, y: depot.pos.y + n.y * spread + dir.y * 44 };
      ctx.strokeStyle = mix(color, '#0E1013', 0.35);
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(throat.x, throat.y);
      ctx.quadraticCurveTo(p1.x, p1.y, p2.x, p2.y);
      ctx.stroke();
      // отстой состава
      if (i % 2 === 0 && i / 2 < depot.stabledTrains) {
        const mid = lerp(p1, p2, 0.42);
        ctx.save();
        ctx.translate(mid.x, mid.y);
        ctx.rotate(depot.angle);
        ctx.fillStyle = rgba(color, 0.9);
        roundRectPath(ctx, -13, -2.6, 26, 5.2, 2.4);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.25)';
        roundRectPath(ctx, -10, -1.2, 20, 2.4, 1);
        ctx.fill();
        ctx.restore();
      }
    }
    // горловина
    ctx.strokeStyle = rgba('#FFFFFF', 0.16);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(throat.x, throat.y, 3.2, 0, Math.PI * 2);
    ctx.stroke();

    if (depot.active) {
      const pulse = 0.5 + 0.5 * Math.sin(d.time * 2);
      ctx.fillStyle = rgba('#6EE7A8', 0.3 + pulse * 0.45);
      ctx.beginPath();
      ctx.arc(depot.pos.x + dir.x * 4 + n.x * 34, depot.pos.y + dir.y * 4 + n.y * 34, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();

  withScreenSpace(d, (c) => {
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = mapFont(d.style.font, 10, 700);
    for (const depot of project.depots) {
      if (statusAt(depot.dates, d.year) === 'hidden') continue;
      if (!inView(visible, depot.pos, 150)) continue;
      const sx = depot.pos.x * d.view.zoom + d.view.panX;
      const sy = depot.pos.y * d.view.zoom + d.view.panY + 66;
      c.fillStyle = 'rgba(200,205,214,0.82)';
      c.fillText(depot.name, sx, sy);
    }
  });
}

/* ───────────────────────────── DRAFT ───────────────────────────── */

export function drawDraft(d: DrawContext): void {
  if (!d.draft || d.draft.points.length === 0) return;
  const { ctx } = d;
  ctx.save();
  applyWorldTransform(d);
  const pts = d.draft.points;
  ctx.strokeStyle = 'rgba(243,244,246,0.75)';
  ctx.lineWidth = 2 / d.view.zoom;
  ctx.setLineDash([8 / d.view.zoom, 6 / d.view.zoom]);
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (const p of pts) ctx.lineTo(p.x, p.y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#F3F4F6';
  for (const p of pts) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, 3 / d.view.zoom, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawSelectionForSegment(d: DrawContext): void {
  if (d.selection?.kind !== 'segment') return;
  const geom = d.net.byId.get(d.selection.id);
  if (!geom) return;
  const { ctx } = d;
  ctx.save();
  applyWorldTransform(d);
  ctx.strokeStyle = 'rgba(243,244,246,0.9)';
  ctx.lineWidth = 1.4 / d.view.zoom;
  ctx.setLineDash([6 / d.view.zoom, 5 / d.view.zoom]);
  ctx.beginPath();
  ctx.moveTo(geom.center[0].x, geom.center[0].y);
  for (const p of geom.center) ctx.lineTo(p.x, p.y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#F3F4F6';
  for (const p of geom.seg.points) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, 3.4 / Math.sqrt(d.view.zoom), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function pathSubset(points: Pt[]): Pt[] {
  if (points.length <= 2) return points;
  const path = makePath(points);
  return slicePath(path, 0, path.total * 0.5);
}

export function segmentDirectionAt(seg: TrackSegment, end: 'start' | 'end'): { pos: Pt; dir: Pt } {
  const pts = seg.points;
  if (end === 'start') {
    return { pos: pts[0], dir: norm(sub(pts[0], pts[1] ?? pts[0])) };
  }
  return {
    pos: pts[pts.length - 1],
    dir: norm(sub(pts[pts.length - 1], pts[pts.length - 2] ?? pts[pts.length - 1])),
  };
}

export function segmentLength(seg: TrackSegment): number {
  return makePath(seg.points).total;
}

export function setupGlow(ctx: CanvasRenderingContext2D, color: string, intensity: number): void {
  if (intensity <= 0.03) {
    ctx.shadowBlur = 0;
    return;
  }
  ctx.shadowColor = rgba(color, Math.min(0.8, 0.45 * intensity));
  ctx.shadowBlur = 15 * intensity;
}

export const stationDistance = dist;
