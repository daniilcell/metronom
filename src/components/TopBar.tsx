import { useSyncExternalStore, useRef } from 'react';
import {
  ArrowLeftRight,
  Boxes,
  CircleDot,
  DoorOpen,
  Download,
  Eye,
  EyeOff,
  GitBranch,
  FolderOpen,
  Globe2,
  Layers,
  Locate,
  Map as MapIcon,
  Timer,
  Maximize2,
  Minus,
  MousePointer2,
  Pause,
  Play,
  Plus,
  Redo2,
  Save,
  SquareDashed,
  TrainFront,
  Undo2,
  Upload,
  Warehouse,
} from 'lucide-react';
import type { ToolId } from '../types';
import { useApp, useProjectActions } from '../state/AppContext';
import { camera } from '../state/camera';
import { downloadProject, readProjectFile } from '../state/storage';
import { patchStyle } from '../state/mutations';
import { IconBtn } from './ui';

const TOOLS: Array<{ id: ToolId; label: string; icon: typeof MousePointer2; hotkey?: string }> = [
  { id: 'select', label: 'Выделение', icon: MousePointer2, hotkey: 'V' },
  { id: 'line', label: 'Линия', icon: GitBranch, hotkey: 'L' },
  { id: 'station', label: 'Станция', icon: CircleDot, hotkey: 'S' },
  { id: 'exits', label: 'Выходы', icon: DoorOpen },
  { id: 'terminal', label: 'Тупики', icon: ArrowLeftRight },
  { id: 'ssv', label: 'ССВ', icon: Boxes },
  { id: 'depot', label: 'Депо', icon: Warehouse },
  { id: 'zone', label: 'Зоны', icon: SquareDashed },
];

export function useCameraZoom(): number {
  return useSyncExternalStore(camera.subscribe, () => camera.view.zoom, () => camera.view.zoom);
}

