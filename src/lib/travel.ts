import type { Project } from '../types';
import type { NetworkModel } from './network';
import { buildRoutes } from './routes';
import { statusAt } from './lifecycle';

/**
 * Время в пути по схеме — «изохроны» как в MetroDreamin'.
 *
 * Считаем Дейкстру по станциям: перегон = длина / скорость + стоянка,
 * пересадка = переход между платформами. Всё в секундах, наружу — в минутах.
 */

/** 1 единица схемы ≈ 8.62 м (116 единиц на километр). */
const M_PER_UNIT = 1000 / 116;

/** Средняя маршрутная скорость метро, км/ч. */
export const RUN_SPEED_KMH = 41;
/** Стоянка на промежуточной станции, с. */
export const DWELL_SECONDS = 25;
/** Пересадка между платформами, с. */
export const TRANSFER_SECONDS = 180;

const SPEED_UNITS = RUN_SPEED_KMH / 3.6 / M_PER_UNIT;

export interface TravelResult {
  originId: string;
  originName: string;
  /** станция → минуты от начала */
  minutes: Map<string, number>;
  /** станция → число пересадок на пути */
  transfers: Map<string, number>;
  maxMinutes: number;
  stations: number;
  within: { m10: number; m15: number; m20: number; m30: number };
  /** сколько линий достижимо */
  lines: number;
}

interface Edge {
  to: string;
  seconds: number;
  transfer: boolean;
}

/** Активные на заданный год станции — по ним и считаем. */
function activeStations(project: Project, year: number): Set<string> {
  const set = new Set<string>();
  for (const st of project.stations) {
    if (statusAt(st.dates, year) === 'active') set.add(st.id);
  }
  return set;
}

export function travelTimes(
  project: Project,
  net: NetworkModel,
  year: number,
  originId: string,
): TravelResult | null {
  const origin = project.stations.find((s) => s.id === originId);
  if (!origin) return null;
  const active = activeStations(project, year);
  if (!active.has(originId)) active.add(originId);

  const graph = new Map<string, Edge[]>();
  const push = (from: string, to: string, seconds: number, transfer: boolean) => {
    const list = graph.get(from);
    const edge: Edge = { to, seconds, transfer };
    if (list) list.push(edge);
    else graph.set(from, [edge]);
  };

  // Перегоны: берём готовые маршруты (учитывают вилки и порядок станций)
  const routes = buildRoutes(project, net);
  for (const [lineId, lineRoutes] of routes) {
    if (!project.lines.find((l) => l.id === lineId)) continue;
    for (const route of lineRoutes) {
      const stops = route.stations.filter((s) => active.has(s.stationId));
      for (let i = 1; i < stops.length; i++) {
        const a = stops[i - 1];
        const b = stops[i];
        const ds = Math.abs(b.s - a.s);
        const seconds = ds / SPEED_UNITS + DWELL_SECONDS;
        push(a.stationId, b.stationId, seconds, false);
        push(b.stationId, a.stationId, seconds, false);
      }
    }
  }

  // Переходы: явные пересадочные связи плюс взаимные ссылки станций
  const linked = new Set<string>();
  for (const t of project.transfers) {
    push(t.fromStationId, t.toStationId, TRANSFER_SECONDS, true);
    push(t.toStationId, t.fromStationId, TRANSFER_SECONDS, true);
    linked.add(`${t.fromStationId}|${t.toStationId}`);
    linked.add(`${t.toStationId}|${t.fromStationId}`);
  }
  for (const st of project.stations) {
    for (const other of st.interchangeIds ?? []) {
      if (linked.has(`${st.id}|${other}`)) continue;
      push(st.id, other, TRANSFER_SECONDS, true);
      push(other, st.id, TRANSFER_SECONDS, true);
      linked.add(`${st.id}|${other}`);
    }
  }

  const time = new Map<string, number>();
  const hops = new Map<string, number>();
  const done = new Set<string>();
  time.set(originId, 0);
  hops.set(originId, 0);

  for (;;) {
    let best: string | null = null;
    let bestTime = Infinity;
    for (const [id, t] of time) {
      if (done.has(id)) continue;
      if (t < bestTime) {
        bestTime = t;
        best = id;
      }
    }
    if (!best) break;
    done.add(best);
    for (const edge of graph.get(best) ?? []) {
      if (!active.has(edge.to)) continue;
      const next = bestTime + edge.seconds;
      const prev = time.get(edge.to);
      if (prev === undefined || next < prev) {
        time.set(edge.to, next);
        hops.set(edge.to, (hops.get(best) ?? 0) + (edge.transfer ? 1 : 0));
      }
    }
  }

  const minutes = new Map<string, number>();
  const transfers = new Map<string, number>();
  let maxMinutes = 0;
  for (const [id, seconds] of time) {
    const m = seconds / 60;
    minutes.set(id, m);
    transfers.set(id, hops.get(id) ?? 0);
    if (m > maxMinutes) maxMinutes = m;
  }

  const countWithin = (limit: number) => {
    let n = 0;
    for (const m of minutes.values()) if (m <= limit) n += 1;
    return n;
  };
  const lines = new Set<string>();
  for (const id of minutes.keys()) {
    const st = project.stations.find((s) => s.id === id);
    if (st) lines.add(st.lineId);
  }

  return {
    originId,
    originName: origin.name,
    minutes,
    transfers,
    maxMinutes,
    stations: minutes.size,
    within: { m10: countWithin(10), m15: countWithin(15), m20: countWithin(20), m30: countWithin(30) },
    lines: lines.size,
  };
}

/** Цвет изохроны: зелёный у начала, тёплый к окраинам. */
export function travelColor(minutes: number, maxMinutes: number): string {
  const t = maxMinutes <= 0.01 ? 0 : Math.max(0, Math.min(1, minutes / maxMinutes));
  const hue = 152 - 152 * t * t;
  const light = 52 - 8 * t;
  return `hsl(${hue.toFixed(0)} 62% ${light.toFixed(0)}%)`;
}

export function formatMinutes(minutes: number): string {
  if (minutes < 1) return '0';
  if (minutes < 60) return String(Math.round(minutes));
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes - h * 60);
  return m === 0 ? `${h} ч` : `${h} ч ${m}`;
}
