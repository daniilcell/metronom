import type {
  ExitTemplate,
  Layer,
  MapFeature,
  MetroLine,
  Project,
  Station,
  TrackSegment,
  Vec2,
  Zone,
} from '../types';
import { derivePalette } from './color';
import { buildExits } from './exits';
import { makePath, nearestOnPath, offsetPath, pointInPolygon, roundPolyline, type Pt } from './geometry';
import { BUNDLE_SPACING } from './network';
import { seededRandom } from './id';

const uid = (p: string, n: number): string => `${p}-${n}`;

function makeLine(
  id: string,
  name: string,
  code: string,
  base: string,
  opts: Partial<MetroLine> & { opened: number; build?: number },
): MetroLine {
  return {
    id,
    name,
    code,
    badgeShape: 'circle',
    palette: derivePalette(base),
    glow: 0.9,
    defaultTunnel: 'shield-10m',
    loop: false,
    branchRatio: 65,
    depotIds: [],
    visible: true,
    dates: { build: opts.build ?? opts.opened - 2, open: opts.opened },
    order: 0,
    ...opts,
  };
}

const RIVER_UPPER: Pt[] = [
  { x: -980, y: 548 },
  { x: -600, y: 586 },
  { x: -200, y: 634 },
  { x: 200, y: 668 },
  { x: 600, y: 630 },
  { x: 980, y: 574 },
];
const RIVER_LOWER: Pt[] = [
  { x: 980, y: 664 },
  { x: 600, y: 730 },
  { x: 200, y: 764 },
  { x: -200, y: 730 },
  { x: -600, y: 678 },
  { x: -980, y: 640 },
];
const WATER: Pt[] = [...RIVER_UPPER, ...RIVER_LOWER];

const PARKS: Array<{ name: string; points: Pt[] }> = [
  {
    name: 'Парк Победы',
    points: [
      { x: -560, y: -340 },
      { x: -340, y: -372 },
      { x: -300, y: -186 },
      { x: -516, y: -172 },
    ],
  },
  {
    name: 'Нагорный парк',
    points: [
      { x: 366, y: 40 },
      { x: 604, y: 22 },
      { x: 640, y: 190 },
      { x: 398, y: 214 },
    ],
  },
  {
    name: 'Сквер Соборный',
    points: [
      { x: 96, y: -232 },
      { x: 236, y: -246 },
      { x: 252, y: -136 },
      { x: 112, y: -122 },
    ],
  },
];

