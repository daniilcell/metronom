import type { Project, TrainState } from '../types';
import { statusAt } from './lifecycle';
import type { NetworkModel } from './network';
import { pointAt } from './geometry';
import { routeSegments, type LineRoute } from './routes';

export interface DepotRun {
  id: string;
  ssvId: string;
  s: number;
  dir: 1 | -1;
  speed: number;
  cars: number;
  lineId: string;
}

export interface SimSnapshot {
  trains: TrainState[];
  depotRuns: DepotRun[];
  running: number;
}

const DWELL_STATION = 1.5;
const DWELL_TERMINAL = 2.4;
/** Ускорение/замедление состава: ~1.15 м/с² в единицах схемы (1 ед ≈ 8.6 м). */
const ACCEL = 1.15 / (1000 / 116);
/** Минимальная доля от крейсерской скорости на подходе к платформе. */
const CREEP = 0.18;

/**
 * Симуляция движения составов: остановки в границах платформ,
 * оборачивание в тупиках, распределение по вилкам и выпуск из депо.
 */
export class TrainSim {
  private routes = new Map<string, LineRoute[]>();
  private trains: TrainState[] = [];
  depotRuns: DepotRun[] = [];
  private depotTimers = new Map<string, number>();
  private seed = 7;

  private net: NetworkModel;
  private project: Project;

  constructor(net: NetworkModel, project: Project, routes: Map<string, LineRoute[]>) {
    this.net = net;
    this.project = project;
    this.routes = routes;
    this.reset();
  }

  /** Обновление контекста без сброса составов (при редактировании проекта). */
  retarget(net: NetworkModel, project: Project, routes: Map<string, LineRoute[]>): void {
    this.net = net;
    this.project = project;
    this.routes = routes;
    const valid = new Set<string>();
    for (const list of routes.values()) for (const r of list) valid.add(r.id);
    this.trains = this.trains.filter((t) => valid.has(t.chainId));
  }

  private rand(): number {
    this.seed = (this.seed * 1664525 + 1013904223) % 4294967296;
    return this.seed / 4294967296;
  }

  reset(): void {
    this.trains = [];
    this.depotRuns = [];
    this.depotTimers = new Map();
    for (const line of this.project.lines) this.spawnForLine(line.id, true);
  }

  private pickRoute(lineId: string): LineRoute | null {
    const routes = this.routes.get(lineId);
    if (!routes || routes.length === 0) return null;
    const r = this.rand();
    let acc = 0;
    for (const route of routes) {
      acc += route.weight;
      if (r <= acc) return route;
    }
    return routes[routes.length - 1];
  }

  private spawnForLine(lineId: string, force = false): void {
    const line = this.project.lines.find((l) => l.id === lineId);
    if (!line) return;
    const routes = this.routes.get(lineId) ?? [];
    if (routes.length === 0) return;
    const activeLen = this.net.segs
      .filter((g) => g.seg.lineId === lineId)
      .reduce((acc, g) => acc + g.centerPath.total, 0);
    const desired = Math.max(1, Math.min(7, Math.round(activeLen / 420)));
    const existing = this.trains.filter((t) => t.lineId === lineId).length;
    if (!force && existing >= desired) return;
    const route = this.pickRoute(lineId);
    if (!route) return;
    this.trains.push({
      id: `train-${lineId}-${Math.round(this.rand() * 1e6)}`,
      lineId,
      chainId: route.id,
      s: this.rand() * route.length,
      dir: this.rand() > 0.5 ? 1 : -1,
      speed: 78,
      dwell: this.rand() * 2,
      cars: 5,
      branchBias: Math.round(this.rand() * 100),
    });
  }

