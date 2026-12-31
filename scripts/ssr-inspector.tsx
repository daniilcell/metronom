import { renderToString } from 'react-dom/server';
import { AppProvider, type AppState } from '../src/state/AppContext';
import { Inspector } from '../src/components/Inspector';
import { createDemoProject } from '../src/lib/demo';
import type { Selection } from '../src/types';

const project = createDemoProject();
const cases: Array<[string, Selection]> = [
  ['станция', { kind: 'station', id: 'st-l1-moskovskaya' }],
  ['станция-узел', { kind: 'station', id: 'st-l2-moskovskaya' }],
  ['участок', { kind: 'segment', id: 'seg-line-1-3' }],
  ['тупик', { kind: 'terminal', id: 'term-1' }],
  ['депо', { kind: 'depot', id: 'depot-1' }],
  ['ССВ', { kind: 'ssv', id: 'ssv-1' }],
  ['зона', { kind: 'zone', id: 'zone-1' }],
  ['линия', { kind: 'line', id: 'line-2' }],
  ['легенда', { kind: 'legend' }],
  ['легенда', { kind: 'legend' }],
];

for (const [name, selection] of cases) {
  const initial: Partial<AppState> = { project, selection };
  const html = renderToString(
    <AppProvider initial={initial}>
      <Inspector />
    </AppProvider>,
  );
  if (html.length < 100) throw new Error(`инспектор пуст: ${name}`);
  console.log(`${name}: ${html.length} символов`);
}
console.log('OK: все инспекторы рендерятся');
