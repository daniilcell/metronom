import { useEffect, useRef, useState } from 'react';
import { Check, Globe2, Loader2, MapPin, Search, X } from 'lucide-react';
import { useApp } from '../state/AppContext';
import { camera } from '../state/camera';
import { buildProjectFromCity, cityExtentKm } from '../lib/cityImport';
import { OsmError, loadCity, searchPlaces, type OsmPlace } from '../lib/osm';
import { Btn, TextInput, Toggle } from './ui';
import { basemap } from '../state/basemap';

/**
 * Импорт города из OpenStreetMap: Nominatim ищет населённый пункт,
 * Overpass отдаёт реки, парки, магистрали и линии метро.
 */
const PRESETS = ['Москва', 'Санкт-Петербург', 'Нижний Новгород', 'Казань', 'Екатеринбург', 'Новосибирск', 'Самара', 'Минск'];

export function CityDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { dispatch } = useApp();
  const [query, setQuery] = useState('');
  const [places, setPlaces] = useState<OsmPlace[]>([]);
  const [place, setPlace] = useState<OsmPlace | null>(null);
  const [searching, setSearching] = useState(false);
  const [loading, setLoading] = useState(false);
  const [stage, setStage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [withSubstrate, setWithSubstrate] = useState(true);
  const [withMetro, setWithMetro] = useState(true);
  const [note, setNote] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 40);
    if (!open) {
      setPlaces([]);
      setPlace(null);
      setError(null);
      setStage(null);
      setNote(null);
    }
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

  const fail = (err: unknown) => {
    const message = err instanceof OsmError ? err.message : (err as Error)?.message ?? 'Неизвестная ошибка';
    setError(message);
    setStage(null);
  };

  const search = () => void runSearch(query);

  const runSearch = async (text: string) => {
    if (text.trim().length < 2 || searching) return;
    setSearching(true);
    setError(null);
    setNote(null);
    try {
      const found = await searchPlaces(text);
      setPlaces(found);
      setPlace(found[0] ?? null);
      if (found.length === 0) setError('Ничего не найдено — попробуйте «Город, регион» или латиницей');
    } catch (err) {
      fail(err);
    } finally {
      setSearching(false);
    }
  };

  const load = async () => {
    if (!place || loading) return;
    setLoading(true);
    setError(null);
    setNote(null);
    setStage('Запрос к OpenStreetMap…');
    try {
      const city = await loadCity(place, withMetro, setStage);
      setStage('Сборка схемы…');
      const project = buildProjectFromCity(city, { substrate: withSubstrate, metro: withMetro });
      dispatch({ type: 'load', project });
      if (basemap.get() === 'none') basemap.set('osm-dark');
      dispatch({ type: 'year', year: project.yearMax });
      const focus = project.stations.length > 0
        ? project.stations.map((st) => st.pos)
        : project.features.flatMap((f) => f.points).filter((_, i) => i % 7 === 0);
      if (focus.length > 0) {
        camera.fit(
          {
            minX: Math.min(...focus.map((p) => p.x)),
            maxX: Math.max(...focus.map((p) => p.x)),
            minY: Math.min(...focus.map((p) => p.y)),
            maxY: Math.max(...focus.map((p) => p.y)),
          },
          0.92,
        );
      }
      const stations = project.stations.length;
      const lines = project.lines.length;
      const summary =
        lines > 0
          ? `${place.name}: ${lines} л. · ${stations} ст. · подложка OSM`
          : `${place.name}: подложка OSM (линий метро не найдено)`;
      setNote(summary);
      dispatch({ type: 'toast', message: `Город загружен — ${summary}` });
      setStage(null);
      setTimeout(onClose, 700);
    } catch (err) {
      fail(err);
    } finally {
      setLoading(false);
    }
  };

  const extent = place ? cityExtentKm({ place, rivers: [], areas: [], roads: [], districts: [], routes: [] }) : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(8,9,11,0.72)' }}>
      <div className="w-[430px] overflow-hidden rounded-[4px] bg-[#1C1E22] shadow-flat">
        <div className="flex items-center justify-between px-3.5 pb-1 pt-3">
          <div className="flex items-center gap-2">
            <Globe2 size={14} className="text-[#8B929C]" />
            <span className="text-[12.5px] font-semibold text-[#F3F4F6]">Карта из OpenStreetMap</span>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-[#6B7280] hover:text-[#F3F4F6]">
            <X size={14} />
          </button>
        </div>

        <div className="px-3.5 pt-1">
          <div className="text-[10.5px] leading-relaxed text-[#8B929C]">
            Найдите город — подложка и линии метро загрузятся из открытой базы OSM прямо в браузере.
          </div>
        </div>

        <div className="flex gap-1.5 px-3.5 pb-1 pt-2.5">
          <TextInput
            value={query}
            placeholder="Нижний Новгород, Санкт-Петербург, Berlin…"
            onChange={(v) => setQuery(v)}
            onEnter={search}
          />
          <Btn onClick={search} disabled={searching || query.trim().length < 2}>
            {searching ? <Loader2 size={12} className="animate-spin" /> : <Search size={12} />}
            Найти
          </Btn>
        </div>

        <div className="flex flex-wrap gap-1 px-3.5 pb-1">
          {PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                setQuery(preset);
                setPlace(null);
                setPlaces([]);
                setError(null);
                void runSearch(preset);
              }}
              className="rounded-[3px] bg-[#262930] px-1.5 py-[3px] text-[10px] text-[#9CA3AF] transition-colors hover:bg-[#31353D] hover:text-[#F3F4F6]"
            >
              {preset}
            </button>
          ))}
        </div>

        {places.length > 0 ? (
          <div className="mx-3.5 my-1 max-h-[164px] overflow-y-auto rounded-[4px] bg-[#262930] p-1">
            {places.map((item) => {
              const active = place?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPlace(item)}
                  className={`flex w-full items-start gap-1.5 rounded-[3px] px-2 py-1.5 text-left transition-colors ${
                    active ? 'bg-[#31353D]' : 'hover:bg-[#2C3038]'
                  }`}
                >
                  <MapPin size={11} className="mt-0.5 shrink-0 text-[#6B7280]" />
                  <span className="min-w-0">
                    <span className="block truncate text-[11.5px] font-medium text-[#F3F4F6]">{item.name}</span>
                    <span className="block truncate text-[10px] text-[#7B828D]">{item.display}</span>
                  </span>
                  {active ? <Check size={11} className="ml-auto mt-1 shrink-0 text-[#6EE7A8]" /> : null}
                </button>
              );
            })}
          </div>
        ) : null}

        {place && extent ? (
          <div className="px-3.5 pb-1 pt-1 text-[10px] text-[#7B828D]">
            Охват {extent.width}×{extent.height} км · {place.kind}
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-2 px-3.5 py-1.5">
          <label className="flex items-center gap-2 text-[11px] text-[#C7CBD3]">
            <Toggle label="Подложка" checked={withSubstrate} onChange={setWithSubstrate} />
            Подложка
          </label>
          <label className="flex items-center gap-2 text-[11px] text-[#C7CBD3]">
            <Toggle label="Линии метро" checked={withMetro} onChange={setWithMetro} />
            Линии метро
          </label>
        </div>

        {stage ? (
          <div className="flex items-center gap-1.5 px-3.5 py-1.5 text-[10.5px] text-[#9CA3AF]">
            <Loader2 size={11} className="animate-spin" /> {stage}
          </div>
        ) : null}

        {error ? <div className="px-3.5 py-1.5 text-[10.5px] leading-relaxed text-[#F08A80]">{error}</div> : null}
        {note ? (
          <div className="flex items-center gap-1.5 px-3.5 py-1.5 text-[10.5px] text-[#6EE7A8]">
            <Check size={12} /> {note}
          </div>
        ) : null}

        <div className="px-3.5 pb-1 pt-1 text-[9.5px] leading-relaxed text-[#5F6570]">
          Данные © участники OpenStreetMap, лицензия ODbL. Запросы идут напрямую из браузера, ничего не хранится
          на сервере. Подложка из OSM — запасной вариант для офлайна: обычно карта рисуется тайлами (меню
          «Подложка» в верхней панели). Текущая схема будет заменена — её можно заранее скачать в .json.
        </div>

        <div className="flex gap-1.5 px-3 pb-2 pt-2">
          <Btn className="flex-1" onClick={onClose}>
            Отмена
          </Btn>
          <Btn variant="accent" className="flex-1" onClick={load} disabled={!place || loading}>
            <Globe2 size={12} /> Загрузить
          </Btn>
        </div>
      </div>
    </div>
  );
}
