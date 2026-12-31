import type { CapsuleStyle, MetroLine, Station, StationMarker } from '../types';
import { contrastInk, darken, depthColor, mix, rgba } from '../lib/color';
import { growthAt, statusAt } from '../lib/lifecycle';
import { dist, perp, type Pt } from '../lib/geometry';
import type { StationGroup } from '../lib/network';
import {
  applyWorldTransform,
  inView,
  layerAlpha,
  visibleWorldRect,
  withScreenSpace,
  type DrawContext,
} from './context';
import { hatchPattern, mapFont, roundRectPath } from './theme';
import { legendLayout } from './legend';
import { TWIN_BAND, TWIN_GAUGE } from './network';

export const CAPSULE_H = 15;

function markerPath(ctx: CanvasRenderingContext2D, marker: StationMarker, r: number): void {
  ctx.beginPath();
  if (marker === 'circle') {
    ctx.arc(0, 0, r, 0, Math.PI * 2);
  } else if (marker === 'square') {
    const s = r * 0.94;
    roundRectPath(ctx, -s, -s, s * 2, s * 2, r * 0.32);
  } else if (marker === 'diamond') {
    ctx.moveTo(0, -r * 1.24);
    ctx.lineTo(r * 1.24, 0);
    ctx.lineTo(0, r * 1.24);
    ctx.lineTo(-r * 1.24, 0);
    ctx.closePath();
  } else {
    const spikes = 5;
    const outer = r * 1.3;
    const inner = r * 0.56;
    for (let i = 0; i < spikes * 2; i++) {
      const ang = (i * Math.PI) / spikes - Math.PI / 2;
      const rad = i % 2 === 0 ? outer : inner;
      const x = Math.cos(ang) * rad;
      const y = Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }
}

function groupColors(d: DrawContext, group: StationGroup): string[] {
  return group.stations.map((s) => d.net.lines.get(s.lineId)?.palette.base ?? '#9CA3AF');
}

/* ───────────────────── Точка входа: макро / микро ───────────────────── */

export function drawStations(d: DrawContext): void {
  const alpha = layerAlpha(d, 'stations');
  if (alpha <= 0) return;
  const visible = visibleWorldRect(d.view, 220);
  const micro = d.view.zoom >= d.style.macroZoom;
  if (micro) drawMicroStations(d, visible, alpha);
  else drawMacroStations(d, visible, alpha);
  drawTransferCorridors(d, visible, alpha);
}

/* ───────────────────── Макро-режим: маркеры и смарт-капсулы ───────────────────── */

function drawMacroStations(d: DrawContext, visible: ReturnType<typeof visibleWorldRect>, alpha: number): void {
  const { ctx } = d;
  ctx.save();
  applyWorldTransform(d);
  const scale = 1 / Math.max(0.55, Math.min(2.1, d.view.zoom));

  for (const group of d.net.groups) {
    const active = group.stations.filter((s) => statusAt(s.dates, d.year) !== 'hidden');
    if (active.length === 0) continue;
    if (!inView(visible, group.center, 140)) continue;
    const colors = groupColors(d, group);
    const hasActive = active.some((s) => statusAt(s.dates, d.year) === 'active');
    ctx.save();
    ctx.globalAlpha = alpha * (hasActive ? 1 : 0.72);
    const selId = d.selection?.kind === 'station' ? d.selection.id : null;
    const hovId = d.hover?.kind === 'station' ? d.hover.id : null;
    const selected = selId !== null && group.stations.some((s) => s.id === selId);
    const hovered = hovId !== null && group.stations.some((s) => s.id === hovId);

    if (group.stations.length > 1 && active.length > 1) {
      drawCapsule(d, group, colors, scale, selected, hovered);
    } else {
      for (const station of active) {
        const line = d.net.lines.get(station.lineId);
        if (!line || !line.visible) continue;
        const color = d.style.depthMode ? depthColor(station.depth) : line.palette.base;
        const status = statusAt(station.dates, d.year);
        const grow = growthAt(station.dates, d.year);
        const r = (status === 'active' ? 5.0 : 4.3) * scale * (0.55 + 0.45 * grow);
        ctx.save();
        ctx.translate(station.pos.x, station.pos.y);
        if (line.glow > 0.05 && status === 'active') {
          ctx.shadowColor = rgba(color, 0.6 * Math.min(1.4, line.glow) * d.style.glowIntensity);
          ctx.shadowBlur = 14 * line.glow * Math.max(0.5, d.style.glowIntensity);
        }
        markerPath(ctx, station.marker, r);
        ctx.fillStyle = d.style.ground;
        ctx.fill();
        ctx.shadowBlur = 0;
        markerPath(ctx, station.marker, r);
        ctx.lineWidth = 2.4 * scale;
        ctx.strokeStyle = color;
        if (status === 'construction') ctx.setLineDash([2.6 * scale, 2.2 * scale]);
        ctx.stroke();
        ctx.setLineDash([]);
        markerPath(ctx, station.marker, r * 0.4);
        ctx.fillStyle = status === 'active' ? color : mix(color, d.style.ground, 0.55);
        ctx.fill();
        if (group.stations.length > 1) {
          ctx.beginPath();
          ctx.arc(0, 0, r + 3.6 * scale, 0, Math.PI * 2);
          ctx.strokeStyle = rgba('#F3F4F6', 0.32);
          ctx.lineWidth = 1.1 * scale;
          ctx.stroke();
        }
        ctx.restore();
      }
    }
    if (selected || hovered) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(group.center.x, group.center.y, 21 * scale + 4, 0, Math.PI * 2);
      ctx.strokeStyle = selected ? 'rgba(243,244,246,0.95)' : 'rgba(243,244,246,0.4)';
      ctx.lineWidth = 1.6 / d.view.zoom;
      ctx.setLineDash(selected ? [5 / d.view.zoom, 4 / d.view.zoom] : []);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }
  ctx.restore();
}

function drawCapsule(
  d: DrawContext,
  group: StationGroup,
  colors: string[],
  scale: number,
  selected: boolean,
  hovered: boolean,
): void {
  const { ctx } = d;
  const style: CapsuleStyle = group.capsuleStyle ?? 'dots';
  const count = colors.length;
  const length = (CAPSULE_H + (count - 1) * 10.5) * scale;
  const height = CAPSULE_H * scale;
  ctx.save();
  ctx.translate(group.center.x, group.center.y);
  ctx.rotate(group.angle);

  const shell = () => roundRectPath(ctx, -length / 2, -height / 2, length, height, height / 2);

  if (style === 'dumbbell') {
    ctx.fillStyle = 'rgba(224,228,236,0.16)';
    shell();
    ctx.fill();
    for (const sign of [-1, 1]) {
      ctx.beginPath();
      ctx.arc((sign * length) / 2, 0, height * 0.6, 0, Math.PI * 2);
      ctx.fillStyle = '#E7EAF1';
      ctx.fill();
    }
    colors.forEach((c, i) => {
      const sign = i % 2 === 0 ? -1 : 1;
      ctx.beginPath();
      ctx.arc((sign * length) / 2, 0, height * 0.32, 0, Math.PI * 2);
      ctx.fillStyle = c;
      ctx.fill();
    });
  } else {
    if (style === 'gradient') {
      const grad = ctx.createLinearGradient(-length / 2, 0, length / 2, 0);
      colors.forEach((c, i) => grad.addColorStop(count === 1 ? 0 : i / (count - 1), mix(c, '#FFFFFF', 0.16)));
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = '#E7EAF1';
    }
    if (d.style.glowIntensity > 0.05) {
      ctx.shadowColor = rgba(colors[0], 0.4 * d.style.glowIntensity);
      ctx.shadowBlur = 12 * d.style.glowIntensity;
    }
    shell();
    ctx.fill();
    ctx.shadowBlur = 0;
    colors.forEach((c, i) => {
      const x = -length / 2 + height / 2 + i * 10.5 * scale;
      ctx.beginPath();
      ctx.arc(count === 1 ? 0 : x, 0, height * 0.26, 0, Math.PI * 2);
      ctx.fillStyle = style === 'gradient' ? darken(c, 0.32) : c;
      ctx.fill();
    });
  }
  if (selected || hovered) {
    shell();
    ctx.strokeStyle = selected ? 'rgba(243,244,246,0.95)' : 'rgba(243,244,246,0.4)';
    ctx.lineWidth = 1.6 / d.view.zoom;
    ctx.setLineDash(selected ? [5 / d.view.zoom, 4 / d.view.zoom] : []);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}

/* ───────────────────── Микро-режим: архитектурный план станции ───────────────────── */

interface HallLayout {
  width: number;
  tracks: number[];
  platforms: Array<{ offset: number; width: number }>;
}

function layoutFor(station: Station): HallLayout {
  switch (station.platformType) {
    case 'cross-B':
      return {
        width: 27,
        tracks: [-13.4, -4.6, 4.6, 13.4],
        platforms: [
          { offset: -9, width: 7 },
          { offset: 9, width: 7 },
        ],
      };
    case 'cross-A':
      return { width: 16, tracks: [-6.8, 6.8], platforms: [{ offset: 0, width: 8 }] };
    case 'side':
      return {
        width: 25,
        tracks: [-4.2, 4.2],
        platforms: [
          { offset: -9.6, width: 6.4 },
          { offset: 9.6, width: 6.4 },
        ],
      };
    default:
      return { width: 16, tracks: [-TWIN_GAUGE, TWIN_GAUGE], platforms: [{ offset: 0, width: 7.4 }] };
  }
}

function drawHall(d: DrawContext, station: Station, line: MetroLine): void {
  const { ctx } = d;
  const layout = layoutFor(station);
  const grow = growthAt(station.dates, d.year);
  const len = Math.max(18, station.platformLength * Math.max(0.12, grow));
  const hallColor = mix(line.palette.hall, '#121316', 0.64);
  const construction = statusAt(station.dates, d.year) === 'construction';

  ctx.save();
  ctx.translate(station.pos.x, station.pos.y);
  ctx.rotate(station.angle);

  // Объём зала
  roundRectPath(ctx, -len / 2, -layout.width / 2, len, layout.width, Math.min(6, layout.width / 2.6));
  ctx.fillStyle = hallColor;
  ctx.fill();
  ctx.strokeStyle = rgba(line.palette.base, construction ? 0.4 : 0.62);
  ctx.lineWidth = 1.1;
  if (construction) ctx.setLineDash([5, 4]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Пути внутри зала
  for (const t of layout.tracks) {
    ctx.strokeStyle = rgba(line.palette.base, 0.92);
    ctx.lineWidth = station.platformType === 'cross-B' ? 2.8 : TWIN_BAND * 0.72;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(-len / 2 - 10, t);
    ctx.lineTo(len / 2 + 10, t);
    ctx.stroke();
  }

  // Платформы
  for (const p of layout.platforms) {
    const plen = len - 16;
    roundRectPath(ctx, -plen / 2, p.offset - p.width / 2, plen, p.width, 2);
    ctx.fillStyle = mix(line.palette.hall, '#F3F4F6', 0.52);
    ctx.fill();
    ctx.strokeStyle = rgba('#0B0C0E', 0.3);
    ctx.lineWidth = 0.8;
    ctx.stroke();
    // деления платформы
    ctx.strokeStyle = rgba('#0B0C0E', 0.3);
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    for (let x = -plen / 2 + 8; x < plen / 2 - 2; x += 9) {
      ctx.moveTo(x, p.offset - p.width / 2 + 1.2);
      ctx.lineTo(x, p.offset + p.width / 2 - 1.2);
    }
    ctx.stroke();
  }

  // Скрещивание путей у кросс-платформы типа А
  if (station.platformType === 'cross-A') {
    ctx.strokeStyle = rgba(line.palette.base, 0.75);
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-len / 2 - 10, -6.8);
    ctx.lineTo(len / 2 + 10, 6.8);
    ctx.moveTo(-len / 2 - 10, 6.8);
    ctx.lineTo(len / 2 + 10, -6.8);
    ctx.stroke();
  }

  // Горловины: плавное сведение путей тоннеля к путям зала
  const placement = d.net.placements.get(station.id);
  const seg = placement ? d.net.byId.get(placement.segId)?.seg : null;
  const tunnelRail = seg?.tunnelType === 'twin-6m' ? TWIN_GAUGE : 2.4;
  const outerTracks = layout.tracks.filter((t) => Math.abs(t) > tunnelRail + 0.4);
  if (outerTracks.length > 0) {
    for (const sign of [-1, 1]) {
      ctx.strokeStyle = rgba(line.palette.base, 0.6);
      ctx.lineWidth = station.platformType === 'cross-B' ? 2.2 : 1.6;
      ctx.beginPath();
      ctx.moveTo(sign * (len / 2 + 2), tunnelRail);
      ctx.lineTo(sign * (len / 2 + 2), -tunnelRail);
      for (const t of outerTracks) {
        ctx.moveTo(sign * (len / 2 + 2), t);
        ctx.lineTo(sign * (len / 2 + 20), t);
      }
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawMicroStations(
  d: DrawContext,
  visible: ReturnType<typeof visibleWorldRect>,
  alpha: number,
): void {
  const { ctx } = d;
  ctx.save();
  applyWorldTransform(d);
  ctx.globalAlpha = alpha;

  for (const group of d.net.groups) {
    const active = group.stations.filter((s) => statusAt(s.dates, d.year) !== 'hidden');
    if (active.length === 0) continue;
    if (!inView(visible, group.center, 260)) continue;
    for (const station of active) {
      const line = d.net.lines.get(station.lineId);
      if (!line || !line.visible) continue;
      drawHall(d, station, line);
    }
    if (group.stations.length > 1) drawInterchangeTicks(d, group);
    for (const station of active) {
      if (d.view.zoom < 1.4) continue;
      drawStationExits(d, station);
    }
  }
  ctx.restore();
}

function drawStationExits(d: DrawContext, station: Station): void {
  const line = d.net.lines.get(station.lineId);
  if (!line) return;
  const layout = layoutFor(station);
  const halfLen = station.platformLength / 2;
  const halfW = layout.width / 2;
  for (const exit of station.exits) {
    const dx = exit.pos.x - station.pos.x;
    const dy = exit.pos.y - station.pos.y;
    const ux = { x: Math.cos(station.angle), y: Math.sin(station.angle) };
    const uy = perp(ux);
    const along = dx * ux.x + dy * ux.y;
    const across = dx * uy.x + dy * uy.y;
    const insideAlong = Math.abs(along) < halfLen + 6;
    const insideAcross = Math.abs(across) < halfW + 4;
    if (insideAlong && insideAcross) continue; // выход встроен в объём станции
    const from = {
      x: station.pos.x + ux.x * Math.max(-halfLen, Math.min(halfLen, along)) + uy.x * Math.max(-halfW, Math.min(halfW, across)),
      y: station.pos.y + ux.y * Math.max(-halfLen, Math.min(halfLen, along)) + uy.y * Math.max(-halfW, Math.min(halfW, across)),
    };
    if (dist(from, exit.pos) > 60) continue;
    drawEscalator(d, from, exit.pos, line.palette.base);
    drawExit(d, exit, line);
  }
}

function drawEscalator(d: DrawContext, from: Pt, to: Pt, color: string): void {
  const { ctx } = d;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len < 3) return;
  const ang = Math.atan2(dy, dx);
  ctx.save();
  ctx.translate(from.x, from.y);
  ctx.rotate(ang);
  ctx.fillStyle = rgba(color, 0.18);
  roundRectPath(ctx, 0, -3.6, len, 7.2, 2);
  ctx.fill();
  ctx.strokeStyle = rgba(color, 0.5);
  ctx.lineWidth = 0.7;
  ctx.stroke();
  ctx.beginPath();
  for (let x = 4; x < len - 3; x += 3.4) {
    ctx.moveTo(x, -3);
    ctx.lineTo(x, 3);
  }
  ctx.strokeStyle = rgba('#0B0C0E', 0.55);
  ctx.lineWidth = 0.7;
  ctx.stroke();
  ctx.restore();
}

function drawExit(d: DrawContext, exit: Station['exits'][number], line: MetroLine): void {
  const { ctx } = d;
  ctx.save();
  ctx.translate(exit.pos.x, exit.pos.y);
  ctx.rotate(exit.angle);
  ctx.fillStyle = '#E7EAF1';
  roundRectPath(ctx, -4, -4, 8, 8, 1.6);
  ctx.fill();
  ctx.fillStyle = line.palette.base;
  ctx.beginPath();
  ctx.moveTo(-1.7, 1.4);
  ctx.lineTo(-1.7, -1.8);
  ctx.lineTo(2.2, -0.2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawInterchangeTicks(d: DrawContext, group: StationGroup): void {
  const { ctx } = d;
  ctx.save();
  for (const station of group.stations) {
    if (statusAt(station.dates, d.year) === 'hidden') continue;
    ctx.save();
    ctx.translate(station.pos.x, station.pos.y);
    ctx.rotate(station.angle);
    ctx.strokeStyle = 'rgba(243,244,246,0.16)';
    ctx.lineWidth = 0.9;
    ctx.setLineDash([3, 4]);
    roundRectPath(ctx, -station.platformLength / 2 - 7, -layoutFor(station).width / 2 - 7, station.platformLength + 14, layoutFor(station).width + 14, 8);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }
  ctx.restore();
}

/* ───────────────────── Переходы ───────────────────── */

function drawTransferCorridors(
  d: DrawContext,
  visible: ReturnType<typeof visibleWorldRect>,
  alpha: number,
): void {
  if (layerAlpha(d, 'exits') <= 0) return;
  const { ctx, project } = d;
  const micro = d.view.zoom >= d.style.macroZoom;
  ctx.save();
  applyWorldTransform(d);
  ctx.globalAlpha = alpha * (micro ? 0.95 : 0.6);
  for (const transfer of project.transfers) {
    const from = project.stations.find((s) => s.id === transfer.fromStationId);
    const to = project.stations.find((s) => s.id === transfer.toStationId);
    if (!from || !to) continue;
    if (statusAt(transfer.dates, d.year) === 'hidden') continue;
    if (!inView(visible, from.pos, 200)) continue;
    const d2 = dist(from.pos, to.pos);
    if (d2 < 0.5) continue;
    const ang = Math.atan2(to.pos.y - from.pos.y, to.pos.x - from.pos.x);
    const h = micro ? transfer.width : 5;
    ctx.save();
    ctx.translate((from.pos.x + to.pos.x) / 2, (from.pos.y + to.pos.y) / 2);
    ctx.rotate(ang);
    roundRectPath(ctx, -d2 / 2, -h / 2, d2, h, h / 2);
    ctx.fillStyle = micro ? 'rgba(232,235,241,0.2)' : 'rgba(232,235,241,0.5)';
    ctx.fill();
    if (micro) {
      const pattern = hatchPattern(ctx, 'rgba(243,244,246,0.26)', 'diagonal');
      if (pattern) {
        ctx.fillStyle = pattern;
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(243,244,246,0.32)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
}

/* ───────────────────── Подписи станций с защитой от наложений ───────────────────── */

export function drawStationLabels(d: DrawContext): void {
  const alpha = layerAlpha(d, 'labels');
  if (alpha <= 0 || !d.style.showStationLabels) return;
  const micro = d.view.zoom >= d.style.macroZoom;
  const visible = visibleWorldRect(d.view, 140);
  const size = Math.max(9, Math.min(16, d.style.labelSize + (micro ? 1 : 0)));
  const boxes: Array<{ x0: number; y0: number; x1: number; y1: number }> = [];
  const push = (x0: number, y0: number, x1: number, y1: number) => boxes.push({ x0, y0, x1, y1 });
  const free = (box: { x0: number; y0: number; x1: number; y1: number }, pad = 2.5) =>
    !boxes.some(
      (b) => box.x0 - pad < b.x1 && box.x1 + pad > b.x0 && box.y0 - pad < b.y1 && box.y1 + pad > b.y0,
    );

  if (d.style.legend.enabled && d.layers.legend.visible) {
    const legend = legendLayout(d.project, d.style, d.view, d.year);
    push(legend.x, legend.y, legend.x + legend.w, legend.y + legend.h);
  }
  if (d.style.showYearOverlay) push(d.view.width / 2 - 195, 44, d.view.width / 2 + 195, 140);

  const groups = [...d.net.groups]
    .filter((g) => g.stations.some((s) => statusAt(s.dates, d.year) !== 'hidden'))
    .filter((g) => inView(visible, g.center, 120))
    .sort((a, b) => b.stations.length - a.stations.length || a.center.y - b.center.y);

  withScreenSpace(d, (c) => {
    c.globalAlpha = alpha;
    c.font = mapFont(d.style.font, size, 600);

    for (const group of groups) {
      const sp = {
        x: group.center.x * d.view.zoom + d.view.panX,
        y: group.center.y * d.view.zoom + d.view.panY,
      };
      const capsule = group.stations.length > 1;
      const mr = capsule ? 16 : 9;
      push(sp.x - mr, sp.y - mr * 0.8, sp.x + mr, sp.y + mr * 0.8);
      if (micro) {
        const widest = Math.max(...group.stations.map((s) => layoutFor(s).width));
        const len = Math.max(...group.stations.map((s) => s.platformLength));
        push(sp.x - len / 2, sp.y - widest / 2, sp.x + len / 2, sp.y + widest / 2);
      }
    }

    for (const group of groups) {
      const active = group.stations.filter((s) => statusAt(s.dates, d.year) !== 'hidden');
      const text = active
        .map((s) => s.name)
        .filter((v, i, arr) => arr.indexOf(v) === i)
        .join(' ⇄ ');
      const isConstruction = active.every((s) => statusAt(s.dates, d.year) === 'construction');
      const sp = {
        x: group.center.x * d.view.zoom + d.view.panX,
        y: group.center.y * d.view.zoom + d.view.panY,
      };
      const horizontal = Math.abs(Math.cos(group.angle)) > Math.abs(Math.sin(group.angle));
      const w = c.measureText(text).width;
      const h = size + 1;
      const capsule = group.stations.length > 1;
      const widest = Math.max(...group.stations.map((s) => layoutFor(s).width));
      const longest = Math.max(...group.stations.map((s) => s.platformLength));
      const transverse = micro
        ? (widest / 2) * d.view.zoom + 14
        : (capsule ? 18 : 11);
      const longitudinal = micro
        ? Math.max((longest / 2) * d.view.zoom + 10, transverse)
        : (capsule ? 22 : 16);

      type Cand = {
        x: number;
        y: number;
        align: CanvasTextAlign;
        base: CanvasTextBaseline;
        box: { x0: number; y0: number; x1: number; y1: number };
      };
      const mk = (dx: number, dy: number, align: CanvasTextAlign, base: CanvasTextBaseline): Cand => {
        let x0 = sp.x + dx;
        let y0 = sp.y + dy;
        if (align === 'center') x0 -= w / 2;
        else if (align === 'right') x0 -= w;
        if (base === 'bottom') y0 -= h;
        else if (base === 'middle') y0 -= h / 2;
        return {
          x: sp.x + dx,
          y: sp.y + dy,
          align,
          base,
          box: { x0: x0 - 2, y0: y0 - 1, x1: x0 + w + 2, y1: y0 + h + 1 },
        };
      };
      const candidates: Candidate[] = [];
      candidatesFor(candidates, mk, { transverse, longitudinal }, horizontal);
      const chosen = candidates.find((cand) => free(cand.box)) ?? null;
      if (!chosen) continue;
      push(chosen.box.x0, chosen.box.y0, chosen.box.x1, chosen.box.y1);
      c.textAlign = chosen.align;
      c.textBaseline = chosen.base;
      c.lineJoin = 'round';
      c.lineWidth = 3.6;
      c.strokeStyle = rgba(d.style.ground, 0.94);
      c.strokeText(text, chosen.x, chosen.y);
      c.fillStyle = isConstruction ? '#9CA3AF' : d.style.labelColor;
      c.fillText(text, chosen.x, chosen.y);
    }
  });
}

type Candidate = {
  x: number;
  y: number;
  align: CanvasTextAlign;
  base: CanvasTextBaseline;
  box: { x0: number; y0: number; x1: number; y1: number };
};

function candidatesFor(
  out: Candidate[],
  mk: (dx: number, dy: number, align: CanvasTextAlign, base: CanvasTextBaseline) => Candidate,
  gap: { transverse: number; longitudinal: number },
  horizontal: boolean,
): void {
  if (horizontal) {
    out.push(mk(0, -gap.transverse, 'center', 'bottom'));
    out.push(mk(0, gap.transverse, 'center', 'top'));
    out.push(mk(gap.longitudinal + 4, 1, 'left', 'middle'));
    out.push(mk(-gap.longitudinal - 4, 1, 'right', 'middle'));
  } else {
    out.push(mk(gap.transverse + 4, 1, 'left', 'middle'));
    out.push(mk(-gap.transverse - 4, 1, 'right', 'middle'));
    out.push(mk(0, -gap.longitudinal, 'center', 'bottom'));
    out.push(mk(0, gap.longitudinal, 'center', 'top'));
  }
}

/* ───────────────────── Служебные подписи ───────────────────── */

export function drawStationSelectionHandles(d: DrawContext): void {
  const sel = d.selection;
  if (!sel || sel.kind !== 'station') return;
  const station = d.project.stations.find((s) => s.id === sel.id);
  if (!station) return;
  const { ctx } = d;
  ctx.save();
  applyWorldTransform(d);
  ctx.strokeStyle = 'rgba(243,244,246,0.85)';
  ctx.lineWidth = 1.2 / d.view.zoom;
  ctx.setLineDash([4 / d.view.zoom, 4 / d.view.zoom]);
  ctx.beginPath();
  ctx.arc(station.pos.x, station.pos.y, 16, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

export function capsuleColorForStation(d: DrawContext, station: Station): string {
  const line = d.net.lines.get(station.lineId);
  return line?.palette.capsule ?? '#1C1E22';
}

export const poorContrastInk = contrastInk;
