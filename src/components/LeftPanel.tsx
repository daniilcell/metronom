import { useState, type ReactNode } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  Layers,
  Lock,
  Palette,
  Plus,
  Route,
  SlidersHorizontal,
  Trash2,
  Unlock,
  Warehouse,
} from 'lucide-react';
import type { BadgeShape, Layer, LayerId, MetroLine, TunnelType } from '../types';
import { useApp } from '../state/AppContext';
import {
  addLine,
  patchLayer,
  patchLayers,
  patchLine,
  patchStyle,
  regeneratePalette,
  setLineColor,
} from '../state/mutations';
import { useProjectActions } from '../state/AppContext';
import { Btn, ColorField, Divider, Field, IconBtn, NumberInput, Row, SectionLabel, Segmented, Slider, TextInput, Toggle } from './ui';
import { LineBadge } from './LineBadge';
import { EXIT_TEMPLATES } from '../lib/exits';

type Tab = 'layers' | 'lines' | 'style';

const PALETTE_KEYS: Array<{ key: keyof MetroLine['palette']; label: string }> = [
  { key: 'base', label: 'Основной цвет' },
  { key: 'hall', label: 'Зал платформы' },
  { key: 'glow', label: 'Свечение / гало' },
  { key: 'train', label: 'Поезда-змейки' },
  { key: 'construction', label: 'Строительство' },
  { key: 'capsule', label: 'Смарт-капсула' },
  { key: 'sleeve', label: 'Гильза 10 м' },
];

const BADGES: Array<{ value: BadgeShape; label: string }> = [
  { value: 'circle', label: 'Круг' },
  { value: 'rounded-square', label: 'Квадрат' },
  { value: 'capsule', label: 'Капсула' },
  { value: 'diamond', label: 'Ромб' },
];

export function LeftPanel() {
  const [tab, setTab] = useState<Tab>('lines');

  return (
    <div className="pointer-events-auto absolute bottom-[132px] left-3 top-[68px] z-20 flex w-[312px] flex-col overflow-hidden rounded-[4px] bg-[#1C1E22] shadow-flat">
      <div className="grid grid-cols-3 gap-1 bg-[#1C1E22] p-1.5">
        <TabBtn active={tab === 'layers'} onClick={() => setTab('layers')} icon={<Layers size={13} />} label="Слои" />
        <TabBtn
          active={tab === 'lines'}
          onClick={() => setTab('lines')}
          icon={<Route size={13} />}
          label="Линии и депо"
        />
        <TabBtn active={tab === 'style'} onClick={() => setTab('style')} icon={<SlidersHorizontal size={13} />} label="Стиль" />
      </div>
      <div className="thin-scroll flex-1 overflow-y-auto pb-3">
        {tab === 'layers' ? <LayersTab /> : tab === 'lines' ? <LinesTab /> : <StyleTab />}
      </div>
    </div>
  );
}

