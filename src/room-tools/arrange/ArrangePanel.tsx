import { getResidentRoster, residentStore } from '../../lib/residentStore';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Hand, Link2, Lock, LockOpen, RotateCcw, RotateCw, TriangleAlert, Undo2 } from 'lucide-react';
import type { ToolContext } from '../contract';
import { findProblems, footprintCorners, hashWithLayout, moveOf, placeFootprint, type Footprint, type Layout, type Move } from './layout';
import { arrangeStore, dragPiece, endDrag, placePiece, isLoose, resetRoom, selectPiece, setUnlocked, undoMove, useArrange, type ArrangePlan } from './store';
import { isFixture } from './pieces';
import { ARROWS, NUDGE, NUDGE_FAR, TURN, named, nudged, problemLines, stateText, turned, type Direction } from './words';
import { openHand } from '../hand/store';
import './arrange.css';

const PAD: [Direction, typeof ArrowUp][] = [['up', ArrowUp], ['left', ArrowLeft], ['right', ArrowRight], ['down', ArrowDown]];
const SHOWN_PROBLEMS = 3;
/** How far beside a small piece a tap on the plan still counts, in metres. */
const NEAR = 0.4;

const shareUrl = () => {
  const { origin, pathname, search, hash } = window.location;
  return `${origin}${pathname}${search}${hashWithLayout(hash, arrangeStore.get().layout)}`;
};
const outline = (piece: Footprint) => footprintCorners(piece).map(({ x, z }) => `${x.toFixed(3)},${z.toFixed(3)}`).join(' ');

/** The piece under a tap, or the closest one. A chair wins over the table it stands under. */
function pieceAt(pieces: Footprint[], x: number, z: number): string | undefined {
  const reach = pieces.map((piece) => {
    const cos = Math.cos(piece.angle), sin = Math.sin(piece.angle), a = x - piece.x, b = z - piece.z;
    const away = Math.hypot(Math.max(0, Math.abs(a * cos - b * sin) - piece.hx), Math.max(0, Math.abs(a * sin + b * cos) - piece.hz));
    return { id: piece.id, away, area: piece.hx * piece.hz };
  }).filter(({ away }) => away <= NEAR);
  return reach.sort((p, q) => p.away - q.away || p.area - q.area)[0]?.id;
}

function ArrangeMap({ plan, unlocked, layout, selected, troubled, label }: { plan: ArrangePlan; unlocked: boolean; layout: Layout; selected?: string; troubled: Set<string>; label: string }) {
  const { minX, minZ, maxX, maxZ } = plan.bounds;
  const placed = useMemo(() => plan.pieces.map((piece) => placeFootprint(piece, moveOf(layout, piece.id))), [plan, layout]);
  const pick = (event: MouseEvent<SVGSVGElement>) => {
    const inverse = event.currentTarget.getScreenCTM()?.inverse();
    if (!inverse) return;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(inverse);
    selectPiece(pieceAt(placed.filter(({ id }) => unlocked || !isFixture(id)), point.x, point.y));
  };
  const drawn = [...placed].sort((a, b) => Number(a.id === selected) - Number(b.id === selected) || b.hx * b.hz - a.hx * a.hz);
  return (
    <svg className="arrange-map" viewBox={`${minX - 0.15} ${minZ - 0.15} ${maxX - minX + 0.3} ${maxZ - minZ + 0.3}`} role="group" aria-label={label} tabIndex={0} onClick={pick}>
      <rect className="arrange-floor" x={minX} y={minZ} width={maxX - minX} height={maxZ - minZ} />
      {plan.fixed.map((thing) => <polygon key={thing.id} className="arrange-fixed" points={outline(thing)} />)}
      {drawn.map((piece) => <polygon key={piece.id} className={unlocked || !isFixture(piece.id) ? 'arrange-piece' : 'arrange-fixed'} data-selected={piece.id === selected ? '' : undefined} data-trouble={troubled.has(piece.id) ? '' : undefined} points={outline(piece)} />)}
    </svg>
  );
}

