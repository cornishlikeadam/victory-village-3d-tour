// What the Arrange panel says, and how far its buttons go. Pure, so the wording can be tested.
import { size } from '../fit/words.ts';
import type { Move, Problem } from './layout.ts';

/** One press: about 2 inches. With Shift, about a foot. */
export const NUDGE = 0.05;
export const NUDGE_FAR = 0.3;
export const TURN = Math.PI / 4;

/** Directions as they look on the plan, where up is -z. */
export const NUDGES = {
  left: { dx: -1, dz: 0 },
  right: { dx: 1, dz: 0 },
  up: { dx: 0, dz: -1 },
  down: { dx: 0, dz: 1 },
} as const;
export type Direction = keyof typeof NUDGES;
export const ARROWS: Partial<Record<string, Direction>> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };

export function nudged(move: Move, direction: Direction, by = NUDGE): Move {
  const { dx, dz } = NUDGES[direction];
  return { ...move, dx: move.dx + dx * by, dz: move.dz + dz * by };
}
export const turned = (move: Move, by: number): Move => ({ ...move, turn: move.turn + by });

/** A piece inside a sentence: "Bed, room C" becomes "the bed in room C", "Chair 2" becomes "chair 2". */
export function named(label: string): string {
  const [, piece, room, nth] = /^(.*), room ([A-Z])(?: (\d+))?$/.exec(label) ?? [];
  const name = piece ? `${piece}${nth ? ` ${nth}` : ''}` : label;
  const plain = name.charAt(0).toLowerCase() + name.slice(1);
  return `${/\d$/.test(name) ? '' : 'the '}${plain}${room ? ` in room ${room}` : ''}`;
}
const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** How far a piece is from where the model has it. Undefined when it has not moved. */
export function movedText({ dx, dz, turn }: Move): string | undefined {
  const inches = (metres: number) => Math.round(Math.abs(metres) / 0.0254);
  const parts: string[] = [];
  if (inches(dx)) parts.push(`${size(inches(dx))} ${dx < 0 ? 'left' : 'right'}`);
  if (inches(dz)) parts.push(`${size(inches(dz))} ${dz < 0 ? 'up' : 'down'}`);
  const degrees = Math.round((turn * 180) / Math.PI);
  const words = [
    parts.length ? `moved ${parts.join(' and ')}` : '',
    // Seen from above, a positive turn goes to the left.
    degrees ? `turned ${Math.abs(degrees)}°${Math.abs(degrees) === 180 ? '' : degrees > 0 ? ' left' : ' right'}` : '',
  ].filter(Boolean);
  return words.length ? `${sentence(words.join(', '))}.` : undefined;
}

/** The line under the buttons. A drag says one thing throughout, so a screen reader is not read every inch. */
export function stateText(piece: string | undefined, move: Move, { dragging = false, stuck = false } = {}): string {
  if (!piece) return 'No piece chosen.';
  if (stuck) return 'It can’t go any further that way.';
  return dragging ? `Moving ${named(piece)}…` : movedText(move) ?? 'Where the model has it.';
}

/** One line per overlap. A wall is many small boxes, so the same line can come up many times and is said once. */
export function problemLines(problems: Problem[], labelOf: (id: string) => string): string[] {
  return [...new Set(problems.map(({ id, kind, other }) => {
    const piece = sentence(named(labelOf(id)));
    if (kind === 'piece' && other !== undefined) return `${piece} overlaps ${named(labelOf(other))}.`;
    if (kind === 'fixed') return `${piece} overlaps a wall or something built in.`;
    return `${piece} goes past the edge of the floor.`;
  }))];
}
