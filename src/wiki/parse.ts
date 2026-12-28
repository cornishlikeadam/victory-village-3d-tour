// Reads a plain question: what it is about, and which building, floor or room.
// Fixed rules, on this page. Nothing is sent anywhere.
import type { JourneyBuilding } from '../lib/journey.ts';

export type TopicId =
  | 'about' | 'similar' | 'compare' | 'count' | 'size' | 'furniture' | 'checks'
  | 'history' | 'repairs' | 'problems' | 'inspections' | 'duration' | 'money'
  | 'residents' | 'entries' | 'cameras'
  | 'shifts' | 'contacts' | 'person' | 'projects' | 'stock' | 'time' | 'messages' | 'surveys' | 'pages';
export type TopicGroup = 'Rooms' | 'Upkeep' | 'People and cameras' | 'Work';
export interface Topic { id: TopicId; label: string; group?: TopicGroup; /** Asked on its own, for the examples and buttons. */ ask: string }

/** The buttons, in the order they are shown. "person" and "pages" only come from what is typed. */
export const TOPICS: Topic[] = [
  { id: 'about', label: 'About a room', group: 'Rooms', ask: 'Tell me about it' },
  { id: 'similar', label: 'Similar rooms', group: 'Rooms', ask: 'Which rooms are similar?' },
  { id: 'compare', label: 'Compare rooms', group: 'Rooms', ask: 'Compare rooms' },
  { id: 'count', label: 'Count and list rooms', group: 'Rooms', ask: 'How many rooms are there?' },
  { id: 'size', label: 'Room sizes', group: 'Rooms', ask: 'How big are the rooms?' },
  { id: 'furniture', label: 'Furniture', group: 'Rooms', ask: 'How much furniture is there?' },
  { id: 'checks', label: 'Checked in person', group: 'Rooms', ask: 'What has been checked in person?' },
  { id: 'history', label: 'Full history', group: 'Upkeep', ask: 'What is the history?' },
  { id: 'repairs', label: 'Repairs to do', group: 'Upkeep', ask: 'What repairs still need doing?' },
  { id: 'problems', label: 'Past problems', group: 'Upkeep', ask: 'What problems have come up before?' },
  { id: 'inspections', label: 'Inspections', group: 'Upkeep', ask: 'What did inspections find?' },
  { id: 'duration', label: 'How long work takes', group: 'Upkeep', ask: 'How long does work take on average?' },
  { id: 'money', label: 'Costs and money owed', group: 'Upkeep', ask: 'What is owed?' },
  { id: 'residents', label: 'Who lives there', group: 'People and cameras', ask: 'Who stays here?' },
  { id: 'entries', label: 'People going in', group: 'People and cameras', ask: 'How many people went in?' },
  { id: 'cameras', label: 'Camera passes', group: 'People and cameras', ask: 'How many people passed the cameras?' },
  { id: 'shifts', label: 'Who is working', group: 'People and cameras', ask: 'Who is working today?' },
  { id: 'contacts', label: 'Who to call', group: 'People and cameras', ask: 'Who do I call?' },
  { id: 'projects', label: 'Projects', group: 'Work', ask: 'How are the projects going?' },
  { id: 'stock', label: 'Parts and stock', group: 'Work', ask: 'What parts are running low?' },
  { id: 'time', label: 'Hours worked', group: 'Work', ask: 'How many hours were worked?' },
  { id: 'messages', label: 'Team messages', group: 'Work', ask: 'What was said in chat?' },
  { id: 'surveys', label: 'Survey answers', group: 'Work', ask: 'What do the surveys say?' },
];
export const EXAMPLES = [
  'Which rooms are similar to 3307?',
  'What maintenance problems has 2203 had?',
  'What is the history of 3307?',
  'Who stays in 2106?',
  'How many times has somebody walked past camera one?',
  'How many people went into Surf?',
  'What repairs need doing in Sail, and who do I call?',
  'Who owes something?',
  'How long does a project take on average?',
  'Compare 1102 and 2106',
  'How many beds are on Surf floor 3?',
  'What parts are running low?',
];

