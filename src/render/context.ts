import type { Layer, LayerId, Project, Selection, StyleConfig, TrainState } from '../types';
import type { NetworkModel } from '../lib/network';
import type { Pt } from '../lib/geometry';
import type { TrainSim } from '../lib/sim';
import type { TravelResult } from '../lib/travel';

export interface Viewport {
  width: number;
  height: number;
  zoom: number;
  panX: number;
  panY: number;
}

export interface WorldRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface DraftShape {
  kind: 'line' | 'zone' | 'ssv';
  points: Pt[];
}

export interface DrawContext {
  ctx: CanvasRenderingContext2D;
  project: Project;
  net: NetworkModel;
  view: Viewport;
  style: StyleConfig;
  layers: Record<LayerId, Layer>;
  selection: Selection;
  hover: Selection;
  year: number;
  trains: TrainState[];
  sim: TrainSim | null;
  draft: DraftShape | null;
  /** режим изохрон: время в пути от выбранной станции */
  travel: TravelResult | null;
  dpr: number;
  time: number;
  interactive: boolean;
}

export const w2s = (view: Viewport, p: Pt): Pt => ({
  x: p.x * view.zoom + view.panX,
  y: p.y * view.zoom + view.panY,
});

export const s2w = (view: Viewport, p: Pt): Pt => ({
  x: (p.x - view.panX) / view.zoom,
  y: (p.y - view.panY) / view.zoom,
});

export function visibleWorldRect(view: Viewport, pad = 80): WorldRect {
  const a = s2w(view, { x: -pad, y: -pad });
  const b = s2w(view, { x: view.width + pad, y: view.height + pad });
  return { x0: a.x, y0: a.y, x1: b.x, y1: b.y };
}

export function inView(r: WorldRect, p: Pt, pad = 0): boolean {
  return p.x >= r.x0 - pad && p.x <= r.x1 + pad && p.y >= r.y0 - pad && p.y <= r.y1 + pad;
}

/** Отрисовка в экранных координатах (текст, HUD, легенда) без влияния зума. */
export function withScreenSpace(
  d: DrawContext,
  fn: (ctx: CanvasRenderingContext2D) => void,
): void {
  const { ctx } = d;
  ctx.save();
  ctx.setTransform(d.dpr, 0, 0, d.dpr, 0, 0);
  fn(ctx);
  ctx.restore();
}

export function applyWorldTransform(d: DrawContext): void {
  const { ctx, view, dpr } = d;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.translate(view.panX, view.panY);
  ctx.scale(view.zoom, view.zoom);
}

export function layerAlpha(d: DrawContext, id: LayerId): number {
  const l = d.layers[id];
  if (!l || !l.visible) return 0;
  return l.opacity;
}
