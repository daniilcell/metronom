import { useEffect, useState, useSyncExternalStore } from 'react';
import { Check, Map as MapIcon, X } from 'lucide-react';
import { PROVIDERS, type BasemapId } from '../lib/tiles';
import { basemap } from '../state/basemap';
import { basemapCoverage } from '../render/basemap';
import { pendingTiles, tileStats } from '../lib/tiles';

const OPTIONS: Array<{ id: BasemapId; label: string; hint: string; attribution: string }> = [
  ...PROVIDERS.map((p) => ({ id: p.id as BasemapId, label: p.label, hint: p.hint, attribution: p.attribution })),
  {
    id: 'none',
    label: 'Без карты',
    hint: 'Только схема на матовом поле — для печати и презентаций',
    attribution: '',
  },
];

/** Выбор подложки: настоящие тайлы OpenStreetMap/Esri или пустое поле. */
export function BasemapPicker({ open, onClose }: { open: boolean; onClose: () => void }) {
  const active = useSyncExternalStore(basemap.subscribe, basemap.get, basemap.get);
  const [status, setStatus] = useState({ requests: 0, cached: 0, coverage: 0, pending: 0 });

  useEffect(() => {
    if (!open) return;
    const tick = () => {
      const stats = tileStats();
      setStatus({
        requests: stats.requests,
        cached: stats.cached,
        coverage: basemapCoverage(),
        pending: pendingTiles(),
      });
    };
    tick();
    const id = window.setInterval(tick, 600);
    return () => window.clearInterval(id);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  const stuck = active !== 'none' && status.requests > 4 && status.coverage < 0.2;

  return (
    <div className="absolute right-3 top-[62px] z-40 w-[262px] overflow-hidden rounded-[4px] bg-[#1C1E22] shadow-flat">
      <div className="flex items-center justify-between px-2.5 pb-1 pt-2.5">
        <div className="flex items-center gap-1.5">
          <MapIcon size={13} className="text-[#8B929C]" />
          <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#9CA3AF]">Подложка</span>
        </div>
        <button type="button" onClick={onClose} className="p-1 text-[#6B7280] hover:text-[#F3F4F6]">
          <X size={12} />
        </button>
      </div>

      <div className="px-1.5 pb-1">
        {OPTIONS.map((opt) => {
          const on = opt.id === active;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => basemap.set(opt.id)}
              className={`mb-0.5 flex w-full items-start gap-2 rounded-[3px] px-2 py-1.5 text-left transition-colors ${
                on ? 'bg-[#262930]' : 'hover:bg-[#23262C]'
              }`}
            >
              <span className="min-w-0 flex-1">
                <span
                  className={`block text-[11.5px] font-medium ${on ? 'text-[#F3F4F6]' : 'text-[#C7CBD3]'}`}
                >
                  {opt.label}
                </span>
                <span className="mt-[1px] block text-[9.5px] leading-snug text-[#7B828D]">{opt.hint}</span>
              </span>
              {on ? <Check size={12} className="mt-1 shrink-0 text-[#6EE7A8]" /> : null}
            </button>
          );
        })}
      </div>

      <div className="px-2.5 pb-2 pt-0.5 text-[9px] leading-relaxed text-[#5F6570]">
        {active === 'none' ? (
          <>Карта выключена: схема рисуется на матовом поле — так её удобно печатать и показывать.</>
        ) : stuck ? (
          <span className="text-[#E0B36A]">
            Сервер тайлов не отвечает — схема остаётся на нарисованной подложке города. Проверьте сеть или
            выберите другой стиль.
          </span>
        ) : (
          <>
            Тайлы грузятся напрямую с публичных серверов OpenStreetMap и Esri
            {status.pending > 0 ? ` · загрузка ${status.pending}` : ` · в кэше ${status.cached}`}.
          </>
        )}
      </div>
    </div>
  );
}
