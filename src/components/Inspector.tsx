import { ArrowLeftRight, Boxes, CircleDot, DoorOpen, GitBranch, Layers, Trash2, Warehouse, X } from 'lucide-react';
import type {
  CapsuleStyle,
  ExitTemplate,
  PlatformType,
  StationMarker,
  TerminalPreset,
  TunnelType,
} from '../types';
import { useApp, useProjectActions } from '../state/AppContext';
import {
  addTransfer,
  deleteSelection,
  patchDepot,
  patchSSV,
  patchSegment,
  patchStation,
  patchStyle,
  patchTerminal,
  patchZone,
  setStationExits,
} from '../state/mutations';
import { EXIT_TEMPLATES } from '../lib/exits';
import { depthLabel } from '../lib/color';
import { rangeLabel, segmentLengthKm, statusAt } from '../lib/lifecycle';
import { Btn, ColorField, Divider, Field, NumberInput, Row, SectionLabel, Segmented, Slider, TextInput, Toggle } from './ui';
import { LineBadge } from './LineBadge';
import { camera } from '../state/camera';

const STATUS_LABEL: Record<string, string> = {
  hidden: 'вне таймлайна',
  construction: 'строится',
  active: 'в эксплуатации',
  closed: 'закрыт',
};

export function Inspector() {
  const { state, dispatch, net } = useApp();
  const { edit } = useProjectActions();
  const sel = state.selection;
  if (!sel) return null;

  const close = () => dispatch({ type: 'select', selection: null });
  const remove = () => {
    edit((p) => deleteSelection(p, sel));
    dispatch({ type: 'select', selection: null });
  };

  let title = 'Объект';
  let subtitle = '';
  let icon = <Layers size={13} />;
  let body: React.ReactNode = null;

  if (sel.kind === 'station') {
    const station = state.project.stations.find((s) => s.id === sel.id);
    const line = station ? state.project.lines.find((l) => l.id === station.lineId) : null;
    if (!station || !line) return null;
    title = station.name;
    subtitle = `${line.name} · ${STATUS_LABEL[statusAt(station.dates, state.year)]}`;
    icon = <CircleDot size={13} />;
    const placement = net.placements.get(station.id);
    const others = state.project.stations.filter((s) => s.id !== station.id);
    body = (
      <>
        <Field label="Название">
          <TextInput value={station.name} onChange={(v) => edit((p) => patchStation(p, station.id, { name: v }))} />
        </Field>
        <Field label="Линия">
          <select
            className="flat-input"
            value={station.lineId}
            onChange={(e) => edit((p) => patchStation(p, station.id, { lineId: e.target.value }))}
          >
            {state.project.lines.map((l) => (
              <option key={l.id} value={l.id}>
                {l.code} · {l.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Тип платформы">
          <Segmented<PlatformType>
            value={station.platformType}
            columns={2}
            onChange={(v) => edit((p) => patchStation(p, station.id, { platformType: v }))}
            options={[
              { value: 'island', label: 'Островная' },
              { value: 'side', label: 'Береговая' },
              { value: 'cross-A', label: 'Кросс А' },
              { value: 'cross-B', label: 'Кросс Б' },
            ]}
          />
        </Field>
        <div className="px-3 pb-1 text-[10px] leading-relaxed text-[#5F6570]">
          {station.platformType === 'cross-A'
            ? 'Тип А «Китай-город»: два параллельных зала со скрещиванием путей.'
            : station.platformType === 'cross-B'
              ? 'Тип Б «Нижегородская»: 4-путная станция в едином объёме, две островные платформы.'
              : station.platformType === 'island'
                ? 'Островная платформа: однопутные тоннели огибают зал.'
                : 'Береговые платформы: двухпутная гильза подходит к залам снаружи.'}
        </div>
        <Field label={`Длина платформы · ${station.platformLength} усл. ед.`}>
          <Slider
            value={station.platformLength}
            min={60}
            max={180}
            step={2}
            onChange={(v) => edit((p) => patchStation(p, station.id, { platformLength: v }), false)}
          />
        </Field>
        <Field label="Маркер в макро-режиме">
          <Segmented<StationMarker>
            value={station.marker}
            columns={4}
            onChange={(v) => edit((p) => patchStation(p, station.id, { marker: v }))}
            options={[
              { value: 'circle', label: '●' },
              { value: 'diamond', label: '◆' },
              { value: 'square', label: '■' },
              { value: 'star', label: '★' },
            ]}
          />
        </Field>
        <Field label="Стиль смарт-капсулы">
          <Segmented<CapsuleStyle>
            value={station.capsuleStyle ?? 'dots'}
            columns={3}
            onChange={(v) => edit((p) => patchStation(p, station.id, { capsuleStyle: v }))}
            options={[
              { value: 'dots', label: 'Точки' },
              { value: 'gradient', label: 'Градиент' },
              { value: 'dumbbell', label: 'Гантель' },
            ]}
          />
        </Field>
        <Field label={`Глубина · ${depthLabel(station.depth)}`}>
          <Slider
            value={station.depth}
            min={-70}
            max={10}
            step={1}
            onChange={(v) => edit((p) => patchStation(p, station.id, { depth: Math.round(v) }), false)}
          />
        </Field>
        <Divider />
        <SectionLabel>Уличные выходы</SectionLabel>
        <Field label="Шаблон">
          <select
            className="flat-input"
            value={station.exits[0]?.template ?? 'street-double'}
            onChange={(e) => edit((p) => setStationExits(p, station.id, e.target.value as ExitTemplate))}
          >
            {EXIT_TEMPLATES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </Field>
        <Row className="justify-between">
          <span className="text-[11px] font-medium text-[#9CA3AF]">Выходов на поверхности</span>
          <span className="text-[11px] font-semibold text-[#E4E6EA]">{station.exits.length}</span>
        </Row>
        <Divider />
        <SectionLabel>Пересадочный узел</SectionLabel>
        <Field label="Связать переходом со станцией">
          <select
            className="flat-input"
            value=""
            onChange={(e) => {
              if (!e.target.value) return;
              edit((p) => addTransfer(p, station.id, e.target.value));
            }}
          >
            <option value="">— выбрать станцию —</option>
            {others.map((s) => {
              const l = state.project.lines.find((x) => x.id === s.lineId);
              return (
                <option key={s.id} value={s.id}>
                  {l?.code} · {s.name}
                </option>
              );
            })}
          </select>
        </Field>
        <Row className="justify-between">
          <span className="text-[11px] font-medium text-[#9CA3AF]">Переходов</span>
          <span className="text-[11px] font-semibold text-[#E4E6EA]">
            {
              state.project.transfers.filter(
                (t) => t.fromStationId === station.id || t.toStationId === station.id,
              ).length
            }
          </span>
        </Row>
        <Divider />
        <DatesEditor
          dates={station.dates}
          onChange={(dates) => edit((p) => patchStation(p, station.id, { dates }))}
        />
        <Row>
          <Btn className="w-full" onClick={() => placement && camera.centerOn(station.pos.x, station.pos.y, 2.6)}>
            <DoorOpen size={12} /> Приблизить план станции
          </Btn>
        </Row>
      </>
    );
  } else if (sel.kind === 'segment') {
    const seg = state.project.segments.find((s) => s.id === sel.id);
    if (!seg) return null;
    const line = state.project.lines.find((l) => l.id === seg.lineId);
    title = `Участок ${line?.code ?? ''}`;
    subtitle = `${segmentLengthKm(seg).toFixed(2)} км · ${STATUS_LABEL[statusAt(seg.dates, state.year)]} · ${rangeLabel(seg.dates)}`;
    icon = <GitBranch size={13} />;
    body = (
      <>
        <Field label="Линия">
          <select
            className="flat-input"
            value={seg.lineId}
            onChange={(e) => edit((p) => patchSegment(p, seg.id, { lineId: e.target.value }))}
          >
            {state.project.lines.map((l) => (
              <option key={l.id} value={l.id}>
                {l.code} · {l.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Тип тоннеля">
          <Segmented<TunnelType>
            value={seg.tunnelType}
            onChange={(v) => edit((p) => patchSegment(p, seg.id, { tunnelType: v }))}
            options={[
              { value: 'twin-6m', label: '2 × 6 м' },
              { value: 'shield-10m', label: 'Щит 10 м' },
            ]}
          />
        </Field>
        <div className="px-3 pb-1 text-[10px] leading-relaxed text-[#5F6570]">
          {seg.tunnelType === 'twin-6m'
            ? 'Два раздельных однопутных тоннеля огибают островные платформы.'
            : 'Два пути вплотную в единой гильзе 10 м, береговые платформы.'}
        </div>
        <Field label={`Глубина залегания · ${depthLabel(seg.depth)}`}>
          <Slider
            value={seg.depth}
            min={-70}
            max={10}
            step={1}
            onChange={(v) => edit((p) => patchSegment(p, seg.id, { depth: Math.round(v) }), false)}
          />
        </Field>
        <Field label="Уровень развязки">
          <Segmented
            value={String(seg.level)}
            onChange={(v) => edit((p) => patchSegment(p, seg.id, { level: Number(v) }))}
            options={[
              { value: '-1', label: 'Под' },
              { value: '0', label: 'Основной' },
              { value: '1', label: 'Над' },
            ]}
          />
        </Field>
        <div className="px-3 pb-1 text-[10px] leading-relaxed text-[#5F6570]">
          Путь нижнего уровня получает визуальный разрыв контура на пересечении.
        </div>
        <Divider />
        <SectionLabel>Вилка и пучок</SectionLabel>
        <Field label="Ответвляется от участка">
          <select
            className="flat-input"
            value={seg.branchFrom ?? ''}
            onChange={(e) => edit((p) => patchSegment(p, seg.id, { branchFrom: e.target.value || null }))}
          >
            <option value="">— магистральный путь —</option>
            {state.project.segments
              .filter((s) => s.lineId === seg.lineId && s.id !== seg.id)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.id}
                </option>
              ))}
          </select>
        </Field>
        <Field label={`Пропорция движения · ${seg.branchRatio ?? 35}%`}>
          <Slider
            value={seg.branchRatio ?? 35}
            min={5}
            max={95}
            step={5}
            onChange={(v) => edit((p) => patchSegment(p, seg.id, { branchRatio: v }), false)}
          />
        </Field>
        <div className="grid grid-cols-2 gap-2 px-3 py-1.5">
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-[#9CA3AF]">Пучок</span>
            <TextInput
              value={seg.bundleId ?? ''}
              placeholder="bundle-id"
              onChange={(v) => edit((p) => patchSegment(p, seg.id, { bundleId: v || null }))}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-[#9CA3AF]">Полоса</span>
            <NumberInput
              value={seg.bundleLane ?? 0}
              min={0}
              max={8}
              onChange={(v) => edit((p) => patchSegment(p, seg.id, { bundleLane: v }))}
            />
          </label>
        </div>
        <Divider />
        <DatesEditor
          dates={seg.dates}
          onChange={(dates) => edit((p) => patchSegment(p, seg.id, { dates }))}
        />
        <Row>
          <Btn
            className="w-full"
            onClick={() => {
              const mid = seg.points[Math.floor(seg.points.length / 2)];
              camera.centerOn(mid.x, mid.y, Math.max(2.2, camera.view.zoom));
            }}
          >
            Приблизить участок
          </Btn>
        </Row>
      </>
    );
  } else if (sel.kind === 'terminal') {
    const term = state.project.terminals.find((t) => t.id === sel.id);
    if (!term) return null;
    const line = state.project.lines.find((l) => l.id === term.lineId);
    title = 'Путевое развитие';
    subtitle = `${line?.name ?? ''} · ${term.atEnd === 'start' ? 'начало' : 'конец'} участка`;
    icon = <ArrowLeftRight size={13} />;
    body = (
      <>
        <Field label="Пресет тупика">
          <Segmented<TerminalPreset>
            value={term.preset}
            columns={1}
            onChange={(v) => edit((p) => patchTerminal(p, term.id, { preset: v }))}
            options={[
              { value: 'scissors', label: 'Перекрёстный съезд «ножницы»' },
              { value: '3-switch', label: '3-стрелочный · 1 путь оборота' },
              { value: '6-switch', label: '6-стрелочный · 2 пути оборота' },
            ]}
          />
        </Field>
        <Field label="Край участка">
          <Segmented
            value={term.atEnd}
            onChange={(v) => edit((p) => patchTerminal(p, term.id, { atEnd: v }))}
            options={[
              { value: 'start', label: 'Начало' },
              { value: 'end', label: 'Конец' },
            ]}
          />
        </Field>
        <Divider />
        <DatesEditor dates={term.dates} onChange={(dates) => edit((p) => patchTerminal(p, term.id, { dates }))} />
      </>
    );
  } else if (sel.kind === 'depot') {
    const depot = state.project.depots.find((d) => d.id === sel.id);
    if (!depot) return null;
    title = depot.name;
    subtitle = `${depot.tracks} путей · ${depot.active ? 'выпуск на линию' : 'отстой'} · ${rangeLabel(depot.dates)}`;
    icon = <Warehouse size={13} />;
    body = (
      <>
        <Field label="Название">
          <TextInput value={depot.name} onChange={(v) => edit((p) => patchDepot(p, depot.id, { name: v }))} />
        </Field>
        <Field label={`Путей в веере · ${depot.tracks}`}>
          <Slider
            value={depot.tracks}
            min={2}
            max={12}
            step={1}
            onChange={(v) => edit((p) => patchDepot(p, depot.id, { tracks: Math.round(v) }), false)}
          />
        </Field>
        <Field label={`Составов в отстое · ${depot.stabledTrains}`}>
          <Slider
            value={depot.stabledTrains}
            min={0}
            max={12}
            step={1}
            onChange={(v) => edit((p) => patchDepot(p, depot.id, { stabledTrains: Math.round(v) }), false)}
          />
        </Field>
        <Field label={`Угол веера · ${Math.round((depot.angle * 180) / Math.PI)}°`}>
          <Slider
            value={depot.angle}
            min={-Math.PI}
            max={Math.PI}
            step={0.02}
            onChange={(v) => edit((p) => patchDepot(p, depot.id, { angle: v }), false)}
          />
        </Field>
        <Row className="justify-between">
          <span className="text-[11px] font-medium text-[#9CA3AF]">Выпуск составов</span>
          <Toggle checked={depot.active} onChange={(v) => edit((p) => patchDepot(p, depot.id, { active: v }))} />
        </Row>
        <Divider />
        <SectionLabel>Обслуживаемые линии</SectionLabel>
        {state.project.lines.map((line) => (
          <Row key={line.id} className="justify-between">
            <span className="flex items-center gap-1.5">
              <LineBadge shape={line.badgeShape} code={line.code} color={line.palette.base} size={16} />
              <span className="text-[11px] font-medium text-[#C7CBD3]">{line.name}</span>
            </span>
            <Toggle
              checked={depot.lineIds.includes(line.id)}
              onChange={(v) =>
                edit((p) =>
                  patchDepot(p, depot.id, {
                    lineIds: v ? [...depot.lineIds, line.id] : depot.lineIds.filter((id) => id !== line.id),
                  }),
                )
              }
            />
          </Row>
        ))}
        <Divider />
        <DatesEditor dates={depot.dates} onChange={(dates) => edit((p) => patchDepot(p, depot.id, { dates }))} />
      </>
    );
  } else if (sel.kind === 'ssv') {
    const ssv = state.project.ssvs.find((s) => s.id === sel.id);
    if (!ssv) return null;
    title = ssv.name;
    subtitle = 'Служебная соединительная ветвь';
    icon = <Boxes size={13} />;
    body = (
      <>
        <Field label="Название">
          <TextInput value={ssv.name} onChange={(v) => edit((p) => patchSSV(p, ssv.id, { name: v }))} />
        </Field>
        <Field label="От линии">
          <select
            className="flat-input"
            value={ssv.fromLineId}
            onChange={(e) => edit((p) => patchSSV(p, ssv.id, { fromLineId: e.target.value }))}
          >
            {state.project.lines.map((l) => (
              <option key={l.id} value={l.id}>
                {l.code} · {l.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="К линии">
          <select
            className="flat-input"
            value={ssv.toLineId}
            onChange={(e) => edit((p) => patchSSV(p, ssv.id, { toLineId: e.target.value }))}
          >
            {state.project.lines.map((l) => (
              <option key={l.id} value={l.id}>
                {l.code} · {l.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Депо">
          <select
            className="flat-input"
            value={ssv.depotId ?? ''}
            onChange={(e) => edit((p) => patchSSV(p, ssv.id, { depotId: e.target.value || null }))}
          >
            <option value="">— без привязки —</option>
            {state.project.depots.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </Field>
        <Divider />
        <DatesEditor dates={ssv.dates} onChange={(dates) => edit((p) => patchSSV(p, ssv.id, { dates }))} />
      </>
    );
  } else if (sel.kind === 'zone') {
    const zone = state.project.zones.find((z) => z.id === sel.id);
    if (!zone) return null;
    title = zone.name;
    subtitle = `Полигональная зона · ${zone.points.length} вершин`;
    icon = <Layers size={13} />;
    body = (
      <>
        <Field label="Название">
          <TextInput value={zone.name} onChange={(v) => edit((p) => patchZone(p, zone.id, { name: v }))} />
        </Field>
        <Field label="Заливка" inline>
          <ColorField value={zone.fill} onChange={(v) => edit((p) => patchZone(p, zone.id, { fill: v }))} />
        </Field>
        <Field label="Обводка" inline>
          <ColorField value={zone.stroke} onChange={(v) => edit((p) => patchZone(p, zone.id, { stroke: v }))} />
        </Field>
        <Field label="Штриховка">
          <Segmented
            value={zone.hatch}
            columns={4}
            onChange={(v) => edit((p) => patchZone(p, zone.id, { hatch: v }))}
            options={[
              { value: 'none', label: 'Нет' },
              { value: 'diagonal', label: 'Диаг.' },
              { value: 'dots', label: 'Точки' },
              { value: 'grid', label: 'Сетка' },
            ]}
          />
        </Field>
        <Field label={`Плотность заливки · ${Math.round(zone.opacity * 100)}%`}>
          <Slider
            value={zone.opacity}
            min={0.05}
            max={0.8}
            step={0.01}
            onChange={(v) => edit((p) => patchZone(p, zone.id, { opacity: v }), false)}
          />
        </Field>
        <Divider />
        <DatesEditor dates={zone.dates} onChange={(dates) => edit((p) => patchZone(p, zone.id, { dates }))} />
      </>
    );
  } else if (sel.kind === 'line') {
    const line = state.project.lines.find((l) => l.id === sel.id);
    if (!line) return null;
    title = line.name;
    subtitle = `Индекс ${line.code} · ${STATUS_LABEL[statusAt(line.dates, state.year)]}`;
    icon = <GitBranch size={13} />;
    body = (
      <>
        <Row className="justify-between">
          <LineBadge shape={line.badgeShape} code={line.code} color={line.palette.base} size={22} />
          <span className="text-[11px] text-[#9CA3AF]">{rangeLabel(line.dates)}</span>
        </Row>
        <Field label="Название">
          <TextInput value={line.name} onChange={(v) => edit((p) => ({ ...p, lines: p.lines.map((l) => (l.id === line.id ? { ...l, name: v } : l)) }))} />
        </Field>
        <Field label="Индекс маршрута">
          <TextInput
            value={line.code}
            maxLength={8}
            onChange={(v) => edit((p) => ({ ...p, lines: p.lines.map((l) => (l.id === line.id ? { ...l, code: v } : l)) }))}
          />
        </Field>
        <Divider />
        <div className="px-3 text-[10px] leading-relaxed text-[#5F6570]">
          Полная настройка цвета, гаммы, свечения и шильдика — во вкладке «Линии» левой панели.
        </div>
      </>
    );
  } else if (sel.kind === 'legend') {
    title = 'Легенда карты';
    subtitle = 'Плоский блок на холсте · попадает в видео-экспорт';
    icon = <Layers size={13} />;
    body = (
      <>
        <Row className="justify-between">
          <span className="text-[11px] font-medium text-[#9CA3AF]">Показывать</span>
          <Toggle
            checked={state.project.style.legend.enabled}
            onChange={(v) => edit((p) => patchStyle(p, { legend: { ...p.style.legend, enabled: v } }))}
          />
        </Row>
        <Field label="Позиция">
          <Segmented
            value={state.project.style.legend.position}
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
        <Divider />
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
              checked={state.project.style.legend[key]}
              onChange={(v) => edit((p) => patchStyle(p, { legend: { ...p.style.legend, [key]: v } }))}
            />
          </Row>
        ))}
      </>
    );
  }

  return (
    <div className="pointer-events-auto absolute right-3 top-[68px] z-20 flex max-h-[calc(100vh-210px)] w-[324px] flex-col overflow-hidden rounded-[4px] bg-[#1C1E22] shadow-flat">
      <div className="flex items-start gap-2 px-3 pb-2 pt-2.5">
        <span className="mt-0.5 text-[#8B929C]">{icon}</span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[12.5px] font-semibold text-[#F3F4F6]">{title}</div>
          <div className="truncate text-[10px] text-[#6B7280]">{subtitle}</div>
        </div>
        <button type="button" onClick={close} className="p-1 text-[#6B7280] hover:text-[#F3F4F6]">
          <X size={14} />
        </button>
      </div>
      <div className="thin-scroll flex-1 overflow-y-auto pb-2">{body}</div>
      <div className="flex gap-1.5 bg-[#1C1E22] px-2 pb-2 pt-1">
        <Btn variant="danger" className="w-full" onClick={remove}>
          <Trash2 size={12} /> Удалить объект
        </Btn>
      </div>
    </div>
  );
}

function DatesEditor({
  dates,
  onChange,
}: {
  dates: { build?: number | null; open?: number | null; close?: number | null };
  onChange: (dates: { build?: number | null; open?: number | null; close?: number | null }) => void;
}) {
  return (
    <>
      <SectionLabel>Исторический таймлайн</SectionLabel>
      <div className="grid grid-cols-3 gap-1.5 px-3 py-1.5">
        <label className="block">
          <span className="mb-1 block text-[10px] font-medium text-[#9CA3AF]">Стройка</span>
          <NumberInput
            value={dates.build ?? 0}
            min={1900}
            max={2100}
            onChange={(v) => onChange({ ...dates, build: v || null })}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[10px] font-medium text-[#9CA3AF]">Открытие</span>
          <NumberInput
            value={dates.open ?? 0}
            min={1900}
            max={2100}
            onChange={(v) => onChange({ ...dates, open: v || null })}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[10px] font-medium text-[#9CA3AF]">Закрытие</span>
          <NumberInput
            value={dates.close ?? 0}
            min={1900}
            max={2100}
            onChange={(v) => onChange({ ...dates, close: v || null })}
          />
        </label>
      </div>
    </>
  );
}
