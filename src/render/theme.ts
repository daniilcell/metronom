import type { StyleConfig } from '../types';
import type { Pt } from '../lib/geometry';

export const UI_FONT =
  '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Helvetica Neue", Helvetica, Arial, sans-serif';

let customStack = 'Inter, "Helvetica Neue", Helvetica, Arial, sans-serif';

export const MAP_FONT_STACKS: Record<StyleConfig['font'], string> = {
  'sf-pro': '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Helvetica Neue", Helvetica, Arial, sans-serif',
  helvetica: '"Helvetica Neue", Helvetica, Arial, sans-serif',
  inter: 'Inter, "Helvetica Neue", Helvetica, Arial, sans-serif',
  custom: customStack,
};

/** Кастомный шрифт схемы: canvas не понимает CSS-переменные, стек подставляется в JS. */
export function setCustomFontStack(stack: string): void {
  customStack = stack.trim() || 'Inter, "Helvetica Neue", Helvetica, Arial, sans-serif';
  MAP_FONT_STACKS.custom = customStack;
}

export function mapFont(font: StyleConfig['font'], size: number, weight = 600): string {
  const stack = font === 'custom' ? customStack : MAP_FONT_STACKS[font];
  return `${weight} ${size}px ${stack}`;
}

export function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export function polygonPath(ctx: CanvasRenderingContext2D, pts: Pt[]): void {
  if (pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

const patternCache = new Map<string, CanvasPattern | null>();

/** Штриховка зон: диагональ, точки, сетка. */
export function hatchPattern(
  ctx: CanvasRenderingContext2D,
  color: string,
  kind: 'diagonal' | 'dots' | 'grid',
): CanvasPattern | null {
  const key = `${kind}|${color}`;
  if (patternCache.has(key)) return patternCache.get(key) ?? null;
  const size = 10;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  if (!g) return null;
  g.strokeStyle = color;
  g.fillStyle = color;
  g.lineWidth = 1.4;
  if (kind === 'diagonal') {
    g.beginPath();
    g.moveTo(-2, size + 2);
    g.lineTo(size + 2, -2);
    g.moveTo(size / 2 - 2, size + 2);
    g.lineTo(size + size / 2 + 2, -2);
    g.stroke();
  } else if (kind === 'dots') {
    g.beginPath();
    g.arc(size / 2, size / 2, 1.4, 0, Math.PI * 2);
    g.fill();
  } else {
    g.beginPath();
    g.moveTo(0, 0.5);
    g.lineTo(size, 0.5);
    g.moveTo(0.5, 0);
    g.lineTo(0.5, size);
    g.stroke();
  }
  const pattern = ctx.createPattern(c, 'repeat');
  patternCache.set(key, pattern);
  return pattern;
}

export function averageColor(colors: string[]): string {
  if (colors.length === 0) return '#9CA3AF';
  const parsed = colors.map((c) => {
    const h = c.replace('#', '');
    const n = parseInt(h.length === 3 ? h.replace(/./g, (m) => m + m) : h, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  });
  const sum = parsed.reduce((a, c) => ({ r: a.r + c.r, g: a.g + c.g, b: a.b + c.b }), { r: 0, g: 0, b: 0 });
  const n = parsed.length;
  const c = (v: number) => Math.round(v / n).toString(16).padStart(2, '0');
  return `#${c(sum.r)}${c(sum.g)}${c(sum.b)}`;
}
