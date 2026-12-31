import { useMemo, useState } from 'react';
import { Check, Clapperboard, Download, X } from 'lucide-react';
import { useApp } from '../state/AppContext';
import {
  downloadBlob,
  recordTimelapse,
  supportedMimeTypes,
  type RecordResult,
} from '../lib/recorder';
import { Btn, Field, NumberInput, Segmented } from './ui';

export function ExportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state, dispatch } = useApp();
  const mimes = useMemo(() => supportedMimeTypes(), []);
  const [from, setFrom] = useState(state.project.yearMin);
  const [to, setTo] = useState(state.project.yearMax);
  const [duration, setDuration] = useState(12);
  const [fps, setFps] = useState(30);
  const [mime, setMime] = useState(mimes[0]?.mime ?? 'video/webm');
  const [progress, setProgress] = useState<number | null>(null);
  const [result, setResult] = useState<RecordResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const start = async () => {
    const canvas = document.querySelector('canvas');
    if (!canvas) return;
    setError(null);
    setResult(null);
    setProgress(0);
    dispatch({ type: 'playing', playing: false });
    try {
      const res = await recordTimelapse(
        canvas as HTMLCanvasElement,
        {
          from,
          to,
          durationMs: Math.max(2000, duration * 1000),
          fps,
          mimeType: mime,
        },
        (p) => setProgress(p),
      );
      setResult(res);
      dispatch({ type: 'toast', message: 'Таймлапс записан — файл готов к скачиванию' });
      const name = `${state.project.name.replace(/[^\wа-яА-ЯёЁ\- ]+/g, '').trim() || 'metronom'}-${from}-${to}.${res.ext}`;
      downloadBlob(res.blob, name);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setProgress(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(8,9,11,0.72)' }}>
      <div className="w-[400px] overflow-hidden rounded-[4px] bg-[#1C1E22] shadow-flat">
        <div className="flex items-center justify-between px-3.5 pb-1 pt-3">
          <div className="flex items-center gap-2">
            <Clapperboard size={14} className="text-[#8B929C]" />
            <span className="text-[12.5px] font-semibold text-[#F3F4F6]">Экспорт таймлапса</span>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-[#6B7280] hover:text-[#F3F4F6]">
            <X size={14} />
          </button>
        </div>
        <div className="px-1 pb-2">
          <div className="grid grid-cols-2 gap-2 px-3 py-1.5">
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-[#9CA3AF]">С года</span>
              <NumberInput value={from} min={state.project.yearMin} max={to} onChange={setFrom} />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-[#9CA3AF]">По год</span>
              <NumberInput value={to} min={from} max={state.project.yearMax} onChange={setTo} />
            </label>
          </div>
          <Field label="Длительность">
            <Segmented
              value={String(duration)}
              onChange={(v) => setDuration(Number(v))}
              options={[
                { value: '6', label: '6 с' },
                { value: '12', label: '12 с' },
                { value: '20', label: '20 с' },
                { value: '30', label: '30 с' },
              ]}
            />
          </Field>
          <Field label="Частота кадров">
            <Segmented
              value={String(fps)}
              onChange={(v) => setFps(Number(v))}
              options={[
                { value: '24', label: '24' },
                { value: '30', label: '30' },
                { value: '60', label: '60' },
              ]}
            />
          </Field>
          <Field label="Формат">
            <select className="flat-input" value={mime} onChange={(e) => setMime(e.target.value)}>
              {mimes.length === 0 ? <option value="">Запись не поддерживается</option> : null}
              {mimes.map((m) => (
                <option key={m.mime} value={m.mime}>
                  {m.label}
                </option>
              ))}
            </select>
          </Field>

          <div className="px-3 pb-1 pt-2 text-[10px] leading-relaxed text-[#5F6570]">
            В кадр попадают схема, счётчик года, статистика сети и легенда карты. Запись идёт напрямую из canvas.
          </div>

          {progress !== null ? (
            <div className="px-3 py-2">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#262930]">
                <div className="h-full rounded-full bg-[#3E5FA8] transition-[width]" style={{ width: `${progress * 100}%` }} />
              </div>
              <div className="mt-1 text-[10px] text-[#9CA3AF]">Запись… {Math.round(progress * 100)}%</div>
            </div>
          ) : null}

          {error ? <div className="px-3 py-2 text-[10.5px] text-[#F08A80]">{error}</div> : null}
          {result ? (
            <div className="flex items-center gap-1.5 px-3 py-2 text-[10.5px] text-[#6EE7A8]">
              <Check size={12} /> Готово · {(result.blob.size / 1024 / 1024).toFixed(1)} МБ
            </div>
          ) : null}

          <div className="flex gap-1.5 px-3 pb-2 pt-1">
            <Btn className="flex-1" onClick={onClose}>
              Закрыть
            </Btn>
            <Btn variant="accent" className="flex-1" onClick={start} disabled={progress !== null || mimes.length === 0}>
              <Download size={12} /> Записать
            </Btn>
          </div>
        </div>
      </div>
    </div>
  );
}
