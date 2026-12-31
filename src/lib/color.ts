/** Цветовые утилиты: HEX ↔ RGB, микширование, гамма линии, шкала глубины. */

export interface RGB {
  r: number;
  g: number;
  b: number;
}

export function hexToRgb(hex: string): RGB {
  let h = hex.replace('#', '').trim();
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h || '000000', 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function rgbToHex({ r, g, b }: RGB): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

export function mix(a: string, b: string, t: number): string {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  return rgbToHex({
    r: A.r + (B.r - A.r) * t,
    g: A.g + (B.g - A.g) * t,
    b: A.b + (B.b - A.b) * t,
  });
}

export const lighten = (hex: string, t: number): string => mix(hex, '#FFFFFF', t);
export const darken = (hex: string, t: number): string => mix(hex, '#000000', t);

export function rgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function luminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

/** Текст поверх цвета линии: тёмный или светлый по контрасту. */
export function contrastInk(hex: string): string {
  return luminance(hex) > 0.62 ? '#141517' : '#FFFFFF';
}

/** Сдвиг тона в HSL (градусы) — для различимых оттенков гаммы. */
export function shiftHue(hex: string, deg: number, satScale = 1, lightScale = 1): string {
  const { r, g, b } = hexToRgb(hex);
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  const l = (max + min) / 2;
  const d = max - min;
  let s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  h = (h + deg + 360) % 360;
  s = Math.min(1, s * satScale);
  const l2 = Math.min(1, Math.max(0, l * lightScale));
  const c = (1 - Math.abs(2 * l2 - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l2 - c / 2;
  let rgb: [number, number, number];
  if (h < 60) rgb = [c, x, 0];
  else if (h < 120) rgb = [x, c, 0];
  else if (h < 180) rgb = [0, c, x];
  else if (h < 240) rgb = [0, x, c];
  else if (h < 300) rgb = [x, 0, c];
  else rgb = [c, 0, x];
  return rgbToHex({ r: (rgb[0] + m) * 255, g: (rgb[1] + m) * 255, b: (rgb[2] + m) * 255 });
}

/** Автоматическая гамма объектов по основному цвету линии. */
export function derivePalette(base: string) {
  return {
    base,
    hall: lighten(base, 0.34),
    glow: shiftHue(base, 6, 1.06, 1.08),
    train: lighten(base, 0.18),
    construction: mix(base, '#9CA3AF', 0.42),
    capsule: darken(base, 0.34),
    sleeve: mix(base, '#121316', 0.55),
  };
}

/**
 * Карта глубины залегания: +10 м (эстакада) → -70 м (глубокое заложение).
 * Палитра от мятного к глубокому индиго.
 */
const DEPTH_STOPS: Array<{ d: number; c: string }> = [
  { d: 10, c: '#8CE8C6' },
  { d: 0, c: '#5FD0E8' },
  { d: -20, c: '#6FA8F5' },
  { d: -45, c: '#8F7BF2' },
  { d: -70, c: '#B26BE0' },
];

export function depthColor(depth: number): string {
  const d = Math.max(-70, Math.min(10, depth));
  for (let i = 0; i < DEPTH_STOPS.length - 1; i++) {
    const a = DEPTH_STOPS[i];
    const b = DEPTH_STOPS[i + 1];
    if (d <= a.d && d >= b.d) {
      const t = (a.d - d) / (a.d - b.d || 1);
      return mix(a.c, b.c, t);
    }
  }
  return DEPTH_STOPS[DEPTH_STOPS.length - 1].c;
}

export function depthLabel(depth: number): string {
  if (depth >= 5) return `эстакада +${depth} м`;
  if (depth >= -4) return `мелкое ${depth} м`;
  if (depth >= -30) return `среднее ${depth} м`;
  if (depth >= -55) return `глубокое ${depth} м`;
  return `глубокое ${depth} м`;
}

/** Конвертация HSV (для кастомного пикера) в HEX. */
export function hsvToHex(h: number, s: number, v: number): string {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let rgb: [number, number, number];
  if (h < 60) rgb = [c, x, 0];
  else if (h < 120) rgb = [x, c, 0];
  else if (h < 180) rgb = [0, c, x];
  else if (h < 240) rgb = [0, x, c];
  else if (h < 300) rgb = [x, 0, c];
  else rgb = [c, 0, x];
  return rgbToHex({ r: (rgb[0] + m) * 255, g: (rgb[1] + m) * 255, b: (rgb[2] + m) * 255 });
}

export function hexToHsv(hex: string): { h: number; s: number; v: number } {
  const { r, g, b } = hexToRgb(hex);
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max === 0 ? 0 : d / max, v: max };
}

export const isHex = (v: string): boolean => /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v.trim());
