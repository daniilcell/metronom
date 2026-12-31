/*
 * Проверка импорта из OpenStreetMap без сети: берём эталонный ответ Overpass
 * (структура и теги как в реальном API), разбираем его, собираем проект и
 * рисуем кадр. Так проверяется вся цепочка: parseOverpass → buildProjectFromCity → render.
 */
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { writeFileSync, existsSync } from 'node:fs';
import { parseOverpass, simplify, stitch, type OsmPlace } from '../src/lib/osm';
import { buildProjectFromCity, cityExtentKm } from '../src/lib/cityImport';
import { buildNetwork } from '../src/lib/network';
import { buildRoutes } from '../src/lib/routes';
import { TrainSim } from '../src/lib/sim';
import { drawScene } from '../src/render/scene';
import type { DrawContext, Viewport } from '../src/render/context';

for (const f of [
  '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
]) {
  if (existsSync(f)) GlobalFonts.registerFromPath(f, 'Arial');
}

(globalThis as unknown as { document: unknown }).document = {
  createElement: (tag: string) => (tag === 'canvas' ? createCanvas(10, 10) : {}),
};

const place: OsmPlace = {
  id: 'osm-relation-1',
  name: 'Тестовоград',
  display: 'Тестовоград, Россия',
  kind: 'city',
  bbox: { minLon: 43.9, minLat: 56.26, maxLat: 56.36, maxLon: 44.02 },
};

const node = (id: number, lon: number, lat: number, tags: Record<string, string>) => ({
  type: 'node',
  id,
  lat,
  lon,
  tags,
});
const way = (id: number, coords: [number, number][], tags: Record<string, string>) => ({
  type: 'way',
  id,
  tags,
  geometry: coords.map(([lon, lat]) => ({ lon, lat })),
});

/** Ответ Overpass в том же виде, что отдаёт `out geom`. */
const payload = {
  elements: [
    // Волга-подобная река
    way(1, [
      [43.9, 56.345],
      [43.94, 56.34],
      [43.98, 56.338],
      [44.02, 56.342],
    ], { waterway: 'river', name: 'Большая река', width: '900' }),
    // Озеро, разбитое на два куска в отношении
    {
      type: 'relation',
      id: 2,
      tags: { natural: 'water', name: 'Озеро Светлое', type: 'multipolygon' },
      members: [
        { type: 'way', ref: 21, role: 'outer', geometry: [{ lon: 43.93, lat: 56.3 }, { lon: 43.945, lat: 56.3 }] },
        { type: 'way', ref: 22, role: 'outer', geometry: [{ lon: 43.945, lat: 56.3 }, { lon: 43.945, lat: 56.31 }, { lon: 43.93, lat: 56.31 }, { lon: 43.93, lat: 56.3 }] },
      ],
    },
    way(3, [[43.955, 56.3], [43.962, 56.305], [43.968, 56.312], [43.972, 56.32]], { leisure: 'park', name: 'Парк Центральный' }),
    way(4, [[43.905, 56.29], [43.92, 56.295], [43.935, 56.292], [43.905, 56.29]], { landuse: 'forest', name: 'Лесопарк' }),
    // Магистрали
    way(5, [[43.9, 56.28], [43.94, 56.285], [43.98, 56.29], [44.02, 56.29]], { highway: 'primary', name: 'проспект Мира' }),
    way(6, [[43.96, 56.26], [43.962, 56.29], [43.966, 56.32], [43.968, 56.36]], { highway: 'trunk', name: 'Обход' }),
    way(7, [[43.91, 56.3], [43.95, 56.302], [43.99, 56.301]], { highway: 'secondary' }),
    // Районы
    node(8, 43.94, 56.33, { place: 'suburb', name: 'Северный' }),
    node(9, 43.98, 56.285, { place: 'suburb', name: 'Заречье' }),
    // Станции метро
    node(11, 43.915, 56.281, { railway: 'station', station: 'subway', name: 'Заводская' }),
    node(12, 43.945, 56.287, { railway: 'station', station: 'subway', name: 'Площадь Мира' }),
    node(13, 43.975, 56.291, { railway: 'station', station: 'subway', name: 'Университет' }),
    node(14, 44.005, 56.297, { public_transport: 'station', subway: 'yes', name: 'Восточная' }),
    // Линия метро
    {
      type: 'relation',
      id: 100,
      tags: { route: 'subway', name: 'Тестовая линия', colour: 'red', start_date: '1985' },
      members: [
        { type: 'way', ref: 101, role: '', geometry: [{ lon: 43.905, lat: 56.279 }, { lon: 43.94, lat: 56.286 }, { lon: 43.975, lat: 56.29 }] },
        { type: 'way', ref: 102, role: '', geometry: [{ lon: 43.975, lat: 56.29 }, { lon: 44.005, lat: 56.297 }, { lon: 44.02, lat: 56.299 }] },
      ],
    },
  ],
};

function assert(cond: unknown, message: string): void {
  if (!cond) throw new Error(`ПРОВАЛ: ${message}`);
}

