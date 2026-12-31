/* Headless-проверка рендера: гоняем полный кадр сцены на мок-контексте canvas. */
import { createDemoProject } from '../src/lib/demo';
import { buildNetwork } from '../src/lib/network';
import { buildRoutes } from '../src/lib/routes';
import { TrainSim } from '../src/lib/sim';
import { drawScene } from '../src/render/scene';
import type { DrawContext } from '../src/render/context';
import { statusAt, statsAt } from '../src/lib/lifecycle';
import { buildExits } from '../src/lib/exits';
import { pointAt } from '../src/lib/geometry';
import { travelTimes } from '../src/lib/travel';

interface Call {
  fn: string;
  args: unknown[];
}

function makeCtx() {
  const calls: Call[] = [];
  const gradient = { addColorStop: () => undefined };
  const pattern = { setTransform: () => undefined };
  const handler: ProxyHandler<Record<string, unknown>> = {
    get(target, prop: string) {
      if (prop in target) return target[prop];
      if (prop === 'measureText') return () => ({ width: 42 });
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') return () => gradient;
      if (prop === 'createPattern') return () => pattern;
      if (prop === 'canvas') return { width: 1600, height: 900 };
      const fn = (...args: unknown[]) => {
        for (const a of args) {
          if (typeof a === 'number' && !Number.isFinite(a)) {
            throw new Error(`NaN в ctx.${prop}()`);
          }
        }
        calls.push({ fn: prop, args });
      };
      target[prop] = fn;
      return fn;
    },
    set(target, prop: string, value) {
      target[prop] = value;
      return true;
    },
  };
  return { ctx: new Proxy({} as Record<string, unknown>, handler) as unknown as CanvasRenderingContext2D, calls };
}

// Мок DOM для штриховок
const fakeCanvas = {
  width: 10,
  height: 10,
  getContext: () => makeCtx().ctx,
};
(globalThis as unknown as { document: unknown }).document = {
  createElement: () => fakeCanvas,
};

const project = createDemoProject();
const net = buildNetwork(project);
const routes = buildRoutes(project, net);
const sim = new TrainSim(net, project, routes);

const { ctx, calls } = makeCtx();
const layers = Object.fromEntries(project.layers.map((l) => [l.id, l]));

for (const year of [1986, 1993, 2006, 2012, 2019, 2026, 2028]) {
  const snapshot = sim.update(0.4, year, 1, true);
  for (const zoom of [0.55, 1.4, 2.6]) {
    const d: DrawContext = {
      ctx,
      project,
      net,
      view: { width: 1600, height: 900, zoom, panX: 1600 / 2, panY: 900 / 2 },
      style: project.style,
      layers: layers as never,
      selection: { kind: 'station', id: project.stations[4].id },
      hover: { kind: 'segment', id: project.segments[1].id },
      year,
      trains: snapshot.trains,
      sim,
      draft: { kind: 'line', points: [{ x: 0, y: 0 }, { x: 100, y: 40 }] },
      dpr: 1,
      time: year,
      interactive: true,
    };
    drawScene(d);
  }
}

/* Проверки */
const report: string[] = [];
report.push(`сегментов: ${project.segments.length}, станций: ${project.stations.length}`);
report.push(`маршрутов по линиям: ${[...routes.entries()].map(([id, r]) => `${id}:${r.length}`).join(', ')}`);
for (const [id, list] of routes) {
  for (const r of list) {
    if (!Number.isFinite(r.length) || r.length <= 0) throw new Error(`маршрут ${id} без длины`);
    for (const st of r.stations) {
      if (!Number.isFinite(st.s)) throw new Error(`станция ${st.name} без дистанции`);
      if (st.s < -0.01 || st.s > r.length + 0.01) throw new Error(`станция ${st.name} вне маршрута`);
    }
  }
}
const activeLines = project.lines.map((l) => `${l.code}@${l.dates.open}`);
report.push(`линии: ${activeLines.join(', ')}`);

