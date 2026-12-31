import { mix, rgba } from '../lib/color';
import { polygonPath } from './theme';
import { applyWorldTransform, inView, visibleWorldRect, withScreenSpace, type DrawContext } from './context';
import type { Pt } from '../lib/geometry';
import { mapFont } from './theme';

/** Тёмная матовая подложка: земля, кварталы, парки, вода. */
export function drawSubstrate(d: DrawContext): void {
  const { ctx, style, project } = d;
  ctx.save();
  applyWorldTransform(d);
  ctx.fillStyle = style.ground;
  ctx.fillRect(-20000, -20000, 40000, 40000);

  if (style.showGrid) {
    const rect = visibleWorldRect(d.view, 40);
    const step = 120;
    ctx.strokeStyle = 'rgba(255,255,255,0.035)';
    ctx.lineWidth = 1 / d.view.zoom;
    ctx.beginPath();
    for (let x = Math.floor(rect.x0 / step) * step; x <= rect.x1; x += step) {
      ctx.moveTo(x, rect.y0);
      ctx.lineTo(x, rect.y1);
    }
    for (let y = Math.floor(rect.y0 / step) * step; y <= rect.y1; y += step) {
      ctx.moveTo(rect.x0, y);
      ctx.lineTo(rect.x1, y);
    }
    ctx.stroke();
  }

  const visible = visibleWorldRect(d.view, 160);
  const parkColor = mix(style.quarter, '#1E3A2C', 0.45);
  const water = project.features.filter((f) => f.kind === 'water');
  const blocks = project.features.filter((f) => f.kind === 'quarter');
  const parks = project.features.filter((f) => f.kind === 'park');
  const roads = project.features.filter((f) => f.kind === 'road');

  // Вода
  for (const f of water) {
    if (!f.points.some((p) => inView(visible, p, 400))) continue;
    polygonPath(ctx, f.points);
    ctx.fillStyle = style.water;
    ctx.fill();
    ctx.strokeStyle = rgba(mix(style.water, '#7FB2D8', 0.5), 0.22);
    ctx.lineWidth = 2 / d.view.zoom;
    ctx.stroke();
  }

  // Кварталы: лёгкая вариация тона, чтобы город не выглядел сеткой
  for (const f of blocks) {
    if (!inView(visible, f.points[0], 120)) continue;
    let hash = 0;
    for (let i = 0; i < f.id.length; i++) hash = (hash * 31 + f.id.charCodeAt(i)) % 997;
    const tone = 0.06 + (hash % 10) * 0.035;
    ctx.fillStyle = mix(style.quarter, '#2A2F38', tone);
    polygonPath(ctx, f.points);
    ctx.fill();
  }

  // Магистральные улицы
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const road of roads) {
    if (!road.points.some((p) => inView(visible, p, 260))) continue;
    ctx.beginPath();
    ctx.moveTo(road.points[0].x, road.points[0].y);
    for (const pt of road.points) ctx.lineTo(pt.x, pt.y);
    ctx.strokeStyle = 'rgba(255,255,255,0.026)';
    ctx.lineWidth = 9;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1.1;
    ctx.stroke();
  }

  // Парки
  for (const f of parks) {
    if (!f.points.some((p) => inView(visible, p, 240))) continue;
    polygonPath(ctx, f.points);
    ctx.fillStyle = parkColor;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.03)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  ctx.restore();

  // Подписи районов и реки — в экранном пространстве, только при приближении
  if (d.view.zoom > 0.5 && d.layers.substrate.visible) {
    withScreenSpace(d, (c) => {
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      const drawLabel = (text: string, p: Pt, size: number, alpha = 0.13) => {
        const sp = { x: p.x * d.view.zoom + d.view.panX, y: p.y * d.view.zoom + d.view.panY };
        c.font = mapFont(d.style.font, size, 600);
        c.fillStyle = `rgba(255,255,255,${alpha})`;
        c.save();
        c.translate(sp.x, sp.y);
        c.fillText(text.toUpperCase(), 0, 0);
        c.restore();
      };
      for (const f of project.features) {
        if (f.kind === 'quarter' || f.kind === 'road' || f.points.length === 0) continue;
        const anchor = {
          x: f.points.reduce((a, p) => a + p.x, 0) / f.points.length,
          y: f.points.reduce((a, p) => a + p.y, 0) / f.points.length,
        };
        if (!inView(visible, anchor, 200)) continue;
        drawLabel(f.name, anchor, f.kind === 'water' ? 24 : 12, f.kind === 'water' ? 0.1 : 0.14);
      }
    });
  }
}
