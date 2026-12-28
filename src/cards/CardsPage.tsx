import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, Box, Check, Printer, RefreshCw, X } from 'lucide-react';
import { ASSET_BASE } from '../config';
import { Foil } from '../components/Foil';
import { useGlide } from '../lib/glide';
import { BUILDING_NAMES } from '../lib/journey';
import { DIR } from '../pad/data';
import { BUILDING_IDS, plural, type Unit } from '../pad/directory';
import { cardHash, floorHash, pagesOf, qrShape, readCardsRoute, roomHash, roomLink, type CardsRoute } from './cards';
import { useChecked, type Checked } from './useChecked';
import '../furniture/pages.css';
import './cards.css';

const UNITS = DIR.units;
const START = readCardsRoute('#/cards', UNITS) as CardsRoute;
const size = (u: Unit) => `${plural(u.beds, 'bed')}, ${plural(u.baths, 'bath')}`;
const place = (u: Unit) => `${BUILDING_NAMES[u.building]}, floor ${u.floor}`;
const statusOf = (u: Unit, checked: Checked) => (checked.matched.has(u.number) ? 'Matched in Room Check' : checked.door.has(u.number) ? 'Checked' : 'Not checked yet');

function Qr({ unit }: { unit: Unit }) {
  const { size: n, path } = useMemo(() => qrShape(roomLink(unit)), [unit]);
  return <svg className="qr" viewBox={`0 0 ${n} ${n}`} shapeRendering="crispEdges" role="img" aria-label={`QR code for ${BUILDING_NAMES[unit.building]} ${unit.number}`}><path fill="#fff" d={`M0 0h${n}v${n}H0z`} /><path fill="#000" d={path} /></svg>;
}

function Picture({ unit }: { unit: Unit }) {
  const [failed, setFailed] = useState(false);
  const src = unit.image && !failed ? `${ASSET_BASE}${unit.image}` : null;
  return <span className="card-picture">{src ? <img src={src} alt="" decoding="async" draggable={false} onError={() => setFailed(true)} /> : <span>No picture yet</span>}</span>;
}

function Face({ unit, checked, near = true }: { unit: Unit; checked: Checked; near?: boolean }) {
  const on = checked.has(unit.number);
  return (
    <>
      {on && near && <Foil />}
      <span className="card-body">
        <span className="card-number">{unit.number}</span>
        <span className="card-place">{place(unit)}</span>
        {near ? <Picture key={unit.id} unit={unit} /> : <span className="card-picture" />}
        <span className="card-layout">{unit.layoutName}<span>{size(unit)}</span></span>
        <span className="card-status" data-on={on ? '' : undefined}>{on && <Check size={14} aria-hidden="true" />}{statusOf(unit, checked)}</span>
        {unit.estimate && !checked.matched.has(unit.number) && <span className="card-flag">Drawn from the plan</span>}
        {unit.fieldCheck && <span className="card-flag">Layout needs a check on site</span>}
      </span>
    </>
  );
}

/** A card in the set. Its picture and foil exist only while it is on or near the screen. */
function SmallCard({ unit, checked, onOpen }: { unit: Unit; checked: Checked; onOpen: (u: Unit) => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const watch = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { rootMargin: '200px 0px' });
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, []);
  return <button ref={ref} type="button" data-card={unit.id} data-on={checked.has(unit.number) ? '' : undefined} className="card" onClick={() => onOpen(unit)}><Face unit={unit} checked={checked} near={near} /></button>;
}

