import type { LonLat } from './geo';
import { geoKm, geoToWorld } from './geo';
import type { Pt } from './geometry';

/**
 * Загрузка настоящих картографических данных из OpenStreetMap.
 *
 * Работает полностью в браузере: Nominatim ищет город, Overpass отдаёт
 * геометрию (реки, воду, парки, магистрали, районы) и линии метро.
 * Данные © участники OpenStreetMap, лицензия ODbL.
 */

export interface Bbox {
  minLon: number;
  minLat: number;
  maxLon: number;
  maxLat: number;
}

export interface OsmPlace {
  id: string;
  name: string;
  display: string;
  bbox: Bbox;
  kind: string;
}

export interface OsmRiver {
  name: string;
  path: LonLat[];
  /** ширина русла, м */
  width: number;
}

export interface OsmArea {
  name: string;
  ring: LonLat[];
  kind: 'water' | 'park' | 'forest';
}

export interface OsmRoad {
  name: string;
  path: LonLat[];
  klass: 'motorway' | 'trunk' | 'primary' | 'secondary';
}

export interface OsmDistrict {
  name: string;
  pos: LonLat;
}

export interface OsmRouteStop {
  name: string;
  pos: LonLat;
}

export interface OsmRoute {
  name: string;
  color?: string;
  /** дата открытия из тегов OSM (start_date / opening_date) */
  startDate?: string;
  paths: LonLat[][];
  stops: OsmRouteStop[];
}

export interface CityGeo {
  place: OsmPlace;
  rivers: OsmRiver[];
  areas: OsmArea[];
  roads: OsmRoad[];
  districts: OsmDistrict[];
  routes: OsmRoute[];
}

export type OsmErrorKind = 'network' | 'parse' | 'empty';

export class OsmError extends Error {
  constructor(
    message: string,
    readonly kind: OsmErrorKind,
  ) {
    super(message);
    this.name = 'OsmError';
  }
}

/* ─────────────────────────── сеть ─────────────────────────── */

const NOMINATIM = 'https://nominatim.openstreetmap.org/search';

/** Несколько зеркал Overpass: если одно недоступно, пробуем следующее. */
const OVERPASS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

const TIMEOUT_SEARCH = 15000;
const TIMEOUT_OVERPASS = 90000;

async function request(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    if (!res.ok) throw new OsmError(`Сервис ответил ${res.status}`, 'network');
    return res;
  } catch (err) {
    if (err instanceof OsmError) throw err;
    const aborted = (err as Error).name === 'AbortError';
    throw new OsmError(
      aborted ? 'Сервис не ответил вовремя' : 'Нет связи с сервисом (проверьте сеть или блокировщик)',
      'network',
    );
  } finally {
    clearTimeout(timer);
  }
}

/* ─────────────────────────── поиск города ─────────────────────────── */

interface NominatimItem {
  place_id?: number;
  osm_type?: string;
  osm_id?: number;
  display_name?: string;
  name?: string;
  type?: string;
  class?: string;
  lat?: string;
  lon?: string;
  boundingbox?: string[];
}

const SETTLEMENTS = new Set([
  'city',
  'town',
  'village',
  'municipality',
  'administrative',
  'borough',
  'district',
  'suburb',
]);

export async function searchPlaces(query: string): Promise<OsmPlace[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const url = `${NOMINATIM}?format=jsonv2&limit=8&accept-language=ru&q=${encodeURIComponent(q)}`;
  const res = await request(url, { method: 'GET' }, TIMEOUT_SEARCH);
  const raw = (await res.json()) as NominatimItem[];
  if (!Array.isArray(raw)) throw new OsmError('Геокодер вернул неожиданный ответ', 'parse');
  const places = raw
    .map((item) => toPlace(item))
    .filter((p): p is OsmPlace => p !== null);
  places.sort((a, b) => {
    const sa = SETTLEMENTS.has(a.kind) ? 0 : 1;
    const sb = SETTLEMENTS.has(b.kind) ? 0 : 1;
    return sa - sb;
  });
  return places;
}

function toPlace(item: NominatimItem): OsmPlace | null {
  const box = item.boundingbox;
  if (!box || box.length !== 4) return null;
  const [south, north, west, east] = box.map(Number);
  if (![south, north, west, east].every((v) => Number.isFinite(v))) return null;
  const display = item.display_name ?? item.name ?? 'Без названия';
  return {
    id: `osm-${item.osm_type ?? 'x'}-${item.osm_id ?? item.place_id ?? 0}`,
    name: (item.name ?? display.split(',')[0]).trim(),
    display,
    bbox: { minLon: west, minLat: south, maxLon: east, maxLat: north },
    kind: item.type ?? item.class ?? 'place',
  };
}

