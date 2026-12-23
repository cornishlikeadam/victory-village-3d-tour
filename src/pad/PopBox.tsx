// The small box that pops up over any page, holding the tower or another tool.
import { useEffect, useRef, useState } from 'react';
import { LayoutGrid, Maximize2, Minimize2, X } from 'lucide-react';
import { popStore, usePop } from './pop';
import { padStore } from './store';
import { WebBox } from './WebBox';
import './pad.css';

export function PopBox({ onPad }: { onPad: () => void }) {
  const pop = usePop();
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const [note, setNote] = useState('');
  const grab = useRef<{ dx: number; dy: number } | null>(null);
  const close = () => {
    popStore.set({ open: false });
    requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-pop-open]')?.focus());
  };
  useEffect(() => { box.current?.focus({ preventScroll: true }); }, []);
  // A window made smaller must not leave the box out of reach.
  useEffect(() => {
    const back = () => setAt(null);
    window.addEventListener('resize', back);
    return () => window.removeEventListener('resize', back);
  }, []);

  const putOnPad = () => {
    if (!padStore.putOnPad({ kind: 'web', tabs: pop.tabs, tab: pop.tab })) { setNote('The pad already holds nine. Close one there first.'); return; }
    popStore.set({ open: false });
    onPad();
  };

  return (
    <div
      ref={box}
      className="pop"
      role="dialog"
      aria-label="Pop-out box"
      tabIndex={-1}
      data-big={pop.big ? '' : undefined}
      style={at ? { left: at.x, top: at.y, right: 'auto', bottom: 'auto' } : undefined}
      onKeyDown={(e) => { if (e.key === 'Escape') close(); }}
    >
      <div
        className="pop-head"
        onPointerDown={(e) => {
          if ((e.target as Element).closest('button') || !box.current || window.innerWidth < 760) return;
          const r = box.current.getBoundingClientRect();
          grab.current = { dx: e.clientX - r.left, dy: e.clientY - r.top };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!grab.current || !box.current) return;
          const r = box.current.getBoundingClientRect();
          setAt({
            x: Math.min(window.innerWidth - r.width, Math.max(0, e.clientX - grab.current.dx)),
            y: Math.min(window.innerHeight - r.height, Math.max(0, e.clientY - grab.current.dy)),
          });
        }}
        onPointerUp={() => { grab.current = null; }}
        onPointerCancel={() => { grab.current = null; }}
      >
        <strong>Pop-out</strong>
        <button type="button" className="pop-put" onClick={putOnPad}><LayoutGrid size={14} aria-hidden="true" /> Put on the pad</button>
        <button type="button" className="pad-icon pop-size" aria-label={pop.big ? 'Make smaller' : 'Make bigger'} onClick={() => { setAt(null); popStore.set({ big: !pop.big }); }}>{pop.big ? <Minimize2 size={15} /> : <Maximize2 size={15} />}</button>
        <button type="button" className="pad-icon" aria-label="Close the pop-out box" onClick={close}><X size={16} /></button>
      </div>
      {note && <p className="pop-note" role="status">{note}</p>}
      <WebBox
        id="pop"
        tabs={pop.tabs}
        tab={pop.tab}
        onTabs={(tabs, tab) => popStore.set({ tabs, tab })}
        onRoute={(hash) => popStore.set({ tabs: pop.tabs.map((t, i) => (i === pop.tab ? hash : t)) })}
      />
    </div>
  );
}
