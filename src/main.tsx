import React from 'react';
import { flushSync } from 'react-dom';
import ReactDOM from 'react-dom/client';
import './index.css';
import { startEmbed } from './pad/embed';

const rootElement = document.getElementById('root');
const gate = document.getElementById('entry-gate');
let reactRoot: ReturnType<typeof ReactDOM.createRoot> | null = null;
let booted = false;
let embedStarted = false;

/** Load the app only after the entry gate unlocks (or when this tab is already unlocked). */
function boot(): void {
  if (booted || !rootElement) return;
  booted = true;
  void import('./App')
    .then(({ App }) => {
      // Embed mode changes the route before the app reads its first one.
      if (!embedStarted) {
        embedStarted = true;
        startEmbed();
      }
      rootElement.hidden = false;
      reactRoot ??= ReactDOM.createRoot(rootElement);
      flushSync(() => {
        reactRoot!.render(
          <React.StrictMode>
            <App />
          </React.StrictMode>,
        );
      });
      if (gate && !gate.hidden) {
        // The glass opens over the tour, then the gate is gone.
        gate.classList.add('is-open');
        gate.inert = true;
        const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        window.setTimeout(() => { gate.hidden = true; }, still ? 0 : 660);
      }
    })
    .catch((error: unknown) => {
      booted = false;
      rootElement.hidden = true;
      console.error('Victory Village could not start', error);
      window.dispatchEvent(new Event('vv:entry-load-error'));
    });
}

if (document.documentElement.dataset.entryUnlocked === 'true') boot();
else window.addEventListener('vv:entry-unlocked', boot);