  update(dt: number, year: number, speedScale: number, enabled: boolean): SimSnapshot {
    const activeLines = new Set(
      this.project.lines.filter((l) => statusAt(l.dates, year) === 'active').map((l) => l.id),
    );

    if (enabled) {
      for (const line of this.project.lines) {
        if (!activeLines.has(line.id)) {
          this.trains = this.trains.filter((t) => t.lineId !== line.id);
          continue;
        }
        this.spawnForLine(line.id);
      }
    }

    if (!enabled) {
      return { trains: [], depotRuns: [], running: 0 };
    }

    const routeIndex = new Map<string, LineRoute>();
    for (const routes of this.routes.values()) for (const r of routes) routeIndex.set(r.id, r);

    for (const train of this.trains) {
      const route = routeIndex.get(train.chainId);
      if (!route) continue;
      if (train.dwell > 0) {
        train.dwell -= dt;
        continue;
      }
      // Физика: разгон от платформы и торможение к следующей
      const vMax = train.speed * speedScale;
      const ahead = route.stations.find((st) =>
        train.dir > 0 ? st.s > train.s + 0.01 : st.s < train.s - 0.01,
      );
      const dNext = ahead
        ? Math.abs(ahead.s - train.s)
        : train.dir > 0
          ? Math.max(0, route.length - train.s)
          : Math.max(0, train.s);
      const lastS = route.stations.find((st) => st.stationId === train.lastStationId)?.s;
      const dSince = lastS === undefined ? 45 : Math.abs(train.s - lastS);
      const vTarget = Math.min(
        vMax,
        Math.sqrt(2 * ACCEL * dSince + 0.09 * vMax * vMax),
        Math.sqrt(2 * ACCEL * dNext) + 0.12 * vMax,
      );
      const speed = Math.max(CREEP * vMax, vTarget);
      const step = speed * dt * train.dir;
      const nextS = train.s + step;
      // Остановка в границах платформ
      const stationHit = route.stations.find((st) => {
        if (st.stationId === train.lastStationId) return false;
        return train.dir > 0 ? train.s < st.s && nextS >= st.s : train.s > st.s && nextS <= st.s;
      });
      if (stationHit) {
        train.s = stationHit.s;
        train.lastStationId = stationHit.stationId;
        train.dwell = DWELL_STATION;
        continue;
      }
      train.s = nextS;
      if (train.s >= route.length) {
        train.s = route.length;
        train.dir = -1;
        train.lastStationId = undefined;
        train.dwell = DWELL_TERMINAL;
      } else if (train.s <= 0) {
        train.s = 0;
        train.dir = 1;
        train.lastStationId = undefined;
        train.dwell = DWELL_TERMINAL;
      }
    }

    // Выпуск составов из депо по ССВ
    for (const depot of this.project.depots) {
      if (!depot.active || statusAt(depot.dates, year) !== 'active') continue;
      const ssv = this.project.ssvs.find((s) => s.depotId === depot.id);
      if (!ssv) continue;
      const timer = (this.depotTimers.get(depot.id) ?? 4) - dt;
      if (timer <= 0) {
        this.depotTimers.set(depot.id, 16 + this.rand() * 10);
        this.depotRuns.push({
          id: `depot-run-${Math.round(this.rand() * 1e6)}`,
          ssvId: ssv.id,
          s: 0,
          dir: 1,
          speed: 58,
          cars: 4,
          lineId: ssv.fromLineId,
        });
      } else {
        this.depotTimers.set(depot.id, timer);
      }
    }
    for (const run of this.depotRuns) {
      const ssv = this.project.ssvs.find((s) => s.id === run.ssvId);
      if (!ssv) continue;
      const path = this.ssvPath(ssv.points);
      run.s += run.speed * speedScale * dt;
      if (run.s > path.total + 30) run.s = -1e9;
    }
    this.depotRuns = this.depotRuns.filter((r) => r.s > -1e8);

    return { trains: this.trains, depotRuns: this.depotRuns, running: this.trains.length };
  }

  ssvPath(points: { x: number; y: number }[]) {
    const total = points.slice(1).reduce((acc, p, i) => acc + Math.hypot(p.x - points[i].x, p.y - points[i].y), 0);
    return { total };
  }

  /** Позиция поезда в мире и направление — для рендера змейки. */
  trainPose(train: TrainState): { pos: { x: number; y: number }; angle: number; route: LineRoute } | null {
    const routes = this.routes.get(train.lineId) ?? [];
    const route = routes.find((r) => r.id === train.chainId);
    if (!route) return null;
    const parts = routeSegments(this.net, route);
    let rest = train.s;
    for (const part of parts) {
      if (rest <= part.length || part === parts[parts.length - 1]) {
        const local = Math.min(part.length, Math.max(0, rest));
        const localS = part.reversed ? part.length - local : local;
        const at = pointAt(part.geom.centerPath, localS);
        return {
          pos: at.pos,
          angle: part.reversed ? at.angle + Math.PI : at.angle,
          route,
        };
      }
      rest -= part.length;
    }
    return null;
  }

  /** Все точки змейки (вагоны) вдоль маршрута. */
  snake(train: TrainState, carLen = 12, carGap = 3): Array<{ x: number; y: number; angle: number }> {
    const routes = this.routes.get(train.lineId) ?? [];
    const route = routes.find((r) => r.id === train.chainId);
    if (!route) return [];
    const parts = routeSegments(this.net, route);
    const out: Array<{ x: number; y: number; angle: number }> = [];
    const totalCars = train.cars;
    for (let i = 0; i < totalCars; i++) {
      const offset = train.dir > 0 ? -(i * (carLen + carGap)) : i * (carLen + carGap);
      const s = Math.max(0, Math.min(route.length, train.s + offset));
      let rest = s;
      for (const part of parts) {
        if (rest <= part.length || part === parts[parts.length - 1]) {
          const local = Math.min(part.length, Math.max(0, rest));
          const localS = part.reversed ? part.length - local : local;
          const at = pointAt(part.geom.centerPath, localS);
          out.push({ x: at.pos.x, y: at.pos.y, angle: part.reversed ? at.angle + Math.PI : at.angle });
          break;
        }
        rest -= part.length;
      }
    }
    return out;
  }
}
