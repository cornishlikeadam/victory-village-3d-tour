import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { useGlide } from '../../lib/glide';
import type { ToolContext } from '../contract';
import { IN_DOUBT } from './bearing';
import { sunOn, sunTimes } from './solar';
import { DATES, dayFor, sunStore, useSun, type DateId } from './store';
import { clock, compass, directSun, sunWords } from './words';
import './sun.css';

const PLAY_MS = 8000;
const W = 320, H = 76, HORIZON = 58;
/** The slider's knob is 28px wide and stops at the track's ends, so the curve is inset by half of it. */
const arcY = (altitude: number) => HORIZON - (altitude > 0 ? altitude * 0.62 : altitude * 0.22);

const spells = (list: [number, number][]) => list.map(([a, b]) => `${clock(a)} to ${clock(b)}`).join(', and ');

export default function SunPanel({ number, building, placed, estimate, reduce }: ToolContext) {
  const { date, day, minutes, windows } = useSun();
  const [playing, setPlaying] = useState(false);
  const chips = useGlide<HTMLDivElement>();
  const frame = useRef(0);
  const sun = sunOn(day, minutes);
  const times = useMemo(() => sunTimes(day), [day]);
  const curve = useMemo(() => Array.from({ length: 49 }, (_, i) => `${i ? 'L' : 'M'}${((i / 48) * W).toFixed(1)} ${arcY(sunOn(day, i * 30).altitude).toFixed(1)}`).join(''), [day]);
  const reaching = useMemo(() => (windows?.length ? directSun(day, windows) : []), [day, windows]);
  const words = sunWords(sun, Boolean(placed));

  const stop = () => { cancelAnimationFrame(frame.current); setPlaying(false); };
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const play = () => {
    if (playing) { stop(); return; }
    setPlaying(true);
    // From first light to dark, so none of the eight seconds go on a black room.
    const from = times.sunrise - 45, to = times.sunset + 60;
    let began = 0;
    const step = (now: number) => {
      began ||= now;
      const t = Math.min(1, (now - began) / PLAY_MS);
      const at = from + (to - from) * t;
      // Without motion the day still passes, one still picture an hour.
      sunStore.set({ minutes: Math.round(reduce && t < 1 ? Math.floor(at / 60) * 60 : at) });
      if (t < 1) frame.current = requestAnimationFrame(step);
      else setPlaying(false);
    };
    frame.current = requestAnimationFrame(step);
  };
  const pick = (id: DateId) => sunStore.set({ date: id, day: dayFor(id) });

  const facing = windows?.length ? [...new Set(windows.map(compass))].join(' and ') : '';
  return (
    <div className="sun-tool" style={{ '--up': `${(times.sunrise / 14.4).toFixed(2)}%`, '--down': `${(times.sunset / 14.4).toFixed(2)}%` } as React.CSSProperties}>
      <h5 className="tabular-nums">{clock(minutes)}</h5>
      <p className="sun-words">{words[0].toUpperCase() + words.slice(1)}</p>

      <div className="sun-day">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true"><path d={`M0 ${HORIZON}H${W}`} className="sun-horizon" /><path d={curve} className="sun-curve" /></svg>
        <i className="sun-dot" data-down={sun.altitude < -0.8 ? '' : undefined} style={{ '--x': minutes / 1440, top: `${(arcY(sun.altitude) / H) * 100}%` } as React.CSSProperties} />
      </div>
      <input
        className="sun-slider" type="range" min={0} max={1435} step={5} value={Math.min(1435, minutes)} aria-label="Time of day" aria-valuetext={`${clock(minutes)}, ${words}`}
        onChange={(e) => { stop(); sunStore.set({ minutes: Number(e.target.value) }); }}
      />
      <p className="sun-ends tabular-nums"><span>Sunrise {clock(times.sunrise)}</span><span>Sunset {clock(times.sunset)}</span></p>

      <div ref={chips} className="sun-dates glide" role="group" aria-label="Date">
        {DATES.map(({ id, label }) => <button key={id} type="button" aria-pressed={date === id} onClick={() => pick(id)}>{label}</button>)}
      </div>
      <button type="button" className="tool-button is-main sun-play" onClick={play}>
        {playing ? <Pause size={16} strokeWidth={1.5} aria-hidden="true" /> : <Play size={16} strokeWidth={1.5} aria-hidden="true" />}{playing ? 'Stop' : 'Play the day'}
      </button>

      {placed && windows && (
        <p className="sun-reach">
          {!windows.length
            ? 'This model has no windows drawn, so no sun is shown coming in.'
            : <>The windows look {facing}. {reaching.length ? <>The sun is in front of them from <strong>{spells(reaching)}</strong>.</> : <strong>No direct sun reaches them on this day.</strong>}</>}
        </p>
      )}
      {!placed && <p className="sun-reach">We do not know which way this room faces, so only the brightness of the day is shown, not where the sun lands.</p>}
      {placed && (
        <p className="tool-note">
          Sun times are for Savannah. The building’s direction is measured off the public street map and is good to about 2 degrees.
          {building === 'sand' && ' Where each Sand room sits is worked out from its door number and photos.'}
          {estimate && ` The windows of ${number} are drawn from the floor plan and unconfirmed.`}
          {IN_DOUBT.has(number) && ` It is not settled which side the two end windows of ${number} are on.`}
        </p>
      )}
      <p className="tool-note">
        {placed && 'Sun comes in through the windows only, as if the ceiling were on. The model stops at 1.6 m, so real patches of sun reach further in. Trees and nearby buildings are not counted. '}
        After dark the kitchen and bath lamps come on; the bedrooms have none in the model.
      </p>
    </div>
  );
}
