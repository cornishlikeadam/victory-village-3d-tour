// "Ask the building": plain words in, a list of rooms out. It runs on this page
// with fixed rules, sends nothing anywhere, and says which words it did not follow.
import type { JourneyBuilding } from '../lib/journey.ts';
import type { RoomLight, RoomState } from './progress.ts';

export interface AskFacts {
  /** Room numbers with a repair that is not finished. */
  repairs: ReadonlySet<string>;
  /** Room ids with a captured walkthrough. */
  walkthroughs: ReadonlySet<string>;
}
export interface Asked {
  /** What was understood, in short words, in the order it is applied. */
  understood: string[];
  /** Words nothing was done with. */
  missed: string[];
  rooms: RoomLight[];
  /** A piece of furniture was counted, not just the rooms. */
  piece?: string;
}

const NUMBERS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, first: 1, second: 2, third: 3, fourth: 4, fifth: 5, ground: 1, '1st': 1, '2nd': 2, '3rd': 3, '4th': 4, '5th': 5 };
const value = (word: string) => NUMBERS[word] ?? Number(word);
const N = '(?:[1-9]|one|two|three|four|five)';
const TH = '(?:1st|2nd|3rd|4th|5th|ground|first|second|third|fourth|fifth)';
const JOIN = '(?:\\s*,\\s*(?:and\\s+|or\\s+)?|\\s+and\\s+|\\s+or\\s+|\\s*&\\s*)';
const SMALL = new Set(('a an the in on of at for to and or with that which who where what whats is are was be been has have had do does did still yet all any every each show me find list give '
  + 'please how many much number count room rooms door doors apartment apartments unit units building buildings village place places there it its their them this these those from by only just '
  + 'bed beds bedroom bedrooms my we i you can get see tell about left more so far now right').split(' '));

const PIECES: [RegExp, string][] = [
  [/\bdesk chairs?\b|\bdesk-chairs?\b/, 'desk chair'], [/\bdining chairs?\b/, 'dining chair'], [/\bdining tables?\b/, 'dining table'], [/\bcoffee tables?\b/, 'coffee table'],
  [/\bdesks?\b/, 'desk'], [/\bchairs?\b/, 'chair'], [/\b(?:wardrobes?|dressers?|closets?)\b/, 'wardrobe'], [/\b(?:sofas?|couch(?:es)?)\b/, 'sofa'], [/\barmchairs?\b/, 'armchair'], [/\b(?:bar ?stools?|stools?)\b/, 'stool'],
];

