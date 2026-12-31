import { mix, rgba } from '../lib/color';
import { makePath, pointAt, roundPolyline } from '../lib/geometry';
import { statusAt } from '../lib/lifecycle';
import { applyWorldTransform, layerAlpha, withScreenSpace, type DrawContext } from './context';
import { mapFont, roundRectPath } from './theme';

/** Поезда-«змейки»: вагоны изгибаются строго по кривым пути. */
export function drawTrains(d: DrawContext): void {
  const alpha = layerAlpha(d, 'trains');
  if (alpha <= 0 || !d.style.showTrains || !d.trains.length || !d.sim) return;
  const { ctx } = d;
  ctx.save();
  applyWorldTransform(d);
  ctx.globalAlpha = alpha;
  const carLen = 9.6;
  const carGap = 2.4;

  for (const train of d.trains) {
    const line = d.net.lines.get(train.lineId);
    if (!line || !line.visible) continue;
    if (statusAt(line.dates, d.year) !== 'active') continue;
    const cars = d.sim.snake(train, carLen, carGap);
    if (cars.length === 0) continue;
    const color = d.style.depthMode ? mix(line.palette.train, '#8F7BF2', 0.35) : line.palette.train;
    const glow = d.style.glowIntensity * line.glow;

    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      const isHead = i === 0;
      const w = isHead ? carLen + 1.2 : carLen;
      const h = isHead ? 5.4 : 5.0;
      ctx.save();
      ctx.translate(car.x, car.y);
      ctx.rotate(car.angle);
      if (glow > 0.05) {
        ctx.shadowColor = rgba(color, Math.min(0.7, 0.42 * glow));
        ctx.shadowBlur = 9 * glow;
      }
      roundRectPath(ctx, -w / 2, -h / 2, w, h, 1.6);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.shadowBlur = 0;
      // светлая полоса остекления
      ctx.fillStyle = rgba('#FFFFFF', isHead ? 0.34 : 0.2);
      roundRectPath(ctx, -w / 2 + 1.6, -h / 2 + 1.1, w - 3.2, h - 2.2, 0.8);
      ctx.fill();
      if (isHead) {
        ctx.fillStyle = rgba('#FFFFFF', 0.8);
        roundRectPath(ctx, w / 2 - 2.2, -0.9, 1.6, 1.8, 0.8);
        ctx.fill();
      }
      ctx.restore();
    }
  }
  ctx.restore();
}

/** Выпуск составов из депо по ССВ. */
export function drawDepotRuns(d: DrawContext): void {
  const alpha = layerAlpha(d, 'trains');
  if (alpha <= 0 || !d.style.showTrains || !d.sim) return;
  const { ctx, project } = d;
  ctx.save();
  applyWorldTransform(d);
  ctx.globalAlpha = alpha;
  for (const run of d.sim.depotRuns) {
    const ssv = project.ssvs.find((s) => s.id === run.ssvId);
    if (!ssv) continue;
    if (statusAt(ssv.dates, d.year) === 'hidden') continue;
    const line = d.net.lines.get(run.lineId);
    const color = line?.palette.train ?? '#9CA3AF';
    const path = makePath(roundPolyline(ssv.points, 26, 10));
    for (let i = 0; i < run.cars; i++) {
      const s = run.s - i * 13;
      if (s < 0 || s > path.total) continue;
      const at = pointAt(path, s);
      ctx.save();
      ctx.translate(at.pos.x, at.pos.y);
      ctx.rotate(at.angle);
      ctx.shadowColor = rgba(color, 0.4);
      ctx.shadowBlur = 8;
      roundRectPath(ctx, -5, -2.4, 10, 4.8, 2.4);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.restore();
    }
  }
  ctx.restore();
}

/** Счётчик поездов в движении — для HUD. */
export function trainCountLabel(d: DrawContext): string {
  const running = d.trains.filter((t) => d.net.lines.get(t.lineId)?.visible).length;
  return `${running} составов в движении`;
}

export function drawTrainHover(d: DrawContext): void {
  if (!d.sim) return;
  withScreenSpace(d, (c) => {
    c.font = mapFont(d.style.font, 10, 600);
    c.fillStyle = 'rgba(156,163,175,0.75)';
    c.textAlign = 'right';
    c.fillText(trainCountLabel(d), d.view.width - 24, d.view.height - 24);
  });
}
