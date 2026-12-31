import type { BadgeShape, MetroLine, Project, StyleConfig } from '../types';
import { contrastInk, depthColor } from '../lib/color';
import { statusAt, statsAt } from '../lib/lifecycle';
import type { DrawContext, Viewport } from './context';
import { mapFont, roundRectPath } from './theme';
import { basemap, basemapAttribution } from '../state/basemap';
import { basemapCoverage } from './basemap';

function tracking(ctx: CanvasRenderingContext2D, px: number): void {
  const anyCtx = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  if ('letterSpacing' in anyCtx) anyCtx.letterSpacing = `${px}px`;
}

/** Шильдик линии: круг, скруглённый квадрат, капсула, ромб. */
export function drawBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  shape: BadgeShape,
  code: string,
  color: string,
  size = 18,
): { width: number; height: number } {
  ctx.save();
  ctx.font = mapFont('sf-pro', Math.round(size * 0.56), 700);
  const textW = ctx.measureText(code).width;
  const w = shape === 'circle' || shape === 'diamond' ? size : Math.max(size, textW + size * 0.62);
  const h = size;
  ctx.translate(x, y);
  if (shape === 'diamond') {
    ctx.rotate(Math.PI / 4);
    roundRectPath(ctx, -w / 2 + 1.5, -h / 2 + 1.5, w - 3, h - 3, 3);
  } else if (shape === 'rounded-square') {
    roundRectPath(ctx, -w / 2, -h / 2, w, h, size * 0.26);
  } else if (shape === 'capsule') {
    roundRectPath(ctx, -w / 2, -h / 2, w, h, h / 2);
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, size / 2, 0, Math.PI * 2);
  }
  ctx.fillStyle = color;
  ctx.fill();
  if (shape === 'diamond') ctx.rotate(-Math.PI / 4);
  ctx.fillStyle = contrastInk(color);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = mapFont('sf-pro', Math.round(size * (code.length > 3 ? 0.42 : 0.56)), 700);
  ctx.fillText(code, 0, size * 0.02);
  ctx.restore();
  return { width: w, height: h };
}

/** Какие строки легенды реально показывать в этом году. */
function legendPresence(project: Project, style: StyleConfig, year: number) {
  const lg = style.legend;
  const lines = project.lines.filter((l) => l.visible && statusAt(l.dates, year) !== 'hidden');
  const tunnels = new Set(
    project.segments.filter((s) => statusAt(s.dates, year) !== 'hidden').map((s) => s.tunnelType),
  );
  return {
    lines: lg.showLines ? lines.length : 0,
    shield: lg.showTunnels && tunnels.has('shield-10m') ? 1 : 0,
    twin: lg.showTunnels && tunnels.has('twin-6m') ? 1 : 0,
    interchange:
      lg.showInterchange && project.stations.some((s) => (s.interchangeIds?.length ?? 0) > 0) ? 1 : 0,
    construction:
      lg.showConstruction &&
      project.segments.some((s) => statusAt(s.dates, year) === 'construction')
        ? 1
        : 0,
    depot: lg.showDepot && project.depots.some((dp) => statusAt(dp.dates, year) !== 'hidden') ? 1 : 0,
  };
}

