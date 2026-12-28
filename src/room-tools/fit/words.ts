// What the panel says. Pure, so the wording can be tested.
import type { Verdict } from './grid.ts';

export const METRES = 0.0254;

/** Inches as feet and inches, to the half inch: 46.5 → 3′ 10.5″. */
export function size(inches: number): string {
  const half = Math.round(inches * 2) / 2;
  const feet = Math.floor(half / 12), rest = half - feet * 12;
  if (!feet) return `${rest}″`;
  return rest ? `${feet}′ ${rest}″` : `${feet}′`;
}
const spoken = (metres: number) => size(Math.round(metres / METRES));
export const squareFeet = (m2: number) => Math.max(1, Math.round(m2 * 10.7639));

export function verdictText({ fits, reason, amount = 0 }: Verdict): string {
  if (fits) return 'Clear on every side, and people can still walk in from the front door.';
  switch (reason) {
    case 'outside': return 'It goes past the edge of the floor.';
    case 'wall': return 'It overlaps a wall.';
    case 'door': return 'It is in the way of a door.';
    case 'thing': return 'It overlaps something already in the room.';
    case 'tall': return `It is too tall for this spot. There is about ${spoken(amount)} of clear height.`;
    case 'entry': return 'It blocks the front door.';
    default: return `It blocks the walk from the front door. About ${squareFeet(amount)} square feet would be cut off.`;
  }
}

export const LIMIT = { min: 1, max: 240 };
/** A typed size in inches, or null when it cannot be used. */
export function typedSize(text: string): number | null {
  const value = Number(text.trim().replace(',', '.'));
  return text.trim() && Number.isFinite(value) && value >= LIMIT.min && value <= LIMIT.max ? value : null;
}