function BigCard({ unit, checked, onMove, onClose }: { unit: Unit; checked: Checked; onMove: (u: Unit) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [turned, setTurned] = useState(false);
  const [moved, setMoved] = useState(0);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const at = UNITS.indexOf(unit);
  const floor = UNITS.filter((u) => u.building === unit.building && u.floor === unit.floor);
  const go = useCallback((step: number) => {
    const next = UNITS[at + step];
    if (!next) return;
    setTurned(false);
    setMoved(step);
    onMove(next);
  }, [at, onMove]);

  useEffect(() => {
    const box = dialog.current;
    if (box && !box.open) box.showModal();
    return () => box?.close();
  }, []);
  const key = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    go(e.key === 'ArrowLeft' ? -1 : 1);
  };
  return (
    <dialog ref={dialog} className="card-dialog" aria-label={`${BUILDING_NAMES[unit.building]} ${unit.number}`} onKeyDown={key} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === dialog.current) onClose(); }}>
      <div className="card-view">
        <div className="card-top">
          <p role="status">{BUILDING_NAMES[unit.building]} floor {unit.floor}, card {floor.indexOf(unit) + 1} of {floor.length}</p>
          <button type="button" className="fc-button is-round" aria-label="Close" onClick={onClose}><X size={18} aria-hidden="true" /></button>
        </div>
        <div
          key={unit.id}
          className="card-flip"
          data-turned={turned ? '' : undefined}
          data-from={moved > 0 ? 'right' : moved < 0 ? 'left' : undefined}
          onPointerDown={(e) => { swipe.current = { x: e.clientX, y: e.clientY }; swiped.current = false; }}
          onPointerUp={(e) => {
            const start = swipe.current;
            swipe.current = null;
            if (!start) return;
            const dx = e.clientX - start.x;
            if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(e.clientY - start.y) * 1.5) return;
            swiped.current = true;
            go(dx < 0 ? 1 : -1);
          }}
          onPointerCancel={() => { swipe.current = null; }}
          onClick={() => { if (!swiped.current) setTurned((t) => !t); }}
        >
          <div className="card-turner">
            <div className="card card-side" data-on={checked.has(unit.number) ? '' : undefined} aria-hidden={turned}><Face unit={unit} checked={checked} /></div>
            <div className="card card-side is-back" data-on={checked.has(unit.number) ? '' : undefined} aria-hidden={!turned}>
              {checked.has(unit.number) && <Foil />}
              <span className="card-body">
                <span className="card-number">{unit.number}</span>
                <span className="card-place">{place(unit)}</span>
                <Qr unit={unit} />
                <span className="card-layout">Scan to open this room<span>The site asks for its password first.</span></span>
              </span>
            </div>
          </div>
        </div>
        <div className="card-tools">
          <button type="button" className="fc-button is-round" aria-label="Previous card" disabled={at === 0} onClick={() => go(-1)}><ArrowLeft size={18} aria-hidden="true" /></button>
          <button type="button" className="fc-button is-main" onClick={() => setTurned((t) => !t)}><RefreshCw size={16} aria-hidden="true" />{turned ? 'Front' : 'QR code'}</button>
          <a className="fc-button" href={roomHash(unit)}><Box size={16} aria-hidden="true" />{unit.hasModel ? 'Open in 3D' : 'Open its door'}</a>
          <button type="button" className="fc-button is-round" aria-label="Next card" disabled={at === UNITS.length - 1} onClick={() => go(1)}><ArrowRight size={18} aria-hidden="true" /></button>
        </div>
      </div>
    </dialog>
  );
}

/** Lives beside the app, hidden, so the paper version is ready the moment the phone asks for it. */
function PrintSheet({ units, per, checked }: { units: Unit[]; per: 2 | 4; checked: Checked }) {
  useEffect(() => {
    document.documentElement.dataset.print = 'cards';
    return () => { delete document.documentElement.dataset.print; };
  }, []);
  return createPortal(
    <div className="door-sheet" aria-hidden="true">
      {pagesOf(units, per).map((page) => (
        <div key={page[0].id} className="door-page" data-per={per}>
          {page.map((u) => (
            <div key={u.id} className="door-sign">
              <div className="door-words">
                <b>{u.number}</b>
                <strong>{place(u)}</strong>
                <p>{u.layoutName}</p>
                <p>{size(u)}</p>
                {u.estimate && !checked.matched.has(u.number) && <p className="door-flag">Drawn from the plan, not checked on site</p>}
                {u.fieldCheck && <p className="door-flag">Layout needs a check on site</p>}
              </div>
              <div className="door-qr"><Qr unit={u} /><p>Scan to see this room in 3D</p></div>
            </div>
          ))}
        </div>
      ))}
    </div>,
    document.body,
  );
}