// станции должны лежать на своих путях
let maxOffset = 0;
for (const st of project.stations) {
  const pl = net.placements.get(st.id);
  if (!pl) throw new Error(`станция ${st.name} не привязана к пути`);
  const geom = net.byId.get(pl.segId)!;
  const at = pointAt(geom.centerPath, pl.s);
  const offset = Math.hypot(at.pos.x - st.pos.x, at.pos.y - st.pos.y);
  if (!Number.isFinite(offset)) throw new Error(`станция ${st.name} вне геометрии`);
  maxOffset = Math.max(maxOffset, offset);
}
if (maxOffset > 2) throw new Error(`станция смещена с оси на ${maxOffset.toFixed(2)} px`);
report.push(`макс. отклонение станции от оси: ${maxOffset.toFixed(2)} px`);
report.push(`групп узлов: ${net.groups.length}, капсул: ${net.groups.filter((g) => g.stations.length > 1).length}`);

for (const year of [1985, 1993, 2019, 2026]) {
  const s = statsAt(project, year);
  report.push(`${year}: станций ${s.stations}, ${s.lengthKm.toFixed(1)} км, линий ${s.lines}, узлов ${s.interchanges}`);
}

for (const line of project.lines) {
  const status = statusAt(line.dates, 2026);
  if (status !== 'active') throw new Error(`линия ${line.name} не активна в 2026`);
}
const construction = project.segments.filter((s) => statusAt(s.dates, 2026) === 'construction');
report.push(`строящихся участков в 2026: ${construction.length}`);

const exits = buildExits({ x: 0, y: 0 }, 0, 'double-street-double', 'TEST', (() => { let i = 0; return () => `e${i++}`; })());
report.push(`выходов в шаблоне «двойной дубль»: ${exits.length}`);

const draws = calls.reduce<Record<string, number>>((acc, c) => {
  acc[c.fn] = (acc[c.fn] ?? 0) + 1;
  return acc;
}, {});
report.push(`вызовов ctx.fill: ${draws.fill ?? 0}, stroke: ${draws.stroke ?? 0}, fillText: ${draws.fillText ?? 0}`);
report.push(`поездов в последнем кадре: ${sim.update(0.2, 2026, 1, true).trains.length}`);

// ── изохроны: корректность расчёта времени в пути
{
  const origin = project.stations.find((s) => s.id === 'st-l1-moskovskaya') ?? project.stations[0];
  const travel = travelTimes(project, net, project.yearMax, origin.id);
  if (!travel) throw new Error('изохроны не посчитались');
  const at = (id: string): number => travel.minutes.get(id) ?? NaN;
  if (at(origin.id) !== 0) throw new Error('начало отсчёта не равно нулю');
  const unreachable = project.stations.filter((s) => statusAt(s.dates, project.yearMax) === 'active' && !travel.minutes.has(s.id));
  if (unreachable.length > 0) throw new Error(`недостижимые станции: ${unreachable.map((s) => s.name).join(', ')}`);
  const chain = ['st-l1-moskovskaya', 'st-l1-chkalovskaya', 'st-l1-leninskaya', 'st-l1-zarechnaya', 'st-l1-dvigatel'];
  for (let i = 1; i < chain.length; i++) {
    if (!(at(chain[i]) > at(chain[i - 1]))) throw new Error(`время не растёт по линии на ${chain[i]}`);
  }
  if (!(travel.maxMinutes > 5 && travel.maxMinutes < 120)) throw new Error(`неправдоподобное время: ${travel.maxMinutes}`);
  if (travel.within.m30 < travel.within.m15) throw new Error('достижимость ломается');
  report.push(
    `изохроны от «${travel.originName}»: ${Math.round(travel.maxMinutes)} мин до окраины, 15 мин → ${travel.within.m15}, 30 мин → ${travel.within.m30}`,
  );
}

console.log(report.join('\n'));
console.log('OK: сцена отрисована без ошибок');
