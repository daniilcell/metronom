import { PX_PER_KM } from './lifecycle';
import type { Pt } from './geometry';

/**
 * Геопривязка схемы.
 *
 * Проекция — равнопромежуточная (достаточно точна в пределах города):
 * градус широты ≈ 111 132 м, градус долготы ≈ 111 320·cos(φ) м.
 * Единицы схемы подобраны так, чтобы весь город (≈22 км) занимал ~2 500 единиц:
 * 1 единица ≈ 8.6 м, 116 единиц ≈ 1 км.
 */
export type LonLat = [number, number];

/** Центр проекции по умолчанию — Канавино у Стрелки, середина застройки. */
export const DEFAULT_GEO_ORIGIN: LonLat = [43.965, 56.315];

let origin: LonLat = [...DEFAULT_GEO_ORIGIN];

/** Перенос начала координат: импортируемый город всегда ложится вокруг нуля. */
export function setGeoOrigin(ll: LonLat): void {
  origin = [ll[0], ll[1]];
}

export function getGeoOrigin(): LonLat {
  return [origin[0], origin[1]];
}

const UNITS_PER_M = PX_PER_KM / 1000;
const M_PER_DEG_LAT = 111132;

function mPerDegLon(): number {
  return 111320 * Math.cos((origin[1] * Math.PI) / 180);
}

/** Долгота/широта → мировые координаты схемы (ось Y вниз). */
export function geoToWorld(ll: LonLat): Pt {
  return {
    x: (ll[0] - origin[0]) * mPerDegLon() * UNITS_PER_M,
    y: -(ll[1] - origin[1]) * M_PER_DEG_LAT * UNITS_PER_M,
  };
}

/** Обратное преобразование: мировые координаты → долгота/широта. */
export function worldToGeo(p: Pt): LonLat {
  return [
    origin[0] + p.x / (mPerDegLon() * UNITS_PER_M),
    origin[1] - p.y / (M_PER_DEG_LAT * UNITS_PER_M),
  ];
}

/** Единицы схемы на градус долготы на широте проекции. */
export function unitsPerDegLon(): number {
  return mPerDegLon() * UNITS_PER_M;
}

/** Единицы схемы на градус широты. */
export function unitsPerDegLat(): number {
  return M_PER_DEG_LAT * UNITS_PER_M;
}

/** Широта/долгота → километры между точками (для подписей и статистики). */
export function geoKm(a: LonLat, b: LonLat): number {
  const dx = (a[0] - b[0]) * mPerDegLon();
  const dy = (a[1] - b[1]) * M_PER_DEG_LAT;
  return Math.hypot(dx, dy) / 1000;
}

/**
 * Лента по осевой линии — полигон реки заданной ширины (в метрах).
 * Строится из нормалей осевой, концы замыкаются полукругом.
 */
export function ribbon(path: LonLat[], widthMeters: number): Pt[] {
  const pts = path.map(geoToWorld);
  if (pts.length < 2) return pts;
  const half = (widthMeters * UNITS_PER_M) / 2;
  const left: Pt[] = [];
  const right: Pt[] = [];
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    let dx = next.x - prev.x;
    let dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;
    const nx = -dy;
    const ny = dx;
    left.push({ x: pts[i].x + nx * half, y: pts[i].y + ny * half });
    right.push({ x: pts[i].x - nx * half, y: pts[i].y - ny * half });
  }
  // Скруглённые торцы: несколько точек по дуге на каждом конце.
  const capPoints = (center: Pt, from: Pt, to: Pt): Pt[] => {
    const out: Pt[] = [];
    const a0 = Math.atan2(from.y - center.y, from.x - center.x);
    let a1 = Math.atan2(to.y - center.y, to.x - center.x);
    while (a1 - a0 > Math.PI) a1 -= Math.PI * 2;
    while (a0 - a1 > Math.PI) a1 += Math.PI * 2;
    for (let i = 1; i < 6; i++) {
      const a = a0 + ((a1 - a0) * i) / 6;
      out.push({ x: center.x + Math.cos(a) * half, y: center.y + Math.sin(a) * half });
    }
    return out;
  };
  const head = capPoints(pts[pts.length - 1], left[left.length - 1], right[right.length - 1]);
  const tail = capPoints(pts[0], right[0], left[0]);
  return [...left, ...head, ...right.reverse(), ...tail];
}

/** Ближайшая точка осевой по долготе/широте — для подписей рек. */
export function midpointOf(path: LonLat[]): Pt {
  return geoToWorld(path[Math.floor(path.length / 2)]);
}
