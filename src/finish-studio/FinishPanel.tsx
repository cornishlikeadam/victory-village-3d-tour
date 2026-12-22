// Finish studio controls. The 3D view lives in the host; this panel only edits
// a FinishState and is drawn from the resolved profile, so a room never shows a
// control for a surface its model does not have.
import { useEffect, useRef, useState } from 'react';
import { Bath, Cloud, Columns2, CookingPot, Home, Lamp, Link2, Moon, MoonStar, RotateCcw, Sun, Sunrise, Sunset } from 'lucide-react';
import {
  DEFAULT_GROUT, FINISH_LEVELS, hasFinishChanges, setSlotStyle, toggleLamp,
  type FinishState, type LightRigId, type SlotStyle, type ViewId,
} from './state';
import { TILE_PATTERNS, tilePattern, tilesAcross } from './tiles';
import { LIGHT_RIGS } from './lights';
import { FINISH_LABELS, type StudioInfo } from './studio';
import { panelSlots, type ResolvedSlot, type Swatch } from './profiles';
import './finish-studio.css';

const RIG_ICONS: Record<LightRigId, typeof Sun> = {
  morning: Sunrise, noon: Sun, cloudy: Cloud, sunset: Sunset, dusk: Moon, night: MoonStar,
};
const VIEW_LABELS: Record<ViewId, { label: string; Icon: typeof Sun }> = {
  room: { label: 'Whole room', Icon: Home }, bath: { label: 'Bath', Icon: Bath }, kitchen: { label: 'Kitchen', Icon: CookingPot },
};

export interface RecordedSize {
  /** Which bath, e.g. "bath A". */
  label: string;
  widthIn: number;
  depthIn: number;
  /** Where the size comes from, shown to the visitor. */
  source: string;
}

export interface FinishPanelProps {
  state: FinishState;
  info: StudioInfo;
  grouts: Swatch[];
  onChange: (next: FinishState) => void;
  onReset: () => void;
  /** Called on every press, including the current view, so the camera can fly back to it. */
  onView: (view: ViewId) => void;
  comparing: boolean;
  onCompare: (comparing: boolean) => void;
  /** The link to copy. Read at press time so it always matches the current state. */
  shareUrl: () => string;
  roomLabel: string;
  /** Bath size from the unit record, if there is one. Used only to say how many tiles fit it. */
  recorded?: RecordedSize;
}

const feet = (inches: number) => {
  const ft = Math.floor(inches / 12);
  const rest = Math.round((inches - ft * 12) * 10) / 10;
  return rest ? `${ft} ft ${rest} in` : `${ft} ft`;
};
const sizeLabel = (value: number) => String(Math.round(value * 10) / 10);

function Swatches({ label, swatches, value, modelled, onPick }: {
  label: string; swatches: Swatch[]; value?: string; modelled?: string; onPick: (hex: string | undefined) => void;
}) {
  return (
    <div className="finish-swatches" role="group" aria-label={label}>
      {modelled && (
        <button type="button" className="finish-swatch is-modelled" style={{ '--swatch': modelled } as React.CSSProperties}
          aria-label={`${label}: as modelled`} title="As modelled" aria-pressed={!value} onClick={() => onPick(undefined)} />
      )}
      {swatches.map(([hex, name]) => (
        <button key={hex} type="button" className="finish-swatch" style={{ '--swatch': hex } as React.CSSProperties}
          aria-label={`${label}: ${name}`} title={name} aria-pressed={value === hex} onClick={() => onPick(hex)} />
      ))}
    </div>
  );
}

function SlotCard({ slot, style, modelled, grouts, recorded, disabled, onPatch }: {
  slot: ResolvedSlot; style: SlotStyle; modelled: string; grouts: Swatch[]; recorded?: RecordedSize; disabled: boolean;
  onPatch: (patch: Partial<SlotStyle>) => void;
}) {
  const [w, h] = tilePattern(style.pattern ?? 'subway').sizeIn.map((v) => v * slot.tileScale);
  const fit = style.pattern && recorded ? tilesAcross(style.pattern, recorded.widthIn, recorded.depthIn, slot.tileScale) : undefined;
  return (
    <fieldset className="finish-slot" disabled={disabled} data-slot={slot.id}>
      <legend className="finish-sr">{slot.label}</legend>
      <div className="finish-slot-head">
        <span className="finish-slot-label" aria-hidden="true">{slot.label}</span>
        <span className="finish-slot-surface">{slot.detail}</span>
      </div>
      <Swatches label={`${slot.label} colour`} swatches={slot.swatches} value={style.hex} modelled={modelled} onPick={(hex) => onPatch({ hex })} />
      <div className="finish-levels" role="group" aria-label={`${slot.label} finish`}>
        {FINISH_LEVELS.map((level) => (
          <button key={level} type="button" aria-pressed={style.finish === level} onClick={() => onPatch({ finish: style.finish === level ? undefined : level })}>
            {FINISH_LABELS[level]}
          </button>
        ))}
      </div>
      {slot.tile && (
        <div className="finish-tile">
          <p className="finish-label">{slot.tile === 'real' ? 'Tile shape' : 'Try tile here'}</p>
          <div className="finish-pattern" role="group" aria-label={`${slot.label} tile shape`}>
            <button type="button" aria-pressed={!style.pattern} onClick={() => onPatch({ pattern: undefined })}>None</button>
            {TILE_PATTERNS.map((pattern) => (
              <button key={pattern.id} type="button" aria-pressed={style.pattern === pattern.id} onClick={() => onPatch({ pattern: pattern.id })}>
                {pattern.label}
              </button>
            ))}
          </div>
          {style.pattern && (
            <>
              <p className="finish-label">Grout</p>
              <Swatches label={`${slot.label} grout`} swatches={grouts} value={style.grout ?? DEFAULT_GROUT} onPick={(grout) => onPatch({ grout })} />
              <p className="finish-hint">
                Preview tile {sizeLabel(w)} × {sizeLabel(h)} in, drawn at the model’s real scale.
                {fit && recorded && ` ${sizeLabel(fit[0])} span the ${feet(recorded.widthIn)} side of ${recorded.label} (${feet(recorded.widthIn)} × ${feet(recorded.depthIn)}, ${recorded.source}).`}
              </p>
            </>
          )}
          {slot.tile === 'preview' && <p className="finish-hint">The model has {slot.tileReal ?? 'a smooth panel'} here, not tile. A shape is only a what-if.</p>}
        </div>
      )}
    </fieldset>
  );
}