interface LegendLayout {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function legendLayout(
  project: Project,
  style: StyleConfig,
  view: Viewport,
  year: number,
): LegendLayout {
  const lg = style.legend;
  const presence = legendPresence(project, style, year);
  const rows =
    1 +
    presence.lines +
    presence.shield +
    presence.twin +
    presence.interchange +
    presence.construction +
    presence.depot;
  const w = 250;
  const h = 32 + rows * 21;
  const margin = 20;
  const leftInset = 336; // обход левой панели
  const bottomInset = 116; // обход шкалы времени
  let x = leftInset;
  let y = view.height - bottomInset - h;
  if (lg.position === 'top-left') {
    x = leftInset;
    y = margin + 62;
  } else if (lg.position === 'top-right') {
    x = view.width - margin - w;
    y = margin + 62;
  } else if (lg.position === 'bottom-right') {
    x = view.width - margin - w;
    y = view.height - bottomInset - h;
  } else if (lg.position === 'bottom-left') {
    x = leftInset;
    y = view.height - bottomInset - h;
  } else {
    x = lg.x * view.zoom + view.panX;
    y = lg.y * view.zoom + view.panY;
  }
  return { x, y, w, h };
}

/** Подпись об источнике данных (ODbL требует указания авторства). */
export function drawAttribution(d: DrawContext): void {
  if (!d.layers.legend.visible) return;
  // Подпись соответствует тому, что реально нарисовано: тайлы или векторная подложка.
  const tiles = basemapAttribution(basemap.get());
  const showTiles = Boolean(tiles) && basemapCoverage() > 0.2;
  const label = showTiles ? `${tiles} · ODbL` : (d.project.source?.label ?? (tiles ? `${tiles} · ODbL` : ''));
  if (!label) return;
  const { ctx } = d;
  ctx.save();
  ctx.font = mapFont(d.style.font, 9, 500);
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.fillStyle = 'rgba(243,244,246,0.3)';
  ctx.fillText(label, d.view.width - 18, d.view.height - 92);
  ctx.restore();
}

export function drawLegend(d: DrawContext): void {
  const lg = d.style.legend;
  if (!lg.enabled || !d.layers.legend.visible) return;
  const { ctx } = d;
  const box = legendLayout(d.project, d.style, d.view, d.year);
  const activeLines = d.project.lines.filter(
    (l) => l.visible && statusAt(l.dates, d.year) !== 'hidden',
  );

  ctx.save();
  ctx.globalAlpha = d.layers.legend.opacity;
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 4;
  roundRectPath(ctx, box.x, box.y, box.w, box.h, 4);
  ctx.fillStyle = '#1C1E22';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  let y = box.y + 22;
  tracking(ctx, 0.9);
  ctx.font = mapFont(d.style.font, 9.5, 700);
  ctx.fillStyle = '#9CA3AF';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('ЛЕГЕНДА', box.x + 14, y);
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(243,244,246,0.65)';
  ctx.fillText(String(Math.round(d.year)), box.x + box.w - 14, y);
  tracking(ctx, 0);
  y += 19;

  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(box.x + 14, y - 4);
  ctx.lineTo(box.x + box.w - 14, y - 4);
  ctx.stroke();

  if (lg.showLines) {
    for (const line of activeLines) {
      drawLegendLine(ctx, d, line, box.x + 22, y + 4, box.w - 44);
      y += 21;
    }
  }

  const rowGlyph = (label: string, glyph: (gx: number, gy: number) => void) => {
    glyph(box.x + 22, y + 4);
    ctx.font = mapFont(d.style.font, 10.5, 500);
    ctx.fillStyle = '#C7CBD3';
    ctx.textAlign = 'left';
    ctx.fillText(label, box.x + 46, y + 4);
    y += 21;
  };

  const presence = legendPresence(d.project, d.style, d.year);

  if (presence.shield) {
    rowGlyph('Двухпутный тоннель · щит 10 м', (gx, gy) => {
      ctx.strokeStyle = '#8B93A1';
      ctx.lineWidth = 6.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx + 18, gy);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(gx, gy - 1.6);
      ctx.lineTo(gx + 18, gy - 1.6);
      ctx.moveTo(gx, gy + 1.6);
      ctx.lineTo(gx + 18, gy + 1.6);
      ctx.stroke();
    });
  }
  if (presence.twin) {
    rowGlyph('Однопутные тоннели · 6 м', (gx, gy) => {
      ctx.strokeStyle = '#8B93A1';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(gx, gy - 2.4);
      ctx.lineTo(gx + 18, gy - 2.4);
      ctx.moveTo(gx, gy + 2.4);
      ctx.lineTo(gx + 18, gy + 2.4);
      ctx.stroke();
    });
  }

  if (presence.interchange) {
    rowGlyph('Пересадочный узел · смарт-капсула', (gx, gy) => {
      roundRectPath(ctx, gx, gy - 6, 20, 12, 6);
      ctx.fillStyle = '#E7EAF1';
      ctx.fill();
      const cols = ['#E4573F', '#3C8DE8'];
      cols.forEach((c, i) => {
        ctx.beginPath();
        ctx.arc(gx + 6 + i * 8, gy, 2.8, 0, Math.PI * 2);
        ctx.fillStyle = c;
        ctx.fill();
      });
    });
  }

