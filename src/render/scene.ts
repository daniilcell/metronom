import { rgba } from '../lib/color';
import { applyWorldTransform, type DrawContext } from './context';
import { drawAttribution, drawDepthScale, drawLegend, drawYearHUD } from './legend';
import {
  drawDepots,
  drawDraft,
  drawSSVs,
  drawSelectionForSegment,
  drawTerminals,
  drawTunnels,
  drawZones,
} from './network';
import { drawStationLabels, drawStations } from './stations';
import { drawSubstrate } from './substrate';
import { drawBasemap, vectorSubstrateNeeded } from './basemap';
import { drawTravelBadges, drawTravelHalo, drawTravelPanel, drawTravelVeil } from './travel';
import { drawDepotRuns, drawTrains } from './trains';
import { polygonPath, roundRectPath } from './theme';

function drawObjectSelection(d: DrawContext): void {
  const sel = d.selection;
  if (!sel) return;
  const { ctx } = d;
  if (sel.kind === 'zone') {
    const zone = d.project.zones.find((z) => z.id === sel.id);
    if (!zone) return;
    ctx.save();
    applyWorldTransform(d);
    polygonPath(ctx, zone.points);
    ctx.strokeStyle = 'rgba(243,244,246,0.9)';
    ctx.lineWidth = 1.8 / d.view.zoom;
    ctx.setLineDash([7 / d.view.zoom, 5 / d.view.zoom]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#F3F4F6';
    for (const p of zone.points) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3.4 / d.view.zoom, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (sel.kind === 'depot') {
    const depot = d.project.depots.find((x) => x.id === sel.id);
    if (!depot) return;
    ctx.save();
    applyWorldTransform(d);
    ctx.strokeStyle = 'rgba(243,244,246,0.9)';
    ctx.lineWidth = 1.5 / d.view.zoom;
    ctx.setLineDash([6 / d.view.zoom, 4 / d.view.zoom]);
    ctx.beginPath();
    ctx.arc(depot.pos.x, depot.pos.y, 74, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  } else if (sel.kind === 'terminal') {
    const term = d.project.terminals.find((x) => x.id === sel.id);
    const geom = term ? d.net.byId.get(term.segmentId) : null;
    if (!geom || !term) return;
    const p = term.atEnd === 'end' ? geom.center[geom.center.length - 1] : geom.center[0];
    ctx.save();
    applyWorldTransform(d);
    ctx.strokeStyle = 'rgba(243,244,246,0.9)';
    ctx.lineWidth = 1.4 / d.view.zoom;
    ctx.setLineDash([5 / d.view.zoom, 4 / d.view.zoom]);
    ctx.beginPath();
    ctx.arc(p.x, p.y, 22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  } else if (sel.kind === 'ssv') {
    const ssv = d.project.ssvs.find((x) => x.id === sel.id);
    if (!ssv) return;
    ctx.save();
    applyWorldTransform(d);
    ctx.strokeStyle = 'rgba(243,244,246,0.85)';
    ctx.lineWidth = 1.4 / d.view.zoom;
    ctx.setLineDash([6 / d.view.zoom, 5 / d.view.zoom]);
    ctx.beginPath();
    ctx.moveTo(ssv.points[0].x, ssv.points[0].y);
    for (const p of ssv.points) ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ctx.restore();
  } else if (sel.kind === 'legend') {
    ctx.save();
    roundRectPath(ctx, 0, 0, 0, 0, 0);
    ctx.restore();
  }
}

function drawHoverHints(d: DrawContext): void {
  if (!d.hover) return;
  if (d.hover.kind === 'segment') {
    const geom = d.net.byId.get(d.hover.id);
    if (!geom) return;
    const { ctx } = d;
    ctx.save();
    applyWorldTransform(d);
    ctx.strokeStyle = rgba('#F3F4F6', 0.35);
    ctx.lineWidth = 7 / d.view.zoom;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(geom.center[0].x, geom.center[0].y);
    for (const p of geom.center) ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ctx.restore();
  }
}

/** Полный кадр сцены. Вызывается на каждом кадре rAF. */
export function drawScene(d: DrawContext): void {
  const { ctx } = d;
  ctx.setTransform(d.dpr, 0, 0, d.dpr, 0, 0);
  ctx.clearRect(0, 0, d.view.width, d.view.height);
  ctx.fillStyle = d.style.ground;
  ctx.fillRect(0, 0, d.view.width, d.view.height);

  if (d.layers.substrate.visible) {
    // Настоящая карта (тайлы OpenStreetMap/Esri) — приоритет; векторная схема города
    // остаётся запасным вариантом, когда тайлы недоступны.
    if (vectorSubstrateNeeded()) drawSubstrate(d);
    drawBasemap(d);
  }
  // режим изохрон: карта уходит на второй план, сеть подсвечивается временем
  drawTravelVeil(d);
  drawZones(d);
  if (d.layers.tunnels.visible || d.layers.stations.visible) {
    drawTravelHalo(d);
    drawSSVs(d);
    drawTunnels(d);
    drawTerminals(d);
  }
  drawDepots(d);
  drawStations(d);
  drawTravelBadges(d);
  drawTrains(d);
  drawDepotRuns(d);
  drawHoverHints(d);
  drawStationLabels(d);
  drawSelectionForSegment(d);
  drawObjectSelection(d);
  drawDraft(d);

  // Экранные слои
  ctx.setTransform(d.dpr, 0, 0, d.dpr, 0, 0);
  drawLegend(d);
  drawTravelPanel(d);
  drawAttribution(d);
  drawYearHUD(d);
  drawDepthScale(d);
}