export default function CardsPage() {
  const [route, setRoute] = useState<CardsRoute>(() => readCardsRoute(window.location.hash, UNITS) ?? START);
  const [per, setPer] = useState<2 | 4>(4);
  const checked = useChecked();
  const buildings = useGlide<HTMLDivElement>();
  const floors = useGlide<HTMLDivElement>();
  const perRef = useGlide<HTMLDivElement>();

  useEffect(() => {
    const sync = () => {
      const next = readCardsRoute(window.location.hash, UNITS);
      if (next) setRoute(next);
    };
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  const replace = useCallback((hash: string) => {
    history.replaceState(history.state, '', hash);
    setRoute(readCardsRoute(hash, UNITS) ?? START);
  }, []);
  const open = (u: Unit) => { window.location.hash = cardHash(u.id); };
  const close = () => {
    const id = route.roomId;
    // Moving between cards may have changed floors, so the way back is the floor of the card now open.
    replace(floorHash(route.building, route.floor));
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-card="${id}"]`)?.focus());
  };

  const units = useMemo(() => UNITS.filter((u) => u.building === route.building && u.floor === route.floor), [route.building, route.floor]);
  const inBuilding = useMemo(() => UNITS.filter((u) => u.building === route.building), [route.building]);
  const unit = route.roomId ? DIR.byId.get(route.roomId) : undefined;
  const done = units.filter((u) => checked.has(u.number)).length;
  const doneInBuilding = inBuilding.filter((u) => checked.has(u.number)).length;
  const move = useCallback((u: Unit) => replace(cardHash(u.id)), [replace]);

  return (
    <div className="fc-page">
      <div className="vv-title">
        <h2>Door cards. <em>{'One\u00a0for\u00a0every\u00a0room.'}</em></h2>
        <p>A card shines once a person has checked the room. Turn it over for the QR code.</p>
      </div>
      {route.missing && <p className="fc-warn" role="status">There is no card at “{route.missing}”. Showing {BUILDING_NAMES[route.building]} floor {route.floor}.</p>}
      <div className="fc-bar">
        <div ref={buildings} className="fc-seg glide" role="group" aria-label="Building">
          {BUILDING_IDS.map((b) => <button key={b} type="button" aria-pressed={b === route.building} onClick={() => replace(floorHash(b, DIR.floors[b][0]))}>{BUILDING_NAMES[b]}</button>)}
        </div>
        <div ref={floors} className="fc-seg glide" role="group" aria-label="Floor">
          {DIR.floors[route.building].map((f) => <button key={f} type="button" aria-label={`Floor ${f}`} aria-pressed={f === route.floor} onClick={() => replace(floorHash(route.building, f))}>{f}</button>)}
        </div>
      </div>

      <section className="card-count glass" aria-label="How much is checked">
        <div>
          <h3>{done} of {units.length} checked</h3>
          <p>{BUILDING_NAMES[route.building]} floor {route.floor}. {doneInBuilding} of {inBuilding.length} in the whole building.</p>
        </div>
        <div className="card-print">
          <div ref={perRef} className="fc-seg glide" role="group" aria-label="Cards on each page">
            {([2, 4] as const).map((n) => <button key={n} type="button" aria-pressed={per === n} onClick={() => setPer(n)}>{n} a page</button>)}
          </div>
          <button type="button" className="fc-button is-main" onClick={() => window.print()}><Printer size={16} aria-hidden="true" />Print this floor</button>
        </div>
        <div className="card-meter" aria-hidden="true"><i className="vv-fill" style={{ transform: `scaleX(${units.length ? done / units.length : 0})` }} /></div>
      </section>
      {route.building === 'sand' && <p className="fc-note">Sand rooms are not in the Rooms checklist, so there is no way to tick them yet.</p>}
      {route.building === 'surf' && <p className="fc-note">Surf cards are drawn from the plan until someone matches the room in Room Check.</p>}

      <div className="card-grid" key={`${route.building}-${route.floor}`}>
        {units.map((u) => <SmallCard key={u.id} unit={u} checked={checked} onOpen={open} />)}
      </div>

      {unit && <BigCard unit={unit} checked={checked} onMove={move} onClose={close} />}
      <PrintSheet units={units} per={per} checked={checked} />
    </div>
  );
}
