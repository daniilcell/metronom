/*
 * Проверка растровой подложки без сети: подменяем загрузчик тайлов и «печём»
 * тайлы сами — в стандартной проекции Меркатора из тех же координат, что лежат
 * в src/data/nizhny.ts. Если привязка тайлов к схеме верна, нарисованная в тайле
 * река ляжет ровно под векторной Волгой, а координаты станций совпадут с
 * пикселями тайлов с точностью до долей пикселя.
 */
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { writeFileSync, existsSync } from 'node:fs';
import { createDemoProject } from '../src/lib/demo';
import { buildNetwork } from '../src/lib/network';
import { buildRoutes } from '../src/lib/routes';
import { TrainSim } from '../src/lib/sim';
import { geoToWorld, worldToGeo, type LonLat } from '../src/lib/geo';
import { latOfTile, lonOfTile, setTileLoader, tileXOf, tileYOf, tileEpoch, tileStats } from '../src/lib/tiles';
import { basemap } from '../src/state/basemap';
import { camera } from '../src/state/camera';
import { drawScene } from '../src/render/scene';
import { basemapCoverage, tileScreenRect, tileZoomFor, vectorSubstrateNeeded } from '../src/render/basemap';
import { providerOf } from '../src/lib/tiles';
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

const project = createDemoProject();
const net = buildNetwork(project);
const routes = buildRoutes(project, net);
const sim = new TrainSim(net, project, routes);

/** Геометрия подложки в градусах — из чего «печём» тайлы. */
const waters = project.features
  .filter((f) => f.kind === 'water')
  .map((f) => ({ name: f.name, path: f.points.map((p) => worldToGeo(p) as LonLat) }));
const roads = project.features
  .filter((f) => f.kind === 'road')
  .map((f) => f.path ?? f.points.map((p) => worldToGeo(p) as LonLat));

const TILE = 256;
const log = (line: string) => console.log(line);
let baked = 0;