function makeFeatures(): MapFeature[] {
  const rnd = seededRandom(20260101);
  const features: MapFeature[] = [];
  let n = 0;
  const waterPath = roundPolyline([...WATER, WATER[0]], 40, 8);
  const inWater = (p: Pt, pad = 26) =>
    pointInPolygon(p, waterPath) ||
    pointInPolygon({ x: p.x, y: p.y + pad }, waterPath) ||
    pointInPolygon({ x: p.x, y: p.y - pad }, waterPath);
  const inPark = (p: Pt) => PARKS.some((park) => pointInPolygon(p, park.points));

  // Кварталы: нерегулярная сетка с разрывами, дворами и разными размерами
  let y = -620;
  let row = 0;
  while (y < 540) {
    const rowH = 52 + rnd() * 46;
    let x = -980 + (row % 2 === 0 ? 0 : 26) + rnd() * 18;
    while (x < 960) {
      const w = 46 + rnd() * 78;
      const h = rowH * (0.62 + rnd() * 0.34);
      const inset = 9 + rnd() * 9;
      const cx = x + w / 2;
      const cy = y + h / 2;
      x += w + inset;
      if (rnd() < 0.14) continue; // открытые пространства
      if (inWater({ x: cx, y: cy }, 46)) continue;
      if (inPark({ x: cx, y: cy })) continue;
      if (cx > 552 && cy > 12 && cy < 276) continue; // площадка депо
      if (cx > -80 && cx < 90 && cy > -120 && cy < 60) continue; // центральная площадь
      n += 1;
      const jx = (rnd() - 0.5) * 5;
      const jy = (rnd() - 0.5) * 5;
      const chamfer = 3 + rnd() * 5;
      features.push({
        id: uid('q', n),
        name: `квартал ${n}`,
        kind: 'quarter',
        points: [
          { x: x - w - inset + jx, y: y + jy },
          { x: x - inset - jx, y: y + jy + chamfer },
          { x: x - inset - jx - chamfer, y: y + h + jy },
          { x: x - w - inset + jx + chamfer, y: y + h + jy - chamfer },
        ],
      });
    }
    y += rowH + 12 + rnd() * 16;
    row += 1;
  }

  // Магистральные улицы
  const roads: Pt[][] = [
    [
      { x: -980, y: 120 },
      { x: -620, y: 96 },
      { x: -300, y: 128 },
      { x: 40, y: 104 },
      { x: 380, y: 132 },
      { x: 980, y: 96 },
    ],
    [
      { x: -980, y: -300 },
      { x: -640, y: -276 },
      { x: -260, y: -320 },
      { x: 120, y: -292 },
      { x: 520, y: -330 },
      { x: 980, y: -300 },
    ],
    [
      { x: -420, y: -620 },
      { x: -404, y: -280 },
      { x: -440, y: 60 },
      { x: -418, y: 420 },
      { x: -452, y: 600 },
    ],
    [
      { x: 300, y: -620 },
      { x: 288, y: -280 },
      { x: 320, y: 40 },
      { x: 296, y: 380 },
      { x: 330, y: 620 },
    ],
    [
      { x: 700, y: -620 },
      { x: 690, y: -200 },
      { x: 716, y: 120 },
      { x: 700, y: 520 },
    ],
    [
      { x: -760, y: -80 },
      { x: -520, y: -40 },
      { x: -300, y: -12 },
      { x: -60, y: 30 },
      { x: 180, y: 60 },
    ],
  ];
  roads.forEach((pts, i) =>
    features.push({
      id: uid('road', i + 1),
      name: `магистраль ${i + 1}`,
      kind: 'road',
      points: roundPolyline(pts, 90, 8),
    }),
  );

  PARKS.forEach((p, i) =>
    features.push({ id: uid('park', i + 1), name: p.name, kind: 'park', points: p.points }),
  );
  features.push({
    id: 'water-volga',
    name: 'Река Волга',
    kind: 'water',
    points: roundPolyline(WATER, 46, 10),
  });
  return features;
}

const LAYERS: Layer[] = [
  { id: 'substrate', name: 'Подложка города', visible: true, opacity: 1, locked: true },
  { id: 'zones', name: 'Зоны и районы', visible: true, opacity: 0.55, locked: false },
  { id: 'tunnels', name: 'Тоннели и путевое развитие', visible: true, opacity: 1, locked: false },
  { id: 'stations', name: 'Станции и узлы', visible: true, opacity: 1, locked: false },
  { id: 'exits', name: 'Выходы и переходы', visible: true, opacity: 1, locked: false },
  { id: 'terminals', name: 'Тупики и ССВ', visible: true, opacity: 1, locked: false },
  { id: 'depots', name: 'Электродепо', visible: true, opacity: 1, locked: false },
  { id: 'trains', name: 'Подвижной состав', visible: true, opacity: 1, locked: false },
  { id: 'labels', name: 'Подписи', visible: true, opacity: 1, locked: false },
  { id: 'legend', name: 'Легенда карты', visible: true, opacity: 1, locked: false },
];