/* ─────────────────────────── запрос Overpass ─────────────────────────── */

export function buildOverpassQuery(bbox: Bbox, withMetro: boolean): string {
  const bb = `${bbox.minLat},${bbox.minLon},${bbox.maxLat},${bbox.maxLon}`;
  const parts = [
    `way["waterway"="river"](${bb});`,
    `way["natural"="water"](${bb});`,
    `relation["natural"="water"](${bb});`,
    `way["leisure"~"^(park|garden|nature_reserve)$"]["name"](${bb});`,
    `relation["leisure"="park"]["name"](${bb});`,
    `way["landuse"~"^(forest|recreation_ground)$"]["name"](${bb});`,
    `way["highway"~"^(motorway|trunk|primary)$"](${bb});`,
    `node["place"~"^(suburb|quarter|city_district|borough|town)$"]["name"](${bb});`,
  ];
  if (withMetro) {
    parts.push(
      `relation["route"="subway"](${bb});`,
      `node["railway"="station"]["station"="subway"](${bb});`,
      `node["public_transport"="station"]["subway"="yes"](${bb});`,
    );
  }
  // geom(bbox) обрезает геометрию по рамке города: крупные отношения (русла Волги,
  // лесные массивы) не тащат в ответ килобайты за пределами схемы.
  return `[out:json][timeout:${withMetro ? 90 : 60}][maxsize:33554432];\n(\n  ${parts.join('\n  ')}\n);\nout geom(${bb});`;
}

interface OverpassNode {
  lat?: number;
  lon?: number;
}

interface OverpassMember {
  type: string;
  ref: number;
  role?: string;
  geometry?: OverpassNode[];
}

interface OverpassElement {
  type: string;
  id: number;
  tags?: Record<string, string>;
  geometry?: OverpassNode[];
  lat?: number;
  lon?: number;
  members?: OverpassMember[];
}

export async function loadCity(
  place: OsmPlace,
  withMetro: boolean,
  onStage?: (stage: string) => void,
): Promise<CityGeo> {
  onStage?.('Запрос к OpenStreetMap…');
  const query = buildOverpassQuery(place.bbox, withMetro);
  let payload: { elements?: OverpassElement[] } | null = null;
  let lastError: unknown = null;
  for (const endpoint of OVERPASS) {
    try {
      const res = await request(
        endpoint,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ data: query }).toString(),
        },
        TIMEOUT_OVERPASS,
      );
      payload = (await res.json()) as { elements?: OverpassElement[] };
      break;
    } catch (err) {
      lastError = err;
    }
  }
  if (!payload) throw lastError instanceof Error ? lastError : new OsmError('Overpass недоступен', 'network');
  onStage?.('Разбор геометрии…');
  const city = parseOverpass(payload, place);
  if (city.rivers.length + city.areas.length + city.roads.length === 0) {
    throw new OsmError('В этих границах нет данных OpenStreetMap', 'empty');
  }
  return city;
}

/* ─────────────────────────── разбор ответа ─────────────────────────── */

function toLonLat(node: OverpassNode): LonLat | null {
  if (typeof node.lat !== 'number' || typeof node.lon !== 'number') return null;
  return [node.lon, node.lat];
}

function wayPath(element: OverpassElement): LonLat[] {
  if (!element.geometry) return [];
  return element.geometry.map(toLonLat).filter((p): p is LonLat => p !== null);
}

/** Сшивка разорванных контуров/линий по совпадающим концам (допуск ~50 м). */
export function stitch(parts: LonLat[][], tolerance = 0.0006): LonLat[][] {
  const rest = parts.filter((p) => p.length > 1).map((p) => p.slice());
  const out: LonLat[][] = [];
  while (rest.length > 0) {
    const chain = rest.shift() as LonLat[];
    let guard = 0;
    while (guard++ < 500) {
      const head = chain[0];
      const tail = chain[chain.length - 1];
      let joined = false;
      for (let i = 0; i < rest.length; i++) {
        const candidate = rest[i];
        const cHead = candidate[0];
        const cTail = candidate[candidate.length - 1];
        if (near(tail, cHead, tolerance)) {
          chain.push(...candidate.slice(1));
        } else if (near(tail, cTail, tolerance)) {
          chain.push(...candidate.slice(0, -1).reverse());
        } else if (near(head, cTail, tolerance)) {
          chain.unshift(...candidate.slice(0, -1));
        } else if (near(head, cHead, tolerance)) {
          chain.unshift(...candidate.slice(1).reverse());
        } else {
          continue;
        }
        rest.splice(i, 1);
        joined = true;
        break;
      }
      if (!joined) break;
    }
    out.push(chain);
  }
  return out;
}

