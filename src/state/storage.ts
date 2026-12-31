import type { Project } from '../types';
import { createDemoProject } from '../lib/demo';

const KEY = 'metronom.project.v2';

export function normalizeProject(raw: unknown): Project {
  const base = createDemoProject();
  if (!raw || typeof raw !== 'object') throw new Error('Некорректный файл проекта');
  const p = raw as Partial<Project>;
  if (!Array.isArray(p.lines) || !Array.isArray(p.segments) || !Array.isArray(p.stations)) {
    throw new Error('В файле отсутствуют линии, пути или станции');
  }
  return {
    ...base,
    ...p,
    style: { ...base.style, ...(p.style ?? {}), legend: { ...base.style.legend, ...(p.style?.legend ?? {}) } },
    layers: base.layers.map((layer) => p.layers?.find((l) => l.id === layer.id) ?? layer),
    terminals: Array.isArray(p.terminals) ? p.terminals : [],
    ssvs: Array.isArray(p.ssvs) ? p.ssvs : [],
    depots: Array.isArray(p.depots) ? p.depots : [],
    zones: Array.isArray(p.zones) ? p.zones : [],
    features: Array.isArray(p.features) ? p.features : base.features,
    transfers: Array.isArray(p.transfers) ? p.transfers : [],
  };
}

const MAX_CHARS = 4_200_000;

export function saveLocal(project: Project): void {
  const write = (p: Project): boolean => {
    try {
      localStorage.setItem(KEY, JSON.stringify(p));
      return true;
    } catch {
      return false;
    }
  };
  const full = JSON.stringify(project);
  // Большие импорты из OSM не влезают в квоту: сохраняем схему без подложки.
  if (full.length > MAX_CHARS && project.features.length > 0) {
    if (write({ ...project, features: [] })) return;
  }
  write(project);
}

export function loadLocal(): Project | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    return normalizeProject(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function hasLocal(): boolean {
  try {
    return Boolean(localStorage.getItem(KEY));
  } catch {
    return false;
  }
}

export function clearLocal(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* noop */
  }
}

export function downloadProject(project: Project): void {
  const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${project.name.replace(/[^\wа-яА-ЯёЁ\- ]+/g, '').trim() || 'metronom'}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function readProjectFile(file: File): Promise<Project> {
  const text = await file.text();
  const parsed = JSON.parse(text) as unknown;
  return normalizeProject(parsed);
}
