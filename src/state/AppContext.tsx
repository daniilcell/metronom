import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useReducer,
  type Dispatch,
  type ReactNode,
} from 'react';
import type {
  ExitTemplate,
  PlatformType,
  Project,
  Selection,
  TerminalPreset,
  ToolId,
} from '../types';
import type { LineRoute } from '../lib/routes';
import { buildNetwork, type NetworkModel } from '../lib/network';
import { buildRoutes } from '../lib/routes';
import { createDemoProject } from '../lib/demo';
import { travelTimes, type TravelResult } from '../lib/travel';
import { hasLocal, loadLocal, saveLocal } from './storage';

export interface AppState {
  project: Project;
  selection: Selection;
  tool: ToolId;
  year: number;
  playing: boolean;
  past: Project[];
  future: Project[];
  toast: string | null;
  pendingExit: ExitTemplate;
  pendingTerminal: TerminalPreset;
  pendingPlatform: PlatformType;
  savedAt: number | null;
  hasSaved: boolean;
  activeLineId: string;
  /** станция, от которой считаем время в пути (режим изохрон) */
  travelFrom: string | null;
}

export type Action =
  | { type: 'edit'; fn: (project: Project) => Project; history?: boolean }
  | { type: 'select'; selection: Selection }
  | { type: 'tool'; tool: ToolId }
  | { type: 'year'; year: number }
  | { type: 'playing'; playing: boolean }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'load'; project: Project; toast?: string }
  | { type: 'reset-demo' }
  | { type: 'toast'; message: string | null }
  | { type: 'active-line'; id: string }
  | { type: 'push-history' }
  | { type: 'pending-exit'; value: ExitTemplate }
  | { type: 'pending-terminal'; value: TerminalPreset }
  | { type: 'pending-platform'; value: PlatformType }
  | { type: 'saved'; at: number }
  | { type: 'travel'; stationId: string | null };

const HISTORY_LIMIT = 50;

function initialState(): AppState {
  const project = createDemoProject();
  return {
    project,
    selection: null,
    tool: 'select',
    year: project.yearMax,
    playing: false,
    past: [],
    future: [],
    toast: null,
    pendingExit: 'street-double',
    pendingTerminal: '3-switch',
    pendingPlatform: 'island',
    savedAt: null,
    hasSaved: hasLocal(),
    activeLineId: project.lines[0]?.id ?? '',
    travelFrom: null,
  };
}

export function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'edit': {
      const next = action.fn(state.project);
      if (next === state.project) return state;
      const withHistory = action.history !== false;
      return {
        ...state,
        project: next,
        past: withHistory ? [...state.past, state.project].slice(-HISTORY_LIMIT) : state.past,
        future: withHistory ? [] : state.future,
      };
    }
    case 'select': {
      const sel = action.selection;
      let activeLineId = state.activeLineId;
      if (sel?.kind === 'line') activeLineId = sel.id;
      else if (sel?.kind === 'segment')
        activeLineId = state.project.segments.find((s) => s.id === sel.id)?.lineId ?? activeLineId;
      else if (sel?.kind === 'station')
        activeLineId = state.project.stations.find((s) => s.id === sel.id)?.lineId ?? activeLineId;
      else if (sel?.kind === 'terminal')
        activeLineId = state.project.terminals.find((t) => t.id === sel.id)?.lineId ?? activeLineId;
      return { ...state, selection: sel, activeLineId };
    }
    case 'active-line':
      return { ...state, activeLineId: action.id };
    case 'push-history':
      return { ...state, past: [...state.past, state.project].slice(-HISTORY_LIMIT), future: [] };
    case 'tool':
      return {
        ...state,
        tool: action.tool,
        selection: action.tool === 'select' ? state.selection : state.selection,
      };
    case 'year':
      return { ...state, year: Math.max(state.project.yearMin, Math.min(state.project.yearMax, action.year)) };
    case 'playing':
      return { ...state, playing: action.playing };
    case 'undo': {
      if (state.past.length === 0) return state;
      const prev = state.past[state.past.length - 1];
      return {
        ...state,
        project: prev,
        past: state.past.slice(0, -1),
        future: [state.project, ...state.future].slice(0, HISTORY_LIMIT),
        selection: null,
      };
    }
    case 'redo': {
      if (state.future.length === 0) return state;
      const next = state.future[0];
      return {
        ...state,
        project: next,
        past: [...state.past, state.project].slice(-HISTORY_LIMIT),
        future: state.future.slice(1),
        selection: null,
      };
    }
    case 'load':
      return {
        ...state,
        project: action.project,
        selection: null,
        year: action.project.yearMax,
        past: [...state.past, state.project].slice(-HISTORY_LIMIT),
        future: [],
        toast: action.toast ?? 'Проект загружен',
      };
    case 'reset-demo': {
      const project = createDemoProject();
      return {
        ...state,
        project,
        selection: null,
        year: project.yearMax,
        past: [...state.past, state.project].slice(-HISTORY_LIMIT),
        future: [],
        toast: 'Демонстрационная схема восстановлена',
      };
    }
    case 'toast':
      return { ...state, toast: action.message };
    case 'pending-exit':
      return { ...state, pendingExit: action.value };
    case 'pending-terminal':
      return { ...state, pendingTerminal: action.value };
    case 'pending-platform':
      return { ...state, pendingPlatform: action.value };
    case 'saved':
      return { ...state, savedAt: action.at, hasSaved: true };
    case 'travel':
      return { ...state, travelFrom: action.stationId };
    default:
      return state;
  }
}

interface AppContextValue {
  state: AppState;
  dispatch: Dispatch<Action>;
  net: NetworkModel;
  routes: Map<string, LineRoute[]>;
  /** изохроны от выбранной станции (null, если режим выключен) */
  travel: TravelResult | null;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({
  children,
  initial,
}: {
  children: ReactNode;
  initial?: Partial<AppState>;
}) {
  const [state, dispatch] = useReducer(reducer, initial, (override) => ({
    ...initialState(),
    ...override,
  }));
  const net = useMemo(() => buildNetwork(state.project), [state.project]);
  const routes = useMemo(() => buildRoutes(state.project, net), [state.project, net]);

  const travel = useMemo(() => {
    if (!state.travelFrom) return null;
    return travelTimes(state.project, net, state.year, state.travelFrom);
  }, [state.project, state.travelFrom, state.year, net]);

  const value = useMemo<AppContextValue>(() => ({ state, dispatch, net, routes, travel }), [state, net, routes, travel]);
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp должен использоваться внутри AppProvider');
  return ctx;
}

export function useProjectActions() {
  const { state, dispatch } = useApp();
  const edit = useCallback(
    (fn: (project: Project) => Project, history = true) => dispatch({ type: 'edit', fn, history }),
    [dispatch],
  );
  const select = useCallback((selection: Selection) => dispatch({ type: 'select', selection }), [dispatch]);
  const save = useCallback(() => {
    saveLocal(state.project);
    dispatch({ type: 'saved', at: Date.now() });
    dispatch({ type: 'toast', message: 'Проект сохранён в localStorage' });
  }, [dispatch, state.project]);
  const loadSaved = useCallback(() => {
    const project = loadLocal();
    if (!project) {
      dispatch({ type: 'toast', message: 'Сохранённый проект не найден' });
      return;
    }
    dispatch({ type: 'load', project, toast: 'Загружен проект из localStorage' });
  }, [dispatch]);
  return { edit, select, save, loadSaved };
}