/** What a word points at, and how strongly. The strongest topic in each part of a question wins. */
const SIGNS: [TopicId, RegExp, number][] = [
  ['compare', /\bcompar\w*|\bversus\b|\bvs\b|\bdifferen(?:ce|t)\b/, 6],
  ['similar', /\bsimilar\w*|\balike\b|\bsame (?:as|layout|kind|room|plan)\b|\blike (?:room )?(?:\d{4}|this|it|that)\b|\bmatch(?:es|ing)? (?:room )?\d{4}\b|\bidentical\b|\bmirror/, 6],
  ['history', /\bhistor(?:y|ies)\b|\bhappened\b|\btimeline\b|\beverything\b|\bpast\b/, 4],
  ['problems', /\b(?:maintenance|repairs?|problems?|issues?)\b[^?]*\b(?:histor\w*|before|past|had|ever|again|usual\w*|common|most|recurring|repeat\w*)\b|\b(?:histor\w*|past|previous|recurring|common|usual|repeat\w*|most)\b[^?]*\b(?:maintenance|repairs?|problems?|issues?)\b/, 9],
  ['problems', /\bproblems?\b|\bissues?\b/, 3],
  ['repairs', /\brepairs?\b|\bmaintenance\b|\bbroken\b|\bdamag\w*|\bfix(?:es|ed|ing)?\b|\bleak\w*|\bwork orders?\b/, 4],
  ['repairs', /\b(?:needs?|to do|todo|open|left|outstanding|urgent|waiting)\b/, 1],
  ['inspections', /\binspect\w*|\bmove[- ]?(?:in|out)\b|\bready for\b|\bon hold\b|\btouch[- ]?ups?\b/, 6],
  ['duration', /\bhow long\b|\btakes?\b[^?]*\b(?:average|finish|complete)\b|\baverage\b[^?]*\b(?:time|days?|project|repair|complet\w*)\b|\bturnaround\b|\bresponse time\b/, 7],
  ['money', /\bow(?:e|es|ed|ing)\b|\bdebts?\b|\bcosts?\b|\bmoney\b|\bcharg\w*|\bpa(?:y|id|yments?)\b|\bspen[dt]\w*|\bbills?\b|\bbudget\w*|\bledger\b|\bfines?\b|\bbalance\b|\bexpens\w*|\$/, 6],
  ['residents', /\bwho\b[^?]*\b(?:stays?|staying|lives?|living|resides?|sleeps?|assigned)\b|\bresidents?\b|\boccup\w*|\broommates?\b|\btenants?\b|\bwhose room\b|\bstudents? (?:in|live|stay)\b/, 6],
  ['entries', /\b(?:enter\w*|entr(?:y|ies)|(?<!projects?(?: are| is)? )going in\w*|goes in\w*|went in\w*|come in\w*|came in\w*|walk\w* in(?:to)?|sign(?:ed)? in|check(?:ed)? in(?! person)|swip\w*|badge\w*|visitors?)\b/, 5],
  ['entries', /\bregister\w*/, 3],
  ['cameras', /\bcam(?:era)?s?\b|\bfootage\b|\bcctv\b/, 7],
  ['shifts', /\bshifts?\b|\bon duty\b|\bworking (?:today|now|tonight|tomorrow)\b|\bwho(?:'s| is| are)? (?:working|on)\b|\bschedul\w*|\brounds?\b|\bfront desk\b|\bswaps?\b/, 6],
  ['contacts', /\bcalls?\b|\bphone\b|\bemail\w*|\bcontacts?\b|\bvendors?\b|\breach\b|\bin charge\b|\bwho (?:fixes|handles|runs|manages)\b|\bmanagers?\b|\bdirectors?\b|\bon[- ]call\b/, 5],
  ['projects', /\bprojects?\b|\bmilestones?\b|\bdeadlines?\b|\bdue\b|\btasks?\b|\bsprint\b/, 4],
  ['stock', /\bstock\b|\binventory\b|\bparts?\b|\bsuppl(?:y|ies)\b|\breorder\b|\brunning (?:low|out)\b|\bfilters?\b|\bpaint\b|\bcaulk\b|\bspares?\b/, 5],
  ['time', /\bhours?\b|\btimesheets?\b|\btime (?:spent|tracked|tracking|logged)\b|\bminutes\b/, 5],
  ['messages', /\bmessages?\b|\bchat\w*|\bteamchat\b|\bsaid\b|\bannounce\w*|\bbroadcast\w*|\bchannels?\b|\bposted\b/, 5],
  ['surveys', /\bsurveys?\b|\bfeedback\b|\bratings?\b|\bsatisf\w*|\bhappy\b|\bcomplain\w*|\bopinions?\b/, 6],
  ['checks', /\b(?:un)?check(?:ed|ing|s)?\b|\bverif\w*|\bconfirm\w*|\bestimat\w*|\bvisited\b|\bfinished models?\b|\bprogress\b|\bfield\b/, 4],
  ['furniture', /\bfurniture\b|\bdesks?\b|\bchairs?\b|\bwardrobes?\b|\bdressers?\b|\bclosets?\b|\bsofas?\b|\bcouch(?:es)?\b|\btables?\b|\bnightstands?\b|\bstools?\b|\bmattress\w*|\bloveseats?\b|\barmchairs?\b/, 5],
  ['size', /\bsizes?\b|\bbig(?:ger|gest)?\b|\blarge(?:r|st)?\b|\bsmall(?:er|est)?\b|\bsquare (?:feet|foot|footage)\b|\bdimensions?\b|\bmeasure\w*|\bwid(?:e|th)\b|\blength\b/, 5],
  ['count', /\bhow many\b[^?]*\b(?:rooms?|beds?|baths?|bathrooms?|units?|apartments?|suites?|studios?|floors?|buildings?)\b|\b(?:list|which|show|find)\b[^?]*\b(?:rooms?|units?|apartments?|suites?|studios?)\b/, 4],
  ['about', /\babout\b|\blayouts?\b|\bbeds?\b|\bbath(?:room)?s?\b|\baddress\b|\bwhere is\b|\bwhat (?:kind|type)\b|\bdetails?\b|\binfo\w*/, 2],
  ['pages', /\bwiki\b|\bguides?\b|\bhandbook\b|\bnotes?\b|\bpolic(?:y|ies)\b|\brules?\b|\bspreadsheets?\b|\bdocuments?\b|\bpackages?\b/, 3],
];
/** Long words a hurried thumb gets wrong. */
const SPELL = ['maintenance', 'similar', 'history', 'camera', 'cameras', 'problem', 'problems', 'inspection', 'inspections', 'furniture', 'resident', 'residents', 'inventory', 'project', 'projects', 'repair', 'repairs', 'building', 'survey', 'surveys', 'compare', 'average', 'damage', 'damages', 'contact', 'schedule', 'message', 'messages', 'bathroom', 'bedroom', 'wardrobe', 'wardrobes', 'plumbing', 'electrical'];

export interface Place {
  buildings: JourneyBuilding[];
  floors: number[];
  rooms: string[];
}
export interface Part { topic?: TopicId; text: string; place: Place }
export interface Question {
  text: string;
  parts: Part[];
  /** Four digits that are no room here. */
  unknown: string[];
  /** The question names no place itself, so the last one was used. */
  carried: boolean;
  camera?: number;
  /** Only things on or after this day, as 2026-12-28. */
  since?: string;
  sinceWords?: string;
}
export const NOWHERE: Place = { buildings: [], floors: [], rooms: [] };
export const isNowhere = (p: Place) => !p.buildings.length && !p.floors.length && !p.rooms.length;
const uniq = <T,>(list: T[]) => [...new Set(list)];
const join = (a: Place, b: Place): Place => ({ buildings: uniq([...a.buildings, ...b.buildings]), floors: uniq([...a.floors, ...b.floors]).sort(), rooms: uniq([...a.rooms, ...b.rooms]) });

function oneSlip(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1 || a === b) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}
const NUMBERS: Record<string, string> = { one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', first: '1', second: '2', third: '3', fourth: '4', fifth: '5', ground: '1', '1st': '1', '2nd': '2', '3rd': '3', '4th': '4', '5th': '5' };
const WORDS = Object.keys(NUMBERS).join('|');
export function tidy(text: string): string {
  return text.toLowerCase().replace(/[’‘`]/g, "'").replace(/\s+/g, ' ').trim()
    .replace(new RegExp(`\\b(floors?|levels?|cam(?:era)?s?|number)(?: number)? (${WORDS})\\b`, 'g'), (_, a: string, b: string) => `${a} ${NUMBERS[b]}`)
    .replace(new RegExp(`\\b(${WORDS}) (floor|level|camera)\\b`, 'g'), (_, a: string, b: string) => `${b} ${NUMBERS[a]}`)
    .replace(/[a-z]{6,}/g, (word) => (SPELL.includes(word) ? word : SPELL.find((right) => oneSlip(word, right)) ?? word));
}
function placeIn(text: string, isRoom: (n: string) => boolean): { place: Place; unknown: string[] } {
  const numbers = uniq([...text.matchAll(/(?<![\d$.,-])(\d{4})(?![\d,-])/g)].map((m) => m[1]));
  const floors: number[] = [];
  for (const m of text.matchAll(/\b(?:floors?|levels?) (\d)(?:\s*(?:-|to|through)\s*(\d))?((?:\s*(?:,|and|or|&)\s*\d(?!\d))*)/g)) {
    const from = Number(m[1]), to = m[2] ? Number(m[2]) : from;
    for (let f = Math.min(from, to); f <= Math.max(from, to); f += 1) floors.push(f);
    for (const more of m[3].match(/\d/g) ?? []) floors.push(Number(more));
  }
  return {
    place: { buildings: uniq([...text.matchAll(/\b(sand|sail|surf)(?:'s)?\b/g)].map((m) => m[1] as JourneyBuilding)), floors: uniq(floors).sort(), rooms: numbers.filter(isRoom) },
    // A year is not a mistyped door.
    unknown: numbers.filter((n) => !isRoom(n) && !(/^20[2-3]\d$/.test(n) && new RegExp(`\\b(?:in|since|of|for|during|20\\d\\d-|[a-z]{3,9}) ${n}`).test(text) && !new RegExp(`\\b(?:rooms?|unit|apartment) ${n}`).test(text))),
  };
}
export function topicOf(text: string): TopicId | undefined {
  const score = new Map<TopicId, number>();
  for (const [id, sign, weight] of SIGNS) if (sign.test(text)) score.set(id, (score.get(id) ?? 0) + weight);
  return [...score].sort((a, b) => b[1] - a[1])[0]?.[0];
}
const day = (date: Date) => date.toISOString().slice(0, 10);
function sinceIn(text: string, today: string): { since?: string; sinceWords?: string } {
  const back = (days: number) => day(new Date(Date.parse(`${today}T12:00:00Z`) - days * 86_400_000));
  const last = /\b(?:last|past) (\d{1,3}) (day|week|month)s?\b/.exec(text);
  if (last) { const n = Number(last[1]); return { since: back(n * { day: 1, week: 7, month: 30 }[last[2] as 'day']), sinceWords: `the last ${n} ${last[2]}${n === 1 ? '' : 's'}` }; }
  if (/\byesterday\b/.test(text)) return { since: back(1), sinceWords: 'yesterday and today' };
  if (/\b(?:this|past|last) week\b/.test(text)) return { since: back(7), sinceWords: 'the last 7 days' };
  if (/\b(?:this|past|last) month\b/.test(text)) return { since: back(30), sinceWords: 'the last 30 days' };
  return {};
}

export interface ReadWith { isRoom: (number: string) => boolean; today: string; last?: Question }
export function readQuestion(raw: string, { isRoom, today, last }: ReadWith): Question {
  const text = tidy(raw);
  const whole = placeIn(text, isRoom);
  const parts: Part[] = [];
  for (const piece of text.split(/\s*(?:[?;.!](?=\s|$)|,\s*(?:and\s+)?|\band\b|\balso\b|\bplus\b)\s*/).filter(Boolean)) {
    const topic = topicOf(piece), { place } = placeIn(piece, isRoom), before = parts[parts.length - 1];
    // "Sail and Surf" is one question about two places.
    if (before && !topic) { before.text += ` ${piece}`; before.place = join(before.place, place); continue; }
    if (before && (before.topic === topic || !before.topic)) { before.topic = topic; before.text += ` ${piece}`; before.place = join(before.place, place); continue; }
    parts.push({ topic, text: piece, place });
  }
  if (!parts.length) parts.push({ text, place: NOWHERE });
  // Cut in pieces a question can lose its meaning, so the whole is read when no piece says anything.
  if (parts.every((p) => !p.topic)) parts.splice(0, parts.length, { topic: topicOf(text), text, place: whole.place });
  const follows = /\b(?:it|its|that|this|there|here|same (?:room|one|floor|building)|the room|the building)\b|^(?:and|what about|how about|also|ok|then)\b/.test(text);
  const old = last?.parts[last.parts.length - 1];
  const carried = isNowhere(whole.place) && !whole.unknown.length && Boolean(old && !isNowhere(old.place)) && follows;
  for (const part of parts) if (isNowhere(part.place)) part.place = isNowhere(whole.place) && carried ? old!.place : whole.place;
  // "What about 2203?" asks the last question again, somewhere else.
  if (parts.length === 1 && (!parts[0].topic || /^(?:and |ok |then )*(?:what|how) about\b/.test(text)) && last && !isNowhere(whole.place) && text.split(' ').length <= 5) {
    return { text, unknown: whole.unknown, carried: false, camera: last.camera, since: last.since, sinceWords: last.sinceWords, parts: last.parts.map((p) => ({ ...p, place: whole.place })) };
  }
  const camera = /\bcam(?:era)?s? (?:number )?#?(\d{1,2})\b/.exec(text);
  return { text, parts, unknown: whole.unknown, carried, ...(camera ? { camera: Number(camera[1]) } : {}), ...sinceIn(text, today) };
}
