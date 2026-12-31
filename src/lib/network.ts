import type { CapsuleStyle, MetroLine, Project, Station, TrackSegment } from '../types';
import {
  boundsOf,
  dist,
  makePath,
  nearestOnPath,
  offsetPath,
  roundPolyline,
  type Bounds,
  type PolyPath,
  type Pt,
} from './geometry';

export const TWIN_GAUGE = 3.4; // полузазор между путями в 6-метровом тоннеле (world px)
export const SHIELD_HALF = 5.2; // полуширина гильзы 10-метрового тоннеля
export const BUNDLE_SPACING = 13;

export interface SegGeom {
  seg: TrackSegment;
  line: MetroLine;
  base: PolyPath; // ось без смещения пучка
  centerPath: PolyPath; // ось со смещением пучка
  center: Pt[];
  left: Pt[];
  right: Pt[];
  bundleOffset: number;
  junctionStart: boolean;
  junctionEnd: boolean;
}

export interface StationPlacement {
  station: Station;
  segId: string;
  s: number;
  angle: number;
}

export interface StationGroup {
  id: string;
  stations: Station[];
  primary: Station;
  center: Pt;
  capsuleStyle: CapsuleStyle;
  angle: number;
}

export interface NetworkModel {
  lines: Map<string, MetroLine>;
  segs: SegGeom[];
  byId: Map<string, SegGeom>;
  placements: Map<string, StationPlacement>;
  groups: StationGroup[];
  groupByStation: Map<string, StationGroup>;
  bounds: Bounds;
}

const nodeKey = (p: Pt): string => `${Math.round(p.x / 2)},${Math.round(p.y / 2)}`;

export function buildNetwork(project: Project): NetworkModel {
  const lines = new Map(project.lines.map((l) => [l.id, l]));
  const byId = new Map<string, SegGeom>();
  const segs: SegGeom[] = [];

  // Смещения внутри пучков: линии выстраиваются параллельно.
  const bundles = new Map<string, TrackSegment[]>();
  for (const seg of project.segments) {
    if (!seg.bundleId) continue;
    const list = bundles.get(seg.bundleId) ?? [];
    list.push(seg);
    bundles.set(seg.bundleId, list);
  }
  const bundleOffsetOf = new Map<string, number>();
  for (const list of bundles.values()) {
    list.forEach((seg, i) => {
      bundleOffsetOf.set(seg.id, (i - (list.length - 1) / 2) * BUNDLE_SPACING);
    });
  }

  // Степень узлов для определения примыканий (разветвлений).
  const degree = new Map<string, number>();
  for (const seg of project.segments) {
    if (seg.points.length < 2) continue;
    for (const p of [seg.points[0], seg.points[seg.points.length - 1]]) {
      const k = nodeKey(p);
      degree.set(k, (degree.get(k) ?? 0) + 1);
    }
  }

  for (const seg of project.segments) {
    const line = lines.get(seg.lineId);
    if (!line || seg.points.length < 2) continue;
    const rounded = roundPolyline(seg.points, seg.branchFrom ? 34 : 30, 12);
    const base = makePath(rounded);
    const offset = bundleOffsetOf.get(seg.id) ?? 0;
    const centerPts = offset === 0 ? rounded : offsetPath(base, offset);
    const centerPath = makePath(centerPts);
    const startKey = nodeKey(seg.points[0]);
    const endKey = nodeKey(seg.points[seg.points.length - 1]);
    const geom: SegGeom = {
      seg,
      line,
      base,
      centerPath,
      center: centerPts,
      left: offsetPath(centerPath, -TWIN_GAUGE),
      right: offsetPath(centerPath, TWIN_GAUGE),
      bundleOffset: offset,
      junctionStart: (degree.get(startKey) ?? 0) > 1,
      junctionEnd: (degree.get(endKey) ?? 0) > 1,
    };
    segs.push(geom);
    byId.set(seg.id, geom);
  }

  // Привязка станций к ближайшему сегменту своей линии.
  const placements = new Map<string, StationPlacement>();
  for (const station of project.stations) {
    let best: StationPlacement | null = null;
    let bestDistance = Infinity;
    for (const geom of segs) {
      if (geom.seg.lineId !== station.lineId) continue;
      const near = nearestOnPath(geom.centerPath, station.pos);
      if (near.distance < bestDistance) {
        bestDistance = near.distance;
        best = { station, segId: geom.seg.id, s: near.s, angle: near.angle };
        if (near.distance < 0.01) break;
      }
    }
    if (best) placements.set(station.id, best);
  }

  // Узлы пересадок → смарт-капсулы.
  const groups: StationGroup[] = [];
  const groupByStation = new Map<string, StationGroup>();
  const visited = new Set<string>();
  for (const station of project.stations) {
    if (visited.has(station.id)) continue;
    const cluster = [station];
    visited.add(station.id);
    const queue = [station];
    while (queue.length) {
      const cur = queue.shift()!;
      const linked = project.transfers
        .filter((t) => t.fromStationId === cur.id || t.toStationId === cur.id)
        .map((t) => project.stations.find((s) => s.id === (t.fromStationId === cur.id ? t.toStationId : t.fromStationId)))
        .filter((s): s is Station => Boolean(s));
      const nearby = project.stations.filter(
        (s) => !visited.has(s.id) && s.id !== cur.id && dist(s.pos, cur.pos) < 30,
      );
      for (const next of [...linked, ...nearby]) {
        if (visited.has(next.id)) continue;
        visited.add(next.id);
        cluster.push(next);
        queue.push(next);
      }
    }
    const primary = cluster.reduce((a, b) => (a.lineId <= b.lineId ? a : b));
    const center = {
      x: cluster.reduce((acc, s) => acc + s.pos.x, 0) / cluster.length,
      y: cluster.reduce((acc, s) => acc + s.pos.y, 0) / cluster.length,
    };
    const placement = placements.get(primary.id);
    const group: StationGroup = {
      id: primary.id,
      stations: cluster,
      primary,
      center,
      capsuleStyle: primary.capsuleStyle ?? 'dots',
      angle: placement?.angle ?? 0,
    };
    groups.push(group);
    for (const s of cluster) groupByStation.set(s.id, group);
  }

  const allPts: Pt[] = [];
  for (const g of segs) allPts.push(...g.center);
  for (const s of project.stations) allPts.push(s.pos);

  return {
    lines,
    segs,
    byId,
    placements,
    groups,
    groupByStation,
    bounds: boundsOf(allPts),
  };
}
