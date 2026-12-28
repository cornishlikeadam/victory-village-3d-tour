import { residentStore, useResidentOutreach } from '../lib/residentStore';
// Ask the wiki: type a question, or pick topics and a place, and read answers from every record on the site.
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Check, ChevronDown, Link2, Plus, Search, X } from 'lucide-react';
import { BUILDING_NAMES, type JourneyBuilding } from '../lib/journey';
import type { OpsState } from '../ops/types';
import { DIR } from '../pad/data';
import { answer, needsCameras, ORIGIN_WORDS, pickedQuestion, reply, shelves, type Reply, type Section } from './answer';
import { useFacts } from './facts';
import { EXAMPLES, isNowhere, readQuestion, TOPICS, type Place, type Question, type TopicGroup, type TopicId } from './parse';
import './wiki.css';

const GROUPS: TopicGroup[] = ['Rooms', 'Upkeep', 'People and cameras', 'Work'];
const BUILDINGS: JourneyBuilding[] = ['sand', 'sail', 'surf'];
const isRoom = (n: string) => DIR.byNumber.has(n);
interface Asked { ask: string; topics: TopicId[]; building: '' | JourneyBuilding; floor: number; room: string }
const NOTHING: Asked = { ask: '', topics: [], building: '', floor: 0, room: '' };

function readHash(): Asked {
  const params = new URLSearchParams(window.location.hash.split('?')[1] ?? '');
  const building = params.get('building') as JourneyBuilding, floor = Number(params.get('floor')), room = params.get('room') ?? '';
  return {
    ask: (params.get('ask') ?? '').slice(0, 300),
    topics: (params.get('topics') ?? '').split(',').filter((t): t is TopicId => TOPICS.some((o) => o.id === t)),
    building: BUILDINGS.includes(building) ? building : '', floor: floor >= 1 && floor <= 5 ? floor : 0, room: isRoom(room) ? room : '',
  };
}
function hashOf({ ask, topics, building, floor, room }: Asked): string {
  const parts = [ask && `ask=${encodeURIComponent(ask)}`, topics.length && `topics=${topics.join(',')}`, topics.length && building && `building=${building}`, topics.length && floor && `floor=${floor}`, topics.length && room && `room=${room}`].filter(Boolean);
  return `#/ops/wiki${parts.length ? `?${parts.join('&')}` : ''}`;
}
const placeOf = ({ building, floor, room }: Asked): Place => (room ? { rooms: [room], buildings: [], floors: [] } : { rooms: [], buildings: building ? [building] : [], floors: floor ? [floor] : [] });

