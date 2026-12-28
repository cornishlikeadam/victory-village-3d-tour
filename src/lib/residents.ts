// Deterministic hypothetical resident roster for all 295 Victory Village units.
// Uses @scad-demo.edu emails and 912-555-xxxx fictional numbers (matching src/ops/seed.ts)
// so no real student PII is stored and native mailto:/sms: links are always safe.
import { BUILDING_NAMES, type JourneyBuilding } from './journey.ts';
import type { Unit } from '../pad/directory.ts';

export interface ResidentRecord {
  id: string;
  roomId: string;
  roomNumber: string;
  building: JourneyBuilding;
  floor: number;
  bedIndex: number;
  bedLabel: string;
  name: string;
  major: string;
  year: 'Fr' | 'So' | 'Jr' | 'Sr';
  email: string;
  phone: string;
  custom?: boolean;
}

export interface ResidentEdit {
  name?: string;
  email?: string;
  phone?: string;
  major?: string;
}

export type OutreachChannel = 'email' | 'sms';
export type OutreachScopeKind = 'custom' | 'room' | 'floor' | 'building' | 'campus';

export interface OutreachLogEntry {
  id: string;
  channel: OutreachChannel;
  scopeLabel: string;
  recipientCount: number;
  roomCount: number;
  subject: string;
  body: string;
  sampleRecipients: string[];
  createdAt: string;
}

const FIRST_NAMES = [
  'Aiden', 'Amara', 'Aria', 'Asher', 'Camila', 'Caleb', 'Chloe', 'Darius',
  'Elena', 'Eli', 'Ezra', 'Fatima', 'Gabriel', 'Gianna', 'Hannah', 'Imani',
  'Isaac', 'Jade', 'Jalen', 'Jasmine', 'Jonah', 'Kai', 'Keira', 'Kenji',
  'Kieran', 'Layla', 'Leo', 'Liam', 'Lucia', 'Malik', 'Mateo', 'Maya',
  'Micah', 'Mila', 'Nadia', 'Naomi', 'Nico', 'Noah', 'Nora', 'Oliver',
  'Owen', 'Priya', 'Quinn', 'Rafael', 'Riley', 'Rowan', 'Ruby', 'Sana',
  'Sasha', 'Sebastian', 'Sienna', 'Simone', 'Sofia', 'Soren', 'Talia', 'Theo',
  'Tobias', 'Valentina', 'Wesley', 'Xavier', 'Yara', 'Zane', 'Zara', 'Zoe',
] as const;

const LAST_NAMES = [
  'Alvarez', 'Bennett', 'Brooks', 'Callahan', 'Castillo', 'Chang', 'Chen', 'Coleman',
  'Cruz', 'Delgado', 'Diaz', 'Ellis', 'flores', 'Foster', 'Garcia', 'Gomez',
  'Grant', 'Griffin', 'Gupta', 'hall', 'Harper', 'Hayes', 'henderson', 'Holland',
  'Howard', 'Hughes', 'Ibrahim', 'Jensen', 'Jimenez', 'Jordan', 'Kapoor', 'Keller',
  'Kim', 'Kowalski', 'Kumar', 'Lambert', 'Lawson', 'Lee', 'Lewis', 'Lin',
  'Lopez', 'Mercer', 'Molina', 'Monroe', 'Morales', 'Moreno', 'Murphy', 'Nakamura',
  'Nguyen', 'okafor', 'Ortiz', 'Owens', 'Park', 'Patel', 'Perez', 'Perry',
  'Powell', 'price', 'Quinn', 'Ramirez', 'Reed', 'Reyes', 'Rivera', 'Ross',
  'Russell', 'Salazar', 'Sanchez', 'Santos', 'Shah', 'Shaw', 'Silva', 'Singh',
  'Snyder', 'Soto', 'Sullivan', 'Takahashi', 'Taylor', 'Thomas', 'Torres', 'Tran',
  'Turner', 'Vargas', 'Vasquez', 'Vega', 'Walker', 'Walsh', 'Wang', 'Ward',
  'Webb', 'Wells', 'West', 'Woods', 'Wright', 'Yang', 'Young', 'Zhang',
] as const;

const MAJORS = [
  'Animation', 'Illustration', 'Industrial Design', 'Architecture',
  'Film & Television', 'Graphic Design', 'Sequential Art', 'Game Development',
  'Interior Design', 'Motion Media', 'UX Design', 'Fashion',
  'Photography', 'Visual Effects', 'Sound Design', 'Advertising',
] as const;

const YEARS: ReadonlyArray<ResidentRecord['year']> = ['Fr', 'So', 'Jr', 'Sr'];
const BED_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'] as const;

