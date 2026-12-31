import { Pause, Play, RotateCcw, Video } from 'lucide-react';
import { useMemo } from 'react';
import { useApp } from '../state/AppContext';
import { eventYears, statsAt } from '../lib/lifecycle';
import { Btn } from './ui';

export function Timeline({ onExport }: { onExport: () => void }) {
  const { state, dispatch } = useApp();
  const { project, year, playing } = state;
  const stats = statsAt(project, year);
  const events = useMemo(() => eventYears(project), [project]);
  const span = Math.max(1, project.yearMax - project.yearMin);
  const pct = ((year - project.yearMin) / span) * 100;

  return (
    <div className="pointer-events-auto absolute inset-x-3 bottom-3 z-20">
      <div className="flex items-center gap-3 rounded-[4px] bg-[#1C1E22] px-3 py-2.5 shadow-flat">
        <button
          type="button"
          onClick={() => {
            if (!playing && year >= project.yearMax - 0.01) dispatch({ type: 'year', year: project.yearMin });
            dispatch({ type: 'playing', playing: !playing });
          }}
          title={playing ? 'Пауза' : 'Проиграть историю развития'}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#2F333B] text-[#F3F4F6] transition-colors hover:bg-[#3A3F48]"
        >
          {playing ? <Pause size={15} strokeWidth={2.2} /> : <Play size={15} strokeWidth={2.2} />}
        </button>

        <button
          type="button"
          onClick={() => dispatch({ type: 'year', year: project.yearMin })}
          title="В начало истории"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[4px] text-[#6B7280] hover:bg-[#262930] hover:text-[#F3F4F6]"
        >
          <RotateCcw size={13} />
        </button>

        <div className="w-[64px] shrink-0 text-right">
          <div className="text-[22px] font-semibold leading-none tracking-[-0.03em] text-[#F3F4F6]">
            {Math.round(year)}
          </div>
          <div className="mt-0.5 text-[9.5px] font-medium uppercase tracking-[0.08em] text-[#5F6570]">
            {playing ? 'таймлайн' : 'год'}
          </div>
        </div>

        <div className="relative min-w-0 flex-1">
          <div className="relative h-4">
            {events.map((y) => {
              const p = ((y - project.yearMin) / span) * 100;
              return (
                <span
                  key={y}
                  title={String(y)}
                  className="absolute top-0 h-2 w-px bg-[#33373F]"
                  style={{ left: `${Math.max(0, Math.min(100, p))}%` }}
                />
              );
            })}
            <div
              className="pointer-events-none absolute top-0 h-2 rounded-r-full bg-[#3E5FA8]"
              style={{ left: 0, width: `${pct}%`, opacity: 0.55 }}
            />
          </div>
          <input
            type="range"
            min={project.yearMin}
            max={project.yearMax}
            step={0.25}
            value={year}
            onChange={(e) => {
              dispatch({ type: 'playing', playing: false });
              dispatch({ type: 'year', year: Number(e.target.value) });
            }}
            className="relative z-10 -mt-1"
            aria-label="Год на таймлайне"
          />
          <div className="mt-[-2px] flex justify-between text-[9px] font-medium tabular-nums text-[#5F6570]">
            <span>{project.yearMin}</span>
            <span>{Math.round((project.yearMin + project.yearMax) / 2)}</span>
            <span>{project.yearMax}</span>
          </div>
        </div>

        <div className="hidden shrink-0 items-center gap-4 border-l border-transparent pl-3 md:flex">
          <Stat value={String(stats.stations)} label="станций" />
          <Stat value={`${stats.lengthKm.toFixed(1)}`} label="км" />
          <Stat value={String(stats.lines)} label="линии" />
          <Stat value={String(stats.underConstruction)} label="строится" accent />
        </div>

        <Btn variant="accent" onClick={onExport} className="shrink-0">
          <Video size={13} /> Экспорт таймлайпа
        </Btn>
      </div>
    </div>
  );
}

function Stat({ value, label, accent }: { value: string; label: string; accent?: boolean }) {
  return (
    <div className="text-right">
      <div
        className={`text-[13px] font-semibold leading-none tabular-nums ${
          accent ? 'text-[#E0B65A]' : 'text-[#E4E6EA]'
        }`}
      >
        {value}
      </div>
      <div className="mt-0.5 text-[9px] font-medium uppercase tracking-[0.08em] text-[#5F6570]">{label}</div>
    </div>
  );
}