export function FinishPanel({ state, info, grouts, onChange, onReset, onView, comparing, onCompare, shareUrl, roomLabel, recorded }: FinishPanelProps) {
  const [copied, setCopied] = useState<'idle' | 'done' | 'manual'>('idle');
  const manual = useRef<HTMLInputElement>(null);
  const changed = hasFinishChanges(state);
  useEffect(() => { setCopied('idle'); }, [state]);
  useEffect(() => { if (copied === 'manual') manual.current?.select(); }, [copied]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl());
      setCopied('done');
    } catch {
      // Clipboard access is blocked on plain http and in some in-app browsers.
      setCopied('manual');
    }
  };

  const virtual = info.lamps.some((l) => l.source === 'virtual');
  return (
    <section className="finish-studio" aria-labelledby="finish-heading" data-testid="finish-studio" data-profile={info.profile.id}>
      <header className="finish-head">
        <div>
          <p className="finish-kicker">Live materials on the {roomLabel} model</p>
          <h4 id="finish-heading">Finish studio</h4>
        </div>
        <button type="button" className="finish-action" onClick={onReset}><RotateCcw size={13} aria-hidden="true" /> Reset</button>
      </header>

      <div className="finish-actions">
        <button type="button" className="finish-action" aria-pressed={comparing} disabled={!changed} onClick={() => onCompare(!comparing)}>
          <Columns2 size={13} aria-hidden="true" /> {comparing ? 'Showing original' : 'Compare'}
        </button>
        <button type="button" className="finish-action" onClick={copy}><Link2 size={13} aria-hidden="true" /> {copied === 'done' ? 'Link copied' : 'Copy link'}</button>
        <span className="finish-sr" role="status">{copied === 'done' ? 'Link copied' : copied === 'manual' ? 'Copy the selected link' : ''}</span>
      </div>
      {copied === 'manual' && <input ref={manual} className="finish-link" readOnly value={shareUrl()} aria-label="Link to these finishes" />}

      {info.views.length > 1 && (
        <div className="finish-group">
          <p className="finish-label">View</p>
          <div className="finish-choices" role="group" aria-label="Camera view">
            {info.views.map((id) => {
              const { label, Icon } = VIEW_LABELS[id];
              return <button key={id} type="button" aria-pressed={state.view === id} onClick={() => onView(id)}><Icon size={15} aria-hidden="true" /><span>{label}</span></button>;
            })}
          </div>
        </div>
      )}

      <div className="finish-group">
        <p className="finish-label">Light</p>
        <div className="finish-choices" role="group" aria-label="Time of day">
          {LIGHT_RIGS.map((rig) => {
            const Icon = RIG_ICONS[rig.id];
            return (
              <button key={rig.id} type="button" aria-pressed={state.light === rig.id} onClick={() => onChange({ ...state, light: rig.id })}>
                <Icon size={15} aria-hidden="true" /><span>{rig.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {info.lamps.length > 0 && (
        <div className="finish-group">
          <p className="finish-label">Lamps</p>
          <div className="finish-choices" role="group" aria-label="Lamps">
            {info.lamps.map((lamp) => (
              <button key={lamp.id} type="button" role="switch" aria-checked={state.lamps.includes(lamp.id)} data-lamp={lamp.id} onClick={() => onChange(toggleLamp(state, lamp.id))}>
                <Lamp size={15} aria-hidden="true" /><span>{lamp.label}</span>
              </button>
            ))}
          </div>
          {virtual && <p className="finish-hint">Virtual lamps: this model has no light fixtures, so positions are approximate.</p>}
        </div>
      )}

      {comparing && <p className="finish-hint" role="status">Showing the original finishes. Turn Compare off to keep editing.</p>}
      <div className="finish-slots">
        {panelSlots(info.profile).map((slot) => (
          <SlotCard key={slot.id} slot={slot} style={state.slots[slot.id] ?? {}} modelled={info.modelled[slot.id]} grouts={grouts}
            recorded={slot.id === 'bath-floor' || info.profile.showerSlots.includes(slot.id) ? recorded : undefined}
            disabled={comparing} onPatch={(patch) => onChange(setSlotStyle(state, slot.id, patch))} />
        ))}
      </div>

      <p className="finish-note">Preview only. These are not the room’s real finishes. Geometry, room dimensions and the unit record do not change.</p>
    </section>
  );
}