const capWord = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function hashSeed(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Safe fictional 912-555-xxxx number (avoids 1212 directory assistance and 4334). */
function makeDemoPhone(ordinal: number): string {
  let line = 2000 + (ordinal % 7800);
  if (line === 4334) line = 4335;
  return `912-555-${String(line).padStart(4, '0')}`;
}

/** Build the deterministic hypothetical roster across all units, overlaid with any local edits. */
export function buildResidentRoster(
  units: ReadonlyArray<Pick<Unit, 'id' | 'number' | 'building' | 'floor' | 'beds' | 'layoutName'>>,
  edits: Record<string, ResidentEdit> = {},
): ResidentRecord[] {
  const out: ResidentRecord[] = [];
  let ordinal = 0;
  for (const unit of units) {
    const count = Math.max(1, unit.beds);
    const usedFirst = new Set<number>();
    const usedLast = new Set<number>();
    for (let b = 0; b < count; b++) {
      const letter = BED_LETTERS[b] ?? String(b + 1);
      const id = `res-${unit.id}-${letter.toLowerCase()}`;
      const h1 = hashSeed(`${unit.id}:first:${b}`);
      const h2 = hashSeed(`${unit.id}:last:${b}`);
      const h3 = hashSeed(`${unit.id}:meta:${b}`);

      let fi = h1 % FIRST_NAMES.length;
      while (usedFirst.has(fi)) fi = (fi + 7) % FIRST_NAMES.length;
      usedFirst.add(fi);

      let li = h2 % LAST_NAMES.length;
      while (usedLast.has(li)) li = (li + 11) % LAST_NAMES.length;
      usedLast.add(li);

      const first = FIRST_NAMES[fi];
      const last = capWord(LAST_NAMES[li]);
      const baseName = `${first} ${last}`;
      const slug = `${first[0].toLowerCase()}${last.toLowerCase().replace(/[^a-z]/g, '')}${unit.number}${letter.toLowerCase()}`;
      const baseEmail = `${slug}@scad-demo.edu`;
      const basePhone = makeDemoPhone(ordinal * 7 + (h3 % 5));
      const baseMajor = MAJORS[h3 % MAJORS.length];
      const year = unit.building === 'sand' ? YEARS[h3 % 2] : YEARS[1 + (h3 % 3)];
      const bedLabel = count === 1 && /Studio/i.test(unit.layoutName) ? 'Studio' : `Bed ${letter}`;
      const override = edits[id];

      out.push({
        id,
        roomId: unit.id,
        roomNumber: unit.number,
        building: unit.building,
        floor: unit.floor,
        bedIndex: b,
        bedLabel,
        name: override?.name?.trim() || baseName,
        major: override?.major?.trim() || baseMajor,
        year,
        email: override?.email?.trim() || baseEmail,
        phone: override?.phone?.trim() || basePhone,
        ...(override ? { custom: true } : {}),
      });
      ordinal += 1;
    }
  }
  return out;
}

export function filterResidents(
  roster: ReadonlyArray<ResidentRecord>,
  filter: { building?: JourneyBuilding | 'all'; floor?: number | 'all'; roomId?: string; roomNumber?: string; query?: string },
): ResidentRecord[] {
  const q = (filter.query ?? '').trim().toLowerCase();
  return roster.filter((r) => {
    if (filter.building && filter.building !== 'all' && r.building !== filter.building) return false;
    if (filter.floor !== undefined && filter.floor !== 'all' && r.floor !== filter.floor) return false;
    if (filter.roomId && r.roomId !== filter.roomId) return false;
    if (filter.roomNumber && r.roomNumber !== filter.roomNumber) return false;
    if (!q) return true;
    return `${r.name} ${r.roomNumber} ${BUILDING_NAMES[r.building]} floor ${r.floor} ${r.bedLabel} ${r.email} ${r.phone} ${r.major}`.toLowerCase().includes(q);
  });
}

/** Describe a set of selected residents in natural housing words ("Sail 2106", "Sail Floor 2", "All Sail", etc.). */
export function describeRecipientScope(
  selected: ReadonlyArray<ResidentRecord>,
  all: ReadonlyArray<ResidentRecord>,
): { kind: OutreachScopeKind; label: string; roomCount: number; buildings: JourneyBuilding[]; floors: number[]; rooms: string[] } {
  const rooms = [...new Set(selected.map((r) => r.roomNumber))];
  const buildings = [...new Set(selected.map((r) => r.building))];
  const floors = [...new Set(selected.map((r) => r.floor))].sort((a, b) => a - b);
  if (!selected.length) {
    return { kind: 'custom', label: 'No residents selected', roomCount: 0, buildings: [], floors: [], rooms: [] };
  }
  if (selected.length === all.length && all.length > 0) {
    return { kind: 'campus', label: 'All Victory Village halls', roomCount: rooms.length, buildings, floors, rooms };
  }
  if (buildings.length === 1) {
    const b = buildings[0];
    const bName = BUILDING_NAMES[b];
    const inBuilding = all.filter((r) => r.building === b);
    if (selected.length === inBuilding.length) {
      return { kind: 'building', label: `All ${bName} Hall`, roomCount: rooms.length, buildings, floors, rooms };
    }
    if (floors.length === 1) {
      const f = floors[0];
      const onFloor = inBuilding.filter((r) => r.floor === f);
      if (selected.length === onFloor.length) {
        return { kind: 'floor', label: `${bName} Floor ${f}`, roomCount: rooms.length, buildings, floors, rooms };
      }
    }
    if (rooms.length === 1) {
      const inRoom = inBuilding.filter((r) => r.roomNumber === rooms[0]);
      if (selected.length === inRoom.length) {
        return { kind: 'room', label: `${bName} ${rooms[0]}`, roomCount: 1, buildings, floors, rooms };
      }
      return { kind: 'custom', label: `${bName} ${rooms[0]} (${selected.length} of ${inRoom.length})`, roomCount: 1, buildings, floors, rooms };
    }
  }
  return {
    kind: 'custom',
    label: `${selected.length} resident${selected.length === 1 ? '' : 's'} across ${rooms.length} room${rooms.length === 1 ? '' : 's'}`,
    roomCount: rooms.length,
    buildings,
    floors,
    rooms,
  };
}

/** Build a safe native mailto: or sms: URI; caps oversized recipient lists so browser URI limits never break. */
export function buildNativeOutreachHref(
  channel: OutreachChannel,
  recipients: ReadonlyArray<ResidentRecord>,
  subject: string,
  body: string,
  maxInlineRecipients = 45,
): { href: string; truncated: boolean; inlineCount: number } {
  const slice = recipients.slice(0, maxInlineRecipients);
  const truncated = recipients.length > slice.length;
  if (channel === 'email') {
    const list = slice.map((r) => r.email).join(',');
    const params = new URLSearchParams();
    if (recipients.length > 1 && list) params.set('bcc', list);
    if (subject.trim()) params.set('subject', subject.trim());
    if (body.trim()) params.set('body', body.trim());
    const to = recipients.length === 1 ? recipients[0].email : '';
    const qs = params.toString().replace(/\+/g, '%20');
    return { href: `mailto:${to}${qs ? `?${qs}` : ''}`, truncated, inlineCount: slice.length };
  }
  const phones = slice.map((r) => r.phone.replace(/[^0-9+]/g, '')).join(',');
  const encodedBody = encodeURIComponent(body.trim());
  const href = phones
    ? `sms:${phones}${encodedBody ? `?body=${encodedBody}` : ''}`
    : `sms:${encodedBody ? `?body=${encodedBody}` : ''}`;
  return { href, truncated, inlineCount: slice.length };
}

/** A mixed group's label is a count ("16 residents across 4 rooms"), which is not a way to greet people. */
const greet = (scope: string) => (/resident/i.test(scope) ? 'everyone' : `${scope} residents`);

export const OUTREACH_TEMPLATES: ReadonlyArray<{
  id: string;
  label: string;
  subject: (scopeLabel: string) => string;
  body: (scopeLabel: string) => string;
}> = [
  {
    id: 'maint-window',
    label: 'Maintenance visit',
    subject: (scope) => `Maintenance visit notice — ${scope}`,
    body: (scope) => `Hi ${greet(scope)}, Victory Village maintenance will be doing a quick scheduled check today between 2:00 PM and 4:00 PM. Reply if you need a different window.`,
  },
  {
    id: 'floor-huddle',
    label: 'Floor meeting',
    subject: (scope) => `Quick community check-in — ${scope}`,
    body: (scope) => `Hey ${/resident/i.test(scope) ? 'everyone' : scope}! Join your RA and SCADhome Mentor in the floor lounge tonight at 7:30 PM for snacks, turn updates, and Q&A.`,
  },
  {
    id: 'packages',
    label: 'Front desk / packages',
    subject: (scope) => `Victory Front Desk pickup reminder — ${scope}`,
    body: (scope) => `Reminder for ${/resident/i.test(scope) ? 'everyone' : scope}: Victory Front Desk package pickup is open until 9:00 PM tonight. Please bring your SCAD ID.`,
  },
  {
    id: 'inspection',
    label: 'Health & safety check',
    subject: (scope) => `Routine room readiness check — ${scope}`,
    body: (scope) => `Hello ${greet(scope)}, RAs will complete brief health & safety walkthroughs tomorrow between 11:00 AM and 3:00 PM. Please make sure walkways and vents are clear.`,
  },
];