function near(a: LonLat, b: LonLat, tol: number): boolean {
  return Math.abs(a[0] - b[0]) < tol && Math.abs(a[1] - b[1]) < tol;
}

function ringOf(path: LonLat[]): LonLat[] {
  if (path.length < 4) return [];
  const first = path[0];
  const last = path[path.length - 1];
  if (near(first, last, 1e-9)) return path;
  return [...path, first];
}

function areaOf(el: OverpassElement, requireName: boolean): { name: string; path: LonLat[] } | null {
  const name = el.tags?.name ?? '';
  if (requireName && !name) return null;
  if (el.type === 'way') {
    const path = ringOf(wayPath(el));
    return path.length >= 4 ? { name, path } : null;
  }
  if (el.type === 'relation' && el.members) {
    const outer = el.members
      .filter((m) => m.type === 'way' && (m.role === 'outer' || !m.role) && m.geometry)
      .map((m) => m.geometry?.map(toLonLat).filter((p): p is LonLat => p !== null) ?? []);
    const rings = stitch(outer).map(ringOf).filter((r) => r.length >= 4);
    if (rings.length === 0) return null;
    // Берём самый крупный контур — для схемы этого достаточно.
    rings.sort((a, b) => b.length - a.length);
    return { name, path: rings[0] };
  }
  return null;
}

function widthOf(tags: Record<string, string> | undefined): number {
  const raw = tags?.width;
  if (raw) {
    const value = Number.parseFloat(raw.replace(',', '.'));
    if (Number.isFinite(value) && value > 2) return Math.min(2500, value);
  }
  return 200;
}

export function parseOverpass(payload: { elements?: OverpassElement[] }, place: OsmPlace): CityGeo {
  const elements = payload.elements ?? [];
  const riverParts = new Map<string, { parts: LonLat[][]; width: number }>();
  const areas: OsmArea[] = [];
  const roads: OsmRoad[] = [];
  const districts: OsmDistrict[] = [];
  const metroStops: OsmRouteStop[] = [];
  const routes: OsmRoute[] = [];

  for (const el of elements) {
    const tags = el.tags ?? {};

    // Реки — осевые линии с шириной русла
    if (el.type === 'way' && tags.waterway === 'river') {
      const path = wayPath(el);
      if (path.length > 1) {
        const name = tags.name ?? 'Река';
        const group = riverParts.get(name);
        if (group) {
          group.parts.push(path);
          group.width = Math.max(group.width, widthOf(tags));
        } else {
          riverParts.set(name, { parts: [path], width: widthOf(tags) });
        }
      }
      continue;
    }

    // Вода, парки, лес
    if (tags.natural === 'water' || tags.leisure || tags.landuse) {
      const area = areaOf(el, tags.natural !== 'water');
      if (area) {
        const kind: OsmArea['kind'] =
          tags.natural === 'water' ? 'water' : tags.landuse === 'forest' ? 'forest' : 'park';
        areas.push({ name: area.name, ring: area.path, kind });
      }
      if (tags.natural === 'water' || tags.leisure || tags.landuse) continue;
    }

    // Магистрали
    if (el.type === 'way' && tags.highway) {
      const path = wayPath(el);
      const klass = tags.highway;
      if (
        path.length > 1 &&
        (klass === 'motorway' || klass === 'trunk' || klass === 'primary' || klass === 'secondary')
      ) {
        roads.push({
          name: tags.name ?? '',
          path,
          klass: klass as OsmRoad['klass'],
        });
      }
      continue;
    }

    // Районы города
    if (el.type === 'node' && tags.place && tags.name && typeof el.lat === 'number' && typeof el.lon === 'number') {
      districts.push({ name: tags.name, pos: [el.lon, el.lat] });
      continue;
    }

    // Станции метро
    if (el.type === 'node' && tags.name && typeof el.lat === 'number' && typeof el.lon === 'number') {
      if (tags.railway === 'station' || tags.public_transport === 'station') {
        metroStops.push({ name: tags.name, pos: [el.lon, el.lat] });
      }
      continue;
    }

    // Линии метро
    if (el.type === 'relation' && tags.route === 'subway' && el.members) {
      const ways = el.members
        .filter((m) => m.type === 'way' && m.geometry)
        .map((m) => m.geometry?.map(toLonLat).filter((p): p is LonLat => p !== null) ?? []);
      const paths = stitch(ways).filter((p) => p.length > 1);
      if (paths.length > 0) {
        routes.push({
          name: tags.name ?? tags.ref ?? 'Линия метро',
          color: tags.colour,
          startDate: tags.start_date ?? tags.opening_date,
          paths,
          stops: [],
        });
      }
    }
  }

  // Станции раздаём ближайшей линии
  for (const route of routes) {
    route.stops = metroStops.filter((stop) => fitsRoute(route, stop.pos));
  }

  // Реки: куски одной реки сшиваем и упрощаем — русло должно быть непрерывным.
  const rivers: OsmRiver[] = [];
  for (const [name, group] of riverParts) {
    for (const chain of stitch(group.parts, 0.0009)) {
      const path = simplify(chain, 2.6);
      if (path.length > 1) rivers.push({ name, path, width: group.width });
    }
  }

  // Контуры: бережём форму, но не тащим тысячи точек в кадр и в .json.
  const shapedAreas = areas
    .map((area) => ({ ...area, ring: closeRing(simplify(area.ring.slice(0, -1), 3.2), 1600) }))
    .filter((area) => area.ring.length >= 4 && spanUnits(area.ring) > 3)
    .sort((a, b) => areaSize(b.ring) - areaSize(a.ring))
    .slice(0, 1200);

  const shapedRoads = roads
    .map((road) => ({ ...road, path: simplify(road.path, 1.8) }))
    .filter((road) => road.path.length > 1)
    .sort((a, b) => pathKm(b.path) - pathKm(a.path))
    .slice(0, 2400);

  return {
    place,
    rivers,
    areas: shapedAreas,
    roads: shapedRoads,
    districts: districts.slice(0, 80),
    routes: routes.filter((r) => r.stops.length > 1),
  };
}