export function createDemoProject(): Project {
  const lines: MetroLine[] = [
    makeLine('line-1', 'Заречная линия', '1', '#E4573F', {
      opened: 1985,
      build: 1982,
      badgeShape: 'circle',
      glow: 1,
      defaultTunnel: 'shield-10m',
      depotIds: ['depot-1'],
      order: 0,
    }),
    makeLine('line-2', 'Нагорная линия', '2А', '#3C8DE8', {
      opened: 1993,
      build: 1990,
      badgeShape: 'rounded-square',
      glow: 0.85,
      defaultTunnel: 'twin-6m',
      depotIds: ['depot-1'],
      order: 1,
    }),
    makeLine('line-3', 'Восточный диаметр', 'МЦД-1', '#49A36B', {
      opened: 2019,
      build: 2017,
      badgeShape: 'capsule',
      glow: 0.7,
      defaultTunnel: 'twin-6m',
      depotIds: ['depot-1'],
      order: 2,
    }),
  ];

  const segments: TrackSegment[] = [
    {
      id: 'seg-1a',
      lineId: 'line-1',
      points: [
        { x: -820, y: -60 },
        { x: -640, y: -60 },
        { x: -440, y: -60 },
        { x: -250, y: -60 },
      ],
      tunnelType: 'twin-6m',
      depth: -12,
      level: 0,
      dates: { build: 1982, open: 1985 },
    },
    {
      id: 'seg-1b',
      lineId: 'line-1',
      points: [
        { x: -250, y: -60 },
        { x: -60, y: -60 },
        { x: 140, y: -66 },
        { x: 330, y: -70 },
      ],
      tunnelType: 'shield-10m',
      depth: -18,
      level: 0,
      dates: { build: 1982, open: 1985 },
    },
    {
      id: 'seg-1c',
      lineId: 'line-1',
      points: [
        { x: 330, y: -70 },
        { x: 480, y: -92 },
        { x: 566, y: -168 },
        { x: 700, y: -262 },
        { x: 830, y: -300 },
      ],
      tunnelType: 'shield-10m',
      depth: -26,
      level: 0,
      dates: { build: 1988, open: 1991 },
    },
    {
      id: 'seg-1d',
      lineId: 'line-1',
      points: [
        { x: 330, y: -70 },
        { x: 466, y: -18 },
        { x: 600, y: -64 },
        { x: 676, y: -158 },
        { x: 660, y: -250 },
        { x: 600, y: -344 },
      ],
      tunnelType: 'twin-6m',
      depth: -42,
      level: -1,
      branchFrom: 'seg-1b',
      branchRatio: 35,
      dates: { build: 2008, open: 2011 },
    },
    {
      id: 'seg-2a',
      lineId: 'line-2',
      points: [
        { x: -60, y: -560 },
        { x: -60, y: -380 },
        { x: -60, y: -210 },
        { x: -60, y: -60 },
      ],
      tunnelType: 'twin-6m',
      depth: -36,
      level: 0,
      dates: { build: 1990, open: 1993 },
    },
    {
      id: 'seg-2b',
      lineId: 'line-2',
      points: [
        { x: -60, y: -60 },
        { x: -36, y: 80 },
        { x: 6, y: 206 },
        { x: 60, y: 360 },
      ],
      tunnelType: 'shield-10m',
      depth: -22,
      level: 1,
      dates: { build: 1990, open: 1993 },
    },
    {
      id: 'seg-2c',
      lineId: 'line-2',
      points: [
        { x: 60, y: 360 },
        { x: 120, y: 450 },
        { x: 230, y: 540 },
      ],
      tunnelType: 'shield-10m',
      depth: -8,
      level: 0,
      bundleId: 'bundle-south',
      bundleLane: 0,
      dates: { build: 2002, open: 2005 },
    },
    {
      id: 'seg-3a',
      lineId: 'line-3',
      points: [
        { x: -580, y: 270 },
        { x: -360, y: 300 },
        { x: -160, y: 330 },
        { x: 60, y: 360 },
      ],
      tunnelType: 'twin-6m',
      depth: 6,
      level: 2,
      dates: { build: 2017, open: 2019 },
    },
    {
      id: 'seg-3b',
      lineId: 'line-3',
      points: [
        { x: 60, y: 360 },
        { x: 120, y: 440 },
        { x: 250, y: 462 },
        { x: 400, y: 450 },
        { x: 620, y: 432 },
      ],
      tunnelType: 'twin-6m',
      depth: 2,
      level: 0,
      bundleId: 'bundle-south',
      bundleLane: 1,
      dates: { build: 2017, open: 2019 },
    },
    {
      id: 'seg-3c',
      lineId: 'line-3',
      points: [
        { x: 620, y: 432 },
        { x: 760, y: 470 },
        { x: 880, y: 500 },
      ],
      tunnelType: 'twin-6m',
      depth: 4,
      level: 0,
      dates: { build: 2024, open: 2027 },
    },
  ];

  // Полосы пучков: станции встают на ось своей полосы
  const bundleLanes = new Map<string, string[]>();
  for (const seg of segments) {
    if (!seg.bundleId) continue;
    bundleLanes.set(seg.bundleId, [...(bundleLanes.get(seg.bundleId) ?? []), seg.id]);
  }
  const segOffset = new Map<string, number>();
  for (const list of bundleLanes.values()) {
    list.forEach((id, i) => segOffset.set(id, (i - (list.length - 1) / 2) * BUNDLE_SPACING));
  }

  // Привязка станций к оси линии (мировые координаты уточняются по кривой)
  const snap = (lineId: string, approx: Vec2): { pos: Vec2; angle: number; segId: string } => {
    let best = { distance: Infinity, pos: approx, angle: 0, segId: '' };
    for (const seg of segments.filter((s) => s.lineId === lineId)) {
      const base = makePath(roundPolyline(seg.points, seg.branchFrom ? 34 : 30, 12));
      const laneOffset = segOffset.get(seg.id) ?? 0;
      const path = laneOffset === 0 ? base : makePath(offsetPath(base, laneOffset));
      const near = nearestOnPath(path, approx);
      if (near.distance < best.distance) {
        best = { distance: near.distance, pos: near.pos, angle: near.angle, segId: seg.id };
      }
    }
    return { pos: best.pos, angle: best.angle, segId: best.segId };
  };

  let exitSeq = 0;
  const station = (
    id: string,
    lineId: string,
    name: string,
    approx: Vec2,
    opts: Partial<Station> & { open: number; build?: number },
    exitTemplate: ExitTemplate = 'pavilion',
  ): Station => {
    const { pos, angle } = snap(lineId, approx);
    const exits = buildExits(pos, angle, exitTemplate, id.toUpperCase(), () => {
      exitSeq += 1;
      return `${id}-exit-${exitSeq}`;
    });
    const { open, build, ...rest } = opts;
    return {
      id,
      lineId,
      name,
      pos,
      angle,
      marker: 'circle',
      platformType: 'island',
      platformLength: 96,
      depth: -20,
      exits,
      dates: { build: build ?? open - 2, open },
      labelSide: 'auto',
      ...rest,
    };
  };

  const stations: Station[] = [
    station('st-1-1', 'line-1', 'Заречная', { x: -800, y: -60 }, { open: 1985, depth: -12 }, 'street-double'),
    station('st-1-2', 'line-1', 'Строителей', { x: -640, y: -60 }, { open: 1985, depth: -14 }, 'pavilion'),
    station('st-1-3', 'line-1', 'Победа', { x: -440, y: -60 }, { open: 1987, build: 1982, depth: -16 }, 'street-double'),
    station('st-1-4', 'line-1', 'Театральная', { x: -250, y: -60 }, { open: 1985, depth: -18 }, 'double-street-double'),
    station(
      'st-1-5',
      'line-1',
      'Площадь',
      { x: -60, y: -60 },
      {
        open: 1985,
        depth: -32,
        platformType: 'cross-B',
        capsuleStyle: 'gradient',
        platformLength: 128,
      },
      'double-street-double',
    ),
    station('st-1-6', 'line-1', 'Соборная', { x: 140, y: -66 }, { open: 1988, build: 1982, depth: -22, marker: 'diamond' }, 'mall'),
    station('st-1-7', 'line-1', 'Развилка', { x: 330, y: -70 }, { open: 1991, depth: -24, marker: 'square' }, 'pavilion'),
    station('st-1-8', 'line-1', 'Полярная', { x: 480, y: -92 }, { open: 1991, depth: -28 }, 'street-double'),
    station('st-1-9', 'line-1', 'Северный порт', { x: 830, y: -300 }, { open: 1991, depth: -30 }, 'square-center'),
    station('st-1-10', 'line-1', 'Выставочная', { x: 466, y: -18 }, { open: 2011, build: 2008, depth: -40 }, 'street-double'),
    station('st-1-11', 'line-1', 'Аэропорт', { x: 600, y: -344 }, { open: 2011, build: 2008, depth: -44 }, 'pavilion'),

    station('st-2-1', 'line-2', 'Высотная', { x: -60, y: -560 }, { open: 1993, depth: -38 }, 'street-double'),
    station('st-2-2', 'line-2', 'Университет', { x: -60, y: -380 }, { open: 1993, depth: -40 }, 'double-street-double'),
    station('st-2-3', 'line-2', 'Пушкинская', { x: -60, y: -210 }, { open: 1996, build: 1993, depth: -42 }, 'pavilion'),
    station(
      'st-2-4',
      'line-2',
      'Площадь',
      { x: -60, y: -60 },
      { open: 1993, depth: -34, platformType: 'cross-B', capsuleStyle: 'gradient', platformLength: 128 },
      'double-street-double',
    ),
    station('st-2-5', 'line-2', 'Речная', { x: 6, y: 206 }, { open: 1998, build: 1993, depth: -16, marker: 'star' }, 'street-double'),
    station(
      'st-2-6',
      'line-2',
      'Московская',
      { x: 60, y: 360 },
      { open: 1993, depth: -14, platformType: 'cross-A', capsuleStyle: 'dots', platformLength: 120 },
      'square-center',
    ),
    station('st-2-7', 'line-2', 'Южная', { x: 230, y: 540 }, { open: 2005, build: 2002, depth: -8, platformType: 'side' }, 'pavilion'),

    station('st-3-1', 'line-3', 'Западная', { x: -580, y: 270 }, { open: 2019, depth: 6, platformType: 'side' }, 'street-double'),
    station('st-3-2', 'line-3', 'Стадион', { x: -160, y: 330 }, { open: 2019, depth: 4, marker: 'diamond' }, 'square-center'),
    station(
      'st-3-3',
      'line-3',
      'Московская',
      { x: 60, y: 360 },
      { open: 2019, depth: -14, platformType: 'cross-A', capsuleStyle: 'dots', platformLength: 120 },
      'square-center',
    ),
    station('st-3-4', 'line-3', 'Восточная', { x: 400, y: 450 }, { open: 2019, depth: 3, marker: 'square' }, 'mall'),
    station('st-3-5', 'line-3', 'Терминал-Восток', { x: 620, y: 432 }, { open: 2019, depth: 2, platformType: 'side' }, 'street-double'),
    station('st-3-6', 'line-3', 'Порт-Восток', { x: 880, y: 500 }, { open: 2027, build: 2024, depth: 0 }, 'pavilion'),
  ];

  const transfers = [
    { id: 'tr-1', fromStationId: 'st-1-5', toStationId: 'st-2-4', width: 16, dates: { open: 1993 } },
    { id: 'tr-2', fromStationId: 'st-2-6', toStationId: 'st-3-3', width: 18, dates: { open: 2019 } },
  ];

  const zones: Zone[] = [
    {
      id: 'zone-a',
      name: 'Зона А · Центр',
      points: [
        { x: -330, y: -190 },
        { x: 120, y: -200 },
        { x: 240, y: 120 },
        { x: 60, y: 270 },
        { x: -270, y: 210 },
      ],
      fill: '#2C5C78',
      hatch: 'diagonal',
      stroke: '#4E8FAE',
      opacity: 0.34,
      dates: { open: 1985 },
    },
    {
      id: 'zone-b',
      name: 'Зона Б · Нагорная',
      points: [
        { x: 40, y: 280 },
        { x: 400, y: 300 },
        { x: 460, y: 560 },
        { x: 150, y: 600 },
        { x: -20, y: 420 },
      ],
      fill: '#3B4468',
      hatch: 'dots',
      stroke: '#5F6C9A',
      opacity: 0.3,
      dates: { open: 1993 },
    },
    {
      id: 'zone-c',
      name: 'Промзона · Депо',
      points: [
        { x: 664, y: 56 },
        { x: 940, y: 78 },
        { x: 918, y: 272 },
        { x: 686, y: 250 },
      ],
      fill: '#54432A',
      hatch: 'grid',
      stroke: '#8A7048',
      opacity: 0.26,
      dates: { build: 1988, open: 1991 },
    },
  ];

  return {
    version: 1,
    id: 'demo-metronom',
    name: 'Нижний · демонстрационная схема',
    yearMin: 1982,
    yearMax: 2026,
    lines,
    segments,
    stations,
    transfers,
    terminals: [
      { id: 'term-1', lineId: 'line-1', segmentId: 'seg-1a', atEnd: 'start', preset: '3-switch', dates: { open: 1985 } },
      { id: 'term-2', lineId: 'line-1', segmentId: 'seg-1c', atEnd: 'end', preset: '6-switch', dates: { open: 1991 } },
      { id: 'term-3', lineId: 'line-1', segmentId: 'seg-1d', atEnd: 'end', preset: 'scissors', dates: { open: 2011 } },
      { id: 'term-4', lineId: 'line-2', segmentId: 'seg-2a', atEnd: 'start', preset: '3-switch', dates: { open: 1993 } },
      { id: 'term-5', lineId: 'line-2', segmentId: 'seg-2c', atEnd: 'end', preset: '6-switch', dates: { open: 2005 } },
      { id: 'term-6', lineId: 'line-3', segmentId: 'seg-3a', atEnd: 'start', preset: 'scissors', dates: { open: 2019 } },
      { id: 'term-7', lineId: 'line-3', segmentId: 'seg-3b', atEnd: 'end', preset: '3-switch', dates: { open: 2019 } },
    ],
    ssvs: [
      {
        id: 'ssv-1',
        name: 'ССВ-1 · Депо Северное',
        fromLineId: 'line-1',
        toLineId: 'line-1',
        depotId: 'depot-1',
        points: [
          { x: 466, y: -18 },
          { x: 560, y: 40 },
          { x: 664, y: 104 },
          { x: 712, y: 138 },
          { x: 764, y: 166 },
        ],
        dates: { build: 1988, open: 1991 },
      },
      {
        id: 'ssv-2',
        name: 'ССВ-2 · Связка линий',
        fromLineId: 'line-2',
        toLineId: 'line-1',
        depotId: 'depot-1',
        points: [
          { x: 120, y: 450 },
          { x: 300, y: 500 },
          { x: 520, y: 424 },
          { x: 650, y: 300 },
          { x: 736, y: 220 },
        ],
        dates: { build: 2002, open: 2005 },
      },
    ],
    depots: [
      {
        id: 'depot-1',
        name: 'ТЧ-1 «Северное»',
        pos: { x: 782, y: 168 },
        angle: 0.42,
        lineIds: ['line-1', 'line-2'],
        tracks: 7,
        stabledTrains: 9,
        active: true,
        dates: { build: 1988, open: 1991 },
      },
    ],
    zones,
    features: makeFeatures(),
    layers: LAYERS.map((l) => ({ ...l })),
    style: {
      glowIntensity: 1.0,
      depthMode: false,
      showTrains: true,
      showGrid: false,
      macroZoom: 1.12,
      font: 'sf-pro',
      customFont: '',
      labelSize: 12,
      labelColor: '#E5E7EB',
      showStationLabels: true,
      ground: '#121316',
      quarter: '#1A1D24',
      water: '#16202C',
      trainsEnabled: true,
      trainSpeed: 1,
      showYearOverlay: true,
      legend: {
        enabled: true,
        position: 'bottom-left',
        x: -880,
        y: 380,
        showLines: true,
        showTunnels: true,
        showInterchange: true,
        showConstruction: true,
        showDepot: true,
      },
    },
  };
}
