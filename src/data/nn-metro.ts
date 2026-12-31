import type { ExitTemplate } from '../types';
import type { LonLat } from '../lib/geo';

/**
 * Нижегородский метрополитен — реальные данные.
 *
 * Координаты станций взяты по фактическим адресам, даты открытия — из истории
 * метрополитена (пусковой участок 20.11.1985, «Автозаводская» и «Комсомольская»
 * 8.08.1987, «Кировская» и «Парк культуры» 15.11.1989, «Канавинская» и
 * «Бурнаковская» 20.12.1993, «Буревестник» 9.09.2002, «Горьковская» 4.11.2012,
 * «Стрелка» 12.06.2018). Строящиеся станции показаны пунктиром.
 */
export interface NNStation {
  id: string;
  name: string;
  pos: LonLat;
  /** год открытия (для строящихся — планируемый) */
  open: number;
  /** год начала строительства */
  build: number;
  /** глубина заложения, м */
  depth: number;
  platformType?: 'island' | 'side' | 'cross-B';
  exits?: ExitTemplate;
  labelSide?: 'auto' | 'top' | 'bottom' | 'left' | 'right';
  /** точки трассы перед станцией (изгибы, мосты) */
  via?: LonLat[];
  /** станция ещё не открыта — рисуется как строительство */
  planned?: boolean;
}

export interface NNLine {
  id: string;
  name: string;
  code: string;
  color: string;
  opened: number;
  build: number;
  tunnel: 'twin-6m' | 'shield-10m';
  badgeShape: 'circle' | 'rounded-square' | 'capsule' | 'diamond';
  glow: number;
  stations: NNStation[];
}

const LINE_1: NNStation[] = [
  {
    id: 'st-l1-sennaya',
    name: 'Сенная',
    pos: [43.9895, 56.3168],
    open: 2027,
    build: 2022,
    depth: -12,
    planned: true,
    exits: 'pavilion',
    labelSide: 'left',
  },
  {
    id: 'st-l1-gorkovskaya',
    name: 'Горьковская',
    pos: [43.995, 56.31389],
    open: 2012,
    build: 2008,
    depth: -16,
    exits: 'street-double',
    labelSide: 'bottom',
  },
  {
    id: 'st-l1-moskovskaya',
    name: 'Московская',
    pos: [43.94722, 56.32111],
    open: 1985,
    build: 1977,
    depth: -10,
    exits: 'street-double',
    labelSide: 'left',
    via: [[43.9639, 56.31944]], // Нижегородский метромост через Оку
  },
  {
    id: 'st-l1-chkalovskaya',
    name: 'Чкаловская',
    pos: [43.9375, 56.31139],
    open: 1985,
    build: 1977,
    depth: -5,
    exits: 'street-double',
    labelSide: 'left',
  },
  {
    id: 'st-l1-leninskaya',
    name: 'Ленинская',
    pos: [43.93753, 56.29803],
    open: 1985,
    build: 1977,
    depth: -9,
    exits: 'double-street-double',
    labelSide: 'left',
  },
  {
    id: 'st-l1-zarechnaya',
    name: 'Заречная',
    pos: [43.92763, 56.28512],
    open: 1985,
    build: 1977,
    depth: -10,
    exits: 'street-double',
    labelSide: 'left',
  },
  {
    id: 'st-l1-dvigatel',
    name: 'Двигатель Революции',
    pos: [43.92056, 56.27583],
    open: 1985,
    build: 1977,
    depth: -9,
    exits: 'street-double',
    labelSide: 'left',
  },
  {
    id: 'st-l1-proletarskaya',
    name: 'Пролетарская',
    pos: [43.91199, 56.26562],
    open: 1985,
    build: 1977,
    depth: -8,
    exits: 'double-street-double',
    labelSide: 'left',
  },
  {
    id: 'st-l1-avtozavodskaya',
    name: 'Автозаводская',
    pos: [43.9009, 56.25806],
    open: 1987,
    build: 1980,
    depth: -8,
    exits: 'street-double',
    labelSide: 'left',
  },
  {
    id: 'st-l1-komsomolskaya',
    name: 'Комсомольская',
    pos: [43.89, 56.2525],
    open: 1987,
    build: 1980,
    depth: -7,
    exits: 'street-double',
    labelSide: 'left',
  },
  {
    id: 'st-l1-kirovskaya',
    name: 'Кировская',
    pos: [43.87833, 56.24778],
    open: 1989,
    build: 1983,
    depth: -6,
    exits: 'square-center',
    labelSide: 'top',
  },
  {
    id: 'st-l1-park-kultury',
    name: 'Парк культуры',
    pos: [43.85889, 56.24167],
    open: 1989,
    build: 1983,
    depth: -7,
    exits: 'pavilion',
    labelSide: 'left',
  },
];