  if (presence.construction) {
    rowGlyph('Строящийся участок', (gx, gy) => {
      ctx.strokeStyle = '#9CA3AF';
      ctx.lineWidth = 3;
      ctx.setLineDash([5, 4]);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx + 20, gy);
      ctx.stroke();
      ctx.setLineDash([]);
    });
  }

  if (presence.depot) {
    rowGlyph('Электродепо · веер путей', (gx, gy) => {
      ctx.strokeStyle = '#8B93A1';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        ctx.moveTo(gx, gy + 4);
        ctx.lineTo(gx + 20, gy - 4 + i * 2.6);
      }
      ctx.stroke();
    });
  }
  ctx.restore();
}

function drawLegendLine(
  ctx: CanvasRenderingContext2D,
  d: DrawContext,
  line: MetroLine,
  x: number,
  y: number,
  width: number,
): void {
  const badge = drawBadge(ctx, x + 8, y, line.badgeShape, line.code, line.palette.base, 17);
  ctx.font = mapFont(d.style.font, 10.5, 600);
  ctx.fillStyle = '#F3F4F6';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const text = line.name;
  let label = text;
  while (ctx.measureText(label).width > width - badge.width - 14 && label.length > 4) {
    label = label.slice(0, -2);
  }
  if (label !== text) label = `${label}…`;
  ctx.fillText(label, x + badge.width + 12, y);
}

function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

export function stationsLabel(n: number): string {
  return `${n} ${plural(n, 'станция', 'станции', 'станций')}`;
}

export function linesLabel(n: number): string {
  return `${n} ${plural(n, 'линия', 'линии', 'линий')}`;
}

export function nodesLabel(n: number): string {
  return `${n} ${plural(n, 'узел', 'узла', 'узлов')}`;
}

/** Минималистичный счётчик года и статистика сети (попадает в видео-экспорт). */
export function drawYearHUD(d: DrawContext): void {
  if (!d.style.showYearOverlay) return;
  const stats = statsAt(d.project, d.year);
  const { ctx } = d;
  const cx = d.view.width / 2;
  const y = 88;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  tracking(ctx, 2.4);
  ctx.font = mapFont(d.style.font, 11, 700);
  ctx.fillStyle = 'rgba(156,163,175,0.85)';
  ctx.fillText(d.project.name.toUpperCase(), cx, y - 34);
  tracking(ctx, -1.2);
  ctx.font = mapFont(d.style.font, 38, 600);
  ctx.fillStyle = 'rgba(243,244,246,0.94)';
  ctx.fillText(String(Math.round(d.year)), cx, y + 6);
  tracking(ctx, 0.3);
  ctx.font = mapFont(d.style.font, 10.5, 500);
  ctx.fillStyle = 'rgba(156,163,175,0.9)';
  const parts = [
    stationsLabel(stats.stations),
    `${stats.lengthKm.toFixed(1)} км`,
    linesLabel(stats.lines),
    nodesLabel(stats.interchanges),
  ];
  ctx.fillText(parts.join('   ·   '), cx, y + 26);
  ctx.restore();
}

/** Шкала глубины залегания. */
export function drawDepthScale(d: DrawContext): void {
  if (!d.style.depthMode) return;
  const { ctx } = d;
  const w = 168;
  const h = 9;
  const x = d.view.width - 24 - w;
  const y = 76;
  ctx.save();
  tracking(ctx, 0.8);
  ctx.font = mapFont(d.style.font, 9, 700);
  ctx.fillStyle = 'rgba(156,163,175,0.85)';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('ГЛУБИНА ЗАЛЕГАНИЯ', x, y - 12);
  tracking(ctx, 0);
  const grad = ctx.createLinearGradient(x, 0, x + w, 0);
  for (let i = 0; i <= 10; i++) {
    grad.addColorStop(i / 10, depthColor(10 - i * 8));
  }
  roundRectPath(ctx, x, y, w, h, 3);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.font = mapFont(d.style.font, 9.5, 600);
  ctx.fillStyle = 'rgba(200,205,214,0.9)';
  ctx.fillText('+10 м', x, y + h + 12);
  ctx.textAlign = 'right';
  ctx.fillText('−70 м', x + w, y + h + 12);
  ctx.restore();
}
