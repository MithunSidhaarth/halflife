import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';

// ?mode=device → the live phone app, ?mode=hub → the city fleet dashboard, otherwise the explainer.
const mode = new URLSearchParams(window.location.search).get('mode');
const Page = lazy(() =>
  mode === 'device' ? import('./live/Device') : mode === 'hub' ? import('./live/Hub') : import('./App'),
);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={null}>
      <Page />
    </Suspense>
  </StrictMode>,
);
