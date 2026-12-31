import type { MapFeature, MetroLine, Project, Station, TrackSegment, TransferLink } from '../types';
import { derivePalette } from './color';
import { createDemoProject } from './demo';
import { buildExits } from './exits';
import { geoToWorld, ribbon, setGeoOrigin, type LonLat } from './geo';
import { makePath, nearestOnPath, roundPolyline, slicePath, type Pt } from './geometry';
import { OSM_ATTRIBUTION, simplify, type CityGeo, type OsmRoute } from './osm';

/** Настройки импорта города. */
export interface ImportOptions {
  /** подложка: реки, вода, парки, магистрали, районы */
  substrate: boolean;
  /** линии метро из OSM */
  metro: boolean;
}

const COLORS_BY_NAME: Record<string, string> = {
  red: '#E0332B',
  darkred: '#B0241D',
  orange: '#E8792B',
  yellow: '#D8B62A',
  gold: '#D8A32A',
  green: '#3FA45B',
  darkgreen: '#2C7C43',
  lightgreen: '#6FC27F',
  blue: '#2A6BD4',
  darkblue: '#1F4E9E',
  lightblue: '#58A6DC',
  cyan: '#3FB6C4',
  teal: '#2E8B8B',
  purple: '#8A4BC4',
  violet: '#7B54C9',
  magenta: '#C4389A',
  pink: '#D76A9A',
  brown: '#8A5A34',
  grey: '#8B93A1',
  gray: '#8B93A1',
  black: '#3A3F47',
  white: '#C9CDD6',
};

const FALLBACK_COLORS = ['#E0332B', '#2A6BD4', '#3FA45B', '#E8A02B', '#8A4BC4', '#3FB6C4', '#C4389A', '#8A5A34'];

