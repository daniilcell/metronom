import type {
  Layer,
  MapFeature,
  MetroLine,
  Project,
  Station,
  TrackSegment,
  Zone,
} from '../types';
import { derivePalette } from './color';
import { buildExits } from './exits';
import { geoToWorld, ribbon } from './geo';
import { roundPolyline, type Pt } from './geometry';
import { DISTRICTS, LAKES, PARKS, RIVERS, ROADS } from '../data/nizhny';
import { NN_DEPOT, NN_LINES, NN_SSVS, NN_ZONES } from '../data/nn-metro';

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
    defaultTunnel: 'twin-6m',
    loop: false,
    branchRatio: 65,
    depotIds: [],
    visible: true,
    dates: { build: opts.build ?? opts.opened - 2, open: opts.opened },
    order: 0,
    ...opts,
  };
}

/* ─────────────────────────── геоподложка ─────────────────────────── */

function makeFeatures(): MapFeature[] {
  const features: MapFeature[] = [];
  let n = 0;
  const push = (
    kind: MapFeature['kind'],
    name: string,
    points: Pt[],
    weight?: number,
    anchor?: Pt,
  ) => {
    features.push({ id: `${kind}-${++n}`, name, kind, points, weight, anchor });
  };

  for (const river of RIVERS) {
    const mid = river.path[Math.floor(river.path.length * 0.45)];
    push('water', river.name, ribbon(river.path, river.width), undefined, geoToWorld(mid));
  }
  for (const lake of LAKES) push('water', lake.name, lake.ring.map(geoToWorld));
  for (const park of PARKS) push('park', park.name, park.ring.map(geoToWorld));

  for (const road of ROADS) {
    const weight = road.kind === 'bridge' ? 0.5 : road.kind === 'street' ? 0.72 : 1;
    push('road', road.name, road.path.map(geoToWorld), weight);
  }
  for (const d of DISTRICTS) push('district', d.name, [geoToWorld(d.pos)]);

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

/* ─────────────────────────── проект ─────────────────────────── */

const segmentId = (lineId: string, index: number): string => `seg-${lineId}-${index}`;

export function createDemoProject(): Project {
  const lines: MetroLine[] = NN_LINES.map((l, order) =>
    makeLine(l.id, l.name, l.code, l.color, {
      opened: l.opened,
      build: l.build,
      badgeShape: l.badgeShape,
      glow: l.glow,
      defaultTunnel: l.tunnel,
      depotIds: l.id === 'line-1' ? [NN_DEPOT.id] : [],
      order,
    }),
  );

  /* Трассы: сегмент на каждый перегон, станции строго на осях путей. */
  const segments: TrackSegment[] = [];
  const stationPos = new Map<string, Pt>();
  const stationAngle = new Map<string, number>();

  for (const line of NN_LINES) {
    for (let i = 1; i < line.stations.length; i++) {
      const from = line.stations[i - 1];
      const to = line.stations[i];
      const a = geoToWorld(from.pos);
      const b = geoToWorld(to.pos);
      stationPos.set(from.id, a);
      stationPos.set(to.id, b);
      const points = roundPolyline([a, ...(to.via ?? []).map(geoToWorld), b], 26);
      segments.push({
        id: segmentId(line.id, i),
        lineId: line.id,
        points,
        tunnelType: line.tunnel,
        depth: to.depth,
        level: 0,
        // перегон вводится вместе с обеими станциями
        dates: {
          build: Math.max(from.build, to.build),
          open: Math.max(from.open, to.open),
        },
      });
      const last = points.length - 1;
      stationAngle.set(to.id, heading(points[last - 1], points[last]));
      if (i === 1) stationAngle.set(from.id, heading(points[0], points[1]));
    }
  }

  /* Станции */
  let exitSeq = 0;
  const stations: Station[] = [];
  for (const line of NN_LINES) {
    for (const st of line.stations) {
      const pos = stationPos.get(st.id) as Pt;
      const angle = stationAngle.get(st.id) ?? 0;
      const exits = buildExits(pos, angle, st.exits ?? 'street-double', st.id.toUpperCase(), () => {
        exitSeq += 1;
        return `${st.id}-exit-${exitSeq}`;
      });
      stations.push({
        id: st.id,
        lineId: line.id,
        name: st.name,
        pos,
        angle,
        marker: 'circle',
        platformType: st.platformType ?? 'island',
        platformLength: 96,
        depth: st.depth,
        exits,
        dates: { build: st.build, open: st.open },
        labelSide: st.labelSide ?? 'auto',
      });
    }
  }

  /* Пересадка «Московская»: две платформы в одном узле. */
  const transfers = [
    {
      id: 'tr-1',
      fromStationId: 'st-l1-moskovskaya',
      toStationId: 'st-l2-moskovskaya',
      width: 9,
      dates: { build: 1990, open: 1993 },
    },
  ];
  for (const s of stations) {
    if (s.id === 'st-l1-moskovskaya') s.interchangeIds = ['st-l2-moskovskaya'];
    if (s.id === 'st-l2-moskovskaya') s.interchangeIds = ['st-l1-moskovskaya'];
  }

  const zones: Zone[] = NN_ZONES.map((z, i) => ({
    id: `zone-${i + 1}`,
    name: z.name,
    points: z.ring.map(geoToWorld),
    fill: '#3B82F6',
    stroke: '#7AA7E8',
    hatch: i === 0 ? 'diagonal' : 'none',
    opacity: i === 0 ? 0.16 : 0.12,
    dates: { open: i === 0 ? 1977 : 1985 },
  }));

  const depotPos = geoToWorld(NN_DEPOT.pos);

  return {
    version: 1,
    id: 'nn-metro',
    name: 'Нижний Новгород · метрополитен',
    yearMin: 1977,
    yearMax: 2026,
    lines,
    segments,
    stations,
    transfers,
    terminals: [
      {
        id: 'term-1',
        lineId: 'line-1',
        segmentId: segmentId('line-1', 2),
        atEnd: 'start',
        preset: 'scissors',
        dates: { build: 2010, open: 2012 },
      },
      {
        id: 'term-2',
        lineId: 'line-1',
        segmentId: segmentId('line-1', 11),
        atEnd: 'end',
        preset: '3-switch',
        dates: { build: 1985, open: 1989 },
      },
      {
        id: 'term-3',
        lineId: 'line-2',
        segmentId: segmentId('line-2', 3),
        atEnd: 'start',
        preset: 'scissors',
        dates: { build: 1998, open: 2002 },
      },
      {
        id: 'term-4',
        lineId: 'line-2',
        segmentId: segmentId('line-2', 6),
        atEnd: 'end',
        preset: 'scissors',
        dates: { build: 2013, open: 2018 },
      },
    ],
    ssvs: NN_SSVS.map((s) => ({
      id: s.id,
      name: s.name,
      fromLineId: s.fromLineId,
      toLineId: s.toLineId,
      depotId: s.depotId,
      points: s.points.map(geoToWorld),
      dates: { build: s.build, open: s.open },
    })),
    depots: [
      {
        id: NN_DEPOT.id,
        name: NN_DEPOT.name,
        pos: depotPos,
        angle: NN_DEPOT.angle,
        lineIds: NN_DEPOT.lineIds,
        tracks: NN_DEPOT.tracks,
        stabledTrains: NN_DEPOT.stabledTrains,
        active: true,
        dates: { build: NN_DEPOT.build, open: NN_DEPOT.open },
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
        x: -1100,
        y: 900,
        showLines: true,
        showTunnels: true,
        showInterchange: true,
        showConstruction: true,
        showDepot: true,
      },
    },
  };
}

/** Угол направления «из точки a в точку b» в экранных координатах. */
function heading(from: Pt | undefined, to: Pt | undefined): number {
  if (!from || !to) return 0;
  return Math.atan2(to.y - from.y, to.x - from.x);
}