const LINE_2: NNStation[] = [
  {
    id: 'st-l2-sormovskaya',
    name: 'Сормовская',
    pos: [43.85, 56.344],
    open: 2028,
    build: 2023,
    depth: -8,
    planned: true,
    exits: 'pavilion',
    labelSide: 'left',
  },
  {
    id: 'st-l2-varya',
    name: 'Варя',
    pos: [43.879, 56.3355],
    open: 2027,
    build: 2022,
    depth: -9,
    planned: true,
    exits: 'street-double',
    labelSide: 'top',
  },
  {
    id: 'st-l2-burevestnik',
    name: 'Буревестник',
    pos: [43.89417, 56.33333],
    open: 2002,
    build: 1998,
    depth: -1,
    exits: 'pavilion',
    labelSide: 'top',
  },
  {
    id: 'st-l2-burnakovskaya',
    name: 'Бурнаковская',
    pos: [43.91028, 56.32722],
    open: 1993,
    build: 1990,
    depth: -9,
    exits: 'street-double',
    labelSide: 'top',
  },
  {
    id: 'st-l2-kanavinskaya',
    name: 'Канавинская',
    pos: [43.92556, 56.32083],
    open: 1993,
    build: 1990,
    depth: -8,
    exits: 'street-double',
    labelSide: 'bottom',
  },
  {
    id: 'st-l2-moskovskaya',
    name: 'Московская',
    pos: [43.947, 56.322],
    open: 1993,
    build: 1990,
    depth: -10,
    exits: 'street-double',
    labelSide: 'right',
  },
  {
    id: 'st-l2-strelka',
    name: 'Стрелка',
    pos: [43.94917, 56.33472],
    open: 2018,
    build: 2013,
    depth: -12,
    exits: 'mall',
    labelSide: 'right',
    via: [[43.948, 56.328]],
  },
];

export const NN_LINES: NNLine[] = [
  {
    id: 'line-1',
    name: 'Автозаводская',
    code: '1',
    color: '#E0332B',
    opened: 1985,
    build: 1977,
    tunnel: 'twin-6m',
    badgeShape: 'circle',
    glow: 1,
    stations: LINE_1,
  },
  {
    id: 'line-2',
    name: 'Сормовско-Мещерская',
    code: '2',
    color: '#2A6BD4',
    opened: 1993,
    build: 1990,
    tunnel: 'twin-6m',
    badgeShape: 'rounded-square',
    glow: 0.92,
    stations: LINE_2,
  },
];

/** Электродепо ТЧ-1 «Пролетарское» — проспект Ленина, 84А. */
export const NN_DEPOT = {
  id: 'depot-1',
  name: 'ТЧ-1 «Пролетарское»',
  pos: [43.9162, 56.2612] as LonLat,
  angle: 2.05,
  tracks: 6,
  stabledTrains: 8,
  lineIds: ['line-1', 'line-2'],
  build: 1983,
  open: 1985,
};

export interface NNSSV {
  id: string;
  name: string;
  fromLineId: string;
  toLineId: string;
  depotId?: string;
  points: LonLat[];
  build: number;
  open: number;
}

/** Соединительные ветви: между линиями у «Московской» и к электродепо. */
export const NN_SSVS: NNSSV[] = [
  {
    id: 'ssv-1',
    name: 'ССВ-1 · Соединительная ветвь',
    fromLineId: 'line-1',
    toLineId: 'line-2',
    points: [
      [43.9476, 56.3196],
      [43.9455, 56.3208],
      [43.947, 56.322],
    ],
    build: 1990,
    open: 1993,
  },
  {
    id: 'ssv-2',
    name: 'ССВ-2 · Депо Пролетарское',
    fromLineId: 'line-1',
    toLineId: 'line-1',
    depotId: 'depot-1',
    points: [
      [43.9132, 56.2668],
      [43.9152, 56.2642],
      [43.9162, 56.2612],
    ],
    build: 1983,
    open: 1985,
  },
];

export interface NNZone {
  name: string;
  ring: LonLat[];
}

/** Зоны, которые полезно подсветить на схеме. */
export const NN_ZONES: NNZone[] = [
  {
    name: 'Исторический центр',
    ring: [
      [43.9932, 56.3246],
      [44.0064, 56.3252],
      [44.0078, 56.3302],
      [43.9944, 56.3298],
    ],
  },
];
