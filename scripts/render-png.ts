/* Оффлайн-рендер кадров схемы в PNG — для визуального контроля дизайна. */
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { writeFileSync, existsSync } from 'node:fs';
import { createDemoProject } from '../src/lib/demo';
import { buildNetwork } from '../src/lib/network';
import { buildRoutes } from '../src/lib/routes';
import { TrainSim } from '../src/lib/sim';
import { drawScene } from '../src/render/scene';
import { travelTimes } from '../src/lib/travel';
import type { DrawContext, Viewport } from '../src/render/context';

for (const f of [
  '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
  '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
]) {
  if (existsSync(f)) GlobalFonts.registerFromPath(f, 'Arial');
}

const W = 1600;
const H = 900;

// полифилл для паттернов штриховки
(globalThis as unknown as { document: unknown }).document = {
  createElement: (tag: string) => (tag === 'canvas' ? createCanvas(10, 10) : {}),
};

const project = createDemoProject();
const net = buildNetwork(project);
const routes = buildRoutes(project, net);
const sim = new TrainSim(net, project, routes);
const layers = Object.fromEntries(project.layers.map((l) => [l.id, l])) as never;

function viewFor(zoom: number, cx: number, cy: number): Viewport {
  return { width: W, height: H, zoom, panX: W / 2 - cx * zoom, panY: H / 2 - cy * zoom };
}

function shot(
  name: string,
  year: number,
  view: Viewport,
  selection: DrawContext['selection'] = null,
  travelFrom: string | null = null,
) {
  const travel = travelFrom ? travelTimes(project, net, year, travelFrom) : null;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D;
  // прогреваем симуляцию
  let snap = sim.update(0.016, year, 1, true);
  for (let i = 0; i < 120; i++) snap = sim.update(0.05, year, 1, true);
  drawScene({
    ctx,
    project,
    net,
    view,
    style: project.style,
    layers,
    selection,
    hover: null,
    year,
    trains: snap.trains,
    sim,
    draft: null,
    travel,
    dpr: 1,
    time: 6,
    interactive: true,
  });
  writeFileSync(`/tmp/${name}.png`, canvas.toBuffer('image/png'));
  console.log(`/tmp/${name}.png`);
}

// подгонка под экран, как в приложении
const b = net.bounds;
const zoomFit = Math.min((W * 0.94) / (b.maxX - b.minX), (H - 202) * 0.94 / (b.maxY - b.minY));
const cx = (b.minX + b.maxX) / 2;
const cy = (b.minY + b.maxY) / 2;

// вид приложения: свободная область между панелями
const left = 336;
const right = 28;
const top = 76;
const bottom = 124;
const appZoom = Math.min(((W - left - right) * 0.94) / (b.maxX - b.minX), ((H - top - bottom) * 0.94) / (b.maxY - b.minY));
const appView: Viewport = {
  width: W,
  height: H,
  zoom: appZoom,
  panX: left + ((W - left - right) * 0.94) / 2 - cx * appZoom,
  panY: top + ((H - top - bottom) * 0.94) / 2 - cy * appZoom,
};
shot('preview-app', 2026, appView);
shot('preview-macro', 2026, viewFor(zoomFit, cx, cy));
shot('preview-1995', 1995, viewFor(zoomFit, cx, cy));
shot('preview-crossB', 2026, viewFor(3.4, -127, -79), { kind: 'station', id: 'st-l2-moskovskaya' });
shot('preview-island', 2026, viewFor(3.4, -268, 385), { kind: 'station', id: 'st-l1-zarechnaya' });
shot('preview-depot', 2026, viewFor(2.6, -349, 693), null);
shot('preview-micro', 2026, viewFor(3.0, -268, 385), { kind: 'station', id: 'st-l1-zarechnaya' });
shot('preview-depth', 2026, (() => {
  project.style.depthMode = true;
  return viewFor(zoomFit, cx, cy);
})());
project.style.depthMode = false;
shot('preview-travel', 2026, appView, null, 'st-l1-moskovskaya');
shot('preview-travel-zoom', 2026, viewFor(1.35, -120, 40), null, 'st-l2-moskovskaya');
console.log('zoomFit', zoomFit.toFixed(3));
