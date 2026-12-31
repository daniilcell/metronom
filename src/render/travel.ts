import type { Pt } from '../lib/geometry';
import { formatMinutes, travelColor, type TravelResult } from '../lib/travel';
import { applyWorldTransform, w2s, type DrawContext } from './context';
import { legendLayout } from './legend';
import { mapFont, roundRectPath } from './theme';

const NEAR_STATION = 55;

/** Ближайшая станция к точке — чтобы узнать время в начале и конце перегона. */
function timeNear(d: DrawContext, p: Pt): number | null {
  const travel = d.travel;
  if (!travel) return null;
  let best: number | null = null;
  let bestDist = NEAR_STATION;
  for (const st of d.project.stations) {
    const t = travel.minutes.get(st.id);
    if (t === undefined) continue;
    const dd = Math.hypot(st.pos.x - p.x, st.pos.y - p.y);
    if (dd < bestDist) {
      bestDist = dd;
      best = t;
    }
  }
  return best;
}

/** Затемнение карты: в режиме изохрон подложка уходит назад. */
export function drawTravelVeil(d: DrawContext): void {
  if (!d.travel) return;
  const { ctx } = d;
  ctx.save();
  ctx.setTransform(d.dpr, 0, 0, d.dpr, 0, 0);
  ctx.fillStyle = 'rgba(10,11,13,0.46)';
  ctx.fillRect(0, 0, d.view.width, d.view.height);
  ctx.restore();
}

/**
 * Тепловое свечение вдоль путей: цвет по времени в пути, интерполируется
 * по длине перегона. Рисуется под тоннелями, поэтому читается как ореол.
 */
