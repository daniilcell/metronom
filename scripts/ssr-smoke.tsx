import { renderToString } from 'react-dom/server';
import App from '../src/App';

const html = renderToString(<App />);
const checks: string[] = [];
checks.push(`длина HTML: ${html.length}`);
for (const needle of ['МЕТРОНОМ', 'Легенда', 'Экспорт', 'Линии и депо', 'Слои', 'Стиль', 'Автозаводская', '2026', 'таймлайн']) {
  checks.push(`${needle}: ${html.includes(needle) ? 'да' : 'НЕТ'}`);
}
console.log(checks.join('\n'));
if (!html.includes('МЕТРОНОМ')) throw new Error('интерфейс не отрендерился');
