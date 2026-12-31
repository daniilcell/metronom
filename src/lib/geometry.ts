import type { Vec2 } from '../types';

export type Pt = Vec2;

export const add = (a: Pt, b: Pt): Pt => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });
export const mul = (a: Pt, k: number): Pt => ({ x: a.x * k, y: a.y * k });
export const len = (a: Pt): number => Math.hypot(a.x, a.y);
export const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);
export const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

export function norm(a: Pt): Pt {
  const l = len(a) || 1;
  return { x: a.x / l, y: a.y / l };
}

export function perp(a: Pt): Pt {
  return { x: -a.y, y: a.x };
}

export function rotate(a: Pt, ang: number): Pt {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return { x: a.x * c - a.y * s, y: a.x * s + a.y * c };
}

export const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
export const easeInOut = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

/** Скругление углов полилинии квадратичными кривыми (плавные радиусы пучков). */
export function roundPolyline(points: Pt[], radius = 26, samples = 10): Pt[] {
  if (points.length < 3 || radius <= 0) return points.slice();
  const out: Pt[] = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const p0 = points[i - 1];
    const p1 = points[i];
    const p2 = points[i + 1];
    const d0 = dist(p0, p1);
    const d1 = dist(p1, p2);
    const r = Math.min(radius, d0 * 0.5, d1 * 0.5);
    if (r < 0.5) {
      out.push(p1);
      continue;
    }
    const t0 = norm(sub(p0, p1));
    const t1 = norm(sub(p2, p1));
    const a = add(p1, mul(t0, r));
    const b = add(p1, mul(t1, r));
    for (let s = 0; s <= samples; s++) {
      const t = s / samples;
      // quadratic bezier a → p1 → b
      const x = (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * p1.x + t * t * b.x;
      const y = (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * p1.y + t * t * b.y;
      out.push({ x, y });
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

export interface PolyPath {
  pts: Pt[];
  cum: number[];
  total: number;
}

export function makePath(pts: Pt[]): PolyPath {
  const cum: number[] = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1], pts[i]));
  return { pts, cum, total: cum[cum.length - 1] || 0 };
}

/** Точка и направление на заданной дистанции от начала пути. */
export function pointAt(path: PolyPath, s: number): { pos: Pt; angle: number } {
  const total = path.total;
  const t = clamp(s, 0, total);
  const { pts, cum } = path;
  if (pts.length === 0) return { pos: { x: 0, y: 0 }, angle: 0 };
  if (pts.length === 1) return { pos: pts[0], angle: 0 };
  let i = 1;
  while (i < cum.length - 1 && cum[i] < t) i++;
  const a = pts[i - 1];
  const b = pts[i];
  const segLen = cum[i] - cum[i - 1] || 1;
  const k = (t - cum[i - 1]) / segLen;
  return {
    pos: { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k },
    angle: Math.atan2(b.y - a.y, b.x - a.x),
  };
}

/** Ближайшая точка на пути: используется для привязки станций и поездов. */
export function nearestOnPath(path: PolyPath, p: Pt): { s: number; distance: number; pos: Pt; angle: number } {
  let best = { s: 0, distance: Infinity, pos: path.pts[0] ?? p, angle: 0 };
  for (let i = 1; i < path.pts.length; i++) {
    const a = path.pts[i - 1];
    const b = path.pts[i];
    const ab = sub(b, a);
    const l2 = ab.x * ab.x + ab.y * ab.y || 1;
    const t = clamp(((p.x - a.x) * ab.x + (p.y - a.y) * ab.y) / l2, 0, 1);
    const pos = { x: a.x + ab.x * t, y: a.y + ab.y * t };
    const d = dist(pos, p);
    if (d < best.distance) {
      best = { s: path.cum[i - 1] + t * Math.sqrt(l2), distance: d, pos, angle: Math.atan2(ab.y, ab.x) };
    }
  }
  return best;
}

/** Параллельное смещение пути (miter с ограничением) — двухпутная модель. */
export function offsetPath(path: PolyPath, d: number): Pt[] {
  const { pts } = path;
  if (pts.length < 2 || d === 0) return pts.slice();
  const out: Pt[] = [];
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const t = norm(sub(next, prev));
    const n = perp(t);
    let scale = 1;
    if (i > 0 && i < pts.length - 1) {
      const t0 = norm(sub(pts[i], pts[i - 1]));
      const t1 = norm(sub(pts[i + 1], pts[i]));
      const cosHalf = Math.max(0.35, Math.sqrt(Math.max(0.05, (1 + t0.x * t1.x + t0.y * t1.y) / 2)));
      scale = 1 / cosHalf;
    }
    out.push({ x: pts[i].x + n.x * d * scale, y: pts[i].y + n.y * d * scale });
  }
  return out;
}