// ── сшивка и упрощение
const ring = stitch([
  [[43.93, 56.3], [43.945, 56.3]],
  [[43.945, 56.3], [43.945, 56.31], [43.93, 56.31], [43.93, 56.3]],
]);
assert(ring.length === 1 && ring[0].length === 5, `stitch собрал контур (${ring.length} цепочек, ${ring[0]?.length} точек)`);
const simplified = simplify(
  Array.from({ length: 40 }, (_, i) => [43.9 + i * 0.001, 56.3] as [number, number]),
  2.4,
);
assert(simplified.length === 2, `simplify сжал прямую (${simplified.length} точек)`);

// ── разбор ответа
const city = parseOverpass(payload, place);
console.log('реки:', city.rivers.length, '· водоёмы и парки:', city.areas.length, '· дороги:', city.roads.length);
console.log('районы:', city.districts.length, '· линии метро:', city.routes.length, '· станции линии:', city.routes[0]?.stops.length);
assert(city.rivers.length === 1, 'река разобрана');
assert(city.areas.filter((a) => a.kind === 'water').length === 1, 'озеро-мультиполигон разобрано');
assert(city.areas.filter((a) => a.kind !== 'water').length === 2, 'парк и лесопарк разобраны');
assert(city.roads.length === 3, `магистрали разобраны (${city.roads.length})`);
assert(city.districts.length === 2, 'районы разобраны');
assert(city.routes.length === 1 && city.routes[0].stops.length === 4, 'линия метро и её станции');

// ── сборка проекта
const project = buildProjectFromCity(city, { substrate: true, metro: true });
console.log(
  'проект:', project.name, '· линий', project.lines.length, '· станций', project.stations.length,
  '· участков', project.segments.length, '· объектов подложки', project.features.length,
);
assert(project.lines.length === 1, 'линия попала в проект');
assert(project.stations.length === 4, `станции попали в проект (${project.stations.length})`);
assert(project.segments.length === 3, `перегоны построены (${project.segments.length})`);
assert(project.features.length >= 7, 'подложка собрана');
assert(project.source?.label.includes('OpenStreetMap'), 'есть атрибуция OSM');
assert(project.lines[0].palette.base.toLowerCase() === '#e0332b', 'цвет линии из тега colour=red');
const extent = cityExtentKm(city);
console.log('охват города:', `${extent.width}×${extent.height} км`);

// ── рендер кадра
const W = 1400;
const H = 820;
const net = buildNetwork(project);
const routes = buildRoutes(project, net);
const sim = new TrainSim(net, project, routes);
const layers = Object.fromEntries(project.layers.map((l) => [l.id, l])) as never;
const b = net.bounds;
const zoom = Math.min((W - 60) / (b.maxX - b.minX), (H - 140) / (b.maxY - b.minY));
const view: Viewport = {
  width: W,
  height: H,
  zoom,
  panX: W / 2 - ((b.minX + b.maxX) / 2) * zoom,
  panY: H / 2 - ((b.minY + b.maxY) / 2) * zoom,
};
const canvas = createCanvas(W, H);
const ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D;
let snap = sim.update(0.016, project.yearMax, 1, true);
for (let i = 0; i < 90; i++) snap = sim.update(0.05, project.yearMax, 1, true);
drawScene({
  ctx,
  project,
  net,
  view,
  style: project.style,
  layers,
  selection: null,
  hover: null,
  year: project.yearMax,
  trains: snap.trains,
  sim,
  draft: null,
  dpr: 1,
  time: 5,
  interactive: true,
});
writeFileSync('/tmp/preview-osm.png', canvas.toBuffer('image/png'));

// ── нагрузочный случай: мегаполис (многоточечные контуры, сотни магистралей)
{
  const t0 = Date.now();
  const big: { elements: unknown[] } = { elements: [] };
  const ring: [number, number][] = [];
  for (let i = 0; i < 4000; i++) {
    const a = (i / 4000) * Math.PI * 2;
    ring.push([43.95 + Math.cos(a) * 0.03, 56.3 + Math.sin(a) * 0.02]);
  }
  big.elements.push({ type: 'way', id: 900, tags: { natural: 'water' }, geometry: ring.map(([lon, lat]) => ({ lon, lat })) });
  for (let i = 0; i < 900; i++) {
    const lat = 56.26 + (i / 900) * 0.1;
    const geometry = Array.from({ length: 60 }, (_, k) => ({ lon: 43.9 + k * 0.0013, lat: lat + Math.sin(k / 4) * 0.002 }));
    big.elements.push({ type: 'way', id: 1000 + i, tags: { highway: 'primary' }, geometry });
  }
  const stress = parseOverpass(big as never, place);
  const stressProject = buildProjectFromCity(stress, { substrate: true, metro: false });
  const points = stressProject.features.reduce((sum, f) => sum + f.points.length, 0);
  const ms = Date.now() - t0;
  console.log(
    `нагрузка: ${stressProject.features.length} объектов, ${points} точек, ` +
      `${Math.round(JSON.stringify(stressProject).length / 1024)} КБ, ${ms} мс`,
  );
  assert(stress.areas[0].ring.length < 2000, 'контур мегаполиса прорежен');
  assert(points < 120_000, `объём подложки под контролем (${points} точек)`);
  assert(ms < 6000, `разбор быстрый (${ms} мс)`);
}
console.log('поездов в кадре:', snap.trains.length);
console.log('/tmp/preview-osm.png');
console.log('OK: импорт из OpenStreetMap работает');
