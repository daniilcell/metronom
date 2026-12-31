import type {
  Depot,
  ExitTemplate,
  Layer,
  LayerId,
  MetroLine,
  Project,
  Selection,
  SSV,
  Station,
  StyleConfig,
  Terminal,
  TerminalPreset,
  TrackSegment,
  TransferLink,
  Vec2,
  Zone,
} from '../types';
import { derivePalette } from '../lib/color';
import { buildExits } from '../lib/exits';
import { uid } from '../lib/id';

export function patchLine(project: Project, id: string, patch: Partial<MetroLine>): Project {
  return {
    ...project,
    lines: project.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)),
  };
}

export function setLineColor(project: Project, id: string, base: string): Project {
  const line = project.lines.find((l) => l.id === id);
  if (!line) return project;
  return patchLine(project, id, { palette: { ...line.palette, base } });
}

export function regeneratePalette(project: Project, id: string): Project {
  const line = project.lines.find((l) => l.id === id);
  if (!line) return project;
  return patchLine(project, id, { palette: derivePalette(line.palette.base) });
}

export function patchStation(project: Project, id: string, patch: Partial<Station>): Project {
  return {
    ...project,
    stations: project.stations.map((s) => (s.id === id ? { ...s, ...patch } : s)),
  };
}

export function patchSegment(project: Project, id: string, patch: Partial<TrackSegment>): Project {
  return {
    ...project,
    segments: project.segments.map((s) => (s.id === id ? { ...s, ...patch } : s)),
  };
}

export function patchDepot(project: Project, id: string, patch: Partial<Depot>): Project {
  return {
    ...project,
    depots: project.depots.map((d) => (d.id === id ? { ...d, ...patch } : d)),
  };
}

export function patchSSV(project: Project, id: string, patch: Partial<SSV>): Project {
  return { ...project, ssvs: project.ssvs.map((s) => (s.id === id ? { ...s, ...patch } : s)) };
}

export function patchZone(project: Project, id: string, patch: Partial<Zone>): Project {
  return { ...project, zones: project.zones.map((z) => (z.id === id ? { ...z, ...patch } : z)) };
}

export function patchTerminal(project: Project, id: string, patch: Partial<Terminal>): Project {
  return {
    ...project,
    terminals: project.terminals.map((t) => (t.id === id ? { ...t, ...patch } : t)),
  };
}

export function patchStyle(project: Project, patch: Partial<StyleConfig>): Project {
  return { ...project, style: { ...project.style, ...patch } };
}

export function patchLayers(project: Project, id: LayerId, patch: Partial<Layer>): Project {
  return {
    ...project,
    layers: project.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)),
  };
}

export const patchLayer = patchLayers;

export function setStationExits(
  project: Project,
  stationId: string,
  template: ExitTemplate,
): Project {
  const station = project.stations.find((s) => s.id === stationId);
  if (!station) return project;
  let seq = 0;
  const exits = buildExits(station.pos, station.angle, template, station.id.toUpperCase(), () => {
    seq += 1;
    return `${station.id}-exit-${Date.now().toString(36).slice(-3)}${seq}`;
  });
  return patchStation(project, stationId, { exits });
}

export interface AddOptions {
  year?: number;
  id?: string;
}

export function addStation(
  project: Project,
  lineId: string,
  pos: Vec2,
  angle: number,
  name: string,
  opts: AddOptions = {},
): Project {
  const id = opts.id ?? uid('st');
  const year = opts.year ?? project.yearMax;
  const station: Station = {
    id,
    lineId,
    name,
    pos,
    angle,
    marker: 'circle',
    platformType: 'island',
    platformLength: 96,
    depth: -20,
    exits: buildExits(pos, angle, 'street-double', id.toUpperCase(), () => uid('exit')),
    dates: { build: year - 2, open: year },
    labelSide: 'auto',
  };
  return { ...project, stations: [...project.stations, station] };
}

export function addLine(project: Project, name: string, code: string, base: string, opts: AddOptions = {}): Project {
  const id = opts.id ?? uid('line');
  const year = opts.year ?? project.yearMax;
  const line: MetroLine = {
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
    dates: { build: year - 2, open: year },
    order: project.lines.length,
  };
  return { ...project, lines: [...project.lines, line] };
}

export function addSegment(
  project: Project,
  lineId: string,
  points: Vec2[],
  opts: Partial<TrackSegment> & AddOptions = {},
): Project {
  const line = project.lines.find((l) => l.id === lineId);
  const year = opts.year ?? project.yearMax;
  const seg: TrackSegment = {
    id: opts.id ?? uid('seg'),
    lineId,
    points,
    tunnelType: line?.defaultTunnel ?? 'shield-10m',
    depth: -20,
    level: 0,
    dates: { build: year - 2, open: year },
    ...opts,
  };
  return { ...project, segments: [...project.segments, seg] };
}

