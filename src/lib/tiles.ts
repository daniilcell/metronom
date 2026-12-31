/**
 * Растровая картографическая подложка: тайлы (Web Mercator, XYZ).
 *
 * Схема проекта живёт в собственной равнопромежуточной проекции (`geo.ts`),
 * поэтому каждый тайл ставится на экран по своим настоящим углам: север/юг
 * дают вертикальные границы, запад/восток — горизонтальные. В пределах города
 * искажение Меркатора на одном тайле — доли пикселя, так что сетка станций и
 * путей ложится ровно на улицы.
 */

export type BasemapId = 'osm-dark' | 'osm' | 'esri-dark' | 'none';

export interface TileProvider {
  id: Exclude<BasemapId, 'none'>;
  label: string;
  hint: string;
  /** шаблон адреса тайла */
  url: (z: number, x: number, y: number) => string;
  maxZoom: number;
  /** желаемый размер тайла на экране в CSS-пикселях */
  screenSize: number;
  attribution: string;
  /** перекрасить светлый растр под тёмную тему (один раз при загрузке) */
  invert?: boolean;
  /** затемнение поверх светлой карты */
  dim?: number;
}

/** Официальный тайловый сервер OpenStreetMap: без ключа, с CORS и обязательной атрибуцией. */
const OSM_TILE = (z: number, x: number, y: number) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;

export const PROVIDERS: TileProvider[] = [
  {
    id: 'osm-dark',
    label: 'Схема OSM',
    hint: 'Карта OpenStreetMap, перекрашенная под тёмную тему',
    url: OSM_TILE,
    maxZoom: 19,
    screenSize: 256,
    attribution: '© Участники OpenStreetMap',
    invert: true,
  },
  {
    id: 'osm',
    label: 'OSM светлая',
    hint: 'Классическая карта OpenStreetMap как есть — для печати',
    url: OSM_TILE,
    maxZoom: 19,
    screenSize: 256,
    attribution: '© Участники OpenStreetMap',
  },
  {
    id: 'esri-dark',
    label: 'Тёмная (Esri)',
    hint: 'World Dark Gray Canvas — тёмная карта без подписей',
    url: (z, x, y) =>
      `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/${z}/${y}/${x}`,
    maxZoom: 16,
    screenSize: 256,
    attribution: '© Esri, HERE, Garmin',
  },
];

export function providerOf(id: BasemapId): TileProvider | null {
  return PROVIDERS.find((p) => p.id === id) ?? null;
}

export const OSM_RASTER_ATTRIBUTION = '© Участники OpenStreetMap · ODbL';

/* ─────────────────────────── математика тайлов ─────────────────────────── */

export function tileXOf(lon: number, z: number): number {
  return ((lon + 180) / 360) * 2 ** z;
}

export function tileYOf(lat: number, z: number): number {
  const clamped = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const rad = (clamped * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * 2 ** z;
}

export function lonOfTile(x: number, z: number): number {
  return (x / 2 ** z) * 360 - 180;
}

export function latOfTile(y: number, z: number): number {
  const n = Math.PI - (2 * Math.PI * y) / 2 ** z;
  return (180 / Math.PI) * Math.atan(Math.sinh(n));
}

/* ─────────────────────────── кэш и загрузка ─────────────────────────── */

export type TileImage = CanvasImageSource & { width: number; height: number };

export interface TileState {
  status: 'loading' | 'ready' | 'error';
  image: TileImage | null;
  loadedAt: number;
  usedAt: number;
}

const cache = new Map<string, TileState>();
const MAX_TILES = 420;
let epoch = 0;
let requests = 0;

/** Счётчик загрузок: по нему кадр понимает, что пора перерисоваться. */
export function tileEpoch(): number {
  return epoch;
}

export function pendingTiles(): number {
  let n = 0;
  for (const t of cache.values()) if (t.status === 'loading') n += 1;
  return n;
}

export type TileLoader = (
  url: string,
  opts: { invert: boolean },
  done: (image: TileImage | null) => void,
) => void;

const OSM_DARK_FILTER = 'invert(1) hue-rotate(180deg) saturate(0.42) contrast(0.9) brightness(0.92)';

/** Перекраска светлого растра под тёмную тему — один раз на тайл, не на кадр. */
const browserLoader: TileLoader = (url, opts, done) => {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.decoding = 'async';
  img.onload = () => {
    if (!opts.invert) {
      done(img);
      return;
    }
    try {
      const size = Math.max(img.naturalWidth || 256, 256);
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const g = canvas.getContext('2d');
      if (!g) {
        done(img);
        return;
      }
      g.filter = OSM_DARK_FILTER;
      g.drawImage(img, 0, 0, size, size);
      done(canvas);
    } catch {
      done(img);
    }
  };
  img.onerror = () => done(null);
  img.src = url;
};

let loader: TileLoader | null = null;

/** Подмена загрузчика — нужна headless-проверкам без сети. */
export function setTileLoader(fn: TileLoader | null): void {
  loader = fn;
  cache.clear();
  epoch += 1;
}

export function resetTiles(): void {
  cache.clear();
  epoch += 1;
}

/** Ключ кэша не зависит от перекраски: один и тот же тайл OSM нужен обоим стилям. */
function cacheKey(provider: TileProvider, z: number, x: number, y: number): string {
  const base = provider.url(z, x, y);
  return `${base}${provider.invert ? '#dark' : ''}`;
}

function prune(): void {
  if (cache.size <= MAX_TILES) return;
  const ready = [...cache.entries()]
    .filter(([, t]) => t.status !== 'loading')
    .sort((a, b) => a[1].usedAt - b[1].usedAt);
  const excess = cache.size - MAX_TILES;
  for (let i = 0; i < excess && i < ready.length; i++) cache.delete(ready[i][0]);
}

/** Только поиск в кэше — без запроса в сеть (для тайлов-предков). */
export function peekTile(provider: TileProvider, z: number, x: number, y: number): TileState | undefined {
  const hit = cache.get(cacheKey(provider, z, x, y));
  if (hit) hit.usedAt = Date.now();
  return hit;
}

export function getTile(provider: TileProvider, z: number, x: number, y: number): TileState | undefined {
  const key = cacheKey(provider, z, x, y);
  const hit = cache.get(key);
  if (hit) {
    hit.usedAt = Date.now();
    return hit;
  }
  const active = loader ?? (typeof Image === 'undefined' ? null : browserLoader);
  if (!active) return undefined;
  const state: TileState = { status: 'loading', image: null, loadedAt: 0, usedAt: Date.now() };
  cache.set(key, state);
  requests += 1;
  active(provider.url(z, x, y), { invert: Boolean(provider.invert) }, (image) => {
    state.image = image;
    state.status = image ? 'ready' : 'error';
    state.loadedAt = Date.now();
    state.usedAt = Date.now();
    epoch += 1;
    prune();
  });
  return state;
}

export function tileStats(): { cached: number; requests: number; epoch: number } {
  return { cached: cache.size, requests, epoch };
}