function routeColor(route: OsmRoute, index: number): string {
  const raw = route.color?.trim().toLowerCase();
  if (raw) {
    if (/^#?[0-9a-f]{6}$/.test(raw)) return raw.startsWith('#') ? raw : `#${raw}`;
    if (/^#?[0-9a-f]{3}$/.test(raw)) {
      const h = raw.replace('#', '');
      return `#${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}`;
    }
    const named = COLORS_BY_NAME[raw];
    if (named) return named;
    const first = raw.split(/[;,]/)[0].trim();
    if (COLORS_BY_NAME[first]) return COLORS_BY_NAME[first];
  }
  return FALLBACK_COLORS[index % FALLBACK_COLORS.length];
}

/* ─────────────────────────── подложка ─────────────────────────── */

function featuresFromCity(city: CityGeo): MapFeature[] {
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

  for (const river of city.rivers) {
    if (river.path.length < 2) continue;
    const mid = river.path[Math.floor(river.path.length / 2)];
    push('water', river.name, ribbon(river.path, river.width), undefined, geoToWorld(mid));
  }
  for (const area of city.areas) {
    if (area.ring.length < 4) continue;
    const pts = area.ring.map(geoToWorld);
    if (area.kind === 'water') {
      push('water', area.name, pts);
    } else {
      const anchor = pts[Math.floor(pts.length / 2)];
      push('park', area.kind === 'forest' ? `${area.name}` : area.name, pts, undefined, anchor);
    }
  }
  for (const road of city.roads) {
    if (road.path.length < 2) continue;
    const weight = road.klass === 'motorway' || road.klass === 'trunk' ? 1 : road.klass === 'primary' ? 0.8 : 0.62;
    push('road', road.name, road.path.map(geoToWorld), weight);
  }
  for (const d of city.districts) push('district', d.name, [geoToWorld(d.pos)]);
  return features;
}

/* ─────────────────────────── метро ─────────────────────────── */

/** Сшиваем куски линии в один протяжённый путь, начиная с самого длинного. */
function mergeChains(chains: Pt[][], tolerance = 60): Pt[] {
  const rest = chains.filter((c) => c.length > 1).sort((a, b) => pathLength(b) - pathLength(a));
  if (rest.length === 0) return [];
  const main = rest.shift() as Pt[];
  let changed = true;
  while (changed && rest.length > 0) {
    changed = false;
    const tail = main[main.length - 1];
    const head = main[0];
    for (let i = 0; i < rest.length; i++) {
      const chain = rest[i];
      const first = chain[0];
      const last = chain[chain.length - 1];
      if (dist2(tail, first) < tolerance) {
        main.push(...chain.slice(1));
      } else if (dist2(tail, last) < tolerance) {
        main.push(...chain.slice(0, -1).reverse());
      } else if (dist2(head, last) < tolerance) {
        main.unshift(...chain.slice(0, -1));
      } else if (dist2(head, first) < tolerance) {
        main.unshift(...chain.slice(1).reverse());
      } else {
        continue;
      }
      rest.splice(i, 1);
      changed = true;
      break;
    }
  }
  return main;
}

function dist2(a: Pt, b: Pt): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function pathLength(pts: Pt[]): number {
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += dist2(pts[i - 1], pts[i]);
  return total;
}

function yearOf(route: OsmRoute): number {
  const raw = route.startDate;
  const year = raw ? Number.parseInt(raw, 10) : NaN;
  if (Number.isFinite(year) && year > 1860 && year < 2100) return year;
  return new Date().getFullYear();
}

interface MetroBuild {
  lines: MetroLine[];
  segments: TrackSegment[];
  stations: Station[];
  transfers: TransferLink[];
  years: number[];
}

function buildMetro(city: CityGeo): MetroBuild {
  const lines: MetroLine[] = [];
  const segments: TrackSegment[] = [];
  const stations: Station[] = [];
  const transfers: TransferLink[] = [];
  const years: number[] = [];
  let exitSeq = 0;

  city.routes.forEach((route, index) => {
    const lineId = `line-${index + 1}`;
    const open = yearOf(route);
    years.push(open);
    const color = routeColor(route, index);

    const chain = mergeChains(route.paths.map((p) => simplify(p, 2.4).map(geoToWorld)));
    if (chain.length < 2) return;
    const poly = makePath(chain);

    // Проекции станций на осевую линию
    const projected = route.stops
      .map((stop) => {
        const near = nearestOnPath(poly, geoToWorld(stop.pos));
        return { name: stop.name, s: near.s, pos: near.pos, angle: near.angle, distance: near.distance };
      })
      .filter((stop) => stop.distance < 45)
      .sort((a, b) => a.s - b.s);

    // Убираем дубли (в OSM у станции бывает и stop_position, и станция)
    const stops = projected.filter((stop, i) => {
      if (i === 0) return true;
      const prev = projected[i - 1];
      return stop.s - prev.s > 6 || stop.name !== prev.name;
    });
    if (stops.length < 2) return;

    lines.push({
      id: lineId,
      name: route.name,
      code: String(index + 1),
      badgeShape: index % 3 === 0 ? 'circle' : index % 3 === 1 ? 'rounded-square' : 'capsule',
      palette: derivePalette(color),
      glow: 0.95,
      defaultTunnel: 'twin-6m',
      loop: false,
      branchRatio: 60,
      depotIds: [],
      visible: true,
      dates: { build: open - 4, open },
      order: index,
    });

    for (let i = 0; i < stops.length; i++) {
      const stop = stops[i];
      const id = `st-${index + 1}-${i + 1}`;
      const exits = buildExits(stop.pos, stop.angle, 'street-double', id.toUpperCase(), () => {
        exitSeq += 1;
        return `${id}-exit-${exitSeq}`;
      });
      stations.push({
        id,
        lineId,
        name: stop.name,
        pos: stop.pos,
        angle: stop.angle,
        marker: 'circle',
        platformType: 'island',
        platformLength: 96,
        depth: -12,
        exits,
        dates: { build: open - 4, open },
        labelSide: 'auto',
      });

      if (i > 0) {
        const prev = stops[i - 1];
        const slice = slicePath(poly, prev.s, stop.s);
        const points = slice.length >= 2 ? roundPolyline(slice, 18) : [prev.pos, stop.pos];
        segments.push({
          id: `seg-${index + 1}-${i}`,
          lineId,
          points,
          tunnelType: 'twin-6m',
          depth: -12,
          level: 0,
          dates: { build: open - 4, open },
        });
      }
    }
  });

  // Пересадки: близкие станции разных линий
  for (let i = 0; i < stations.length; i++) {
    for (let j = i + 1; j < stations.length; j++) {
      const a = stations[i];
      const b = stations[j];
      if (a.lineId === b.lineId) continue;
      const d = dist2(a.pos, b.pos);
      if (d > 34) continue;
      a.interchangeIds = [...(a.interchangeIds ?? []), b.id];
      b.interchangeIds = [...(b.interchangeIds ?? []), a.id];
      transfers.push({
        id: `tr-${transfers.length + 1}`,
        fromStationId: a.id,
        toStationId: b.id,
        width: 8,
        dates: { open: Math.max(Number(a.dates.open), Number(b.dates.open)) || years[0] || 2000 },
      });
    }
  }

  return { lines, segments, stations, transfers, years };
}

/* ─────────────────────────── проект ─────────────────────────── */

export function buildProjectFromCity(city: CityGeo, opts: ImportOptions): Project {
  const box = city.place.bbox;
  setGeoOrigin([(box.minLon + box.maxLon) / 2, (box.minLat + box.maxLat) / 2]);
  const base = createDemoProject();
  const metro = opts.metro ? buildMetro(city) : { lines: [], segments: [], stations: [], transfers: [], years: [] };
  const now = new Date().getFullYear();
  const years = metro.years.filter((y) => Number.isFinite(y));
  const yearMax = Math.max(now, ...years);
  const yearMin = Math.min(now - 1, ...(years.length > 0 ? years.map((y) => y - 6) : [now - 30]));

  const hasMetro = metro.lines.length > 0 && metro.stations.length > 1;

  return {
    ...base,
    id: `osm-${city.place.id}`,
    name: `${city.place.name} · схема`,
    yearMin: Math.max(1900, yearMin),
    yearMax,
    lines: hasMetro ? metro.lines : [],
    segments: hasMetro ? metro.segments : [],
    stations: hasMetro ? metro.stations : [],
    transfers: hasMetro ? metro.transfers : [],
    terminals: [],
    ssvs: [],
    depots: [],
    zones: [],
    features: opts.substrate ? featuresFromCity(city) : [],
    source: {
      label: OSM_ATTRIBUTION,
      place: city.place.name,
      bbox: city.place.bbox as unknown as number[],
      loadedAt: Date.now(),
    },
  };
}

/** Километры по прямой между двумя точками города — для сводки импорта. */
export function cityExtentKm(city: CityGeo): { width: number; height: number } {
  const [w, s] = [city.place.bbox.minLon, city.place.bbox.minLat];
  const [e, n] = [city.place.bbox.maxLon, city.place.bbox.maxLat];
  const latKm = (n - s) * 111.132;
  const lonKm = (e - w) * 111.32 * Math.cos(((n + s) / 2) * (Math.PI / 180));
  return { width: Math.round(lonKm), height: Math.round(latKm) };
}

export type { LonLat };
