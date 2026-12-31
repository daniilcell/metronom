import type { Project, Selection, StyleConfig } from '../types';
import { dist, nearestOnPath, pointInPolygon, type Pt } from './geometry';
import type { NetworkModel } from './network';
import { statusAt } from './lifecycle';
import { legendLayout } from '../render/legend';
import type { Viewport } from '../render/context';

export interface HitContext {
  project: Project;
  net: NetworkModel;
  view: Viewport;
  style: StyleConfig;
  year: number;
}

export function toWorld(view: Viewport, p: Pt): Pt {
  return { x: (p.x - view.panX) / view.zoom, y: (p.y - view.panY) / view.zoom };
}

/** Определение объекта под курсором с приоритетом мелких объектов. */
export function hitTest(h: HitContext, screen: Pt): Selection {
  const world = toWorld(h.view, screen);
  const tol = 12 / h.view.zoom;
  const { project, net } = h;

  // Станции
  let bestStation: { id: string; d: number } | null = null;
  for (const st of project.stations) {
    if (statusAt(st.dates, h.year) === 'hidden') continue;
    const d = dist(st.pos, world);
    if (d < Math.max(tol, 11 / h.view.zoom) && (!bestStation || d < bestStation.d)) {
      bestStation = { id: st.id, d };
    }
  }
  if (bestStation) return { kind: 'station', id: bestStation.id };

  // Тупики
  for (const term of project.terminals) {
    const geom = net.byId.get(term.segmentId);
    if (!geom) continue;
    if (statusAt(term.dates, h.year) === 'hidden') continue;
    const p = term.atEnd === 'end' ? geom.center[geom.center.length - 1] : geom.center[0];
    if (dist(p, world) < tol * 1.6) return { kind: 'terminal', id: term.id };
  }

  // Депо
  for (const depot of project.depots) {
    if (statusAt(depot.dates, h.year) === 'hidden') continue;
    if (dist(depot.pos, world) < 64) return { kind: 'depot', id: depot.id };
  }

  // Легенда
  if (h.style.legend.enabled) {
    const box = legendLayout(project, h.style, h.view, h.year);
    if (screen.x >= box.x && screen.x <= box.x + box.w && screen.y >= box.y && screen.y <= box.y + box.h) {
      return { kind: 'legend' };
    }
  }

  // ССВ
  for (const ssv of project.ssvs) {
    if (statusAt(ssv.dates, h.year) === 'hidden') continue;
    for (let i = 1; i < ssv.points.length; i++) {
      const near = nearestOnPath({ pts: ssv.points, cum: cumulative(ssv.points), total: 0 }, world);
      if (near.distance < tol) return { kind: 'ssv', id: ssv.id };
      void i;
    }
  }

  // Зоны (по убыванию площади — сверху меньшая)
  const zones = [...project.zones]
    .filter((z) => statusAt(z.dates, h.year) !== 'hidden' && z.points.length > 2)
    .sort((a, b) => area(a.points) - area(b.points));
  for (const zone of zones) {
    if (pointInPolygon(world, zone.points)) return { kind: 'zone', id: zone.id };
  }

  // Сегменты путей
  let bestSeg: { id: string; d: number } | null = null;
  for (const geom of net.segs) {
    const line = net.lines.get(geom.seg.lineId);
    if (!line || !line.visible) continue;
    if (statusAt(geom.seg.dates, h.year) === 'hidden') continue;
    const near = nearestOnPath(geom.centerPath, world);
    if (near.distance < tol * 1.2 && (!bestSeg || near.distance < bestSeg.d)) {
      bestSeg = { id: geom.seg.id, d: near.distance };
    }
  }
  if (bestSeg) return { kind: 'segment', id: bestSeg.id };

  return null;
}

function cumulative(points: Pt[]): number[] {
  const cum = [0];
  for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + dist(points[i - 1], points[i]));
  return cum;
}

function area(points: Pt[]): number {
  let a = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    a += (points[j].x + points[i].x) * (points[j].y - points[i].y);
  }
  return Math.abs(a / 2);
}

/** Поиск ближайшей точки на сети для привязки (станция, тупик, ССВ). */
export function snapToNetwork(
  net: NetworkModel,
  point: Pt,
  lineId?: string,
): { segId: string; s: number; pos: Pt; angle: number; distance: number } | null {
  let best: { segId: string; s: number; pos: Pt; angle: number; distance: number } | null = null;
  for (const geom of net.segs) {
    if (lineId && geom.seg.lineId !== lineId) continue;
    const near = nearestOnPath(geom.centerPath, point);
    if (!best || near.distance < best.distance) {
      best = { segId: geom.seg.id, s: near.s, pos: near.pos, angle: near.angle, distance: near.distance };
    }
  }
  return best;
}
