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
  drawFabric(d, project);
  const parkColor = mix(style.quarter, '#1E3A2C', 0.45);
  const water = project.features.filter((f) => f.kind === 'water');
  const blocks = project.features.filter((f) => f.kind === 'quarter');
  const parks = project.features.filter((f) => f.kind === 'park');
  const roads = project.features.filter((f) => f.kind === 'road');

  // Вода
  for (const f of water) {
    if (f.points.length < 3) continue;
    if (!f.points.some((p) => inView(visible, p, 400))) continue;
    polygonPath(ctx, f.points);
    ctx.fillStyle = style.water;
    ctx.fill();
    ctx.strokeStyle = rgba(mix(style.water, '#7FB2D8', 0.5), 0.2);
    ctx.lineWidth = 1.6 / d.view.zoom;
    ctx.stroke();
  }

  // Кварталы (если они есть в проекте)
  for (const f of blocks) {
    if (f.points.length < 3) continue;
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
    if (road.points.length < 2) continue;
    if (!road.points.some((p) => inView(visible, p, 260))) continue;
    const w = road.weight ?? 1;
    ctx.beginPath();
    ctx.moveTo(road.points[0].x, road.points[0].y);
    for (const pt of road.points) ctx.lineTo(pt.x, pt.y);
    ctx.strokeStyle = `rgba(255,255,255,${0.02 + 0.008 * w})`;
    ctx.lineWidth = 9 * w;
    ctx.stroke();
    ctx.strokeStyle = `rgba(255,255,255,${0.038 + 0.02 * w})`;
    ctx.lineWidth = 1.15 * w;
    ctx.stroke();
  }

  // Парки, лесопарки, промзоны
  for (const f of parks) {
    if (f.points.length < 3) continue;
    if (!f.points.some((p) => inView(visible, p, 240))) continue;
    const industrial = f.name.toLowerCase().includes('промзона');
    polygonPath(ctx, f.points);
    ctx.fillStyle = industrial ? mix(style.quarter, '#2A2A2E', 0.5) : parkColor;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.03)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  ctx.restore();

  // Подписи районов, парков и рек — в экранном пространстве, без наложений.
  if (d.view.zoom > 0.34 && d.layers.substrate.visible) {
    withScreenSpace(d, (c) => {
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      // зарезервированные области: счётчик года сверху и легенда снизу слева
      const placed: { x0: number; y0: number; x1: number; y1: number }[] = [
        { x0: d.view.width / 2 - 260, y0: 0, x1: d.view.width / 2 + 260, y1: 132 },
      ];
      const drawLabel = (text: string, p: Pt, size: number, alpha: number, letter = 0): boolean => {
        const sp = { x: p.x * d.view.zoom + d.view.panX, y: p.y * d.view.zoom + d.view.panY };
        if (sp.x < -80 || sp.y < -40 || sp.x > d.view.width + 80 || sp.y > d.view.height + 40) return false;
        c.font = mapFont(d.style.font, size, 600);
        const label = letter ? text.toUpperCase().split('').join(' ') : text.toUpperCase();
        const w = c.measureText(label).width;
        const box = { x0: sp.x - w / 2 - 4, y0: sp.y - size * 0.8, x1: sp.x + w / 2 + 4, y1: sp.y + size * 0.8 };
        for (const b of placed) {
          if (box.x0 < b.x1 && box.x1 > b.x0 && box.y0 < b.y1 && box.y1 > b.y0) return false;
        }
        placed.push(box);
        c.fillStyle = `rgba(255,255,255,${alpha})`;
        c.fillText(label, sp.x, sp.y);
        return true;
      };

      // сначала крупные объекты: реки, затем парки и районы
      const order = project.features.filter(
        (f) => f.name && f.kind !== 'quarter' && f.kind !== 'road' && f.points.length > 0,
      );
      const rank = (k: string) => (k === 'water' ? 0 : k === 'park' ? 1 : 2);
      order.sort((a, b) => rank(a.kind) - rank(b.kind));
      for (const f of order) {
        const anchor = f.anchor ?? {
          x: f.points.reduce((a, p) => a + p.x, 0) / f.points.length,
          y: f.points.reduce((a, p) => a + p.y, 0) / f.points.length,
        };
        if (!inView(visible, anchor, 200)) continue;
        // у маленьких объектов подпись не ставим, пока не приблизились
        if (f.kind !== 'district' && f.points.length > 3 && d.view.zoom < 1.4) {
          let minX = Infinity;
          let maxX = -Infinity;
          for (const p of f.points) {
            minX = Math.min(minX, p.x);
            maxX = Math.max(maxX, p.x);
          }
          const screenW = (maxX - minX) * d.view.zoom;
          const textW = f.name.length * 7.2;
          if (screenW < textW * 1.1) continue;
        }
        if (f.kind === 'water') drawLabel(f.name, anchor, 19, 0.11, 1);
        else if (f.kind === 'district') drawLabel(f.name, anchor, 12.5, 0.1, 1);
        else if (d.view.zoom > 0.85) drawLabel(f.name, anchor, 10.5, 0.09);
      }
    });
  }
}

/**
 * Городская ткань: две сетки улиц (квартальная и магистральная).
 * Рисуется сразу после земли, поэтому вода, парки и магистрали её перекрывают.
 */
function drawFabric(d: DrawContext, project: DrawContext['project']): void {
  if (d.view.zoom < 0.4 || !d.layers.substrate.visible) return;
  const { ctx } = d;
  // Область города — по точкам подложки (без воды), чтобы не рисовать сетку за Волгой.
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const f of project.features) {
    if (f.kind === 'water' || f.points.length === 0) continue;
    for (const p of f.points) {
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    }
  }
  if (!Number.isFinite(x0)) return;
  const rect = visibleWorldRect(d.view, 0);
  const ax = Math.max(x0 - 60, rect.x0);
  const bx = Math.min(x1 + 60, rect.x1);
  const ay = Math.max(y0 - 60, rect.y0);
  const by = Math.min(y1 + 60, rect.y1);
  if (bx <= ax || by <= ay) return;

  const line = (step: number, alpha: number) => {
    ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
    ctx.lineWidth = 1 / d.view.zoom;
    ctx.beginPath();
    const startX = Math.ceil(ax / step) * step;
    for (let x = startX; x <= bx; x += step) {
      ctx.moveTo(x, ay);
      ctx.lineTo(x, by);
    }
    const startY = Math.ceil(ay / step) * step;
    for (let y = startY; y <= by; y += step) {
      ctx.moveTo(ax, y);
      ctx.lineTo(bx, y);
    }
    ctx.stroke();
  };
  line(28, 0.014);
  line(112, 0.022);
}
