// Finish studio controls. The 3D room lives in TowerStage; this panel only
// edits the FinishState that stage applies to the real GLB materials.
import { Cloud, Moon, MoonStar, RotateCcw, Sun, Sunrise, Sunset } from 'lucide-react';
import {
  FINISH_LABELS, FINISH_SLOTS, LIGHT_RIGS,
  type FinishLevel, type FinishState, type LightRigId, type SurfaceKind, type TilePattern,
} from '../lib/finishStudio';

const RIG_ICONS: Record<LightRigId, typeof Sun> = {
  morning: Sunrise, noon: Sun, cloudy: Cloud, sunset: Sunset, dusk: Moon, night: MoonStar,
};

const SURFACE_LABELS: Record<SurfaceKind, string> = {
  wall: 'Wall paint', 'wood-floor': 'LVP', 'bath-floor': 'Stone LVP', tile: 'Tile',
  counter: 'Counter', joinery: 'Joinery', window: 'Glass',
};

const LEVELS: FinishLevel[] = ['matte', 'satin', 'gloss'];
const PATTERNS: { id: TilePattern; label: string }[] = [{ id: 'subway', label: 'Subway' }, { id: 'hex', label: 'Hex' }];

export function FinishPanel({ state, onChange, onReset, roomLabel }: {
  state: FinishState;
  onChange: (next: FinishState) => void;
  onReset: () => void;
  roomLabel: string;
}) {
  const setSlot = (id: string, patch: Partial<FinishState['slots'][string]>) =>
    onChange({ ...state, slots: { ...state.slots, [id]: { ...state.slots[id], ...patch } } });

  return (
    <section className="finish-studio" aria-labelledby="finish-heading" data-testid="finish-studio">
      <header className="finish-head">
        <div>
          <p className="finish-kicker">Live materials · real {roomLabel} model</p>
          <h4 id="finish-heading">Finish studio</h4>
        </div>
        <button type="button" className="finish-reset" onClick={onReset}><RotateCcw size={13} aria-hidden="true" /> Reset</button>
      </header>

      <div className="finish-group">
        <p className="finish-label">Light</p>
        <div className="finish-lights" role="group" aria-label="Light rig">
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

      <div className="finish-slots">
        {FINISH_SLOTS.map((slot) => {
          const style = state.slots[slot.id];
          return (
            <div className="finish-slot" key={slot.id}>
              <div className="finish-slot-head">
                <span className="finish-slot-label">{slot.label}</span>
                <span className="finish-slot-surface">{SURFACE_LABELS[slot.surface]}</span>
              </div>
              <div className="finish-swatches" role="group" aria-label={`${slot.label} colour`}>
                {slot.swatches.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    className="finish-swatch"
                    style={{ '--swatch': hex } as React.CSSProperties}
                    aria-label={`${slot.label} ${hex}`}
                    aria-pressed={style.hex === hex}
                    onClick={() => setSlot(slot.id, { hex })}
                  />
                ))}
              </div>
              <div className="finish-levels" role="group" aria-label={`${slot.label} finish`}>
                {LEVELS.map((level) => (
                  <button key={level} type="button" aria-pressed={style.finish === level} onClick={() => setSlot(slot.id, { finish: level })}>
                    {FINISH_LABELS[level]}
                  </button>
                ))}
              </div>
              {slot.surface === 'tile' && (
                <div className="finish-pattern" role="group" aria-label="Tile pattern">
                  {PATTERNS.map((pattern) => (
                    <button key={pattern.id} type="button" aria-pressed={state.tile === pattern.id} onClick={() => onChange({ ...state, tile: pattern.id })}>
                      {pattern.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <p className="finish-note">Preview only. Colours sit on the real model’s materials; geometry, room dimensions and the unit record do not change.</p>
    </section>
  );
}