export function strokePath(ctx: CanvasRenderingContext2D, pts: Pt[]): void {
  if (pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
}

/** Кусок пути между дистанциями (для «прорастания» строящихся участков). */
export function slicePath(path: PolyPath, s0: number, s1: number): Pt[] {
  const a = clamp(Math.min(s0, s1), 0, path.total);
  const b = clamp(Math.max(s0, s1), 0, path.total);
  const out: Pt[] = [pointAt(path, a).pos];
  for (let i = 0; i < path.pts.length; i++) {
    if (path.cum[i] > a && path.cum[i] < b) out.push(path.pts[i]);
  }
  out.push(pointAt(path, b).pos);
  return out;
}

/** Пересечение двух отрезков (для визуальных разрывов на разноуровневых развязках). */
export function segmentIntersection(a1: Pt, a2: Pt, b1: Pt, b2: Pt): Pt | null {
  const d1 = sub(a2, a1);
  const d2 = sub(b2, b1);
  const den = d1.x * d2.y - d1.y * d2.x;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((b1.x - a1.x) * d2.y - (b1.y - a1.y) * d2.x) / den;
  const u = ((b1.x - a1.x) * d1.y - (b1.y - a1.y) * d1.x) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { x: a1.x + d1.x * t, y: a1.y + d1.y * t };
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function boundsOf(points: Pt[]): Bounds {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  if (!isFinite(minX)) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  return { minX, minY, maxX, maxY };
}

export function pointInPolygon(p: Pt, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

export function distanceToPolyline(p: Pt, pts: Pt[]): number {
  const path = makePath(pts);
  return nearestOnPath(path, p).distance;
}

/** Плавная кривая через точки (Catmull-Rom → кубические Безье), для зон и контуров. */
export function smoothClosed(points: Pt[], tension = 0.5, samples = 8): Pt[] {
  if (points.length < 3) return points.slice();
  const out: Pt[] = [];
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let s = 0; s < samples; s++) {
      const t = s / samples;
      const t2 = t * t;
      const t3 = t2 * t;
      const c1 = tension;
      out.push({
        x:
          0.5 *
          (2 * p1.x +
            (-p0.x + p2.x) * c1 * t +
            (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * c1 * t2 +
            (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * c1 * t3),
        y:
          0.5 *
          (2 * p1.y +
            (-p0.y + p2.y) * c1 * t +
            (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * c1 * t2 +
            (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * c1 * t3),
      });
    }
  }
  return out;
}

/** Прямоугольник вдоль направления (вагоны, платформы). */
export function orientedRect(center: Pt, angle: number, w: number, h: number): Pt[] {
  const ux = { x: Math.cos(angle), y: Math.sin(angle) };
  const uy = perp(ux);
  const hw = w / 2;
  const hh = h / 2;
  return [
    add(add(center, mul(ux, -hw)), mul(uy, -hh)),
    add(add(center, mul(ux, hw)), mul(uy, -hh)),
    add(add(center, mul(ux, hw)), mul(uy, hh)),
    add(add(center, mul(ux, -hw)), mul(uy, hh)),
  ];
}
