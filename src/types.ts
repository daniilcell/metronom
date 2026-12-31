export interface Vec2 {
  x: number;
  y: number;
}

export type BadgeShape = 'circle' | 'rounded-square' | 'capsule' | 'diamond';
export type TunnelType = 'twin-6m' | 'shield-10m';
export type PlatformType = 'island' | 'side' | 'cross-A' | 'cross-B';
export type StationMarker = 'circle' | 'diamond' | 'square' | 'star';
export type CapsuleStyle = 'dots' | 'gradient' | 'dumbbell';
export type ExitTemplate =
  | 'pavilion'
  | 'street-double'
  | 'double-street-double'
  | 'square-center'
  | 'mall';
export type TerminalPreset = 'scissors' | '3-switch' | '6-switch';
export type LegendPosition = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'free';
export type ToolId =
  | 'select'
  | 'line'
  | 'station'
  | 'exits'
  | 'terminal'
  | 'ssv'
  | 'depot'
  | 'zone';

export type LayerId =
  | 'substrate'
  | 'zones'
  | 'tunnels'
  | 'stations'
  | 'exits'
  | 'terminals'
  | 'depots'
  | 'trains'
  | 'labels'
  | 'legend';

export interface Layer {
  id: LayerId;
  name: string;
  visible: boolean;
  opacity: number; // 0..1
  locked: boolean;
}

export interface DateRange {
  build?: number | null; // начало строительства
  open?: number | null; // год открытия
  close?: number | null; // год закрытия
}

export type LifecycleStatus = 'hidden' | 'construction' | 'active' | 'closed';

/** Цветовая гамма объектов линии: зал, гало, поезд, стройка, капсула, гильза */
export interface LinePalette {
  base: string;
  hall: string;
  glow: string;
  train: string;
  construction: string;
  capsule: string;
  sleeve: string;
}

export interface MetroLine {
  id: string;
  name: string;
  code: string; // 1, 2А, БКЛ, МЦД-1, D4
  badgeShape: BadgeShape;
  palette: LinePalette;
  glow: number; // 0..2, множитель свечения линии
  defaultTunnel: TunnelType;
  loop: boolean;
  branchRatio: number; // 0..100, доля поездов по основному направлению вилки
  depotIds: string[];
  visible: boolean;
  dates: DateRange;
  order: number;
}

export interface TrackSegment {
  id: string;
  lineId: string;
  points: Vec2[]; // опорные точки центральной оси (скругление строится при рендере)
  tunnelType: TunnelType;
  depth: number; // м, +10 эстакада ... -70 глубокое заложение
  level: number; // 0 = основной, 1 = над другим, -1 = под другим
  bundleId?: string | null;
  bundleLane?: number;
  branchFrom?: string | null; // id родительского сегмента для вилки
  branchRatio?: number | null; // доля движения по этой ветви, %
  dates: DateRange;
  locked?: boolean;
}

export interface StreetExit {
  id: string;
  template: ExitTemplate;
  pos: Vec2;
  angle: number; // радианы
  label?: string;
  dates: DateRange;
}

export interface Station {
  id: string;
  lineId: string;
  name: string;
  pos: Vec2;
  angle: number; // направление沿 пути, радианы
  marker: StationMarker;
  platformType: PlatformType;
  platformLength: number; // в пикселях схемы (~1 px = 2 м условно)
  depth: number; // м
  capsuleStyle?: CapsuleStyle; // для пересадочного узла
  interchangeIds?: string[]; // станции других линий в этом узле
  exits: StreetExit[];
  dates: DateRange;
  labelSide?: 'auto' | 'top' | 'bottom' | 'left' | 'right';
}

export interface TransferLink {
  id: string;
  fromStationId: string;
  toStationId: string;
  width: number;
  dates: DateRange;
}

export interface Terminal {
  id: string;
  lineId: string;
  segmentId: string;
  atEnd: 'start' | 'end';
  preset: TerminalPreset;
  dates: DateRange;
}

export interface SSV {
  id: string;
  name: string;
  fromLineId: string;
  toLineId: string;
  points: Vec2[];
  depotId?: string | null;
  dates: DateRange;
}

export interface Depot {
  id: string;
  name: string;
  pos: Vec2;
  angle: number;
  lineIds: string[];
  tracks: number; // число путей веера
  stabledTrains: number;
  active: boolean; // выпуск составов на линию
  dates: DateRange;
}

export interface Zone {
  id: string;
  name: string;
  points: Vec2[];
  fill: string;
  hatch: 'none' | 'diagonal' | 'dots' | 'grid';
  stroke: string;
  opacity: number;
  dates: DateRange;
}

export interface MapFeature {
  id: string;
  name: string;
  kind: 'park' | 'quarter' | 'water' | 'road' | 'district';
  points: Vec2[];
  /** относительная толщина для дорог: 1 — магистраль, 0.55 — мост */
  weight?: number;
  /** точка постановки подписи, если центроид не подходит (реки) */
  anchor?: Vec2;
}

export interface LegendConfig {
  enabled: boolean;
  position: LegendPosition;
  x: number; // в мировых координатах для position === 'free'
  y: number;
  showLines: boolean;
  showTunnels: boolean;
  showInterchange: boolean;
  showConstruction: boolean;
  showDepot: boolean;
}

export interface StyleConfig {
  glowIntensity: number; // 0..2
  depthMode: boolean;
  showTrains: boolean;
  showGrid: boolean;
  macroZoom: number; // порог перехода макро/микро
  font: 'sf-pro' | 'helvetica' | 'inter' | 'custom';
  customFont: string;
  labelSize: number;
  labelColor: string;
  showStationLabels: boolean;
  ground: string;
  quarter: string;
  water: string;
  trainsEnabled: boolean;
  trainSpeed: number; // 0.2..3
  showYearOverlay: boolean;
  legend: LegendConfig;
}

export interface ProjectSource {
  /** подпись об авторских правах на подложку */
  label: string;
  place: string;
  bbox: number[];
  loadedAt: number;
}

export interface Project {
  version: number;
  id: string;
  name: string;
  yearMin: number;
  yearMax: number;
  lines: MetroLine[];
  segments: TrackSegment[];
  stations: Station[];
  transfers: TransferLink[];
  terminals: Terminal[];
  ssvs: SSV[];
  depots: Depot[];
  zones: Zone[];
  features: MapFeature[];
  layers: Layer[];
  style: StyleConfig;
  /** источник картографических данных, если проект собран из OSM */
  source?: ProjectSource;
}

export type Selection =
  | { kind: 'line'; id: string }
  | { kind: 'segment'; id: string }
  | { kind: 'station'; id: string }
  | { kind: 'terminal'; id: string }
  | { kind: 'ssv'; id: string }
  | { kind: 'depot'; id: string }
  | { kind: 'zone'; id: string }
  | { kind: 'legend' }
  | null;

export interface Camera {
  x: number; // смещение в экранных пикселях
  y: number;
  zoom: number;
}

export interface TrainState {
  id: string;
  lineId: string;
  chainId: string; // маршрут (цепочка сегментов)
  s: number; // пройденная дистанция вдоль цепочки
  dir: 1 | -1;
  speed: number;
  dwell: number;
  lastStationId?: string;
  fromDepot?: string;
  cars: number;
  branchBias: number; // 0..100 для выбора вилки
}
