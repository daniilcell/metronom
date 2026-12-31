import { useEffect, useMemo, useRef, useState } from 'react';
import { camera } from '../state/camera';
import { useApp, useProjectActions } from '../state/AppContext';
import { hitTest, snapToNetwork, toWorld } from '../lib/hit';
import { legendLayout } from '../render/legend';
import { drawScene } from '../render/scene';
import type { DraftShape } from '../render/context';
import { TrainSim } from '../lib/sim';
import { pixelRatio } from '../lib/env';
import {
  addDepot,
  addSegment,
  addSSV,
  addStation,
  addTerminal,
  addZone,
  deleteSelection,
  patchDepot,
  patchStation,
  patchStyle,
  patchZone,
  setStationExits,
} from '../state/mutations';
import { timelapseYear } from '../lib/recorder';
import { uid } from '../lib/id';
import { statusAt } from '../lib/lifecycle';
import type { Vec2 } from '../types';

type Drag =
  | { kind: 'pan'; lastX: number; lastY: number }
  | { kind: 'station'; id: string; grab: Vec2 }
  | { kind: 'depot'; id: string; grab: Vec2 }
  | { kind: 'zoneVertex'; id: string; index: number }
  | { kind: 'legend'; grab: Vec2 }
  | null;

const YEAR_PER_SECOND = 2.6;

