import type { Bounds } from '../lib/geometry';
import type { Viewport } from '../render/context';

const MIN_ZOOM = 0.16;
const MAX_ZOOM = 7;

class CameraStore {
  view: Viewport = { width: 1, height: 1, zoom: 0.75, panX: 0, panY: 0 };
  version = 0;
  private listeners = new Set<() => void>();
  private timer: number | null = null;

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getVersion = (): number => this.version;

  private emit(): void {
    this.version += 1;
    if (this.timer !== null) {
      window.clearTimeout(this.timer);
      this.timer = null;
    }
    for (const fn of this.listeners) fn();
  }

  /** Реакция интерфейса на частые жесты — не чаще ~8 раз в секунду. */
  private emitThrottled(): void {
    this.version += 1;
    if (this.timer !== null || typeof window === 'undefined') return;
    this.timer = window.setTimeout(() => {
      this.timer = null;
      for (const fn of this.listeners) fn();
    }, 120);
  }

  resize(width: number, height: number): void {
    if (this.view.width === width && this.view.height === height) return;
    const first = this.view.width <= 1;
    this.view.width = width;
    this.view.height = height;
    if (first) this.centerOn(0, 0, this.view.zoom);
    this.emit();
  }

  set(view: Partial<Viewport>): void {
    this.view = { ...this.view, ...view };
    this.emit();
  }

  panBy(dx: number, dy: number): void {
    this.view.panX += dx;
    this.view.panY += dy;
    this.emitThrottled();
  }

  centerOn(x: number, y: number, zoom = this.view.zoom): void {
    this.view.zoom = this.clampZoom(zoom);
    this.view.panX = this.view.width / 2 - x * this.view.zoom;
    this.view.panY = this.view.height / 2 - y * this.view.zoom;
    this.emit();
  }

  zoomAt(screenX: number, screenY: number, factor: number): void {
    const next = this.clampZoom(this.view.zoom * factor);
    const k = next / this.view.zoom;
    this.view.panX = screenX - (screenX - this.view.panX) * k;
    this.view.panY = screenY - (screenY - this.view.panY) * k;
    this.view.zoom = next;
    this.emitThrottled();
  }

  /** Вписывание схемы в свободную область между плавающими панелями. */
  fit(bounds: Bounds, padding = 0.94, insets = { top: 76, right: 28, bottom: 124, left: 336 }): void {
    const bw = Math.max(1, bounds.maxX - bounds.minX);
    const bh = Math.max(1, bounds.maxY - bounds.minY);
    const availW = Math.max(120, (this.view.width - insets.left - insets.right) * padding);
    const availH = Math.max(120, (this.view.height - insets.top - insets.bottom) * padding);
    const zoom = this.clampZoom(Math.min(availW / bw, availH / bh));
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cy = (bounds.minY + bounds.maxY) / 2;
    this.view.zoom = zoom;
    this.view.panX = insets.left + availW / 2 - cx * zoom;
    this.view.panY = insets.top + availH / 2 - cy * zoom;
    this.emit();
  }

  private clampZoom(z: number): number {
    return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));
  }
}

export const camera = new CameraStore();
