import type { DateRange, LifecycleStatus, Project, TrackSegment } from '../types';
import { dist } from './geometry';

export const PX_PER_KM = 116; // масштаб геопривязки: 116 единиц схемы = 1 км

export function statusAt(dates: DateRange, year: number): LifecycleStatus {
  const open = dates.open ?? null;
  const close = dates.close ?? null;
  const build = dates.build ?? (open !== null ? open - 1 : null);
  if (close !== null && year >= close) return 'closed';
  if (open !== null && year >= open) return 'active';
  if (build !== null && year >= build) return 'construction';
  return 'hidden';
}

/** Прогресс «прорастания» объекта после открытия (0..1). */
export function growthAt(dates: DateRange, year: number): number {
  const open = dates.open ?? null;
  if (open === null) return 1;
  if (year < open) return 0;
  return Math.min(1, (year - open) / 0.85);
}

export function constructionProgress(dates: DateRange, year: number): number {
  const open = dates.open ?? null;
  const build = dates.build ?? (open !== null ? open - 1 : null);
  if (open === null || build === null) return 0;
  if (year <= build) return 0;
  if (year >= open) return 1;
  return (year - build) / Math.max(0.001, open - build);
}

export function buildYear(dates: DateRange): number | null {
  return dates.build ?? (dates.open != null ? dates.open - 1 : null);
}

export function segmentLengthKm(seg: TrackSegment): number {
  let total = 0;
  for (let i = 1; i < seg.points.length; i++) total += dist(seg.points[i - 1], seg.points[i]);
  return total / PX_PER_KM;
}

export interface NetworkStats {
  stations: number;
  interchanges: number;
  lengthKm: number;
  lines: number;
  depots: number;
  underConstruction: number;
}

export function statsAt(project: Project, year: number): NetworkStats {
  const activeLines = project.lines.filter((l) => statusAt(l.dates, year) === 'active');
  const activeLineIds = new Set(activeLines.map((l) => l.id));
  const stations = project.stations.filter(
    (s) => activeLineIds.has(s.lineId) && statusAt(s.dates, year) === 'active',
  );
  const lengthPx = project.segments
    .filter((s) => activeLineIds.has(s.lineId) && statusAt(s.dates, year) === 'active')
    .reduce((acc, s) => acc + segmentLengthKm(s) * PX_PER_KM, 0);
  const interchange = new Set<string>();
  for (const t of project.transfers) {
    const a = project.stations.find((s) => s.id === t.fromStationId);
    const b = project.stations.find((s) => s.id === t.toStationId);
    if (a && b && activeLineIds.has(a.lineId) && activeLineIds.has(b.lineId)) interchange.add(a.id);
  }
  const underConstruction = project.stations.filter(
    (s) => activeLineIds.has(s.lineId) && statusAt(s.dates, year) === 'construction',
  ).length;
  return {
    stations: stations.length,
    interchanges: interchange.size,
    lengthKm: Math.round((lengthPx / PX_PER_KM) * 10) / 10,
    lines: activeLines.length,
    depots: project.depots.filter((d) => activeLineIds.has(d.lineIds[0]) && statusAt(d.dates, year) === 'active')
      .length,
    underConstruction,
  };
}

export function yearLabel(year: number): string {
  return String(Math.round(year));
}

export function rangeLabel(dates: DateRange): string {
  const parts: string[] = [];
  const b = buildYear(dates);
  if (b !== null) parts.push(`стр. ${b}`);
  if (dates.open != null) parts.push(`откр. ${dates.open}`);
  if (dates.close != null) parts.push(`закр. ${dates.close}`);
  return parts.join(' · ') || 'без дат';
}

/** Поиск года, в который происходят события — для аккуратной сетки таймлайна. */
export function eventYears(project: Project): number[] {
  const set = new Set<number>();
  for (const l of project.lines) collectYears(l.dates, set);
  for (const s of project.segments) collectYears(s.dates, set);
  for (const s of project.stations) collectYears(s.dates, set);
  for (const d of project.depots) collectYears(d.dates, set);
  return [...set].filter((y) => y >= project.yearMin && y <= project.yearMax).sort((a, b) => a - b);
}

function collectYears(d: DateRange, set: Set<number>) {
  if (d.build != null) set.add(d.build);
  if (d.open != null) set.add(d.open);
  if (d.close != null) set.add(d.close);
}

export function stationNameNow(project: Project, id: string, year: number): string {
  const s = project.stations.find((x) => x.id === id);
  if (!s) return '';
  return statusAt(s.dates, year) === 'active' ? s.name : statusAt(s.dates, year) === 'construction' ? s.name : '';
}
