import { PROVIDERS, type BasemapId } from '../lib/tiles';

const KEY = 'metronom.basemap.v1';

const VALID = new Set<string>(['osm-dark', 'osm', 'esri-dark', 'none']);

function read(): BasemapId {
  if (typeof localStorage === 'undefined') return 'osm-dark';
  try {
    const raw = localStorage.getItem(KEY);
    if (raw && VALID.has(raw)) return raw as BasemapId;
  } catch {
    /* приватный режим */
  }
  return 'osm-dark';
}

class BasemapStore {
  private id: BasemapId = read();
  private listeners = new Set<() => void>();

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  get = (): BasemapId => this.id;

  set(id: BasemapId): void {
    if (this.id === id) return;
    this.id = id;
    try {
      localStorage.setItem(KEY, id);
    } catch {
      /* хранилище недоступно */
    }
    for (const fn of this.listeners) fn();
  }
}

export const basemap = new BasemapStore();

export function basemapAttribution(id: BasemapId): string {
  return PROVIDERS.find((p) => p.id === id)?.attribution ?? '';
}