export default function ArrangePanel({ roomId, estimate }: ToolContext) {
  const { room, plan: stored, layout, past, selected, before, fromLink, unsaved, unlocked } = useArrange();
  const plan = room === roomId ? stored : undefined;
  const loose = plan?.pieces.filter((p) => isLoose(p, { unlocked })) ?? [];
  const piece = plan?.pieces.find(({ id }) => id === selected);
  // Both are remembered with what they were true of, so they lapse by themselves at the next change.
  const [stuckAt, setStuckAt] = useState<{ past: Layout[]; id?: string }>();
  const stuck = stuckAt?.past === past && stuckAt.id === selected;
  const [copyNote, setCopy] = useState<{ how: 'done' | 'manual'; layout: Layout }>();
  const copied = copyNote?.layout === layout ? copyNote.how : 'idle';
  const manual = useRef<HTMLInputElement>(null);
  const holding = useRef(false);

  const problems = useMemo(() => (plan ? findProblems(plan, layout) : []), [plan, layout]);
  const troubled = useMemo(() => new Set(problems.flatMap(({ id, other }) => (other ? [id, other] : [id]))), [problems]);
  const lines = useMemo(() => problemLines(problems, (id) => plan?.pieces.find((p) => p.id === id)?.label ?? 'Piece'), [plan, problems]);

  useEffect(() => { if (copied === 'manual') manual.current?.select(); }, [copied]);
  const release = () => {
    if (!holding.current) return;
    holding.current = false;
    endDrag();
  };
  // A key can still be down when the tool closes.
  useEffect(() => release, []);

  /** `held` keeps a key that is held down as one undo step. */
  const change = (next: (move: Move) => Move, held = false) => {
    if (!piece) return;
    const was = arrangeStore.get().layout;
    if (held) { holding.current = true; dragPiece(piece.id, next(moveOf(was, piece.id))); }
    else { release(); placePiece(piece.id, next(moveOf(was, piece.id))); }
    const now = arrangeStore.get().layout;
    const a = moveOf(was, piece.id), b = moveOf(now, piece.id);
    const still = Math.abs(a.dx - b.dx) < 1e-6 && Math.abs(a.dz - b.dz) < 1e-6 && a.turn === b.turn;
    setStuckAt(still ? { past: arrangeStore.get().past, id: piece.id } : undefined);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (!piece || event.metaKey || event.ctrlKey || event.altKey) return;
    const direction = ARROWS[event.key];
    if (direction) {
      event.preventDefault();
      change((move) => nudged(move, direction, event.shiftKey ? NUDGE_FAR : NUDGE), event.repeat);
    } else if (event.key.toLowerCase() === 'r' && !event.repeat) {
      event.preventDefault();
      change((move) => turned(move, event.shiftKey ? TURN : -TURN));
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl());
      setCopy({ how: 'done', layout });
    } catch {
      // Clipboard access is blocked on plain http and in some in-app browsers.
      setCopy({ how: 'manual', layout });
    }
  };

  const changed = Object.keys(layout).length > 0;
  return (
    <div className="tool-stack arrange-tool">
      <h5>Arrange the room</h5>
      {!plan ? <p role="status">Reading the room model…</p>
        : !plan.pieces.length ? <p role="status">Nothing in this room can be moved. Its model has no separate furniture.</p>
        : <>
          <p>Drag a piece in the 3D room, or choose one here and use the arrows. If a wall hides it, turn the room, or choose it here and drag its outline.</p>
          <div className="arrange-pair">
            <button type="button" className="tool-button" aria-pressed={unlocked} onClick={() => setUnlocked(!unlocked)}>{unlocked ? <LockOpen size={16} strokeWidth={1.5} aria-hidden="true" /> : <Lock size={16} strokeWidth={1.5} aria-hidden="true" />}{unlocked ? 'All unlocked' : 'Unlock all'}</button>
            <button type="button" className="tool-button is-main" onClick={openHand}><Hand size={16} strokeWidth={1.5} aria-hidden="true" />Use my hand</button>
          </div>
          <p>{unlocked ? 'The kitchen and bathroom can be moved as well. Lock them again and they stay where you left them.' : 'Unlock all to move the kitchen and bathroom too. Only the walls, doors and windows stay fixed.'}</p>
          <label>Piece
            <select value={piece?.id ?? ''} onChange={(event) => selectPiece(event.target.value || undefined)}>
              <option value="">Choose a piece</option>
              {loose.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <div className="arrange-place" onKeyDown={onKeyDown} onKeyUp={release} onBlur={release}>
            <ArrangeMap plan={plan} unlocked={unlocked} layout={layout} selected={piece?.id} troubled={troubled}
              label={piece ? `Floor plan. Arrow keys move ${named(piece.label)}, R turns it.` : 'Floor plan. Choose a piece to move it with the arrow keys.'} />
            <div className="arrange-pad" role="group" aria-label={piece ? `Move ${named(piece.label)}` : 'Move the piece'}>
              {PAD.map(([direction, Icon]) => (
                <button key={direction} type="button" className="tool-button" data-to={direction} aria-label={`Move ${direction} on the plan`} disabled={!piece} onClick={() => change((move) => nudged(move, direction))}>
                  <Icon size={18} strokeWidth={1.5} aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>
          <div className="arrange-pair">
            <button type="button" className="tool-button" disabled={!piece} onClick={() => change((move) => turned(move, TURN))}><RotateCcw size={16} strokeWidth={1.5} aria-hidden="true" />Turn left</button>
            <button type="button" className="tool-button" disabled={!piece} onClick={() => change((move) => turned(move, -TURN))}><RotateCw size={16} strokeWidth={1.5} aria-hidden="true" />Turn right</button>
          </div>
          <div className="arrange-state" role="status">
            <p>{stateText(piece?.label, moveOf(layout, piece?.id ?? ''), { dragging: Boolean(before), stuck })}</p>
            {lines.length > 0 && (
              <div className="arrange-warning">
                <TriangleAlert size={16} strokeWidth={1.5} aria-hidden="true" />
                <ul>
                  {lines.slice(0, SHOWN_PROBLEMS).map((line) => <li key={line}>{line}</li>)}
                  {lines.length > SHOWN_PROBLEMS && <li>And {lines.length - SHOWN_PROBLEMS} more.</li>}
                </ul>
              </div>
            )}
          </div>
          <div className="tool-actions">
            <button type="button" className="tool-button" disabled={!past.length} onClick={undoMove}><Undo2 size={16} strokeWidth={1.5} aria-hidden="true" />Undo</button>
            <button type="button" className="tool-button" disabled={!changed} onClick={resetRoom}>Reset room</button>
            <button type="button" className="tool-button" onClick={() => void copy()}><Link2 size={16} strokeWidth={1.5} aria-hidden="true" />{copied === 'done' ? 'Link copied' : 'Copy link'}</button>
            <button type="button" className="tool-button" onClick={() => {
              const roommates = getResidentRoster().filter((r) => r.roomId === roomId);
              if (!roommates.length) return;
              residentStore.openComposer('sms', {
                seedIds: roommates.map((r) => r.id), replace: true, roomId,
                draft: { subject: 'Furniture layout proposal', body: `What do you think of this furniture layout? ${shareUrl()}` },
              });
            }}>Text layout to roommates</button>
            <span className="sr-only" role="status">{copied === 'done' ? 'Link copied' : copied === 'manual' ? 'Copy the selected link' : ''}</span>
          </div>
          {copied === 'manual' && <input ref={manual} className="arrange-link" readOnly value={shareUrl()} aria-label="Link to this layout" />}
          {fromLink && <p role="status">This layout came from a link. Move something to keep it on this device.{past.length > 0 && ' Undo goes back to the layout you had here.'}</p>}
          {unsaved && <p role="status">This device could not save your layout. It will be lost when you close the page.</p>}
        </>}
      <p className="tool-note">
        {estimate && <><strong>Estimate.</strong> This room and its furniture are drawn from the floor plan. </>}
        Only the picture changes. Your layout stays on this device unless you share the link. Measure the real room before moving anything.
      </p>
    </div>
  );
}
