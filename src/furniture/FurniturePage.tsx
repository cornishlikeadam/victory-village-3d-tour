import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Check, ChevronDown, Copy, Download } from 'lucide-react';
import { roomHash } from '../cards/cards';
import { useCheckedRooms } from '../lib/surfChecks';
import { useGlide } from '../lib/glide';
import { BUILDING_NAMES, type JourneyBuilding } from '../lib/journey';
import { DIR } from '../pad/data';
import { BUILDING_IDS } from '../pad/directory';
import { KINDS, SOURCE_LABEL, addUp, asCsv, asText, bedMismatches, bySource, floorsOf, sourceText, type CountRoom, type Counts, type KindId } from './counts';
import { COUNT_ROOMS } from './data';
import './pages.css';
import './furniture.css';

type Choice = 'all' | JourneyBuilding;
const CHOICES: Choice[] = ['all', ...BUILDING_IDS];
const nameOf = (c: Choice) => (c === 'all' ? 'All' : BUILDING_NAMES[c]);
const COLUMNS: Array<{ id: KindId; short: string }> = [{ id: 'bed', short: 'Beds' }, { id: 'desk', short: 'Desks' }, { id: 'chair', short: 'Chairs' }, { id: 'storage', short: 'Storage' }, { id: 'sofa', short: 'Sofas' }];
const REST = KINDS.filter((k) => !COLUMNS.some((c) => c.id === k.id));
const say = (counts: Counts, kinds: readonly (typeof KINDS)[number][] = KINDS) => kinds.filter((k) => counts[k.id]).map((k) => `${counts[k.id]?.toLocaleString('en-US')} ${counts[k.id] === 1 ? k.one : k.many}`).join(', ');
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const fromHash = (): Choice => CHOICES.find((c) => c === /^#\/furniture\/([a-z]+)$/.exec(window.location.hash)?.[1]) ?? 'all';

const Numbers = ({ counts }: { counts: Counts }) => <>{COLUMNS.map((c) => <b key={c.id} data-none={counts[c.id] ? undefined : ''}>{(counts[c.id] ?? 0).toLocaleString('en-US')}</b>)}</>;

function RoomRow({ room, matched }: { room: CountRoom; matched: boolean }) {
  const unit = DIR.byId.get(room.id);
  if (!unit) return null;
  const from = sourceText(room, matched);
  return (
    <li>
      <a className="fu-row" href={roomHash(unit)} aria-label={`${BUILDING_NAMES[room.building]} ${room.number}: ${say(room.counts)}. ${cap(from)}. Open it in 3D.`}>
        <span className="fu-place">{room.number}</span>
        <Numbers counts={room.counts} />
        <em>{[say(room.counts, REST), from].filter(Boolean).map(cap).join('. ')}</em>
        <ArrowUpRight size={16} aria-hidden="true" />
      </a>
    </li>
  );
}

export default function FurniturePage() {
  const [choice, setChoice] = useState<Choice>(fromHash);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [said, setSaid] = useState('');
  const matched = useCheckedRooms();
  const seg = useGlide<HTMLDivElement>();
  useEffect(() => {
    const sync = () => { if (/^#\/furniture/.test(window.location.hash)) setChoice(fromHash()); };
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  const pick = (next: Choice) => {
    setChoice(next);
    setSaid('');
    history.replaceState(history.state, '', next === 'all' ? '#/furniture' : `#/furniture/${next}`);
  };
  const rooms = useMemo(() => (choice === 'all' ? COUNT_ROOMS : COUNT_ROOMS.filter((r) => r.building === choice)), [choice]);
  const total = useMemo(() => addUp(rooms), [rooms]);
  const wrong = bedMismatches(rooms);
  const renamed = rooms.filter((r) => r.otherLayout).length;
  const title = choice === 'all' ? 'all three buildings' : BUILDING_NAMES[choice];

  const copy = async () => {
    try { await navigator.clipboard.writeText(asText(rooms, title)); setSaid('Copied'); } catch { setSaid('This browser did not allow copying. Use Download CSV.'); }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([asCsv(rooms, matched)], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `furniture-${choice === 'all' ? 'all-buildings' : choice}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    // Safari reads the file after the click returns.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    setSaid('CSV saved');
  };
  const toggle = (key: string) => setOpen((now) => { const next = new Set(now); if (!next.delete(key)) next.add(key); return next; });

  return (
    <div className="fc-page">
      <div className="vv-title">
        <h2>Furniture. <em>Counted by room.</em></h2>
        <p>What is drawn in each room’s 3D model or plan. Check on site before you order.</p>
      </div>
      <div className="fc-bar">
        <div ref={seg} className="fc-seg glide" role="group" aria-label="Building">
          {CHOICES.map((c) => <button key={c} type="button" aria-pressed={choice === c} onClick={() => pick(c)}>{nameOf(c)}</button>)}
        </div>
        <button type="button" className="fc-button" onClick={() => void copy()}>{said === 'Copied' ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}Copy as text</button>
        <button type="button" className="fc-button" onClick={download}><Download size={16} aria-hidden="true" />Download CSV</button>
        <span role="status" className="fc-note">{said}</span>
      </div>

      <section className="fu-total glass" aria-label={`Totals for ${title}`}>
        <h3>{choice === 'all' ? 'All three buildings' : BUILDING_NAMES[choice]}, {rooms.length} rooms</h3>
        <div className="fu-big">
          {COLUMNS.map((c) => <p key={c.id}><b>{total[c.id].toLocaleString('en-US')}</b><span>{cap(KINDS.find((k) => k.id === c.id)?.many ?? '')}</span></p>)}
        </div>
        <p className="fu-rest">{REST.filter((k) => total[k.id]).map((k) => <span key={k.id}><b>{total[k.id].toLocaleString('en-US')}</b> {total[k.id] === 1 ? k.one : k.many}</span>)}</p>
      </section>

      <div>
        <p className="fu-sources">{bySource(rooms).map((s) => <span key={s.source}><b>{s.rooms}</b> {s.rooms === 1 ? 'room' : 'rooms'} {SOURCE_LABEL[s.source]}</span>)}</p>
        <p className="fc-note" style={{ marginTop: 8 }}>
          A 0 means none is drawn, not that the room has none.
          {(choice === 'all' || choice === 'sand') && ' Most Sand models show no wardrobe or dresser.'}
          {renamed > 0 && ` ${renamed} Sand rooms use a drawn room that the directory lists under another layout name.`}
        </p>
      </div>
      {wrong.length > 0
        ? <div className="fc-warn" role="note">{wrong.length} {wrong.length === 1 ? 'room does' : 'rooms do'} not match the directory’s bed count: {wrong.map((r) => `${BUILDING_NAMES[r.building]} ${r.number} (${r.counts.bed ?? 0} drawn, ${r.directoryBeds} listed)`).join(', ')}.</div>
        : <p className="fc-note">Beds match the directory in every room shown.</p>}

      <div>
        {BUILDING_IDS.filter((b) => choice === 'all' || b === choice).map((b) => {
          const inside = rooms.filter((r) => r.building === b);
          return (
            <section key={b} className="fu-table glass" aria-label={`${BUILDING_NAMES[b]} by floor`}>
              <div className="fu-row fu-head">
                <h3>{BUILDING_NAMES[b]}</h3>
                {COLUMNS.map((c) => <span key={c.id} aria-hidden="true">{c.short}</span>)}
              </div>
              {floorsOf(inside).map(({ floor, rooms: on }) => {
                const key = `${b}-${floor}`;
                const counts = addUp(on);
                const shown = open.has(key);
                return (
                  <div key={key}>
                    <button type="button" className="fu-row" aria-expanded={shown} aria-controls={shown ? `rooms-${key}` : undefined} aria-label={`${BUILDING_NAMES[b]} floor ${floor}, ${on.length} rooms: ${say(counts)}`} onClick={() => toggle(key)}>
                      <span className="fu-place">Floor {floor}<small>{on.length} rooms</small></span>
                      <Numbers counts={counts} />
                      <em>{cap(say(counts, REST))}</em>
                      <ChevronDown size={16} aria-hidden="true" />
                    </button>
                    {shown && <ul id={`rooms-${key}`} className="fu-rooms">{on.map((r) => <RoomRow key={r.id} room={r} matched={matched.has(r.number)} />)}</ul>}
                  </div>
                );
              })}
              <div className="fu-row fu-sum" role="group" aria-label={`${BUILDING_NAMES[b]} total: ${say(addUp(inside))}`}>
                <span className="fu-place">Total<small>{inside.length} rooms</small></span>
                <Numbers counts={addUp(inside)} />
                <em>{cap(say(addUp(inside), REST))}</em>
              </div>
            </section>
          );
        })}
      </div>
      <p className="fc-note">Storage means wardrobes and dressers. Chairs are desk and dining chairs; bar stools are counted apart. Tap a floor to see its rooms, then a room to open it in 3D.</p>
    </div>
  );
}
