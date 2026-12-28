// How far along the buildings are: every room is a light, and a question can pick some of them out.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { ArrowRight, ArrowUpRight, Camera, Check, IdCard, Pause, Play, Search, Share2, Sofa, X } from 'lucide-react';
import { useBuildingLayout } from '../components/BuildingStage';
import { Swap } from '../components/Swap';
import renderPacks from '../data/renderPacks.json';
import { sceneForRoom } from '../data/tourRegistry';
import { useGlide } from '../lib/glide';
import { BUILDING_NAMES, towerHash, type JourneyBuilding } from '../lib/journey';
import { readTasks } from '../lib/maintenance';
import { markRoom, useRoomMarks } from '../lib/roomChecks';
import { useCheckedRooms } from '../lib/surfChecks';
import { DIR, ROOMS } from '../pad/data';
import { plural } from '../pad/directory';
import { ask, EXAMPLES } from './ask';
import { LightStage } from './LightStage';
import { STATE_COLOUR, type LightWish } from './lights';
import {
  buildOrder, dayOf, dayWords, packChecks, progressHash, readProgressRoute, replayAt, roomLights, STATE_WORDS, STATES, tally, unpackChecks,
  type ProgressRoute, type RoomLight, type RoomState, type Tally,
} from './progress';
import '../components/tower-journey.css';
import './progress.css';

const NUMBERS = DIR.units.map((u) => u.number);
const BUILDINGS: JourneyBuilding[] = ['sand', 'sail', 'surf'];
const WALKTHROUGHS = new Set(DIR.units.filter((u) => sceneForRoom(u.id)).map((u) => u.id));
const REPLAY_SECONDS = 9;
/** What each line of the key asks. */
const KEY_ASKS: Record<RoomState, string> = { checked: 'checked rooms', model: 'finished not checked', picture: 'pictures only', plan: 'drawn from the plan', none: 'nothing on file' };

function webgl(): boolean {
  try { return Boolean(document.createElement('canvas').getContext('webgl2')); } catch { return false; }
}

function Bar({ of }: { of: Tally }) {
  return (
    <span className="light-bar" aria-hidden="true">
      {STATES.map((s) => (of[s] ? <i key={s} style={{ flexGrow: of[s], background: STATE_COLOUR[s] }} /> : null))}
    </span>
  );
}
const inWords = (t: Tally) => [t.finished && `${t.finished} finished`, t.picture && `${t.picture} pictures only`, t.plan && `${t.plan} drawn from the plan`, t.none && `${t.none} with nothing yet`].filter(Boolean).join(', ');