export function drawTravelHalo(d: DrawContext): void {
  const travel = d.travel;
  if (!travel || travel.maxMinutes <= 0.01) return;
  const { ctx } = d;
  ctx.save();
  applyWorldTransform(d);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const geom of d.net.segs) {
    const pts = geom.center;
    if (pts.length < 2) continue;
    const t0 = timeNear(d, pts[0]);
    const t1 = timeNear(d, pts[pts.length - 1]);
    if (t0 === null && t1 === null) continue;
    const a = t0 ?? t1 ?? 0;
    const b = t1 ?? t0 ?? 0;

    let length = 0;
    for (let i = 1; i < pts.length; i += 1) length += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    const slices = Math.max(2, Math.min(9, Math.round(length / 34)));

    // две проходки: широкий слабый ореол и плотное ядро.
    // Ширина задана в экранных пикселях — на любом зуме ореол одинаковый.
    for (const pass of [
      { width: 27, alpha: 0.15 },
      { width: 13, alpha: 0.5 },
    ]) {
      ctx.lineWidth = pass.width / d.view.zoom;
      ctx.globalAlpha = pass.alpha;
      for (let i = 0; i < slices; i += 1) {
        const from = i / slices;
        const to = (i + 1) / slices;
        const color = travelColor(a + (b - a) * ((from + to) / 2), travel.maxMinutes);
        ctx.strokeStyle = color;
        ctx.beginPath();
        tracePartial(ctx, pts, from, to);
        ctx.stroke();
      }
    }
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

/** Кусок ломаной между долями длины from…to. */
function tracePartial(
  ctx: CanvasRenderingContext2D,
  pts: Pt[],
  from: number,
  to: number,
): void {
  let total = 0;
  const lens: number[] = [];
  for (let i = 1; i < pts.length; i += 1) {
    const l = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    lens.push(l);
    total += l;
  }
  if (total <= 0) return;
  let acc = 0;
  let started = false;
  for (let i = 1; i < pts.length; i += 1) {
    const segLen = lens[i - 1];
    const s0 = acc / total;
    const s1 = (acc + segLen) / total;
    acc += segLen;
    if (s1 < from || s0 > to) continue;
    const p = pts[i - 1];
    const q = pts[i];
    const k0 = segLen === 0 ? 0 : Math.max(0, Math.min(1, (from - s0) / (s1 - s0)));
    const k1 = segLen === 0 ? 1 : Math.max(0, Math.min(1, (to - s0) / (s1 - s0)));
    const ax = p.x + (q.x - p.x) * k0;
    const ay = p.y + (q.y - p.y) * k0;
    const bx = p.x + (q.x - p.x) * k1;
    const by = p.y + (q.y - p.y) * k1;
    if (!started) {
      ctx.moveTo(ax, ay);
      started = true;
    }
    ctx.lineTo(bx, by);
  }
}

/** Плашки с минутами у станций (экранные координаты, фиксированный размер). */
export function drawTravelBadges(d: DrawContext): void {
  const travel = d.travel;
  if (!travel) return;
  const { ctx } = d;
  ctx.save();
  ctx.setTransform(d.dpr, 0, 0, d.dpr, 0, 0);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (const st of d.project.stations) {
    const minutes = travel.minutes.get(st.id);
    if (minutes === undefined) continue;
    const at = w2s(d.view, st.pos);
    if (at.x < -40 || at.y < -40 || at.x > d.view.width + 40 || at.y > d.view.height + 40) continue;
    const text = `${Math.round(minutes)}′`;
    const isOrigin = st.id === travel.originId;
    ctx.font = mapFont(d.style.font, isOrigin ? 10.5 : 9.5, 700);
    const w = ctx.measureText(text).width + 14;
    const h = 15;
    const x = at.x - w / 2;
    const y = isOrigin ? at.y - 30 : at.y + 13;
    ctx.fillStyle = 'rgba(14,15,18,0.92)';
    roundRectPath(ctx, x, y, w, h, 3);
    ctx.fill();
    ctx.strokeStyle = travelColor(minutes, travel.maxMinutes);
    ctx.lineWidth = isOrigin ? 1.6 : 1;
    roundRectPath(ctx, x, y, w, h, 3);
    ctx.stroke();
    ctx.fillStyle = isOrigin ? '#F3F4F6' : travelColor(minutes, travel.maxMinutes);
    ctx.fillText(text, at.x, y + h / 2 + 0.5);
  }
  ctx.restore();
}

/** Панель анализа: откуда считаем, шкала и достижимость. */
export function drawTravelPanel(d: DrawContext): void {
  const travel = d.travel;
  if (!travel || !d.layers.legend.visible) return;
  const { ctx } = d;
  const box = legendLayout(d.project, d.style, d.view, d.year);
  const w = box.w;
  const h = 96;
  const x = box.x;
  const y = box.y - h - 8;

  ctx.save();
  ctx.setTransform(d.dpr, 0, 0, d.dpr, 0, 0);
  ctx.globalAlpha = d.layers.legend.opacity;
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 4;
  roundRectPath(ctx, x, y, w, h, 4);
  ctx.fillStyle = '#1C1E22';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  const anyCtx = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  if ('letterSpacing' in anyCtx) anyCtx.letterSpacing = '0.9px';
  ctx.font = mapFont(d.style.font, 9.5, 700);
  ctx.fillStyle = '#9CA3AF';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('ВРЕМЯ В ПУТИ', x + 14, y + 16);
  if ('letterSpacing' in anyCtx) anyCtx.letterSpacing = '0px';

  ctx.font = mapFont(d.style.font, 11.5, 600);
  ctx.fillStyle = '#F3F4F6';
  ctx.fillText(`Начало: «${travel.originName}»`, x + 14, y + 34);

  // шкала
  const barX = x + 14;
  const barY = y + 48;
  const barW = w - 28;
  const barH = 6;
  const steps = 60;
  for (let i = 0; i < steps; i += 1) {
    const t = i / (steps - 1);
    ctx.fillStyle = travelColor(t * travel.maxMinutes, travel.maxMinutes);
    ctx.fillRect(barX + (barW * i) / steps, barY, barW / steps + 0.6, barH);
  }
  ctx.font = mapFont(d.style.font, 9, 500);
  ctx.fillStyle = '#7B828D';
  ctx.textAlign = 'left';
  ctx.fillText('0 мин', barX, barY + 16);
  ctx.textAlign = 'right';
  ctx.fillText(`${formatMinutes(travel.maxMinutes)} мин`, barX + barW, barY + 16);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#C7CBD3';
  ctx.font = mapFont(d.style.font, 9.5, 500);
  ctx.fillText(
    `15 мин → ${travel.within.m15} из ${travel.stations} · 30 мин → ${travel.within.m30}`,
    barX,
    barY + 31,
  );
  ctx.restore();
}

export type { TravelResult };