export function ask(question: string, rooms: RoomLight[], facts: AskFacts): Asked {
  let text = ` ${question.toLowerCase().replace(/[’`]/g, "'").replace(/[?!.]/g, ' ').replace(/\s+/g, ' ')} `;
  const understood: string[] = [];
  const tests: ((room: RoomLight) => boolean)[] = [];
  /** Use a phrase up, so its words are not read twice. */
  const take = (pattern: RegExp): RegExpExecArray[] => {
    const hits: RegExpExecArray[] = [];
    text = text.replace(new RegExp(pattern.source, 'g'), (...args) => { hits.push(args.slice(0, -2) as unknown as RegExpExecArray); return ' ; '; });
    return hits;
  };
  const keep = (words: string, test: (room: RoomLight) => boolean) => { understood.push(words); tests.push(test); };

  // Room numbers first: "2106" is a door, not a floor or a count.
  const numbers = [...new Set(take(/\b(\d{4})\b/).map((m) => m[1]))];
  if (numbers.length) keep(numbers.map((n) => (rooms.some((r) => r.number === n) ? n : `${n} is not a room here`)).join(', '), (r) => numbers.includes(r.number));

  const buildings = [...new Set(take(/\b(sand|sail|surf)(?:'s)?\b/).map((m) => m[1]))] as JourneyBuilding[];
  if (buildings.length) keep(buildings.map((b) => b[0].toUpperCase() + b.slice(1)).join(' or '), (r) => buildings.includes(r.building));

  // Beds before floors, so "floor 3, 4 beds" is not floors 3 and 4.
  const beds = new Set(take(new RegExp(`\\b(${N})(?:\\s*(?:-|\\s)\\s*)?(?:bed(?:room)?s?|br|people|person|students?)\\b`)).map((m) => value(m[1])));
  const studio = take(/\bstudios?\b/).length > 0;
  const single = take(/\bsingles?\b/).length > 0;
  if (single) beds.add(1);
  if (beds.size || studio) {
    const names = [...[...beds].sort().map((n) => `${n} ${n === 1 ? 'bed' : 'beds'}`), ...(studio ? ['Studio'] : [])];
    keep(names.join(' or '), (r) => beds.has(r.beds) || (studio && r.layoutName === 'Studio'));
  }
  const baths = new Set(take(new RegExp(`\\b(${N})[\\s-]*(?:bath(?:room)?s?)\\b`)).map((m) => value(m[1])));
  if (baths.size) keep([...baths].map((n) => `${n} ${n === 1 ? 'bath' : 'baths'}`).join(' or '), (r) => baths.has(r.baths));

  const floors = new Set<number>();
  for (const m of take(new RegExp(`\\b(?:floors?|levels?|storey|story)\\s+(${N})\\s*(?:-|–|to|through)\\s*(${N})\\b`))) {
    const [from, to] = [value(m[1]), value(m[2])].sort();
    for (let f = from; f <= to; f += 1) floors.add(f);
  }
  for (const m of take(new RegExp(`\\b(?:floors?|levels?|storey|story)\\s+(${N}(?:${JOIN}${N})*)\\b`))) for (const word of m[1].match(new RegExp(N, 'g')) ?? []) floors.add(value(word));
  for (const m of take(new RegExp(`\\b(${TH}(?:${JOIN}${TH})*)\\s+(?:floors?|levels?|storey|story)\\b`))) for (const word of m[1].match(new RegExp(TH, 'g')) ?? []) floors.add(value(word));
  if (take(/\btop floors?\b/).length) {
    const top = (b: string) => Math.max(...rooms.filter((r) => r.building === b).map((r) => r.floor));
    keep('Top floor', (r) => r.floor === top(r.building));
  }
  if (floors.size) keep(`Floor ${[...floors].sort().join(' or ')}`, (r) => floors.has(r.floor));

  if (take(/\bcorners?\b/).length) keep('Corner', (r) => /corner/i.test(r.layoutName));

  const states: [RegExp, string, RoomState[]][] = [
    [/\b(?:not|never|isn't|aren't|hasn't been|haven't been|not been|without being)(?: been)?(?: yet)? (?:checked|visited|confirmed|verified|seen)\b|\bun-?(?:checked|confirmed|verified|visited)\b|\b(?:needs?|awaiting|waiting for|left to|still to|to) (?:a |be )?(?:check|checked|checking|visit|visited)\b/, 'Not checked in person', ['model', 'picture', 'plan', 'none']],
    [/\b(?:checked|visited|confirmed|verified)\b/, 'Checked in person', ['checked']],
    [/\bpictures? only\b|\bonly pictures?\b/, 'Pictures only', ['picture']],
    [/\bnothing(?: yet)?(?: on file)?\b/, 'Nothing yet', ['none']],
    [/\b(?:no|without|missing)(?: an?| its| their)?(?: 3d)? models?\b|\b(?:missing|empty|dark)\b/, 'No 3D model', ['picture', 'none']],
    [/\b(?:not|isn't|aren't) (?:finished|done|complete|ready)\b|\bunfinished\b/, 'Not finished', ['picture', 'plan', 'none']],
    [/\b(?:drawn|estimated?|estimates|red|from (?:the )?plans?|guess(?:es|ed)?)\b(?: from (?:the )?plans?\b)?/, 'Drawn from the plan', ['plan']],
    [/\b(?:finished|done|complete|completed|ready)\b(?: models?\b)?|\bwith (?:a )?(?:3d )?models?\b/, 'Model finished', ['model', 'checked']],
  ];
  for (const [pattern, words, wanted] of states) if (take(pattern).length) keep(words, (r) => wanted.includes(r.state));

  if (take(/\b(?:no|without)(?: any)?(?: open)? (?:repairs?|maintenance|problems?|issues?)\b/).length) keep('No open repairs', (r) => !facts.repairs.has(r.number));
  if (take(/\b(?:open )?(?:repairs?|maintenance|problems?|issues?|broken)\b/).length) keep('Open repairs on this device', (r) => facts.repairs.has(r.number));
  if (take(/\b(?:no|without)(?: an?)? (?:walk-?throughs?|scans?|tours?)\b/).length) keep('No walkthrough', (r) => !facts.walkthroughs.has(r.id));
  if (take(/\b(?:walk-?throughs?|scans?|scanned|tours?)\b/).length) keep('Has a walkthrough', (r) => facts.walkthroughs.has(r.id));

  let piece: string | undefined;
  for (const [pattern, name] of PIECES) if (take(pattern).length && !piece) piece = name;

  const missed = [...new Set(text.replace(/[^a-z0-9' -]/g, ' ').split(' ').map((w) => w.replace(/^['-]+|['-]+$/g, '')).filter((w) => w && !SMALL.has(w)))];
  const plain = /\b(?:all|every|rooms?|beds?)\b/.test(question.toLowerCase()) || Boolean(piece);
  return { understood, missed, rooms: tests.length || (plain && !missed.length) ? rooms.filter((r) => tests.every((t) => t(r))) : [], ...(piece ? { piece } : {}) };
}

export const EXAMPLES = ['4-bed rooms on floor 3 not checked yet', 'Corner rooms in Sand', 'Studios in Surf', 'Which rooms have no model', 'Rooms with open repairs'];