export default function ProgressPage() {
  const [route, setRoute] = useState<ProgressRoute>(() => readProgressRoute(window.location.hash));
  const [floor, setFloor] = useState<number | undefined>();
  const [selected, setSelected] = useState<string | null>(null);
  const [typed, setTyped] = useState(route.ask ?? '');
  const [replay, setReplay] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [note, setNote] = useState('');
  const [everyMatch, setEveryMatch] = useState(false);
  const [reduce, setReduce] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const canDraw = useMemo(webgl, []);
  const stage = useRef<HTMLDivElement>(null);
  const answer = useRef<HTMLDivElement>(null);
  const buildingsRef = useGlide<HTMLDivElement>();

  const mine = useCheckedRooms();
  const sharedText = route.shared?.text;
  const shared = useMemo(() => (sharedText ? unpackChecks(NUMBERS, sharedText) : null), [sharedText]);
  const checked = shared ?? mine;
  const rooms = useMemo(() => roomLights(DIR.units, renderPacks as Record<string, { v: string }>, checked), [checked]);
  const byId = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const order = useMemo(() => buildOrder(rooms), [rooms]);

  const sand = useBuildingLayout('sand', ROOMS);
  const sail = useBuildingLayout('sail', ROOMS);
  const surf = useBuildingLayout('surf', ROOMS);
  const layouts = useMemo(() => [sand, sail, surf], [sand, sail, surf]);
  const levels = route.building ? DIR.floors[route.building] : [];

  const go = useCallback((next: ProgressRoute) => {
    setRoute(next);
    history.replaceState(history.state, '', `${window.location.pathname}${window.location.search}${progressHash(next)}`);
  }, []);
  useEffect(() => {
    const onHash = () => {
      if (!/^#\/progress/.test(window.location.hash)) return;
      const next = readProgressRoute(window.location.hash);
      setRoute(next); setTyped(next.ask ?? ''); setFloor(undefined); setSelected(null);
    };
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduce(mq.matches);
    window.addEventListener('hashchange', onHash);
    mq.addEventListener('change', sync);
    return () => { window.removeEventListener('hashchange', onHash); mq.removeEventListener('change', sync); };
  }, []);

  /* ---------- the question ---------- */
  const searchRooms = useCallback((question: string) => ask(question, rooms, {
    repairs: new Set(readTasks().filter((task) => task.status !== 'done').map((task) => task.roomId)),
    walkthroughs: WALKTHROUGHS,
  }), [rooms]);
  const asked = useMemo(() => route.ask ? searchRooms(route.ask) : null, [route.ask, searchRooms]);
  const matches = useMemo(() => (asked ? new Set(asked.rooms.map((r) => r.id)) : null), [asked]);
  const put = (question: string) => {
    const text = question.trim();
    setTyped(text);
    setEveryMatch(false); setSelected(null); setFloor(undefined); setReplay(null); setPlaying(false);
    if (!text) { go({ ...route, ask: undefined }); return; }
    const found = searchRooms(text).rooms;
    const homes = new Set(found.map((r) => r.building));
    go({ ...route, ask: text, building: homes.size === 1 ? [...homes][0] : undefined });
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    put(typed);
    // On a phone the keyboard goes away so the lights can be seen.
    (document.activeElement as HTMLElement | null)?.blur();
    if (typed.trim() && window.innerWidth < 1024) stage.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  };

  /* ---------- the replay ---------- */
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const from = performance.now() - (replay ?? 0) * REPLAY_SECONDS * 1000;
    const tick = (time: number) => {
      const t = (time - from) / (REPLAY_SECONDS * 1000);
      if (t >= 1) { setReplay(null); setPlaying(false); return; }
      setReplay(t);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // Starts from wherever the slider stands when Play is pressed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);
  const play = () => {
    if (playing) { setPlaying(false); return; }
    if (route.ask) go({ ...route, ask: undefined });
    if (replay === null) setReplay(0);
    setFloor(undefined); setSelected(null); setPlaying(true);
  };
  const at = replay === null ? null : replayAt(order, replay);
  const lit = at?.lit ?? null;
  const wishes = useMemo(() => {
    const on = lit === null ? null : new Set(order.slice(0, lit).map((r) => r.id));
    return new Map<string, LightWish>(rooms.map((r) => [r.id, { state: r.state, on: on ? on.has(r.id) : true, match: matches ? matches.has(r.id) : null }]));
  }, [lit, matches, order, rooms]);

  /* ---------- places ---------- */
  const choose = (building: JourneyBuilding | undefined, open?: number, scroll = false) => {
    go({ ...route, building });
    setFloor(open);
    setSelected(null);
    if (scroll) stage.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  };
  const select = (id: string) => {
    const room = byId.get(id);
    if (!room) return;
    setSelected(id);
    if (route.building !== room.building) go({ ...route, building: room.building });
    setFloor(room.floor);
  };
  const here = rooms.filter((r) => (!route.building || r.building === route.building) && (floor === undefined || r.floor === floor));
  const sum = useMemo(() => tally(here), [here]);
  const total = useMemo(() => tally(rooms), [rooms]);
  const place = route.building ? `${BUILDING_NAMES[route.building]}${floor === undefined ? '' : `, floor ${floor}`}` : 'All three buildings';
  const room = selected ? byId.get(selected) : undefined;

  const share = async () => {
    const url = new URL(window.location.href);
    url.hash = progressHash({ building: route.building, ask: route.ask, shared: route.shared ?? { text: packChecks(NUMBERS, mine), day: dayOf(new Date()) } });
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) { await navigator.share({ title: 'Victory Village progress', url: url.href }); return; }
      await navigator.clipboard.writeText(url.href);
      setNote('Link copied');
    } catch (error) {
      if ((error as Error).name !== 'AbortError') setNote('Could not copy the link');
    }
    window.setTimeout(() => setNote(''), 2400);
  };

  const beds = asked ? asked.rooms.reduce((n, r) => n + r.beds, 0) : 0;
  const shownMatches = asked ? asked.rooms.slice(0, everyMatch ? undefined : 24) : [];

  return (
    <section className="tower-journey progress-page" data-view="progress" aria-labelledby="progress-heading" data-testid="progress-page">
      <div className="tower-hero">
        <div>
          <h2 id="progress-heading"><Swap text={`${total.percent}% finished.`} /> <em><Swap text="Every light is a room." from={2} /></em></h2>
          <p className="tower-sub">{total.finished} of {total.rooms} rooms have a finished 3D model. {total.checked ? `${total.checked} ${total.checked === 1 ? 'has' : 'have'} been checked in person.` : 'None are marked as checked in person yet.'}</p>
        </div>
        <div ref={buildingsRef} className="tower-buildings glide" role="group" aria-label="Choose a building">
          <button type="button" aria-pressed={!route.building} onClick={() => choose(undefined)}>All</button>
          {BUILDINGS.map((id) => <button key={id} type="button" aria-pressed={route.building === id} onClick={() => choose(id)}>{BUILDING_NAMES[id]}</button>)}
        </div>
      </div>

      {route.shared && (
        <p className="tower-notice progress-shared" role="status">
          {shared
            ? <>You are looking at checks someone shared{route.shared.day ? ` on ${dayWords(route.shared.day)}` : ''}. </>
            : <>The checks in this link could not be read, so this shows the ones on this device. </>}
          <button type="button" onClick={() => go({ ...route, shared: undefined })}>{shared ? 'Show this device’s checks' : 'OK'}</button>
        </p>
      )}

      <div className="tower-experience">
        <div className="tower-stage-shell" ref={stage}>
          <div className="tower-canvas-sticky">
            {canDraw
              ? <LightStage label={`${place} at night, one light for each room`} layouts={layouts} building={route.building} floor={floor === undefined ? undefined : levels.indexOf(floor)} wishes={wishes} selected={selected} reduce={reduce} onPick={select} />
              : <div className="tower-stage-fallback"><p>The 3D picture is not available on this device. All the numbers are still here.</p></div>}
          </div>
          <div className="tower-stage-ui">
            <div className="tower-stage-top">
              <div className="tower-stage-name"><span>{at ? 'Replay' : asked ? 'Answer' : 'Progress'}</span><strong>{at?.day ? dayWords(at.day) : place}</strong></div>
              <span className="tower-stage-actions">
                {floor !== undefined && <button type="button" className="tower-exit lit progress-wide" onClick={() => { setFloor(undefined); setSelected(null); }}><X size={15} aria-hidden="true" />All floors</button>}
                <button type="button" className="tower-exit lit progress-wide" onClick={() => void share()}>{note === 'Link copied' ? <Check size={15} aria-hidden="true" /> : <Share2 size={15} aria-hidden="true" />}<span aria-live="polite">{note || 'Share'}</span></button>
              </span>
            </div>
            <div className="progress-foot">
              <div className="tower-floor-display progress-figure">
                <strong>{at ? at.lit : asked ? asked.rooms.length : `${sum.percent}%`}</strong>
                <small>{at ? `of ${order.length} rooms on file` : asked ? `${asked.rooms.length === 1 ? 'room matches' : 'rooms match'}` : `${sum.finished} of ${plural(sum.rooms, 'room')} finished`}</small>
              </div>
              <div className="progress-replay">
                <button type="button" className="tower-enter" onClick={play} aria-label={playing ? 'Pause the replay' : 'Replay how the rooms were added'}>{playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}<span>{playing ? 'Pause' : 'Replay'}</span></button>
                <input
                  type="range" min={0} max={1000} value={Math.round((replay ?? 1) * 1000)} aria-label="Replay position" aria-valuetext={at?.day ? `${dayWords(at.day)}, ${at.lit} rooms` : 'Today'}
                  style={{ '--at': `${(replay ?? 1) * 100}%` } as CSSProperties}
                  onChange={(e) => { const v = Number(e.target.value) / 1000; setPlaying(false); if (route.ask) go({ ...route, ask: undefined }); setReplay(v >= 1 ? null : v); }}
                />
              </div>
            </div>
          </div>
        </div>

        <div className="tower-panel glass progress-panel" ref={answer}>
          <form className="progress-ask" role="search" onSubmit={submit}>
            <label htmlFor="ask-building">Ask the building</label>
            <span>
              <Search size={16} strokeWidth={1.5} aria-hidden="true" />
              <input id="ask-building" type="text" enterKeyHint="search" autoComplete="off" maxLength={120} placeholder="4-bed rooms on floor 3" value={typed} onChange={(e) => setTyped(e.target.value)} />
              {route.ask && typed.trim() === route.ask
                ? <button type="button" aria-label="Clear the question" onClick={() => put('')}><X size={16} aria-hidden="true" /></button>
                : <button type="submit" aria-label="Ask"><ArrowRight size={16} aria-hidden="true" /></button>}
            </span>
          </form>

          {room && <RoomCard room={room} readOnly={Boolean(shared)} onClose={() => setSelected(null)} />}

          {asked ? (
            <div className="progress-answer" role="status">
              <h3>{asked.rooms.length ? `${plural(asked.rooms.length, 'room')}, ${plural(beds, 'bed')}` : asked.missed.length && !asked.understood.length ? 'I did not follow that' : 'No rooms match'}</h3>
              {asked.understood.length > 0 && <p className="progress-read">{asked.understood.map((u) => <span key={u}>{u}</span>)}</p>}
              {asked.missed.length > 0 && <p className="progress-missed">Not understood: {asked.missed.join(', ')}</p>}
              {asked.rooms.length > 0 && <p>{inWords(tally(asked.rooms))}.</p>}
              {shownMatches.length > 0 && (
                <div className="tower-rooms" role="group" aria-label="Matching rooms">
                  {shownMatches.map((r) => <button key={r.id} type="button" aria-pressed={selected === r.id} onClick={() => select(r.id)}><i style={{ background: STATE_COLOUR[r.state] }} aria-hidden="true" />{r.number}</button>)}
                </div>
              )}
              {asked.rooms.length > shownMatches.length && <button type="button" className="progress-more" onClick={() => setEveryMatch(true)}>Show all {asked.rooms.length}</button>}
              {!asked.rooms.length && <Examples onAsk={put} />}
            </div>
          ) : (
            <>
              <div className="tower-floor-heading progress-place">
                <h3>{place}</h3>
                <Bar of={sum} />
              </div>
              <ul className="progress-key">
                {STATES.map((s) => (
                  <li key={s}>
                    <button type="button" disabled={!sum[s]} onClick={() => put(`${KEY_ASKS[s]}${route.building ? ` in ${BUILDING_NAMES[route.building]}` : ''}${floor === undefined ? '' : ` floor ${floor}`}`)}>
                      <i style={{ background: STATE_COLOUR[s] }} aria-hidden="true" />
                      <span><b>{STATE_WORDS[s].name}</b><small>{STATE_WORDS[s].means}</small></span>
                      <strong>{sum[s]}</strong>
                    </button>
                  </li>
                ))}
              </ul>
              <Examples onAsk={put} />
            </>
          )}
        </div>
      </div>

      <h3 className="progress-heading">Floor by floor</h3>
      <div className="progress-buildings">
        {BUILDINGS.map((b) => {
          const own = rooms.filter((r) => r.building === b);
          const all = tally(own);
          return (
            <article key={b} className="glass progress-building">
              <header><h4>{BUILDING_NAMES[b]}</h4><strong>{all.percent}%</strong></header>
              <p>{inWords(all)}. {all.checked ? `${all.checked} checked in person.` : ''}</p>
              <ul>
                {[...DIR.floors[b]].reverse().map((level) => {
                  const t = tally(own.filter((r) => r.floor === level));
                  return (
                    <li key={level}>
                      <button type="button" onClick={() => choose(b, level, true)} aria-label={`${BUILDING_NAMES[b]} floor ${level}: ${inWords(t)}`}>
                        <span>Floor {level}</span><Bar of={t} /><strong>{t.finished}<small>/{t.rooms}</small></strong>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </article>
          );
        })}
      </div>
      <p className="progress-note">“Finished” means a 3D model is on file, not that the room was visited. Replay dates come from each room’s current file. In the picture the three buildings are lined up side by side, not placed as on the street.</p>
      <div className="progress-links">
        <a className="glass lit" href="#/renders"><Camera size={20} strokeWidth={1.5} aria-hidden="true" /><span><b>Studio renders</b><small>Tower, courtyards, shared spaces and rooms</small></span><ArrowRight size={16} aria-hidden="true" /></a>
        <a className="glass lit" href="#/furniture"><Sofa size={20} strokeWidth={1.5} aria-hidden="true" /><span><b>Furniture count</b><small>Beds, desks and chairs by room and floor</small></span><ArrowRight size={16} aria-hidden="true" /></a>
        <a className="glass lit" href="#/cards"><IdCard size={20} strokeWidth={1.5} aria-hidden="true" /><span><b>Door cards</b><small>A pearl card and QR code for every room</small></span><ArrowRight size={16} aria-hidden="true" /></a>
      </div>
    </section>
  );
}

function Examples({ onAsk }: { onAsk: (question: string) => void }) {
  return <div className="progress-examples" role="group" aria-label="Questions to try">{EXAMPLES.map((e) => <button key={e} type="button" onClick={() => onAsk(e)}>{e}</button>)}</div>;
}

function RoomCard({ room, readOnly, onClose }: { room: RoomLight; readOnly: boolean; onClose: () => void }) {
  const marks = useRoomMarks();
  const on = room.state === 'checked';
  const canMark = room.hasModel && !readOnly && (!on || Boolean(marks[room.number]));
  return (
    <div className="progress-room" key={room.id}>
      <header><h3>{BUILDING_NAMES[room.building]} {room.number}</h3><button type="button" aria-label="Close this room" onClick={onClose}><X size={16} aria-hidden="true" /></button></header>
      <p>{room.layoutName}, floor {room.floor}. {plural(room.beds, 'bed')}, {plural(room.baths, 'bath')}.</p>
      <p className="progress-state"><i style={{ background: STATE_COLOUR[room.state] }} aria-hidden="true" />{STATE_WORDS[room.state].name}</p>
      <div>
        {room.hasModel && <a className="is-main" href={towerHash({ building: room.building, floor: room.floor, view: 'room', roomId: room.id })}>Open the room<ArrowUpRight size={14} aria-hidden="true" /></a>}
        {canMark && <button type="button" aria-pressed={on} onClick={() => markRoom(room.number, !on)}><Check size={14} aria-hidden="true" />{on ? 'Checked' : 'Mark as checked'}</button>}
      </div>
      {room.hasModel && !readOnly && !on && <small>Mark it after standing in the room and seeing that it matches.</small>}
    </div>
  );
}