function TabBtn({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center justify-center gap-1.5 rounded-[3px] px-2 py-1.5 text-[11.5px] font-semibold transition-colors ${
        active ? 'bg-[#2F333B] text-[#F3F4F6]' : 'text-[#8B929C] hover:bg-[#262930] hover:text-[#D5D8DE]'
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

/* ───────────────────────── Слои ───────────────────────── */

function LayersTab() {
  const { state } = useApp();
  const { edit } = useProjectActions();
  const [openLayer, setOpenLayer] = useState<LayerId | null>(null);

  return (
    <div>
      <SectionLabel right={<span className="text-[10px] text-[#5F6570]">{state.project.layers.length}</span>}>
        Менеджер слоёв
      </SectionLabel>
      {state.project.layers.map((layer: Layer) => (
        <div key={layer.id} className="px-2">
          <div
            className={`group flex items-center gap-1 rounded-[3px] px-1.5 py-1.5 ${
              openLayer === layer.id ? 'bg-[#262930]' : 'hover:bg-[#23262B]'
            }`}
          >
            <button
              type="button"
              onClick={() => setOpenLayer(openLayer === layer.id ? null : layer.id)}
              className="flex flex-1 items-center gap-1.5 text-left"
            >
              {openLayer === layer.id ? (
                <ChevronDown size={12} className="text-[#6B7280]" />
              ) : (
                <ChevronRight size={12} className="text-[#4B5058]" />
              )}
              <span
                className={`text-[11.5px] font-medium ${
                  layer.visible ? 'text-[#E4E6EA]' : 'text-[#6B7280]'
                }`}
              >
                {layer.name}
              </span>
            </button>
            <button
              type="button"
              title={layer.visible ? 'Скрыть слой' : 'Показать слой'}
              onClick={() => edit((p) => patchLayers(p, layer.id, { visible: !layer.visible }), false)}
              className="p-1 text-[#6B7280] hover:text-[#F3F4F6]"
            >
              {layer.visible ? <Eye size={13} /> : <EyeOff size={13} />}
            </button>
            <button
              type="button"
              title={layer.locked ? 'Разблокировать' : 'Заблокировать'}
              onClick={() => edit((p) => patchLayers(p, layer.id, { locked: !layer.locked }), false)}
              className={`p-1 ${layer.locked ? 'text-[#E4E6EA]' : 'text-[#4B5058]'} hover:text-[#F3F4F6]`}
            >
              {layer.locked ? <Lock size={12} /> : <Unlock size={12} />}
            </button>
          </div>
          {openLayer === layer.id ? (
            <div className="mb-1 rounded-[3px] bg-[#202329] px-2 py-1.5">
              <div className="flex items-center justify-between text-[10px] font-medium text-[#9CA3AF]">
                <span>Прозрачность</span>
                <span>{Math.round(layer.opacity * 100)}%</span>
              </div>
              <Slider
                value={layer.opacity}
                min={0}
                max={1}
                step={0.05}
                onChange={(v) => edit((p) => patchLayer(p, layer.id, { opacity: v }), false)}
              />
            </div>
          ) : null}
        </div>
      ))}
      <Divider />
      <div className="px-3 text-[10px] leading-relaxed text-[#5F6570]">
        Слои управляют порядком и видимостью объектов схемы. Заблокированные слои не выделяются на карте.
      </div>
    </div>
  );
}

/* ───────────────────────── Линии и депо ───────────────────────── */

function LinesTab() {
  const { state, dispatch } = useApp();
  const { edit } = useProjectActions();
  const [openLine, setOpenLine] = useState<string | null>(null);
  const activeLine = state.project.lines.find((l) => l.id === state.activeLineId) ?? state.project.lines[0];

  return (
    <div>
      <SectionLabel
        right={
          <IconBtn
            title="Новая линия"
            onClick={() =>
              edit((p) =>
                addLine(p, `Линия ${p.lines.length + 1}`, String(p.lines.length + 1), '#E4573F', {
                  year: Math.round(state.year),
                }),
              )
            }
          >
            <Plus size={13} />
          </IconBtn>
        }
      >
        Линии · {state.project.lines.length}
      </SectionLabel>

      {state.project.lines.map((line) => {
        const open = openLine === line.id;
        const isActive = line.id === activeLine?.id;
        return (
          <div key={line.id} className="px-2">
            <div
              className={`flex items-center gap-2 rounded-[3px] px-1.5 py-1.5 ${
                open ? 'bg-[#262930]' : isActive ? 'bg-[#23262B]' : 'hover:bg-[#23262B]'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  setOpenLine(open ? null : line.id);
                  dispatch({ type: 'select', selection: { kind: 'line', id: line.id } });
                }}
                className="flex flex-1 items-center gap-2 text-left"
              >
                <LineBadge shape={line.badgeShape} code={line.code} color={line.palette.base} size={19} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[11.5px] font-medium text-[#E4E6EA]">{line.name}</span>
                  <span className="block text-[9.5px] text-[#6B7280]">
                    {line.defaultTunnel === 'shield-10m' ? 'щит 10 м' : '6 м · два тоннеля'} · свечение{' '}
                    {line.glow.toFixed(1)}
                  </span>
                </span>
              </button>
              <button
                type="button"
                title={line.visible ? 'Скрыть линию' : 'Показать линию'}
                onClick={() => edit((p) => patchLine(p, line.id, { visible: !line.visible }), false)}
                className="p-1 text-[#6B7280] hover:text-[#F3F4F6]"
              >
                {line.visible ? <Eye size={13} /> : <EyeOff size={13} />}
              </button>
            </div>
            {open && activeLine ? (
              <div className="mb-2 mt-1 rounded-[3px] bg-[#202329] pb-2">
                <LineEditor line={activeLine} />
              </div>
            ) : null}
          </div>
        );
      })}

      <Divider />
      <SectionLabel right={<span className="text-[10px] text-[#5F6570]">{state.project.depots.length}</span>}>
        Электродепо и ССВ
      </SectionLabel>
      {state.project.depots.map((depot) => (
        <button
          key={depot.id}
          type="button"
          onClick={() => dispatch({ type: 'select', selection: { kind: 'depot', id: depot.id } })}
          className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[#23262B]"
        >
          <Warehouse size={13} className="text-[#6B7280]" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[11.5px] font-medium text-[#E4E6EA]">{depot.name}</span>
            <span className="block text-[9.5px] text-[#6B7280]">
              {depot.tracks} путей · отстой {depot.stabledTrains} · {depot.active ? 'выпуск идёт' : 'закрыто'}
            </span>
          </span>
        </button>
      ))}
      <div className="px-3 pt-2 text-[10px] leading-relaxed text-[#5F6570]">
        ССВ: {state.project.ssvs.length} · служебные ветви связывают линии между собой и с депо.
      </div>
    </div>
  );
}

function LineEditor({ line }: { line: MetroLine }) {
  const { edit } = useProjectActions();
  const { state } = useApp();
  const [paletteOpen, setPaletteOpen] = useState(false);

  return (
    <div>
      <Field label="Название линии">
        <TextInput value={line.name} onChange={(v) => edit((p) => patchLine(p, line.id, { name: v }))} />
      </Field>
      <div className="grid grid-cols-2 gap-2 px-3 py-1.5">
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium text-[#9CA3AF]">Индекс</span>
          <TextInput
            value={line.code}
            maxLength={8}
            onChange={(v) => edit((p) => patchLine(p, line.id, { code: v }))}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium text-[#9CA3AF]">Шильдик</span>
          <select
            className="flat-input"
            value={line.badgeShape}
            onChange={(e) =>
              edit((p) => patchLine(p, line.id, { badgeShape: e.target.value as BadgeShape }), false)
            }
          >
            {BADGES.map((b) => (
              <option key={b.value} value={b.value}>
                {b.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <Field label="Основной цвет">
        <ColorField value={line.palette.base} onChange={(v) => edit((p) => setLineColor(p, line.id, v))} />
      </Field>

      <button
        type="button"
        onClick={() => setPaletteOpen(!paletteOpen)}
        className="flex w-full items-center justify-between px-3 py-1.5 text-left"
      >
        <span className="flex items-center gap-1.5 text-[11px] font-medium text-[#9CA3AF]">
          <Palette size={12} /> Гамма объектов линии
        </span>
        {paletteOpen ? <ChevronDown size={12} className="text-[#6B7280]" /> : <ChevronRight size={12} className="text-[#6B7280]" />}
      </button>
      {paletteOpen ? (
        <div className="px-1">
          {PALETTE_KEYS.map((k) => (
            <Field key={k.key} label={k.label} inline>
              <ColorField
                value={line.palette[k.key]}
                onChange={(v) =>
                  edit((p) =>
                    patchLine(p, line.id, { palette: { ...line.palette, [k.key]: v } as MetroLine['palette'] }),
                  )
                }
              />
            </Field>
          ))}
          <Row>
            <Btn
              className="w-full"
              onClick={() => edit((p) => regeneratePalette(p, line.id))}
              title="Пересчитать все оттенки из основного цвета"
            >
              Пересчитать гамму
            </Btn>
          </Row>
        </div>
      ) : null}

      <Field label={`Свечение · ${line.glow.toFixed(2)}`}>
        <Slider value={line.glow} min={0} max={2} step={0.05} onChange={(v) => edit((p) => patchLine(p, line.id, { glow: v }), false)} />
      </Field>

      <Field label="Тип тоннеля по умолчанию">
        <Segmented<TunnelType>
          value={line.defaultTunnel}
          onChange={(v) => edit((p) => patchLine(p, line.id, { defaultTunnel: v }))}
          options={[
            { value: 'twin-6m', label: '6 м' },
            { value: 'shield-10m', label: 'щит 10 м' },
          ]}
        />
      </Field>

      <Field label={`Пропорция вилки · ${line.branchRatio}% / ${100 - line.branchRatio}%`}>
        <Slider
          value={line.branchRatio}
          min={5}
          max={95}
          step={5}
          onChange={(v) => edit((p) => patchLine(p, line.id, { branchRatio: v }), false)}
        />
      </Field>

      <div className="grid grid-cols-2 gap-2 px-3 py-1.5">
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium text-[#9CA3AF]">Открытие</span>
          <NumberInput
            value={line.dates.open ?? state.project.yearMax}
            min={1900}
            max={2100}
            onChange={(v) =>
              edit((p) => patchLine(p, line.id, { dates: { ...line.dates, open: v } }))
            }
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium text-[#9CA3AF]">Начало стройки</span>
          <NumberInput
            value={line.dates.build ?? (line.dates.open ?? state.project.yearMax) - 3}
            min={1900}
            max={2100}
            onChange={(v) => edit((p) => patchLine(p, line.id, { dates: { ...line.dates, build: v } }))}
          />
        </label>
      </div>

      <Row className="justify-between">
        <span className="text-[11px] font-medium text-[#9CA3AF]">Кольцевой маршрут</span>
        <Toggle checked={line.loop} onChange={(v) => edit((p) => patchLine(p, line.id, { loop: v }))} />
      </Row>

      <Row>
        <Btn
          variant="danger"
          className="w-full"
          onClick={() => edit((p) => ({ ...p, lines: p.lines.filter((l) => l.id !== line.id) }))}
        >
          <Trash2 size={12} /> Удалить линию
        </Btn>
      </Row>
      <div className="px-3 pt-1 text-[10px] leading-relaxed text-[#5F6570]">
        Депо на линии: {line.depotIds.length} · сегментов:{' '}
        {state.project.segments.filter((s) => s.lineId === line.id).length}
      </div>
    </div>
  );
}

/* ───────────────────────── Стиль ───────────────────────── */

function StyleTab() {
  const { state, dispatch } = useApp();
  const { edit } = useProjectActions();
  const style = state.project.style;

  return (
    <div className="pb-2">
      <SectionLabel>Свечение и карта</SectionLabel>
      <Field label={`Интенсивность свечения · ${style.glowIntensity.toFixed(2)}`}>
        <Slider
          value={style.glowIntensity}
          min={0}
          max={2}
          step={0.05}
          onChange={(v) => edit((p) => patchStyle(p, { glowIntensity: v }), false)}
        />
      </Field>
      <Row className="justify-between">
        <span className="text-[11px] font-medium text-[#9CA3AF]">Карта глубины залегания</span>
        <Toggle checked={style.depthMode} onChange={(v) => edit((p) => patchStyle(p, { depthMode: v }))} />
      </Row>
      <Row className="justify-between">
        <span className="text-[11px] font-medium text-[#9CA3AF]">Поезда-змейки</span>
        <Toggle checked={style.showTrains} onChange={(v) => edit((p) => patchStyle(p, { showTrains: v }))} />
      </Row>
      <Field label={`Скорость движения · ×${style.trainSpeed.toFixed(2)}`}>
        <Slider
          value={style.trainSpeed}
          min={0.2}
          max={3}
          step={0.05}
          onChange={(v) => edit((p) => patchStyle(p, { trainSpeed: v }), false)}
        />
      </Field>
      <Row className="justify-between">
        <span className="text-[11px] font-medium text-[#9CA3AF]">Координатная сетка</span>
        <Toggle checked={style.showGrid} onChange={(v) => edit((p) => patchStyle(p, { showGrid: v }))} />
      </Row>
      <Row className="justify-between">
        <span className="text-[11px] font-medium text-[#9CA3AF]">Счётчик года на карте</span>
        <Toggle checked={style.showYearOverlay} onChange={(v) => edit((p) => patchStyle(p, { showYearOverlay: v }))} />
      </Row>
      <Field label={`Порог микро-режима · ${style.macroZoom.toFixed(2)}×`} hint="Ниже порога — маркеры и смарт-капсулы, выше — архитектурные планы станций.">
        <Slider
          value={style.macroZoom}
          min={0.5}
          max={2.4}
          step={0.02}
          onChange={(v) => edit((p) => patchStyle(p, { macroZoom: v }), false)}
        />
      </Field>

      <Divider />
      <SectionLabel>Типографика</SectionLabel>
      <Field label="Шрифт схемы">
        <Segmented
          value={style.font}
          onChange={(v) => edit((p) => patchStyle(p, { font: v }))}
          columns={2}
          options={[
            { value: 'sf-pro', label: 'SF Pro' },
            { value: 'helvetica', label: 'Helvetica' },
            { value: 'inter', label: 'Inter' },
            { value: 'custom', label: 'Custom' },
          ]}
        />
      </Field>
      {style.font === 'custom' ? (
        <Field label="CSS-стек шрифта">
          <TextInput value={style.customFont} onChange={(v) => edit((p) => patchStyle(p, { customFont: v }))} />
        </Field>
      ) : null}
      <Field label={`Размер подписей · ${style.labelSize} px`}>
        <Slider
          value={style.labelSize}
          min={8}
          max={18}
          step={1}
          onChange={(v) => edit((p) => patchStyle(p, { labelSize: v }), false)}
        />
      </Field>
      <Field label="Цвет подписей" inline>
        <ColorField value={style.labelColor} onChange={(v) => edit((p) => patchStyle(p, { labelColor: v }))} />
      </Field>
      <Row className="justify-between">
        <span className="text-[11px] font-medium text-[#9CA3AF]">Подписи станций</span>
        <Toggle checked={style.showStationLabels} onChange={(v) => edit((p) => patchStyle(p, { showStationLabels: v }))} />
      </Row>

      <Divider />
      <SectionLabel>Цвета подложки</SectionLabel>
      <Field label="Земля" inline>
        <ColorField value={style.ground} onChange={(v) => edit((p) => patchStyle(p, { ground: v }))} />
      </Field>
      <Field label="Кварталы" inline>
        <ColorField value={style.quarter} onChange={(v) => edit((p) => patchStyle(p, { quarter: v }))} />
      </Field>
      <Field label="Вода" inline>
        <ColorField value={style.water} onChange={(v) => edit((p) => patchStyle(p, { water: v }))} />
      </Field>

      <Divider />
      <SectionLabel>Легенда</SectionLabel>
      <Row className="justify-between">
        <span className="text-[11px] font-medium text-[#9CA3AF]">Показывать легенду</span>
        <Toggle
          checked={style.legend.enabled}
          onChange={(v) => edit((p) => patchStyle(p, { legend: { ...p.style.legend, enabled: v } }))}
        />
      </Row>
      <Field label="Позиция">
        <Segmented
          value={style.legend.position}
          columns={3}
          onChange={(v) => edit((p) => patchStyle(p, { legend: { ...p.style.legend, position: v } }))}
          options={[
            { value: 'top-left', label: 'СЛ' },
            { value: 'top-right', label: 'СП' },
            { value: 'bottom-left', label: 'НЛ' },
            { value: 'bottom-right', label: 'НП' },
            { value: 'free', label: 'Свободно' },
          ]}
        />
      </Field>
      {(
        [
          ['showLines', 'Линии с шильдиками'],
          ['showTunnels', 'Типы тоннелей'],
          ['showInterchange', 'Пересадки'],
          ['showConstruction', 'Строящиеся участки'],
          ['showDepot', 'Электродепо'],
        ] as const
      ).map(([key, label]) => (
        <Row key={key} className="justify-between">
          <span className="text-[11px] font-medium text-[#9CA3AF]">{label}</span>
          <Toggle
            checked={style.legend[key]}
            onChange={(v) => edit((p) => patchStyle(p, { legend: { ...p.style.legend, [key]: v } }))}
          />
        </Row>
      ))}

      <Divider />
      <SectionLabel>Шаблон выходов по умолчанию</SectionLabel>
      <Field label="Применяется инструментом «Выходы»">
        <select
          className="flat-input"
          value={state.pendingExit}
          onChange={(e) =>
            dispatch({ type: 'pending-exit', value: e.target.value as (typeof EXIT_TEMPLATES)[number]['id'] })
          }
        >
          {EXIT_TEMPLATES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </Field>
    </div>
  );
}
