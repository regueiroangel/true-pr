import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/archivo/wdth.css';
import './styles.css';
import { App } from './App';
import { AppProvider } from './state';
import { Crash } from './views/Crash';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Crash>
      <AppProvider>
        <App />
      </AppProvider>
    </Crash>
  </StrictMode>,
);

// Opens without a connection. The page asks again for the files it already loaded, so the first visit is enough.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker
      .register('/sw.js')
      .then(() => navigator.serviceWorker.ready)
      .then(() => navigator.serviceWorker.controller ?? new Promise((done) => navigator.serviceWorker.addEventListener('controllerchange', done, { once: true })))
      // A font still on its way is not in the list below yet.
      .then(() => document.fonts.ready)
      .then(() => {
        for (const r of performance.getEntriesByType('resource')) if (r.name.startsWith(`${location.origin}/assets/`)) void fetch(r.name).catch(() => undefined);
      })
      .catch(() => undefined);
  });
}
