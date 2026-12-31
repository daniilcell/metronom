import { geoToWorld, unitsPerDegLon, worldToGeo } from '../lib/geo';
import { s2w, type DrawContext, type Viewport } from './context';
import {
  getTile,
  peekTile,
  latOfTile,
  lonOfTile,
  providerOf,
  tileXOf,
  tileYOf,
  type TileProvider,
} from '../lib/tiles';
import { basemap } from '../state/basemap';

/** Доля закрытых тайлов на прошлом кадре — по ней решается, нужна ли векторная подложка. */
let lastCoverage = 0;

export function basemapCoverage(): number {
  return lastCoverage;
}

/** Векторную подложку рисуем, только если растровая карта недоступна. */
export function vectorSubstrateNeeded(): boolean {
  if (basemap.get() === 'none') return true;
  return lastCoverage < 0.55;
}

/** Зум тайлов: тайл должен занимать примерно `screenSize` экранных пикселей. */
export function tileZoomFor(provider: TileProvider, zoom: number): number {
  const screenPxPerDegree = unitsPerDegLon() * zoom;
  const level = Math.log2((360 * screenPxPerDegree) / provider.screenSize);
  if (!Number.isFinite(level)) return 3;
  return Math.max(2, Math.min(provider.maxZoom, Math.round(level)));
}

export interface TileRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Экранный прямоугольник тайла по его настоящим северо-западному и юго-восточному углам. */
export function tileScreenRect(view: Viewport, z: number, tx: number, ty: number): TileRect {
  const north = latOfTile(ty, z);
  const south = latOfTile(ty + 1, z);
  const west = lonOfTile(tx, z);
  const east = lonOfTile(tx + 1, z);
  const nw = geoToWorld([west, north]);
  const se = geoToWorld([east, south]);
  const x = nw.x * view.zoom + view.panX;
  const y = nw.y * view.zoom + view.panY;
  return {
    x,
    y,
    w: se.x * view.zoom + view.panX - x,
    h: se.y * view.zoom + view.panY - y,
  };
}

/** Рисуем тайл, а если он ещё не пришёл — его предка из кэша (без дырок на экране). */
function paintTile(d: DrawContext, provider: TileProvider, z: number, tx: number, ty: number, rect: TileRect): boolean {
  const { ctx } = d;
  for (let level = 0; level <= 4; level++) {
    const tz = z - level;
    if (tz < 1) break;
    const scale = 2 ** level;
    const px = Math.floor(tx / scale);
    const py = Math.floor(ty / scale);
    // точный тайл — запрашиваем, предков — только ищем в кэше (иначе лишний трафик)
    const tile = level === 0 ? getTile(provider, tz, px, py) : peekTile(provider, tz, px, py);
    if (!tile || tile.status !== 'ready' || !tile.image) continue;
    const img = tile.image;
    const ax = rect.x - 0.5;
    const ay = rect.y - 0.5;
    const aw = rect.w + 1;
    const ah = rect.h + 1;
    if (level === 0) {
      ctx.drawImage(img, ax, ay, aw, ah);
    } else {
      const iw = (img as { width: number }).width;
      const ih = (img as { height: number }).height;
      const fx = (tx - px * scale) / scale;
      const fy = (ty - py * scale) / scale;
      const fw = 1 / scale;
      const fh = 1 / scale;
      ctx.drawImage(img, fx * iw, fy * ih, fw * iw, fh * ih, ax, ay, aw, ah);
    }
    return tile.status === 'ready';
  }
  return false;
}

/**
 * Рисует растровую карту на весь кадр. Возвращает долю закрытых тайлов (0…1).
 * Тайлы берутся напрямую с публичных серверов OpenStreetMap или Esri, кэш живёт в памяти.
 */
export function drawBasemap(d: DrawContext): number {
  const provider = providerOf(basemap.get());
  if (!provider) {
    lastCoverage = 0;
    return 0;
  }
  const { ctx, view } = d;
  const z = tileZoomFor(provider, view.zoom);
  const count = 2 ** z;

  const topLeft = worldToGeo(s2w(view, { x: -24, y: -24 }));
  const bottomRight = worldToGeo(s2w(view, { x: view.width + 24, y: view.height + 24 }));

  const x0 = Math.max(0, Math.floor(tileXOf(topLeft[0], z)) - 1);
  const x1 = Math.min(count - 1, Math.floor(tileXOf(bottomRight[0], z)) + 1);
  const y0 = Math.max(0, Math.floor(tileYOf(topLeft[1], z)) - 1);
  const y1 = Math.min(count - 1, Math.floor(tileYOf(bottomRight[1], z)) + 1);

  ctx.save();
  ctx.setTransform(d.dpr, 0, 0, d.dpr, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'medium';

  let total = 0;
  let ready = 0;
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      const rect = tileScreenRect(view, z, tx, ty);
      // считаем только те тайлы, что реально попадают в кадр
      if (rect.x > view.width + 2 || rect.y > view.height + 2) continue;
      if (rect.x + rect.w < -2 || rect.y + rect.h < -2) continue;
      total += 1;
      const state = getTile(provider, z, tx, ty);
      const drawn = paintTile(d, provider, z, tx, ty, rect);
      if (drawn || state?.status === 'ready') ready += 1;
    }
  }

  if (provider.dim && total > 0 && ready > 0) {
    ctx.fillStyle = `rgba(14,15,18,${provider.dim})`;
    ctx.fillRect(0, 0, view.width, view.height);
  }
  ctx.restore();

  lastCoverage = total === 0 ? 0 : ready / total;
  return lastCoverage;
}