export function addTerminal(
  project: Project,
  lineId: string,
  segmentId: string,
  atEnd: 'start' | 'end',
  preset: TerminalPreset,
  opts: AddOptions = {},
): Project {
  const year = opts.year ?? project.yearMax;
  const term: Terminal = {
    id: opts.id ?? uid('term'),
    lineId,
    segmentId,
    atEnd,
    preset,
    dates: { build: year - 2, open: year },
  };
  return { ...project, terminals: [...project.terminals, term] };
}

export function addDepot(project: Project, pos: Vec2, lineId: string, opts: AddOptions = {}): Project {
  const year = opts.year ?? project.yearMax;
  const depot: Depot = {
    id: opts.id ?? uid('depot'),
    name: 'Новое депо',
    pos,
    angle: 0,
    lineIds: [lineId],
    tracks: 6,
    stabledTrains: 4,
    active: true,
    dates: { build: year - 2, open: year },
  };
  return { ...project, depots: [...project.depots, depot] };
}

export function addSSV(
  project: Project,
  fromLineId: string,
  toLineId: string,
  points: Vec2[],
  opts: AddOptions = {},
): Project {
  const year = opts.year ?? project.yearMax;
  const ssv: SSV = {
    id: opts.id ?? uid('ssv'),
    name: 'Новая ССВ',
    fromLineId,
    toLineId,
    points,
    depotId: null,
    dates: { build: year - 2, open: year },
  };
  return { ...project, ssvs: [...project.ssvs, ssv] };
}

export function addZone(project: Project, points: Vec2[], opts: AddOptions = {}): Project {
  const year = opts.year ?? project.yearMax;
  const zone: Zone = {
    id: opts.id ?? uid('zone'),
    name: 'Новая зона',
    points,
    fill: '#2C5C78',
    hatch: 'diagonal',
    stroke: '#4E8FAE',
    opacity: 0.3,
    dates: { open: year },
  };
  return { ...project, zones: [...project.zones, zone] };
}

export function addTransfer(project: Project, fromStationId: string, toStationId: string): Project {
  const transfer: TransferLink = {
    id: uid('tr'),
    fromStationId,
    toStationId,
    width: 14,
    dates: { open: project.yearMax },
  };
  return { ...project, transfers: [...project.transfers, transfer] };
}

export function deleteSelection(project: Project, selection: Selection): Project {
  if (!selection) return project;
  switch (selection.kind) {
    case 'station':
      return {
        ...project,
        stations: project.stations.filter((s) => s.id !== selection.id),
        transfers: project.transfers.filter(
          (t) => t.fromStationId !== selection.id && t.toStationId !== selection.id,
        ),
      };
    case 'segment':
      return {
        ...project,
        segments: project.segments.filter((s) => s.id !== selection.id),
        terminals: project.terminals.filter((t) => t.segmentId !== selection.id),
      };
    case 'line': {
      const segIds = new Set(project.segments.filter((s) => s.lineId === selection.id).map((s) => s.id));
      return {
        ...project,
        lines: project.lines.filter((l) => l.id !== selection.id),
        segments: project.segments.filter((s) => s.lineId !== selection.id),
        stations: project.stations.filter((s) => s.lineId !== selection.id),
        terminals: project.terminals.filter((t) => !segIds.has(t.segmentId)),
        ssvs: project.ssvs.filter((s) => s.fromLineId !== selection.id && s.toLineId !== selection.id),
        transfers: project.transfers.filter((t) => {
          const a = project.stations.find((x) => x.id === t.fromStationId);
          const b = project.stations.find((x) => x.id === t.toStationId);
          return a?.lineId !== selection.id && b?.lineId !== selection.id;
        }),
      };
    }
    case 'terminal':
      return { ...project, terminals: project.terminals.filter((t) => t.id !== selection.id) };
    case 'ssv':
      return { ...project, ssvs: project.ssvs.filter((s) => s.id !== selection.id) };
    case 'depot':
      return { ...project, depots: project.depots.filter((d) => d.id !== selection.id) };
    case 'zone':
      return { ...project, zones: project.zones.filter((z) => z.id !== selection.id) };
    default:
      return project;
  }
}

export function duplicateStation(project: Project, stationId: string, offset: Vec2): Project {
  const station = project.stations.find((s) => s.id === stationId);
  if (!station) return project;
  const copy: Station = {
    ...station,
    id: uid('st'),
    name: `${station.name}-2`,
    pos: { x: station.pos.x + offset.x, y: station.pos.y + offset.y },
    exits: station.exits.map((e) => ({
      ...e,
      id: uid('exit'),
      pos: { x: e.pos.x + offset.x, y: e.pos.y + offset.y },
    })),
  };
  return { ...project, stations: [...project.stations, copy] };
}
