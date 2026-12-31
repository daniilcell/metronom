import type { ExitTemplate, StreetExit, Vec2 } from '../types';
import { add, mul, perp } from './geometry';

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