export function TopBar({
  onExport,
  onCity,
  onBasemap,
}: {
  onExport: () => void;
  onCity: () => void;
  onBasemap: () => void;
}) {
  const { state, dispatch } = useApp();
  const { edit, save, loadSaved } = useProjectActions();
  const zoom = useCameraZoom();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const micro = zoom >= 1.15;

  const setMode = (mode: 'macro' | 'micro') => {
    if (mode === 'micro') camera.set({ zoom: Math.max(1.7, zoom) });
    else camera.set({ zoom: Math.min(0.85, zoom) });
  };

  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex justify-center px-4 pt-3">
      <div className="pointer-events-auto flex w-full max-w-[1680px] items-center gap-1 rounded-[4px] bg-[#1C1E22] px-2 py-1.5 shadow-flat">
        <div className="flex shrink-0 items-baseline gap-2 pl-1 pr-2">
          <span className="text-[13px] font-bold tracking-[0.14em] text-[#F3F4F6]">МЕТРОНОМ</span>
          <span className="hidden max-w-[190px] truncate text-[10.5px] font-medium text-[#5F6570] lg:block">
            {state.project.name}
          </span>
        </div>

        <div className="h-6 w-px bg-[#262930]" />

        <div className="flex items-center gap-0.5">
          {TOOLS.map((tool) => (
            <IconBtn
              key={tool.id}
              title={`${tool.label}${tool.hotkey ? ` · ${tool.hotkey}` : ''}`}
              active={state.tool === tool.id}
              onClick={() => dispatch({ type: 'tool', tool: tool.id })}
            >
              <tool.icon size={15} strokeWidth={2} />
              <span className="hidden 2xl:inline">{tool.label}</span>
            </IconBtn>
          ))}
        </div>

        <div className="h-6 w-px bg-[#262930]" />

        <div className="flex items-center gap-0.5">
          <IconBtn title="Макро-режим" active={!micro} onClick={() => setMode('macro')}>
            <Minus size={15} strokeWidth={2} />
            <span className="hidden 2xl:inline">Макро</span>
          </IconBtn>
          <IconBtn title="Микро-режим (архитектурные планы)" active={micro} onClick={() => setMode('micro')}>
            <Plus size={15} strokeWidth={2} />
            <span className="hidden 2xl:inline">Микро</span>
          </IconBtn>
          <IconBtn
            title="Карта глубины залегания"
            active={state.project.style.depthMode}
            onClick={() => edit((p) => patchStyle(p, { depthMode: !p.style.depthMode }))}
          >
            <Layers size={15} strokeWidth={2} />
            <span className="hidden 2xl:inline">Глубина</span>
          </IconBtn>
          <IconBtn
            title="Время в пути от станции (изохроны)"
            active={state.travelFrom !== null}
            onClick={() => {
              if (state.travelFrom !== null) {
                dispatch({ type: 'travel', stationId: null });
                return;
              }
              const sel = state.selection;
              const fallback =
                (sel?.kind === 'station' ? sel.id : null) ??
                state.project.stations.find((s) => (s.interchangeIds?.length ?? 0) > 0)?.id ??
                state.project.stations[0]?.id ??
                null;
              if (!fallback) return;
              dispatch({ type: 'travel', stationId: fallback });
              dispatch({ type: 'toast', message: 'Время в пути: кликните станцию, чтобы сменить начало' });
            }}
          >
            <Timer size={15} strokeWidth={2} />
            <span className="hidden 2xl:inline">Изохроны</span>
          </IconBtn>
          <IconBtn
            title="Поезда-змейки"
            active={state.project.style.showTrains}
            onClick={() => edit((p) => patchStyle(p, { showTrains: !p.style.showTrains }))}
          >
            <TrainFront size={15} strokeWidth={2} />
            <span className="hidden 2xl:inline">Поезда</span>
          </IconBtn>
          <IconBtn
            title="Легенда карты"
            active={state.project.style.legend.enabled}
            onClick={() =>
              edit((p) =>
                patchStyle(p, { legend: { ...p.style.legend, enabled: !p.style.legend.enabled } }),
              )
            }
          >
            {state.project.style.legend.enabled ? <Eye size={15} strokeWidth={2} /> : <EyeOff size={15} strokeWidth={2} />}
            <span className="hidden 2xl:inline">Легенда</span>
          </IconBtn>
        </div>

        <div className="ml-auto flex items-center gap-0.5">
          <IconBtn title="Уменьшить" onClick={() => camera.zoomAt(camera.view.width / 2, camera.view.height / 2, 0.82)}>
            <Minus size={15} strokeWidth={2} />
          </IconBtn>
          <span className="w-10 text-center text-[10.5px] font-semibold text-[#9CA3AF]">
            {Math.round(zoom * 100)}%
          </span>
          <IconBtn title="Увеличить" onClick={() => camera.zoomAt(camera.view.width / 2, camera.view.height / 2, 1.22)}>
            <Plus size={15} strokeWidth={2} />
          </IconBtn>
          <IconBtn title="Вписать схему" onClick={() => camera.fit(boundsOfProject(state))}>
            <Maximize2 size={15} strokeWidth={2} />
          </IconBtn>
          <IconBtn
            title="Центр схемы"
            onClick={() => camera.centerOn(0, 0, 0.8)}
          >
            <Locate size={15} strokeWidth={2} />
          </IconBtn>

          <div className="mx-1 h-6 w-px bg-[#262930]" />

          <IconBtn title="Отменить (⌘Z)" onClick={() => dispatch({ type: 'undo' })} disabled={state.past.length === 0}>
            <Undo2 size={15} strokeWidth={2} />
          </IconBtn>
          <IconBtn title="Повторить (⇧⌘Z)" onClick={() => dispatch({ type: 'redo' })} disabled={state.future.length === 0}>
            <Redo2 size={15} strokeWidth={2} />
          </IconBtn>
          <IconBtn title="Сохранить в браузер" onClick={save}>
            <Save size={15} strokeWidth={2} />
          </IconBtn>
          <IconBtn title="Загрузить сохранённое" onClick={loadSaved}>
            <Upload size={15} strokeWidth={2} />
          </IconBtn>
          <IconBtn title="Открыть .json" onClick={() => fileRef.current?.click()}>
            <FolderOpen size={15} strokeWidth={2} />
          </IconBtn>
          <IconBtn title="Скачать .json" onClick={() => downloadProject(state.project)}>
            <Download size={15} strokeWidth={2} />
          </IconBtn>
          <IconBtn title="Подложка карты" onClick={onBasemap}>
            <MapIcon size={15} strokeWidth={2} />
          </IconBtn>
          <IconBtn title="Загрузить город из OpenStreetMap" onClick={onCity}>
            <Globe2 size={15} strokeWidth={2} />
          </IconBtn>
          <button
            type="button"
            onClick={onExport}
            className="ml-1 flex items-center gap-1.5 rounded-[4px] bg-[#3E5FA8] px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#476CBB]"
          >
            <Play size={13} strokeWidth={2.4} />
            <span className="hidden lg:inline">Экспорт</span>
          </button>
          <IconBtn
            title={state.playing ? 'Пауза таймлайна' : 'Проиграть историю'}
            onClick={() => dispatch({ type: 'playing', playing: !state.playing })}
          >
            {state.playing ? <Pause size={15} strokeWidth={2} /> : <Play size={15} strokeWidth={2} />}
          </IconBtn>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            try {
              const project = await readProjectFile(file);
              dispatch({ type: 'load', project, toast: `Открыт проект «${project.name}»` });
            } catch (err) {
              dispatch({ type: 'toast', message: `Ошибка чтения: ${(err as Error).message}` });
            }
            e.target.value = '';
          }}
        />
      </div>
    </div>
  );
}

export function boundsOfProject(state: ReturnType<typeof useApp>['state']) {
  const pts = [
    ...state.project.stations.map((s) => s.pos),
    ...state.project.segments.flatMap((s) => s.points),
    ...state.project.depots.map((d) => d.pos),
  ];
  if (pts.length === 0) return { minX: -800, minY: -400, maxX: 800, maxY: 400 };
  return {
    minX: Math.min(...pts.map((p) => p.x)),
    minY: Math.min(...pts.map((p) => p.y)),
    maxX: Math.max(...pts.map((p) => p.x)),
    maxY: Math.max(...pts.map((p) => p.y)),
  };
}