/** Замыкаем контур, прореживая его, если точек всё ещё слишком много. */
function closeRing(path: LonLat[], maxPoints: number): LonLat[] {
  if (path.length < 3) return [];
  let ring = path;
  if (ring.length > maxPoints) {
    const step = Math.ceil(ring.length / maxPoints);
    const thinned = ring.filter((_, i) => i % step === 0);
    ring = thinned.length >= 3 ? thinned : ring.slice(0, 3);
  }
  const first = ring[0];
  const last = ring[ring.length - 1];
  return near(first, last, 1e-9) ? ring : [...ring, first];
}

function spanUnits(ring: LonLat[]): number {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of ring) {
    const w = geoToWorld(p);
    if (w.x < minX) minX = w.x;
    if (w.x > maxX) maxX = w.x;
    if (w.y < minY) minY = w.y;
    if (w.y > maxY) maxY = w.y;
  }
  return Math.hypot(maxX - minX, maxY - minY);
}

function areaSize(ring: LonLat[]): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = geoToWorld(ring[i]);
    const b = geoToWorld(ring[(i + 1) % ring.length]);
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum / 2);
}

function pathKm(path: LonLat[]): number {
  let total = 0;
  for (let i = 1; i < path.length; i++) total += geoKm(path[i - 1], path[i]);
  return total;
}

function fitsRoute(route: OsmRoute, pos: LonLat): boolean {
  const target = geoToWorld(pos);
  let best = Infinity;
  for (const path of route.paths) {
    for (let i = 1; i < path.length; i++) {
      const a = geoToWorld(path[i - 1]);
      const b = geoToWorld(path[i]);
      const d = pointSegmentDistance(target, a, b);
      if (d < best) best = d;
    }
  }
  return best < 45; // ≈ 380 м
}

function pointSegmentDistance(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len));
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

/* ─────────────────────────── упрощение ─────────────────────────── */

/** Дуглас — Пекер в мировых координатах: бережём точки, важные для формы. */
export function simplify(path: LonLat[], epsilonUnits = 2.4): LonLat[] {
  if (path.length < 3) return path.slice();
  const pts = path.map(geoToWorld);
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length > 0) {
    const [first, last] = stack.pop() as [number, number];
    let maxDist = -1;
    let index = -1;
    for (let i = first + 1; i < last; i++) {
      const d = pointSegmentDistance(pts[i], pts[first], pts[last]);
      if (d > maxDist) {
        maxDist = d;
        index = i;
      }
    }
    if (index >= 0 && maxDist > epsilonUnits) {
      keep[index] = 1;
      stack.push([first, index], [index, last]);
    }
  }
  const out: LonLat[] = [];
  for (let i = 0; i < path.length; i++) if (keep[i]) out.push(path[i]);
  return out;
}

export const OSM_ATTRIBUTION = '© Участники OpenStreetMap · ODbL';