export function CanvasStage() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { state, dispatch, net, routes, travel } = useApp();
  const { edit } = useProjectActions();
  const [size, setSize] = useState({ w: 1, h: 1 });

  const stateRef = useRef(state);
  stateRef.current = state;
  const netRef = useRef(net);
  netRef.current = net;
  const yearRef = useRef(state.year);
  const playingRef = useRef(state.playing);
  const draftRef = useRef<DraftShape | null>(null);
  const hoverRef = useRef<ReturnType<typeof hitTest>>(null);
  const dragRef = useRef<Drag>(null);
  const simRef = useRef<TrainSim | null>(null);
  const travelRef = useRef(travel);
  travelRef.current = travel;
  const [draftHint, setDraftHint] = useState<string | null>(null);
  const lastYearDispatch = useRef(state.year);

  playingRef.current = state.playing;
  // Внешнее изменение года (скраб по таймлайну) синхронизирует внутренние часы
  useEffect(() => {
    if (Math.abs(yearRef.current - state.year) > 0.6) yearRef.current = state.year;
    lastYearDispatch.current = state.year;
  }, [state.year]);

  useEffect(() => {
    if (!simRef.current) simRef.current = new TrainSim(net, state.project, routes);
    else simRef.current.retarget(net, state.project, routes);
  }, [net, routes, state.project]);

  /* ── размер канваса ── */
  useEffect(() => {
    const onResize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      setSize({ w, h });
      camera.resize(w, h);
    };
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  /* ── первичная подгонка камеры под схему ── */
  const fitted = useRef(false);
  useEffect(() => {
    if (fitted.current || size.w <= 1) return;
    fitted.current = true;
    camera.fit(net.bounds);
  }, [net.bounds, size.w]);

  /* ── цикл рендера ── */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;
    let raf = 0;
    let last = performance.now();
    let mounted = true;

    const frame = (now: number) => {
      if (!mounted) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const st = stateRef.current;
      const dpr = pixelRatio();
      const view = camera.view;

      if (canvas.width !== Math.floor(view.width * dpr) || canvas.height !== Math.floor(view.height * dpr)) {
        canvas.width = Math.floor(view.width * dpr);
        canvas.height = Math.floor(view.height * dpr);
        canvas.style.width = `${view.width}px`;
        canvas.style.height = `${view.height}px`;
      }

      const override = timelapseYear(now);
      if (override !== null) {
        yearRef.current = override;
        const intYear = Math.round(override * 4) / 4;
        if (Math.abs(intYear - lastYearDispatch.current) >= 0.25) {
          lastYearDispatch.current = intYear;
          dispatch({ type: 'year', year: intYear });
        }
      }

      // ход истории
      if (playingRef.current && override === null) {
        yearRef.current += dt * YEAR_PER_SECOND;
        if (yearRef.current >= st.project.yearMax) {
          yearRef.current = st.project.yearMax;
          dispatch({ type: 'playing', playing: false });
        }
        const intYear = Math.round(yearRef.current * 4) / 4;
        if (Math.abs(intYear - lastYearDispatch.current) >= 0.25) {
          lastYearDispatch.current = intYear;
          dispatch({ type: 'year', year: intYear });
        }
      }

      const trainsEnabled =
        st.project.style.showTrains && st.project.layers.find((l) => l.id === 'trains')?.visible !== false;
      const sim = simRef.current;
      const snapshot = sim
        ? sim.update(dt, yearRef.current, st.project.style.trainSpeed, trainsEnabled)
        : { trains: [], depotRuns: [], running: 0 };

      drawScene({
        ctx,
        project: st.project,
        net: netRef.current,
        view,
        style: st.project.style,
        layers: Object.fromEntries(st.project.layers.map((l) => [l.id, l])) as never,
        selection: st.selection,
        hover: hoverRef.current,
        year: yearRef.current,
        trains: snapshot.trains,
        sim,
        draft: draftRef.current,
        travel: travelRef.current,
        dpr,
        time: now / 1000,
        interactive: true,
      });
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      mounted = false;
      cancelAnimationFrame(raf);
    };
  }, [dispatch]);

  /* ── навигация ── */
  const onWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const rect = (e.target as HTMLCanvasElement).getBoundingClientRect();
    const factor = Math.exp(-e.deltaY * 0.0016);
    camera.zoomAt(e.clientX - rect.left, e.clientY - rect.top, factor);
  };

  const local = (e: React.PointerEvent | React.MouseEvent): Vec2 => {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const finishDraft = () => {
    const draft = draftRef.current;
    const st = stateRef.current;
    draftRef.current = null;
    setDraftHint(null);
    if (!draft) return;
    if (draft.kind === 'line' && draft.points.length >= 2) {
      edit((p) => addSegment(p, st.activeLineId, draft.points, { year: Math.round(yearRef.current) }));
      dispatch({ type: 'toast', message: 'Участок пути добавлен' });
    } else if (draft.kind === 'zone' && draft.points.length >= 3) {
      edit((p) => addZone(p, draft.points, { year: Math.round(yearRef.current) }));
      dispatch({ type: 'toast', message: 'Зона создана' });
    } else if (draft.kind === 'ssv' && draft.points.length >= 2) {
      const line = st.project.lines.find((l) => l.id === st.activeLineId);
      edit((p) => addSSV(p, line?.id ?? '', line?.id ?? '', draft.points, { year: Math.round(yearRef.current) }));
      dispatch({ type: 'toast', message: 'Служебная ветвь создана' });
    }
  };

  const cancelDraft = () => {
    draftRef.current = null;
    setDraftHint(null);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    (e.currentTarget as HTMLCanvasElement).setPointerCapture(e.pointerId);
    const p = local(e);
    const st = stateRef.current;
    const world = toWorld(camera.view, p);
    const hit = hitTest(
      { project: st.project, net: netRef.current, view: camera.view, style: st.project.style, year: yearRef.current },
      p,
    );

    if (e.button === 1 || e.button === 2 || e.shiftKey) {
      dragRef.current = { kind: 'pan', lastX: p.x, lastY: p.y };
      return;
    }

    // режим изохрон: клик по станции — новое начало отсчёта
    if (st.travelFrom !== null) {
      if (hit?.kind === 'station') {
        dispatch({ type: 'travel', stationId: hit.id });
        dispatch({ type: 'select', selection: hit });
      } else {
        dragRef.current = { kind: 'pan', lastX: p.x, lastY: p.y };
      }
      return;
    }

    switch (st.tool) {
      case 'select': {
        dispatch({ type: 'select', selection: hit });
        if (hit?.kind === 'station') {
          const station = st.project.stations.find((s) => s.id === hit.id);
          if (station) {
            dispatch({ type: 'push-history' });
            dragRef.current = { kind: 'station', id: station.id, grab: { x: station.pos.x - world.x, y: station.pos.y - world.y } };
          }
        } else if (hit?.kind === 'depot') {
          const depot = st.project.depots.find((d) => d.id === hit.id);
          if (depot) {
            dispatch({ type: 'push-history' });
            dragRef.current = { kind: 'depot', id: depot.id, grab: { x: depot.pos.x - world.x, y: depot.pos.y - world.y } };
          }
        } else if (hit?.kind === 'zone') {
          const zone = st.project.zones.find((z) => z.id === hit.id);
          if (zone) {
            const idx = zone.points.findIndex((pt) => Math.hypot(pt.x - world.x, pt.y - world.y) < 14 / camera.view.zoom);
            if (idx >= 0) {
              dispatch({ type: 'push-history' });
              dragRef.current = { kind: 'zoneVertex', id: zone.id, index: idx };
              return;
            }
          }
          dragRef.current = { kind: 'pan', lastX: p.x, lastY: p.y };
        } else if (hit?.kind === 'legend') {
          const box = legendLayout(st.project, st.project.style, camera.view, yearRef.current);
          const anchor = {
            x: (box.x - camera.view.panX) / camera.view.zoom,
            y: (box.y - camera.view.panY) / camera.view.zoom,
          };
          dispatch({ type: 'push-history' });
          dragRef.current = {
            kind: 'legend',
            grab: { x: anchor.x - world.x, y: anchor.y - world.y },
          };
        } else {
          dragRef.current = { kind: 'pan', lastX: p.x, lastY: p.y };
        }
        return;
      }
      case 'line':
      case 'zone': {
        if (!draftRef.current || draftRef.current.kind !== st.tool) {
          draftRef.current = { kind: st.tool, points: [world] };
          setDraftHint(st.tool === 'line' ? 'Клик — следующая точка · Enter — завершить · Esc — отмена' : 'Клик — вершина зоны · Enter — завершить');
        } else {
          const pts = [...draftRef.current.points];
          const snapped = snapToNetwork(netRef.current, world, st.activeLineId);
          const prev = pts[pts.length - 1];
          const target =
            st.tool === 'line' && snapped && snapped.distance < 26 ? snapped.pos : world;
          if (Math.hypot(target.x - prev.x, target.y - prev.y) > 6) pts.push(target);
          draftRef.current = { kind: st.tool, points: pts };
        }
        return;
      }
      case 'station': {
        const snapped = snapToNetwork(netRef.current, world, st.activeLineId) ?? snapToNetwork(netRef.current, world);
        if (!snapped) {
          dispatch({ type: 'toast', message: 'Сначала нарисуйте путь инструментом «Линия»' });
          return;
        }
        const lineStationCount = st.project.stations.filter((s) => s.lineId === st.activeLineId).length;
        const name = `Станция ${lineStationCount + 1}`;
        const stationId = uid('st');
        const lineId = netRef.current.byId.get(snapped.segId)?.seg.lineId ?? st.activeLineId;
        dispatch({ type: 'push-history' });
        edit(
          (proj) =>
            addStation(proj, lineId, snapped.pos, snapped.angle, name, {
              id: stationId,
              year: Math.round(yearRef.current),
            }),
          false,
        );
        dispatch({ type: 'select', selection: { kind: 'station', id: stationId } });
        dispatch({ type: 'toast', message: `Станция «${name}» добавлена — задайте даты открытия` });
        return;
      }
      case 'exits': {
        if (hit?.kind === 'station') {
          const stationId = hit.id;
          dispatch({ type: 'select', selection: hit });
          dispatch({ type: 'push-history' });
          edit((proj) => setStationExits(proj, stationId, st.pendingExit), false);
          dispatch({ type: 'toast', message: 'Шаблон выходов применён' });
        } else {
          dispatch({ type: 'toast', message: 'Кликните по станции, чтобы применить шаблон выходов' });
        }
        return;
      }
      case 'terminal': {
        let best: { id: string; end: 'start' | 'end'; lineId: string; distance: number } | null = null;
        for (const geom of netRef.current.segs) {
          if (statusAt(geom.seg.dates, yearRef.current) === 'hidden') continue;
          for (const end of ['start', 'end'] as const) {
            const pt =
              end === 'start' ? geom.center[0] : geom.center[geom.center.length - 1];
            const distance = Math.hypot(pt.x - world.x, pt.y - world.y);
            if (distance < 46 && (!best || distance < best.distance)) {
              best = { id: geom.seg.id, end, lineId: geom.seg.lineId, distance };
            }
          }
        }
        if (best) {
          const { id, end, lineId } = best;
          const preset = st.pendingTerminal;
          dispatch({ type: 'push-history' });
          edit((proj) => addTerminal(proj, lineId, id, end, preset, { year: Math.round(yearRef.current) }), false);
          dispatch({ type: 'toast', message: 'Тупик добавлен в конце участка' });
        } else {
          dispatch({ type: 'toast', message: 'Кликните ближе к концу пути' });
        }
        return;
      }
      case 'ssv': {
        if (!draftRef.current || draftRef.current.kind !== 'ssv') {
          const snapped = snapToNetwork(netRef.current, world);
          draftRef.current = { kind: 'ssv', points: [snapped?.pos ?? world] };
          setDraftHint('Клик по другой линии — вторая точка ССВ · Enter — завершить');
        } else {
          const snapped = snapToNetwork(netRef.current, world);
          const pts = [...draftRef.current.points, snapped?.pos ?? world];
          draftRef.current = { kind: 'ssv', points: pts };
          if (pts.length >= 2) finishDraft();
        }
        return;
      }
      case 'depot': {
        dispatch({ type: 'push-history' });
        edit((proj) => addDepot(proj, world, st.activeLineId, { year: Math.round(yearRef.current) }), false);
        dispatch({ type: 'toast', message: 'Депо добавлено — настройте пути и привязку' });
        return;
      }
      default:
        return;
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = local(e);
    const st = stateRef.current;
    const drag = dragRef.current;
    const world = toWorld(camera.view, p);

    if (drag?.kind === 'pan') {
      camera.panBy(p.x - drag.lastX, p.y - drag.lastY);
      dragRef.current = { ...drag, lastX: p.x, lastY: p.y };
      return;
    }
    if (drag?.kind === 'station') {
      const snapped = snapToNetwork(netRef.current, world, st.project.stations.find((s) => s.id === drag.id)?.lineId);
      const useSnap = snapped && snapped.distance < 26 / camera.view.zoom;
      const pos = useSnap ? snapped!.pos : { x: world.x + drag.grab.x, y: world.y + drag.grab.y };
      const angle = useSnap ? snapped!.angle : st.project.stations.find((s) => s.id === drag.id)?.angle ?? 0;
      edit((proj) => patchStation(proj, drag.id, { pos, angle }), false);
      return;
    }
    if (drag?.kind === 'depot') {
      const pos = { x: world.x + drag.grab.x, y: world.y + drag.grab.y };
      edit((proj) => patchDepot(proj, drag.id, { pos }), false);
      return;
    }
    if (drag?.kind === 'zoneVertex') {
      edit(
        (proj) => {
          const zone = proj.zones.find((z) => z.id === drag.id);
          if (!zone) return proj;
          const points = zone.points.map((pt, i) => (i === drag.index ? world : pt));
          return patchZone(proj, drag.id, { points });
        },
        false,
      );
      return;
    }
    if (drag?.kind === 'legend') {
      edit(
        (proj) =>
          patchStyle(proj, {
            legend: {
              ...proj.style.legend,
              position: 'free',
              x: world.x + drag.grab.x,
              y: world.y + drag.grab.y,
            },
          }),
        false,
      );
      return;
    }

    if (st.tool === 'line' || st.tool === 'zone' || st.tool === 'ssv') {
      if (draftRef.current) {
        const pts = [...draftRef.current.points];
        const snapped = snapToNetwork(netRef.current, world, st.activeLineId);
        const target = snapped && snapped.distance < 26 / camera.view.zoom ? snapped.pos : world;
        draftRef.current = { kind: draftRef.current.kind, points: [...pts, target] };
      }
    }

    hoverRef.current = hitTest(
      { project: st.project, net: netRef.current, view: camera.view, style: st.project.style, year: yearRef.current },
      p,
    );
    const canvas = canvasRef.current;
    if (canvas) {
      canvas.style.cursor = hoverRef.current
        ? 'pointer'
        : st.tool === 'select'
          ? 'grab'
          : 'crosshair';
    }
  };

  const onPointerUp = () => {
    dragRef.current = null;
  };

  const onDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const p = local(e);
    const st = stateRef.current;
    if (draftRef.current) {
      finishDraft();
      return;
    }
    const hit = hitTest(
      { project: st.project, net: netRef.current, view: camera.view, style: st.project.style, year: yearRef.current },
      p,
    );
    if (hit?.kind === 'station') {
      const station = st.project.stations.find((s) => s.id === hit.id);
      if (station) camera.centerOn(station.pos.x, station.pos.y, Math.max(2.4, camera.view.zoom * 1.6));
    }
  };

  /* ── клавиатура ── */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      const st = stateRef.current;
      if (e.key === 'Escape') {
        cancelDraft();
        dispatch({ type: 'select', selection: null });
      } else if (e.key === 'Enter') {
        if (draftRef.current) {
          e.preventDefault();
          finishDraft();
        }
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (st.selection) {
          e.preventDefault();
          const sel = st.selection;
          edit((p) => deleteSelection(p, sel));
          dispatch({ type: 'select', selection: null });
          dispatch({ type: 'toast', message: 'Объект удалён' });
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        dispatch({ type: e.shiftKey ? 'redo' : 'undo' });
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        dispatch({ type: 'redo' });
      } else if (e.key.toLowerCase() === 'v') {
        dispatch({ type: 'tool', tool: 'select' });
      } else if (e.key.toLowerCase() === 'l') {
        dispatch({ type: 'tool', tool: 'line' });
      } else if (e.key.toLowerCase() === 's') {
        dispatch({ type: 'tool', tool: 'station' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch, edit]);

  const toolHint = useMemo(() => {
    switch (state.tool) {
      case 'line':
        return 'Линия: клики задают опорные точки, Enter — завершить';
      case 'station':
        return 'Станция: клик по пути — привязка к оси';
      case 'zone':
        return 'Зона: клики по вершинам, Enter — замкнуть полигон';
      case 'ssv':
        return 'ССВ: две точки на разных линиях';
      case 'depot':
        return 'Депо: клик — размещение веера путей';
      case 'terminal':
        return 'Тупик: клик у конца участка';
      case 'exits':
        return 'Выходы: клик по станции применяет выбранный шаблон';
      default:
        return 'Выделение: перетаскивание станций, панорамирование, колесо — зум';
    }
  }, [state.tool]);

  return (
    <div className="absolute inset-0">
      <canvas
        ref={canvasRef}
        className="absolute inset-0 touch-none"
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={onDoubleClick}
        onContextMenu={(e) => e.preventDefault()}
      />
      <div className="pointer-events-none absolute bottom-[86px] left-1/2 -translate-x-1/2">
        <div className="rounded-[4px] bg-[#1C1E22]/0 px-3 py-1 text-[10.5px] font-medium tracking-[0.01em] text-[#5F6570]">
          {draftHint ?? toolHint}
        </div>
      </div>
    </div>
  );
}
