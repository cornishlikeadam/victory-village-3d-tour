// A page of this site shown inside a browser box (?embed=1). It drops its own
// header and footer and tells the box which page it is on.
import { towerHash } from '../lib/journey.ts';

export const EMBED: boolean = typeof window !== 'undefined'
  && window.parent !== window
  && new URLSearchParams(window.location.search).get('embed') === '1';

export interface RouteMessage { type: 'vv-route'; hash: string }

export function startEmbed(): void {
  if (!EMBED) return;
  document.documentElement.dataset.embed = '1';
  // The pad inside one of its own boxes would nest for ever.
  const noNesting = () => {
    if (/^#\/pad\b/.test(window.location.hash)) window.location.replace(towerHash({ building: 'sail', floor: 1, view: 'building' }));
  };
  noNesting();
  const tell = () => window.parent.postMessage({ type: 'vv-route', hash: window.location.hash } satisfies RouteMessage, window.location.origin);
  for (const name of ['pushState', 'replaceState'] as const) {
    const real = history[name].bind(history);
    history[name] = (...args: Parameters<History['pushState']>) => { real(...args); tell(); };
  }
  window.addEventListener('hashchange', () => { noNesting(); tell(); });
  // A link that leaves this page opens beside the site, not inside the small box.
  document.addEventListener('click', (e) => {
    const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (!a || a.getAttribute('href')?.startsWith('#') || a.target === '_blank') return;
    e.preventDefault();
    window.open(a.href, '_blank', 'noopener');
  }, true);
  tell();
}
