import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';

// ?mode=device → the live phone app, ?mode=hub → the city fleet dashboard.
// /lastcall (or ?v=lastcall, ?view=…) → the Lastcall explainer; otherwise the HALF-LIFE home.
// ?hl=hub / ?hl=node → HALF-LIFE. ?hl=arena (big screen) / ?hl=attack (phone) → attack arena.
const q = new URLSearchParams(window.location.search);
const mode = q.get('mode');
const hl = q.get('hl');
const lastcall = window.location.pathname.replace(/\/+$/, '') === '/lastcall' || q.get('v') === 'lastcall' || q.has('view');
const Page = lazy(() =>
  hl === 'arena'
    ? import('./arena/Arena')
    : hl === 'attack'
      ? import('./arena/Attack')
      : hl === 'hub'
    ? import('./halflife/ui/HubPage')
    : hl === 'city'
      ? import('./halflife/city/CityPage')
      : hl === 'node'
      ? import('./halflife/ui/NodePage')
      : mode === 'device'
        ? import('./live/Device')
        : mode === 'hub'
          ? import('./live/Hub')
          : lastcall
            ? import('./App')
            : import('./home/Home'),
);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={null}>
      <Page />
    </Suspense>
  </StrictMode>,
);
