// A browser box: tabs, an address bar that searches the site, and the live page.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowRight, Loader2, Plus, Search, X } from 'lucide-react';
import type { RouteMessage } from './embed';
import { addressOf, pageTitle, searchSite } from './catalog';
import { DIR, PAGES, ROOMS } from './data';
import { frameStore, useAwake } from './store';
import { TOWER_HOME, isSiteHash } from './state';

const frameUrl = (hash: string) => `${window.location.pathname}?embed=1${hash}`;
const MAX_TABS = 5;

export function WebBox({ id, tabs, tab, onTabs, onRoute }: {
  id: string;
  tabs: string[];
  tab: number;
  onTabs: (tabs: string[], tab: number) => void;
  onRoute: (hash: string) => void;
}) {
  const hash = tabs[tab] ?? TOWER_HOME;
  const awake = useAwake(id);
  const frame = useRef<HTMLIFrameElement>(null);
  const last = useRef(hash);
  const routeCb = useRef(onRoute);
  routeCb.current = onRoute;
  const [src, setSrc] = useState('');
  const [visit, setVisit] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => { frameStore.wake(id); return () => frameStore.release(id); }, [id]);
  useEffect(() => {
    if (!awake) { setSrc(''); return; }
    last.current = hash;
    setLoading(true);
    setSrc(frameUrl(hash));
    // Only on waking: later moves go through the running page below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [awake]);
  useEffect(() => {
    if (!src || hash === last.current) return;
    // Another tab gets its own frame. Sharing one would let Back bring a page
    // from the first tab into the second.
    last.current = hash;
    setLoading(true);
    setSrc(frameUrl(hash));
    setVisit((n) => n + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, tabs.length]);
  useEffect(() => {
    if (!src || hash === last.current) return;
    last.current = hash;
    frame.current?.contentWindow?.location.replace(frameUrl(hash));
  }, [hash, src]);
  useEffect(() => {
    const onMessage = (e: MessageEvent<RouteMessage>) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow) return;
      if (e.data?.type !== 'vv-route' || !isSiteHash(e.data.hash) || e.data.hash === last.current) return;
      last.current = e.data.hash;
      routeCb.current(e.data.hash);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const title = pageTitle(hash, PAGES, ROOMS);
  const go = (next: string) => onTabs(tabs.map((t, i) => (i === tab ? next : t)), tab);

  return (
    <div className="web" data-loading={awake && loading ? '' : undefined}>
      <div className="web-tabs">
        <div className="web-tablist" role="group" aria-label="Open pages">
          {tabs.map((t, i) => (
            <span key={i} className="web-tab" data-on={i === tab ? '' : undefined}>
              <button type="button" aria-pressed={i === tab} onClick={() => onTabs(tabs, i)}>{pageTitle(t, PAGES, ROOMS)}</button>
              {tabs.length > 1 && (
                <button type="button" className="web-tab-x" aria-label={`Close ${pageTitle(t, PAGES, ROOMS)}`} onClick={() => onTabs(tabs.filter((_, j) => j !== i), Math.max(0, i < tab || tab === tabs.length - 1 ? tab - 1 : tab))}><X size={12} /></button>
              )}
            </span>
          ))}
        </div>
        {tabs.length < MAX_TABS && <button type="button" className="web-new" aria-label="Open another page" onClick={() => onTabs([...tabs, '#/map'], tabs.length)}><Plus size={15} /></button>}
      </div>
      <AddressBar hash={hash} onGo={go} />
      <div className="web-page">
        {awake && src
          ? <iframe key={visit} ref={frame} src={src} title={title} onLoad={() => setLoading(false)} allow="fullscreen; clipboard-write" />
          : (
            <button type="button" className="web-asleep" onClick={() => frameStore.wake(id)}>
              <strong>{title}</strong>
              <span>Paused so the other 3D views stay smooth. Tap to wake it.</span>
            </button>
          )}
        {awake && loading && <p className="web-wait" role="status"><Loader2 size={14} className="pad-spin" aria-hidden="true" /> Opening {title}</p>}
      </div>
    </div>
  );
}

function AddressBar({ hash, onGo }: { hash: string; onGo: (hash: string) => void }) {
  const [text, setText] = useState<string | null>(null);
  const [at, setAt] = useState(0);
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const open = text !== null;
  const found = useMemo(() => (open ? searchSite(text ?? '', PAGES, DIR) : []), [open, text]);
  const choose = (next?: string) => {
    if (!next) return;
    onGo(next);
    setText(null);
    // Stay in the address bar with the address selected, so typing replaces it.
    requestAnimationFrame(() => input.current?.select());
  };
  const submit = () => {
    const typed = `#/${(text ?? '').trim().replace(/^vv:\/\//, '').replace(/^#?\//, '')}`;
    if (/^\s*(vv:\/\/|#\/)/.test(text ?? '') && isSiteHash(typed)) choose(typed);
    else choose(found[at]?.hash);
  };
  return (
    <form className="web-bar" role="search" onSubmit={(e) => { e.preventDefault(); submit(); }} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setText(null); }}>
      <Search size={14} aria-hidden="true" />
      <input
        ref={input}
        role="combobox"
        aria-label="Search the site or type a room number"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && found[at] ? `${listId}-${at}` : undefined}
        autoComplete="off"
        spellCheck={false}
        placeholder="Room number or tool"
        value={open ? text : addressOf(hash)}
        onFocus={() => { setText(''); setAt(0); }}
        onClick={() => { if (!open) { setText(''); setAt(0); } }}
        onChange={(e) => { setText(e.target.value); setAt(0); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (!open) setText('');
            else if (found.length) setAt((n) => (n + (e.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length);
          } else if (e.key === 'Escape') { if (open) e.stopPropagation(); setText(null); }
        }}
      />
      {open && (
        <ul id={listId} role="listbox" aria-label="Pages" className="web-found">
          {found.map((p, i) => (
            <li key={p.hash} id={`${listId}-${i}`} role="option" aria-selected={i === at} onPointerDown={(e) => { e.preventDefault(); choose(p.hash); }} onPointerEnter={() => setAt(i)}>
              <span><b>{p.title}</b><small>{p.hint}</small></span>
              <ArrowRight size={14} aria-hidden="true" />
            </li>
          ))}
          {!found.length && <li className="web-none" role="option" aria-selected="false" aria-disabled="true">Nothing here by that name. Try a room number or “tower”.</li>}
        </ul>
      )}
    </form>
  );
}
