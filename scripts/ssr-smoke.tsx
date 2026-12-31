import { renderToString } from 'react-dom/server';
import App from '../src/App';
import { AppProvider } from '../src/state/AppContext';
import { CityDialog } from '../src/components/CityDialog';
import { BasemapPicker } from '../src/components/BasemapPicker';

const html = renderToString(<App />);
const checks: string[] = [];
checks.push(`длина HTML: ${html.length}`);
for (const needle of [
  'МЕТРОНОМ',
  'Легенда',
  'Экспорт',
  'Линии и депо',
  'Слои',
  'Стиль',
  'Автозаводская',
  '2026',
  'таймлайн',
  'OpenStreetMap',
]) {
  checks.push(`${needle}: ${html.includes(needle) ? 'да' : 'НЕТ'}`);
}

// Диалог импорта города — отдельно, потому что по умолчанию он закрыт.
const dialog = renderToString(
  <AppProvider>
    <CityDialog open onClose={() => {}} />
  </AppProvider>,
);
checks.push(`диалог города: ${dialog.length} символов, кнопка «Загрузить»: ${dialog.includes('Загрузить') ? 'да' : 'НЕТ'}`);
checks.push(`атрибуция ODbL в диалоге: ${dialog.includes('ODbL') ? 'да' : 'НЕТ'}`);

const picker = renderToString(
  <AppProvider>
    <BasemapPicker open onClose={() => {}} />
  </AppProvider>,
);
checks.push(`выбор подложки: ${picker.length} символов, «Схема OSM»: ${picker.includes('Схема OSM') ? 'да' : 'НЕТ'}`);
checks.push(`атрибуция карты в панели: ${picker.includes('CARTO') || picker.includes('OpenStreetMap') ? 'да' : 'НЕТ'}`);

console.log(checks.join('\n'));
if (!html.includes('МЕТРОНОМ')) throw new Error('интерфейс не отрендерился');
if (!picker.includes('Схема OSM')) throw new Error('панель подложки не отрендерилась');
if (!dialog.includes('OpenStreetMap') || !dialog.includes('Загрузить')) {
  throw new Error('диалог импорта не отрендерился');
}