function Answer({ section, channel }: { section: Section; channel: 'sms' | 'email' }) {
  const { title, text, columns, rows, total, bars, note, sources } = section;
  const { roster } = useResidentOutreach();
  const recipients = section.outreachRooms?.length ? roster.filter((r) => section.outreachRooms!.includes(r.roomId)) : [];
  const most = Math.max(1, ...(bars ?? []).map((b) => b.value)), linked = rows?.some((r) => r.href);
  return (
    <article className="wiki-answer">
      <h4>{title}</h4>
      <p className="wiki-lead">{text}</p>
      {bars && bars.length > 1 && (
        <ul className="wiki-bars">
          {bars.map((b) => <li key={b.label}><span>{b.label}</span><i aria-hidden="true"><b style={{ width: `${Math.max(2, (b.value / most) * 100)}%` }} /></i><em>{b.words}</em></li>)}
        </ul>
      )}
      {columns && rows && rows.length > 0 && (
        <table className="wiki-table">
          <thead><tr>{columns.map((c, i) => <th key={i} scope="col">{c}</th>)}{linked && <th><span className="sr-only">Open</span></th>}</tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                {r.cells.map((cell, j) => <td key={j} data-label={columns[j]}>{cell}</td>)}
                {linked && <td className="wiki-open">{r.href && <a href={r.href} aria-label={`Open ${r.cells.slice(0, 2).join(', ')}`}>Open</a>}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {rows && total !== undefined && total > rows.length && <p className="wiki-note">Showing {rows.length} of {total}.</p>}
      {recipients.length > 0 && <div className="wiki-chips"><button type="button" onClick={() => residentStore.openComposer(channel, {
        seedIds: recipients.map((r) => r.id), replace: true,
        draft: { subject: 'Maintenance update', body: 'Hi, a repair is on file for your room. We’ll follow up with the next steps.' },
      })}>Draft {channel === 'email' ? 'email' : 'text'} to {recipients.length} residents</button></div>}
      {note && <p className="wiki-note">{note}</p>}
      {sources.length > 0 && (
        <ul className="wiki-sources" aria-label="Where this comes from">
          {sources.map((s) => <li key={s.origin + s.label} data-origin={s.origin}><b>{ORIGIN_WORDS[s.origin]}</b>{s.href ? <a href={s.href}>{s.label}</a> : <span>{s.label}</span>}</li>)}
        </ul>
      )}
    </article>
  );
}

export function AskWiki({ ops }: { ops: OpsState }) {
  const facts = useFacts(ops);
  const [asked, setAsked] = useState<Asked>(readHash);
  const [typed, setTyped] = useState(asked.ask);
  const [last, setLast] = useState<Question>();
  const [earlier, setEarlier] = useState<string[]>([]);
  const [mixing, setMixing] = useState(asked.topics.length > 0);
  const [copied, setCopied] = useState(false);
  const root = useRef<HTMLElement>(null), box = useRef<HTMLInputElement>(null), out = useRef<HTMLDivElement>(null), wrote = useRef(window.location.hash);

  const show = useCallback((next: Asked, before?: Question) => {
    setAsked(next); setLast(before); setCopied(false);
    wrote.current = hashOf(next);
    history.replaceState(history.state, '', `${window.location.pathname}${window.location.search}${wrote.current}`);
  }, []);
  useEffect(() => {
    const sync = () => {
      if (!/^#\/ops\/wiki/.test(window.location.hash) || window.location.hash === wrote.current) return;
      const next = readHash();
      wrote.current = window.location.hash;
      setAsked(next); setTyped(next.ask); setLast(undefined); setMixing(next.topics.length > 0);
    };
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  // The "Ask the wiki" links end in ?ask= and mean: ready to type.
  useEffect(() => {
    if (!window.location.hash.includes('?')) return;
    root.current?.scrollIntoView({ block: 'start' });
    if (/\?ask=$/.test(window.location.hash)) box.current?.focus({ preventScroll: true });
  }, []);

  const found = useMemo<Reply | null>(() => {
    if (asked.ask) {
      const question = asked.ask.replace(/[,;]?\s+and\s+(?:draft|prepare|write)\s+(?:an?\s+)?(?:text|sms|message|email)\b.*$/i, '');
      const topics = readQuestion(question, { isRoom, today: '2026-01-01', last }).parts.map((p) => p.topic);
      return reply(facts(needsCameras(topics)), question, last);
    }
    if (!asked.topics.length) return null;
    const question = pickedQuestion(asked.topics, placeOf(asked));
    return { question, sections: answer(facts(needsCameras(asked.topics)), question) };
  }, [asked, last, facts]);
  const shelf = useMemo(() => shelves(facts()), [facts]);

  const put = (text: string, before = found?.question) => {
    const ask = text.trim();
    setTyped(ask);
    if (!ask) { show(NOTHING); return; }
    if (asked.ask && asked.ask !== ask) setEarlier((list) => [asked.ask, ...list.filter((q) => q !== asked.ask && q !== ask)].slice(0, 6));
    show({ ...NOTHING, ask }, before);
    box.current?.blur();
    requestAnimationFrame(() => {
      const top = out.current?.getBoundingClientRect().top ?? 0;
      if (top < 0 || top > window.innerHeight * 0.55) out.current?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    });
  };
  const submit = (e: FormEvent) => { e.preventDefault(); put(typed); };
  const mix = (change: Partial<Asked>) => { setTyped(''); show({ ...asked, ...change, ask: '' }); };
  const copy = async () => { try { await navigator.clipboard.writeText(window.location.href); setCopied(true); } catch { setCopied(false); } };

  const here = found?.question.parts[0]?.place, has = new Set(found?.sections.map((s) => s.topic));
  const more = asked.ask && here && !isNowhere(here) ? (here.rooms.length ? ['about', 'similar', 'history', 'repairs', 'problems', 'furniture'] : ['count', 'repairs', 'problems', 'furniture', 'cameras', 'contacts']).map((id) => TOPICS.find((t) => t.id === id)!).filter((t) => !has.has(t.id)).slice(0, 4) : [];
  const floors = asked.building ? DIR.floors[asked.building] : [1, 2, 3, 4, 5];
  const rooms = DIR.units.filter((u) => (!asked.building || u.building === asked.building) && (!asked.floor || u.floor === asked.floor));

  return (
    <section ref={root} className="ops-card glass wiki-ask" aria-labelledby="ask-heading">
      <h3 id="ask-heading">Ask the wiki</h3>
      <p className="wiki-intro">Ask about any room, repair, cost, person on shift or camera. Join questions with “and”.</p>
      <form onSubmit={submit} role="search" className="wiki-form">
        <Search size={18} strokeWidth={1.5} aria-hidden="true" />
        <input ref={box} value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={300} enterKeyHint="search" placeholder="Which rooms are like 3307?" aria-label="Your question" />
        {typed && <button type="button" className="wiki-clear" aria-label="Clear" onClick={() => { put(''); box.current?.focus(); }}><X size={16} strokeWidth={1.5} aria-hidden="true" /></button>}
        <button type="submit" className="wiki-go" disabled={!typed.trim()}>Ask</button>
      </form>

      {!found && <div className="wiki-chips" role="group" aria-label="Questions to try">{EXAMPLES.map((q) => <button key={q} type="button" onClick={() => put(q)}>{q}</button>)}</div>}

      <button type="button" className="wiki-more" aria-expanded={mixing} aria-controls="wiki-mix" onClick={() => setMixing((v) => !v)}>Mix and match topics <ChevronDown size={16} strokeWidth={1.5} aria-hidden="true" /></button>
      {mixing && (
        <div id="wiki-mix" className="wiki-mix">
          <div className="wiki-place">
            <label>Building<select value={asked.building} onChange={(e) => mix({ building: e.target.value as Asked['building'], floor: 0, room: '' })}><option value="">All</option>{BUILDINGS.map((b) => <option key={b} value={b}>{BUILDING_NAMES[b]}</option>)}</select></label>
            <label>Floor<select value={asked.floor} onChange={(e) => mix({ floor: Number(e.target.value), room: '' })}><option value={0}>All</option>{floors.map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
            <label>Room<select value={asked.room} onChange={(e) => mix({ room: e.target.value })}><option value="">All</option>{rooms.map((u) => <option key={u.id} value={u.number}>{u.number}</option>)}</select></label>
          </div>
          {GROUPS.map((g) => (
            <div key={g} role="group" aria-label={g}>
              <h4>{g}</h4>
              <div className="wiki-chips">
                {TOPICS.filter((t) => t.group === g).map((t) => {
                  const on = asked.topics.includes(t.id);
                  return <button key={t.id} type="button" aria-pressed={on} onClick={() => mix({ topics: on ? asked.topics.filter((x) => x !== t.id) : [...asked.topics, t.id] })}>{on && <Check size={14} strokeWidth={2} aria-hidden="true" />}{t.label}</button>;
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      <div ref={out} className="wiki-out" aria-live="polite">
        {found?.notice && <p className="wiki-notice">{found.notice}</p>}
        {found?.sections.map((s, i) => <Answer key={`${s.topic}-${i}`} section={s} channel={/\b(?:draft|prepare|write)\s+(?:an?\s+)?email\b/i.test(asked.ask) ? 'email' : 'sms'} />)}
      </div>
      {found && (
        <div className="wiki-chips wiki-next">
          {more.map((t) => <button key={t.id} type="button" onClick={() => put(`${asked.ask.replace(/[?.!\s]+$/, '')}, and ${t.ask.charAt(0).toLowerCase()}${t.ask.slice(1)}`, last)}><Plus size={14} strokeWidth={2} aria-hidden="true" />{t.label}</button>)}
          <button type="button" onClick={copy}>{copied ? <Check size={14} strokeWidth={2} aria-hidden="true" /> : <Link2 size={14} strokeWidth={1.5} aria-hidden="true" />}{copied ? 'Link copied' : 'Copy link'}</button>
        </div>
      )}
      {earlier.length > 0 && <div className="wiki-earlier"><h4>Asked before</h4><div className="wiki-chips">{earlier.map((q) => <button key={q} type="button" onClick={() => put(q, undefined)}>{q}</button>)}</div></div>}

      <details className="wiki-shelf">
        <summary>What it can look through <ChevronDown size={16} strokeWidth={1.5} aria-hidden="true" /></summary>
        <p>Answers are looked up with fixed rules on this device. No outside AI service is used, and your questions are not sent anywhere. Each answer says whether it is a site record, sample data, saved on this device, simulated or not recorded.</p>
        <ul>{shelf.map((s) => <li key={s.label}><a href={s.href}>{s.label}</a><span>{s.count}</span><small>{ORIGIN_WORDS[s.origin]}</small></li>)}</ul>
      </details>
    </section>
  );
}
