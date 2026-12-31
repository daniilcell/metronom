import type { ExitTemplate, StreetExit, Vec2 } from '../types';
import { add, mul, perp, rotate } from './geometry';

export const EXIT_TEMPLATES: Array<{ id: ExitTemplate; name: string; hint: string }> = [
  { id: 'pavilion', name: 'Одиночный павильон', hint: 'Один выход, наклонный ход на поверхность' },
  { id: 'street-double', name: 'Уличный дубль', hint: 'Два выхода на противоположные стороны улицы' },
  { id: 'double-street-double', name: 'Двойной уличный дубль', hint: 'Подземный переход под перекрёстком, 4 выхода' },
  { id: 'square-center', name: 'Выход в центр площади', hint: 'Павильон в центре площади с радиальными лестницами' },
  { id: 'mall', name: 'Интеграция в ТЦ', hint: 'Встроенный вестибюль с переходом в торговый центр' },
];

/** Локальные смещения выходов относительно центра станции. */
const TEMPLATE_OFFSETS: Record<ExitTemplate, Vec2[]> = {
  pavilion: [{ x: 0, y: -34 }],
  'street-double': [
    { x: 0, y: -38 },
    { x: 0, y: 38 },
  ],
  'double-street-double': [
    { x: -30, y: -38 },
    { x: 30, y: -38 },
    { x: -30, y: 38 },
    { x: 30, y: 38 },
  ],
  'square-center': [
    { x: 0, y: 0 },
    { x: 34, y: -34 },
    { x: -34, y: 34 },
  ],
  mall: [{ x: 38, y: -42 }],
};

export const EXIT_TEMPLATE_NAMES: Record<ExitTemplate, string> = {
  pavilion: 'Павильон',
  'street-double': 'Уличный дубль',
  'double-street-double': 'Двойной дубль',
  'square-center': 'Площадь',
  mall: 'ТЦ',
};

/** Генератор уличных выходов по шаблону в мировых координатах. */
export function buildExits(
  center: Vec2,
  angle: number,
  template: ExitTemplate,
  seedPrefix: string,
  makeId: () => string,
): StreetExit[] {
  const ux = { x: Math.cos(angle), y: Math.sin(angle) };
  const uy = perp(ux);
  return TEMPLATE_OFFSETS[template].map((off, i) => ({
    id: makeId(),
    template,
    pos: add(add(center, mul(ux, off.x)), mul(uy, off.y)),
    angle: angle + Math.PI / 2,
    label: `${seedPrefix}-${i + 1}`,
    dates: { open: null },
  }));
}

export function exitDirection(angle: number): string {
  const deg = ((angle * 180) / Math.PI + 360) % 360;
  const dirs = ['В', 'ЮВ', 'Ю', 'ЮЗ', 'З', 'СЗ', 'С', 'СВ'];
  return dirs[Math.round(deg / 45) % 8];
}

export function templateOffset(template: ExitTemplate, i: number): Vec2 {
  const list = TEMPLATE_OFFSETS[template];
  return list[Math.min(i, list.length - 1)] ?? { x: 0, y: 0 };
}

export function rotateOffset(off: Vec2, angle: number): Vec2 {
  return rotate(off, angle);
}
