import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';

// ?mode=device → the live phone app, ?mode=hub → the city fleet dashboard, otherwise the explainer.
// ?hl=hub / ?hl=node → HALF-LIFE.
const q = new URLSearchParams(window.location.search);
const mode = q.get('mode');
const hl = q.get('hl');
const Page = lazy(() =>
  hl === 'hub'
    ? import('./halflife/ui/HubPage')
    : hl === 'city'
      ? import('./halflife/city/CityPage')
      : hl === 'node'
      ? import('./halflife/ui/NodePage')
      : mode === 'device'
        ? import('./live/Device')
        : mode === 'hub'
          ? import('./live/Hub')
          : import('./App'),
);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={null}>
      <Page />
    </Suspense>
  </StrictMode>,
);
