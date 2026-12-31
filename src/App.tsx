import { useEffect, useState } from 'react';
import { AppProvider, useApp } from './state/AppContext';
import { CanvasStage } from './components/CanvasStage';
import { TopBar } from './components/TopBar';
import { LeftPanel } from './components/LeftPanel';
import { Inspector } from './components/Inspector';
import { Timeline } from './components/Timeline';
import { ExportDialog } from './components/ExportDialog';
import { CityDialog } from './components/CityDialog';
import { BasemapPicker } from './components/BasemapPicker';
import { saveLocal } from './state/storage';
import { setCustomFontStack } from './render/theme';

function Toast() {
  const { state, dispatch } = useApp();
  useEffect(() => {
    if (!state.toast) return;
    const t = setTimeout(() => dispatch({ type: 'toast', message: null }), 3200);
    return () => clearTimeout(t);
  }, [state.toast, dispatch]);
  if (!state.toast) return null;
  return (
    <div className="pointer-events-none absolute left-1/2 top-[64px] z-40 -translate-x-1/2">
      <div className="rounded-[4px] bg-[#262930] px-3 py-1.5 text-[11px] font-medium text-[#E4E6EA] shadow-flat">
        {state.toast}
      </div>
    </div>
  );
}

function Autosave() {
  const { state, dispatch } = useApp();
  useEffect(() => {
    const t = setTimeout(() => {
      saveLocal(state.project);
      dispatch({ type: 'saved', at: Date.now() });
    }, 1200);
    return () => clearTimeout(t);
  }, [state.project, dispatch]);
  return null;
}

function Workspace() {
  const { state } = useApp();
  const [exportOpen, setExportOpen] = useState(false);
  const [cityOpen, setCityOpen] = useState(false);
  const [basemapOpen, setBasemapOpen] = useState(false);

  useEffect(() => {
    const font = state.project.style.customFont.trim();
    setCustomFontStack(font);
    document.documentElement.style.setProperty('--map-font', font || 'Inter');
  }, [state.project.style.customFont]);

  useEffect(() => {
    const prevent = (e: Event) => e.preventDefault();
    window.addEventListener('gesturestart', prevent);
    return () => window.removeEventListener('gesturestart', prevent);
  }, []);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#121316] font-swiss text-[#F3F4F6]">
      <CanvasStage />
      <TopBar
        onExport={() => setExportOpen(true)}
        onCity={() => setCityOpen(true)}
        onBasemap={() => setBasemapOpen((v) => !v)}
      />
      <LeftPanel />
      <Inspector />
      <Timeline onExport={() => setExportOpen(true)} />
      <Toast />
      <Autosave />
      <ExportDialog open={exportOpen} onClose={() => setExportOpen(false)} />
      <CityDialog open={cityOpen} onClose={() => setCityOpen(false)} />
      <BasemapPicker open={basemapOpen} onClose={() => setBasemapOpen(false)} />
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <Workspace />
    </AppProvider>
  );
}