/** Загрузчик-заглушка: рисует правдоподобный тайл (вода, дороги, сетка, номер). */
setTileLoader((url, _opts, done) => {
  const m = url.match(/\/(\d+)\/(\d+)\/(\d+)(?:@2x)?\.png$/);
  if (!m) {
    done(null);
    return;
  }
  const [z, x, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const canvas = createCanvas(TILE, TILE);
  const g = canvas.getContext('2d');
  g.fillStyle = '#1a1d21';
  g.fillRect(0, 0, TILE, TILE);

  const px = (lon: number, lat: number) => ({
    x: (tileXOf(lon, z) - x) * TILE,
    y: (tileYOf(lat, z) - y) * TILE,
  });

  // вода
  g.fillStyle = '#20303c';
  g.strokeStyle = '#2c4252';
  g.lineWidth = 1;
  for (const w of waters) {
    if (w.path.length < 3) continue;
    g.beginPath();
    w.path.forEach((p, i) => {
      const q = px(p[0], p[1]);
      if (i === 0) g.moveTo(q.x, q.y);
      else g.lineTo(q.x, q.y);
    });
    g.closePath();
    g.fill();
    g.stroke();
  }

  // магистрали
  g.strokeStyle = '#2a2f36';
  g.lineWidth = 2;
  for (const r of roads) {
    g.beginPath();
    r.forEach((p, i) => {
      const q = px(p[0], p[1]);
      if (i === 0) g.moveTo(q.x, q.y);
      else g.lineTo(q.x, q.y);
    });
    g.stroke();
  }

  // служебная сетка и подпись тайла
  g.strokeStyle = 'rgba(255,255,255,0.06)';
  g.lineWidth = 1;
  g.strokeRect(0.5, 0.5, TILE - 1, TILE - 1);
  g.fillStyle = 'rgba(255,255,255,0.22)';
  g.font = '10px Arial';
  g.fillText(`${z}/${x}/${y}`, 6, 14);
  baked += 1;
  done(canvas as never);
});

const W = 1400;
const H = 820;
const dpr = 1;
const b = net.bounds;

/** Кадр с настоящей (подменённой) подложкой. */
function renderZoom(zoom: number, file: string): number {
  camera.resize(W, H);
  camera.fit(b);
  const view: Viewport = { ...camera.view, width: W, height: H, zoom };
  const layers = Object.fromEntries(project.layers.map((l) => [l.id, l])) as never;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D;
  let snap = sim.update(0.016, project.yearMax, 1, true);
  for (let i = 0; i < 60; i++) snap = sim.update(0.05, project.yearMax, 1, true);
  const d: DrawContext = {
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
    dpr,
    time: 3,
    interactive: true,
  };
  // первый кадр — запросы тайлов, дальше — уже с картинками
  for (let i = 0; i < 4; i++) {
    drawScene(d);
    log(`кадр ${i + 1}: покрытие ${(basemapCoverage() * 100).toFixed(0)}%, вектор ${vectorSubstrateNeeded() ? 'да' : 'нет'}`);
  }
  writeFileSync(file, canvas.toBuffer('image/png'));
  return view.zoom;
}

basemap.set('osm-dark');
camera.resize(W, H);
camera.fit(net.bounds);
const fitZoom = camera.view.zoom;
renderZoom(fitZoom, '/tmp/preview-osm-tiles.png');
renderZoom(2.6, '/tmp/preview-osm-tiles-close.png');

/* ── числовая проверка привязки ── */

const provider = providerOf('osm-dark');
if (!provider) throw new Error('нет провайдера тайлов');
const view: Viewport = { ...camera.view, width: W, height: H, zoom: fitZoom };
const z = tileZoomFor(provider, view.zoom);

const stations = project.stations;
let worst = 0;
let worstName = '';
for (const st of stations) {
  const ll = worldToGeo(st.pos) as LonLat;
  const tx = Math.floor(tileXOf(ll[0], z));
  const ty = Math.floor(tileYOf(ll[1], z));
  const rect = tileScreenRect(view, z, tx, ty);
  // положение станции внутри тайла — по стандартной схеме Меркатора
  const fx = tileXOf(ll[0], z) - tx;
  const fy = tileYOf(ll[1], z) - ty;
  const viaTile = { x: rect.x + fx * rect.w, y: rect.y + fy * rect.h };
  const viaWorld = { x: st.pos.x * view.zoom + view.panX, y: st.pos.y * view.zoom + view.panY };
  const err = Math.hypot(viaTile.x - viaWorld.x, viaTile.y - viaWorld.y);
  if (err > worst) {
    worst = err;
    worstName = st.name;
  }
}

// углы тайла, переведённые в мир, должны совпадать с его же экранным прямоугольником
const cornerLon = lonOfTile(Math.floor(tileXOf(43.965, z)), z);
const cornerLat = latOfTile(Math.floor(tileYOf(56.315, z)), z);
const cornerWorld = geoToWorld([cornerLon, cornerLat]);
const cornerTile = tileScreenRect(view, z, Math.floor(tileXOf(43.965, z)), Math.floor(tileYOf(56.315, z)));
const cornerErr = Math.hypot(
  cornerWorld.x * view.zoom + view.panX - cornerTile.x,
  cornerWorld.y * view.zoom + view.panY - cornerTile.y,
);

const stats = tileStats();
console.log(`зум схемы ${fitZoom.toFixed(3)} → зум тайлов z=${z}, тайл ${provider.screenSize} px`);
console.log(`тайлов запечено: ${baked}, в кэше: ${stats.cached}, эпоха: ${tileEpoch()}`);
console.log(`макс. расхождение станции с тайлом: ${worst.toFixed(2)} px (${worstName})`);
console.log(`расхождение угла тайла: ${cornerErr.toFixed(3)} px`);
console.log('/tmp/preview-osm-tiles.png');
console.log('/tmp/preview-osm-tiles-close.png');

if (worst > 2) throw new Error(`ПРОВАЛ: станции не совпадают с тайлами (${worst.toFixed(2)} px)`);
if (cornerErr > 0.01) throw new Error(`ПРОВАЛ: угол тайла смещён на ${cornerErr.toFixed(3)} px`);
if (baked < 4) throw new Error('ПРОВАЛ: тайлы не запрашивались');
console.log('OK: растровая подложка привязана к схеме');
