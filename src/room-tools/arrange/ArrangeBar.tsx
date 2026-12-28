// The buttons on the picture while things can be moved, so nobody has to find the panel first.
import { Hand, Lock, LockOpen, RotateCcw, RotateCw, Undo2 } from 'lucide-react';
import { openHand, useHand } from '../hand/store';
import { moveOf } from './layout';
import { placePiece, setUnlocked, undoMove, useArrange } from './store';
import { TURN, turned } from './words';
import '../hand/hand.css';

export function ArrangeBar({ roomId }: { roomId: string }) {
  const { room, plan, layout, past, selected, unlocked } = useArrange();
  const { phase } = useHand();
  if (room !== roomId || !plan) return null;
  const turn = (by: number) => { if (selected) placePiece(selected, turned(moveOf(layout, selected), by)); };
  return (
    <div className="arrange-bar" role="group" aria-label="Move things">
      {selected && <>
        <button type="button" className="is-icon" aria-label="Turn left" onClick={() => turn(TURN)}><RotateCcw size={16} strokeWidth={1.5} aria-hidden="true" /></button>
        <button type="button" className="is-icon" aria-label="Turn right" onClick={() => turn(-TURN)}><RotateCw size={16} strokeWidth={1.5} aria-hidden="true" /></button>
      </>}
      <button type="button" className="is-icon" aria-label="Undo" disabled={!past.length} onClick={undoMove}><Undo2 size={16} strokeWidth={1.5} aria-hidden="true" /></button>
      <button type="button" aria-pressed={unlocked} onClick={() => setUnlocked(!unlocked)}>
        {unlocked ? <LockOpen size={16} strokeWidth={1.5} aria-hidden="true" /> : <Lock size={16} strokeWidth={1.5} aria-hidden="true" />}
        <span className="is-full">{unlocked ? 'Everything unlocked' : 'Unlock everything'}</span><span className="is-short">{unlocked ? 'Unlocked' : 'Unlock all'}</span>
      </button>
      {phase === 'off' && <button type="button" className="is-main" onClick={openHand}><Hand size={16} strokeWidth={1.5} aria-hidden="true" />Use my hand</button>}
    </div>
  );
}
