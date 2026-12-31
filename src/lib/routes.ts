import type { Project, TrackSegment } from '../types';
import { norm, sub, type Pt } from './geometry';
import type { NetworkModel } from './network';

export interface ChainPart {
  segId: string;
  reversed: boolean;
}

export interface RouteStation {
  stationId: string;
  name: string;
  s: number;
}

export interface LineRoute {
  id: string;
  lineId: string;
  chain: ChainPart[];
  length: number;
  stations: RouteStation[];
  branch: boolean;
  weight: number;
}

const nodeKey = (p: Pt): string => `${Math.round(p.x / 2)},${Math.round(p.y / 2)}`;

interface NodeIndex {
  byNode: Map<string, Array<{ seg: TrackSegment; atStart: boolean }>>;
}

function indexNodes(segments: TrackSegment[]): NodeIndex {
  const byNode = new Map<string, Array<{ seg: TrackSegment; atStart: boolean }>>();
  for (const seg of segments) {
    if (seg.points.length < 2) continue;
    const a = nodeKey(seg.points[0]);
    const b = nodeKey(seg.points[seg.points.length - 1]);
    (byNode.get(a) ?? byNode.set(a, []).get(a)!).push({ seg, atStart: true });
    (byNode.get(b) ?? byNode.set(b, []).get(b)!).push({ seg, atStart: false });
  }
  return { byNode };
}

function segEndDirection(seg: TrackSegment, atStart: boolean): Pt {
  if (atStart) {
    const a = seg.points[0];
    const b = seg.points[Math.min(1, seg.points.length - 1)];
    return norm(sub(a, b)); // наружу из узла
  }
  const a = seg.points[seg.points.length - 1];
  const b = seg.points[Math.max(0, seg.points.length - 2)];
  return norm(sub(a, b));
}

/** Построение маршрутов (цепочек сегментов) для каждой линии. */
export function buildRoutes(project: Project, net: NetworkModel): Map<string, LineRoute[]> {
  const result = new Map<string, LineRoute[]>();
  for (const line of project.lines) {
    const segs = net.segs.filter((g) => g.seg.lineId === line.id).map((g) => g.seg);
    if (segs.length === 0) continue;
    const { byNode } = indexNodes(segs);
    const known = new Map(segs.map((s) => [s.id, s]));
    const found: ChainPart[][] = [];

    const walk = (startSeg: TrackSegment, reversed: boolean): ChainPart[] => {
      const chain: ChainPart[] = [{ segId: startSeg.id, reversed }];
      const used = new Set<string>([startSeg.id]);
      let current = startSeg;
      let goingReverse = reversed;
      for (let guard = 0; guard < 200; guard++) {
        const exitNode = goingReverse
          ? nodeKey(current.points[0])
          : nodeKey(current.points[current.points.length - 1]);
        const outDir = (() => {
          // направление выхода из узла
          const a = goingReverse ? current.points[0] : current.points[current.points.length - 1];
          const b = goingReverse
            ? current.points[Math.min(1, current.points.length - 1)]
            : current.points[Math.max(0, current.points.length - 2)];
          return norm(sub(a, b));
        })();
        const options = (byNode.get(exitNode) ?? []).filter((o) => !used.has(o.seg.id));
        if (options.length === 0) {
          // кольцо: пытаемся замкнуть
          if (line.loop) {
            const close = (byNode.get(exitNode) ?? []).find((o) => o.seg.id === startSeg.id);
            if (close && chain.length > 1) break;
          }
          break;
        }
        let best: { seg: TrackSegment; atStart: boolean; score: number } | null = null;
        for (const opt of options) {
          const dir = segEndDirection(opt.seg, opt.atStart); // наружу
          const score = -(dir.x * outDir.x + dir.y * outDir.y);
          if (!best || score > best.score) best = { ...opt, score };
        }
        if (!best) break;
        used.add(best.seg.id);
        // Если входим в узел в начале сегмента — идём вперёд; иначе назад.
        const nextReversed = !best.atStart;
        chain.push({ segId: best.seg.id, reversed: nextReversed });
        current = known.get(best.seg.id) ?? best.seg;
        goingReverse = nextReversed;
      }
      return chain;
    };

    // Терминальные узлы (степень 1)
    const terminals: Array<{ seg: TrackSegment; atStart: boolean }> = [];
    for (const [key, list] of byNode) {
      if (list.length === 1) terminals.push(list[0]);
      void key;
    }
    for (const t of terminals) found.push(walk(t.seg, !t.atStart));
    if (found.length === 0) found.push(walk(segs[0], false));

    // Дедупликация по набору сегментов
    const seen = new Set<string>();
    const routes: LineRoute[] = [];
    for (const chain of found) {
      const key = [...new Set(chain.map((c) => c.segId))].sort().join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      const length = chain.reduce((acc, part) => acc + (net.byId.get(part.segId)?.centerPath.total ?? 0), 0);
      if (length < 2) continue;
      const stations: RouteStation[] = [];
      let acc = 0;
      for (const part of chain) {
        const geom = net.byId.get(part.segId);
        if (!geom) continue;
        const segLen = geom.centerPath.total;
        const segStations = project.stations.filter(
          (s) => s.lineId === line.id && net.placements.get(s.id)?.segId === part.segId,
        );
        for (const st of segStations) {
          const pl = net.placements.get(st.id);
          if (!pl) continue;
          stations.push({
            stationId: st.id,
            name: st.name,
            s: acc + (part.reversed ? segLen - pl.s : pl.s),
          });
        }
        acc += segLen;
      }
      stations.sort((a, b) => a.s - b.s);
      const branchParts = chain.filter((c) => {
        const s = known.get(c.segId);
        return Boolean(s?.branchFrom);
      });
      const branchRatio = branchParts.map((c) => known.get(c.segId)?.branchRatio ?? null).find((r) => r != null);
      routes.push({
        id: `${line.id}-route-${routes.length}`,
        lineId: line.id,
        chain,
        length,
        stations,
        branch: branchParts.length > 0,
        weight: branchParts.length > 0 && branchRatio != null ? Math.max(5, branchRatio) / 100 : 1,
      });
    }
    // нормализация весов
    const totalWeight = routes.reduce((a, r) => a + r.weight, 0) || 1;
    for (const r of routes) r.weight = r.weight / totalWeight;
    result.set(line.id, routes);
  }
  return result;
}

export function routeStationById(route: LineRoute, stationId: string): RouteStation | undefined {
  return route.stations.find((s) => s.stationId === stationId);
}

/** Собрать плоские сегменты маршрута с мировыми дистанциями — для рендера поездов. */
export function routeSegments(net: NetworkModel, route: LineRoute) {
  let acc = 0;
  return route.chain.map((part) => {
    const geom = net.byId.get(part.segId)!;
    const item = { geom, reversed: part.reversed, start: acc, length: geom.centerPath.total };
    acc += geom.centerPath.total;
    return item;
  });
}

