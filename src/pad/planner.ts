// Reads a plain request and decides which panels answer it. There is no
// language model behind this: it matches rooms, floors, buildings and topics
// against the hall records, works the numbers out, and says so when it cannot.
import { BUILDING_NAMES, towerHash, type JourneyBuilding } from '../lib/journey.ts';
import { BUILDING_IDS, plural, type Directory, type Unit } from './directory.ts';
import type { Focus, PanelKind, PanelSpec } from './state.ts';

export interface PlanStep { label: string; spec: PanelSpec }
/** The jobs logged on this device, so a question about work is answered from them. */
export interface OpenWork { jobs: Array<{ building: string; floor: number; roomId: string }>; sample: boolean }
export interface Plan { understood: boolean; answer: string; focus: Focus; steps: PlanStep[] }

const TOPICS: Array<{ kind: PanelKind; test: RegExp }> = [
  { kind: 'compare', test: /\bcompar\w*|\bversus\b|\bvs\b|\bdifference\b|\bside by side\b/ },
  { kind: 'rounds', test: /\brounds?\b|\bwalk (?:the )?(?:floor|hall|building)\b|\binspect\w*|\bwalking list\b/ },
  { kind: 'brief', test: /\bbrief\w*|\bmorning\b|\btoday\b|\breport\b|\bfirst\b|\bpriorit\w*/ },
  { kind: 'work', test: /\bwork\b|\bmaintenance\b|\brepairs?\b|\bjobs?\b|\bissues?\b|\bproblems?\b|\bfix\w*|\bbroken\b|\bleak\w*|\btasks?\b|\btickets?\b|\bplumbing\b|\bdispatch\b/ },
  { kind: 'sizes', test: /\bsizes?\b|\bbig\b|\bdimensions?\b|\bmeasure\w*|\bfits?\b|\bfurniture\b|\bcouch\w*|\bsofas?\b|\bdesks?\b|\bsquare f\w+|\bhow (?:wide|long)\b/ },
  { kind: 'plan', test: /\bfloor ?plans?\b|\bfloor ?maps?\b|\bplan\b(?! (?:my|our|out|the|a)\b)|\bmap\b/ },
  { kind: 'web', test: /\btowers?\b|\b3d\b|\boutside\b|\btour\b|\bwalk ?through\b|\binside\b|\bbuilding view\b/ },
  { kind: 'beds', test: /\bbeds by\b|\bcapacity\b|\bchart\b|\bhow many beds\b|\btotal beds\b|\bbed count\b/ },
  { kind: 'contacts', test: /\bcontacts?\b|\bvendors?\b|\bphonebook\b/ },
  { kind: 'projects', test: /\bprojects?\b|\bkanban\b/ },
  { kind: 'shifts', test: /\bshifts?\b|\bschedule\b|\bwho is working\b/ },
  { kind: 'comms', test: /\bteamchat\b|\bcomms\b|\bbroadcast\b/ },
  { kind: 'inventory', test: /\binventory\b|\bspare parts?\b|\bsupply\b|\bstock\b/ },
  { kind: 'cameras', test: /\bcameras?\b|\bcctv\b|\bfootage\b|\blive ?(?:stream|view|feed)s?\b|\bsecurity (?:view|camera)s?\b/ },
  { kind: 'note', test: /\bnote\b|\bwrite down\b|\bremind\w*/ },
];
const FLOOR_WORDS: Record<string, number> = { first: 1, ground: 1, second: 2, third: 3, fourth: 4, fifth: 5, top: -1 };

const NUMBER_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
const toNumber = (w: string) => NUMBER_WORDS[w] ?? Number(w);
// Things people will ask that this site holds no record of.
const NOT_KEPT = /\b(?:empty|vacan\w*|occup\w*|unoccupied|available|residents?|students?|people|roommates?|lives?|assigned|who|move[ -]?(?:in|out)s?)\b/;
const ACCESSIBLE = /\baccessib\w*|\bada\b|\bwheelchair\w*/;
const COUNTABLE = 'I can count rooms, beds, bathrooms, 3D models and open jobs, by building and floor.';
// Every word a count or a list may contain. Anything else is a condition that was
// not applied, so the total would be wrong.
const PLAIN = new Set(('how many much count number of are is there the a an in on at for to and or we i do does have has had got with without no each per by all total altogether across whole every any '
  + 'please show me us tell give list see view open find what whats which want need can you my our that this it its be exist here '
  + 'room rooms unit units apartment apartments suite suites studio studios corner bed beds bedroom bedrooms person bath baths bathroom bathrooms '
  + 'floor floors level levels fl story stories building buildings hall halls sand sail surf victory village tower towers top ground first second third fourth fifth '
  + 'one two three four five six 3d model models modeled modelled capacity chart').split(' '));
const WORK_WORDS = /\b(?:work|maintenance|repairs?|repairing|fix|fixing|fixed|broken|tasks?|tickets?|jobs?|issues?|problems?|needs?|needing|logged)\b/g;

export function readRequest(text: string, dir: Directory) {
  const q = text.toLowerCase().replace(/[’']/g, '').replace(/\s+/g, ' ').trim();
  const rooms: Unit[] = [];
  const unknown: string[] = [];
  for (const [number] of q.matchAll(/\b\d{4}\b/g)) {
    const unit = dir.byNumber.get(number);
    if (unit && !rooms.includes(unit)) rooms.push(unit);
    if (!unit && !unknown.includes(number)) unknown.push(number);
  }
  const buildings = BUILDING_IDS.filter((id) => new RegExp(`\\b${id}\\b`).test(q));
  const building = buildings[0] ?? null;
  const digit = /\b(?:floor|level|fl) ?(\d+)\b/.exec(q) ?? /\b(\d+)(?:st|nd|rd|th) (?:floor|level)\b/.exec(q);
  const word = /\b(first|ground|second|third|fourth|fifth|top) (?:floor|level)\b/.exec(q);
  const floor = digit ? Number(digit[1]) : word ? FLOOR_WORDS[word[1]] : null;
  const bedWord = /(?<!floor |level |fl )\b(one|two|three|four|five|six|\d{1,2})[ -]?(?:bed|beds|bedroom|bedrooms|person)\b/.exec(q)?.[1];
  const beds = bedWord ? toNumber(bedWord) : null;
  const bathWord = /(?<!floor |level |fl )\b(one|two|three|four|five|six|\d{1,2})[ -]?(?:bath|baths|bathroom|bathrooms)\b/.exec(q)?.[1];
  const baths = bathWord ? toNumber(bathWord) : null;
  const style = /\b(studio|corner|suite)s?\b/.exec(q)?.[1] ?? null;
  const kinds = TOPICS.filter((t) => t.test.test(q)).map((t) => t.kind);
  // "the first floor" is a floor, not a priority.
  if (word?.[1] === 'first' && !/\bbrief|\bmorning|\btoday|\breport|\bpriorit/.test(q)) kinds.splice(kinds.indexOf('brief'), kinds.includes('brief') ? 1 : 0);
  const counting = /\bhow many\b|\bcount\b|\bnumber of\b/.test(q);
  const listing = /\brooms?\b|\bunits?\b|\bapartments?\b|\bsuites?\b|\bstudios?\b|\bevery\b|\blist\b|\bwhich\b/.test(q);
  // "3D" is the tower, unless the question is which rooms have a model.
  const model = (counting || listing) && /\b3d\b|\bmodels?\b|\bmodell?ed\b/.test(q) ? !/\b(?:without|no|not|missing)\b/.test(q) : null;
  if (model !== null && !/\btowers?\b|\btour\b|\boutside\b/.test(q)) kinds.splice(kinds.indexOf('web'), kinds.includes('web') ? 1 : 0);
  let rest = q.replace(/\b\d+(?:st|nd|rd|th)?\b/g, ' ');
  if (kinds.includes('work')) rest = rest.replace(WORK_WORDS, ' ');
  const unread = [...new Set(rest.replace(/[^a-z0-9]+/g, ' ').trim().split(' '))].filter((w) => w && (!PLAIN.has(w) || (beds === null && /^(?:bedrooms?|person)$/.test(w))));
  return { q, rooms, unknown, building, buildings, floor, beds, baths, style, model, kinds, counting, listing, unread };
}

const joined = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);
const nameOf = (b: JourneyBuilding) => BUILDING_NAMES[b];
export const CAN_ANSWER = 'Try a room number, a building and floor, or words like sizes, compare, rounds, work, floor plan, beds or tower.';

export function planRequest(text: string, now: Focus, dir: Directory, work: OpenWork = { jobs: [], sample: false }): Plan {
  const r = readRequest(text, dir);
  const none = (answer: string): Plan => ({ understood: false, answer, focus: now, steps: [] });
  if (!r.q) return none(CAN_ANSWER);
  if (r.unknown.length && !r.rooms.length) return none(`There is no room ${r.unknown.join(' or ')} in the directory. ${CAN_ANSWER}`);

  const noting = r.kinds.includes('note');
  if (!noting && NOT_KEPT.test(r.q)) return none(`This site keeps no record of who lives where, or of which rooms are empty. ${COUNTABLE}`);
  if (!noting && ACCESSIBLE.test(r.q)) return none('The pad does not count accessible rooms. The floor map labels them ADA in Sail and Surf, so check there.');
  const counted = !r.rooms.length && !noting && (r.counting || (r.listing && !r.kinds.length));
  if (counted && r.unread.length) return none(`I could not read “${r.unread.slice(0, 3).join(' ')}”, so any number would be a guess. ${COUNTABLE}`);

  const floorsOf = (b: JourneyBuilding) => `${nameOf(b)} has floors ${dir.floors[b][0]} to ${dir.floors[b][dir.floors[b].length - 1]}`;
  // A floor with no building: a count covers every building that has it, and says so.
  const everywhere = r.counting && !r.buildings.length && !r.rooms.length && r.floor !== -1;
  let building = r.rooms[0]?.building ?? r.building ?? now.building;
  if (everywhere && r.floor !== null && !dir.floors[building].includes(r.floor)) building = BUILDING_IDS.find((b) => dir.floors[b].includes(r.floor as number)) ?? building;
  const levels = dir.floors[building];
  const floor = r.rooms[0]?.floor ?? (r.floor === -1 ? levels[levels.length - 1] : r.floor) ?? (building === now.building ? now.floor : levels[0]);
  const lacking = [building, ...(r.rooms.length || r.floor === null || r.floor === -1 ? [] : r.buildings)].find((b) => (b === building || r.floor !== null) && !dir.floors[b].includes(floor));
  if (lacking) return none(`${floorsOf(lacking)}, so there is no floor ${floor}.`);
  const moved = building !== now.building || floor !== now.floor;
  const focus: Focus = { building, floor, roomId: r.rooms[0]?.id ?? (moved ? null : now.roomId) };
  const named = Boolean(r.building || r.floor !== null || r.rooms.length);
  const steps: PlanStep[] = [];
  const add = (label: string, spec: PanelSpec) => { steps.push({ label, spec: { focus, ...spec } }); };
  const place = `${nameOf(building)} floor ${floor}`;
  const roomNow = focus.roomId ? dir.byId.get(focus.roomId) : undefined;
  let answer = '';

  const only: JourneyBuilding[] = r.buildings.length ? r.buildings : r.floor !== null && !everywhere ? [building] : BUILDING_IDS;
  const levelIn = (b: JourneyBuilding) => (r.floor === null ? null : r.floor === -1 ? dir.floors[b][dir.floors[b].length - 1] : r.floor);
  const within = (b: string, f: number) => only.includes(b as JourneyBuilding) && (levelIn(b as JourneyBuilding) ?? f) === f;
  const scope = dir.units.filter((u) => within(u.building, u.floor)
    && (r.beds === null || u.beds === r.beds) && (r.baths === null || u.baths === r.baths)
    && (r.model === null || u.hasModel === r.model) && (r.style === null || u.layoutName.toLowerCase().includes(r.style)));
  const names = only.map(nameOf);
  const scopeName = r.floor === null
    ? (only.length === 3 ? 'across all three buildings' : `in ${joined(names)}`)
    : r.floor === -1 ? `on the top floor of ${joined(names)}`
      : only.length === 1 ? `on ${place}` : `on floor ${floor} across ${only.length === 3 ? 'all three buildings' : joined(names)}`;
  // More than one building in a total: show what each one adds.
  const split = (n: (u: Unit) => number) => (only.length < 2 ? '' : ` ${only.map((b) => `${nameOf(b)} ${scope.filter((u) => u.building === b).reduce((sum, u) => sum + n(u), 0)}`).join(', ')}.`);
  const jobsAnswer = () => {
    if (only.length === 1 && only[0] === 'sand') return 'The maintenance list covers Sail and Surf, not Sand.';
    const jobs = work.jobs.filter((j) => (r.rooms.length ? r.rooms.some((u) => u.number === j.roomId) : within(j.building, j.floor)));
    const where = r.rooms.length ? `for ${joined(r.rooms.map((u) => u.number))}` : r.buildings.length || r.floor !== null ? scopeName : 'in Sail and Surf';
    return `${plural(jobs.length, 'open job')} ${where}, ${work.sample ? 'in the sample day' : 'logged on this device'}.`;
  };

  if (r.kinds.includes('compare')) {
    const left = r.rooms.length > 1 ? r.rooms[0] : now.roomId ? dir.byId.get(now.roomId) : undefined;
    const right = r.rooms.length > 1 ? r.rooms[1] : r.rooms[0];
    if (!left || !right || left === right) return none('Name two rooms to compare, such as “compare 2203 and 1102”.');
    add(`Setting ${left.number} beside ${right.number}`, { kind: 'compare', pin: left.id, focus: { building: right.building, floor: right.floor, roomId: right.id } });
    answer = left.layoutKey === right.layoutKey
      ? `${left.number} and ${right.number} are the same layout on record: ${left.layoutName}.`
      : `${left.number} is a ${left.layoutName} with ${plural(left.baths, 'bath')}. ${right.number} is a ${right.layoutName} with ${plural(right.baths, 'bath')}.`;
    return { understood: true, answer, focus: { building: right.building, floor: right.floor, roomId: right.id }, steps };
  }

  if (r.rooms.length) {
    for (const unit of r.rooms.slice(0, 4)) {
      const at: Focus = { building: unit.building, floor: unit.floor, roomId: unit.id };
      if (!r.kinds.length) add(`Opening the card for ${unit.number}`, { kind: 'room', focus: at });
      if (r.kinds.includes('sizes') || !r.kinds.length) add(`Drawing ${unit.number} to scale`, { kind: 'sizes', focus: at });
    }
    const u = r.rooms[0];
    answer = r.rooms.length > 1
      ? r.rooms.map((x) => `${x.number}: ${x.layoutName}`).join('. ') + '.'
      : `${u.number} is a ${u.layoutName} on ${nameOf(u.building)} floor ${u.floor}, ${plural(u.beds, 'bed')} and ${plural(u.baths, 'bath')}${u.estimate ? ', with an estimated 3D model that needs a check on site' : u.hasModel ? ', with a 3D model' : ', no 3D model yet'}.`;
    if (r.unknown.length) answer += ` There is no room ${r.unknown.join(' or ')}.`;
  }

  const countsWork = r.counting && r.kinds.includes('work');
  const filtered = r.beds !== null || r.baths !== null || r.style !== null || r.model !== null;
  if (r.counting && !r.rooms.length && /\bhow many (?:floors|levels|stories)\b/.test(r.q)) {
    add(`Laying out ${nameOf(building)}`, { kind: 'units' });
    return { understood: true, answer: `${only.map(floorsOf).join('. ')}.`, focus, steps };
  }
  if (r.counting && !r.rooms.length && /\bhow many (?:buildings|halls|towers)\b/.test(r.q)) {
    add(`Laying out ${nameOf(building)}`, { kind: 'units' });
    return { understood: true, answer: 'Three: Sand, Sail and Surf.', focus, steps };
  }
  const wantsUnits = !r.rooms.length && !countsWork && (r.counting || r.listing || filtered || (named && !r.kinds.length));
  if (wantsUnits && !(r.kinds.length && !r.counting && !filtered)) {
    const noun = [r.beds === 1 ? 'one-bed' : r.beds !== null ? `${r.beds}-bed` : '', r.baths !== null ? `${r.baths}-bath` : '', r.style ?? '', r.style === 'suite' || r.style === 'studio' ? '' : 'room'].filter(Boolean).join(' ');
    const tail = r.model === null ? '' : r.model ? ' with a 3D model' : ' without a 3D model';
    if (!scope.length && r.model === null) return none(`There are no ${noun}s ${scopeName} on record.`);
    add(r.beds ? `Lighting up the ${r.beds === 1 ? 'one-bed rooms' : `${r.beds}-bed rooms`} in ${nameOf(building)}` : `Laying out ${nameOf(building)}`, { kind: 'units', ...(r.beds ? { beds: r.beds } : {}), ...(r.model !== null ? { shade: 'model' as const } : {}) });
    const bedCount = scope.reduce((sum, u) => sum + u.beds, 0);
    const bathCount = scope.reduce((sum, u) => sum + u.baths, 0);
    // What is being counted is the first thing named: "floor 2 beds" is beds, "rooms with beds" is rooms.
    const counts = r.counting ? /\b(rooms?|units?|apartments?|suites?|studios?|beds?|baths?|bathrooms?)\b/.exec(r.q)?.[1] ?? '' : '';
    const wantsBaths = r.baths === null && counts.startsWith('bath');
    const wantsBeds = r.beds === null && counts.startsWith('bed');
    answer = wantsBaths ? `${plural(bathCount, 'bathroom')} ${scopeName}, in ${plural(scope.length, noun)}${tail}.${split((u) => u.baths)}`
      : wantsBeds ? `${plural(bedCount, 'bed')} ${scopeName}, in ${plural(scope.length, noun)}${tail}.${split((u) => u.beds)}`
        : `${plural(scope.length, noun)}${tail} ${scopeName}, ${plural(bedCount, 'bed')} in all.${split(() => 1)}`;
  }

  for (const kind of r.kinds) {
    if (kind === 'sizes') {
      if (!r.rooms.length) add(roomNow ? `Drawing ${roomNow.number} to scale` : 'Drawing the layout to scale', { kind });
      answer ||= roomNow ? `${roomNow.number} is drawn from its layout record. Pick a piece of furniture to try it.` : 'Pick a room and its spaces are drawn to scale.';
    }
    if (kind === 'web') {
      const inside = /\binside\b/.test(r.q) && roomNow?.hasModel;
      const hash = inside && roomNow
        ? towerHash({ building, floor, view: 'room', roomId: roomNow.id })
        : towerHash({ building, floor, view: r.rooms.length ? 'hall' : r.floor !== null ? 'floor' : 'building', roomId: r.rooms[0]?.id });
      add(inside ? `Going inside ${roomNow?.number}` : `Opening the ${nameOf(building)} tower`, { kind, tabs: [hash] });
      answer ||= `The ${nameOf(building)} tower is open. Wired panels follow what you pick in it.`;
    }
    if (kind === 'plan') {
      if (building === 'sand') answer = `${answer} There is no architect sheet for Sand on this site, so its rooms are listed by floor instead.`.trim();
      if (building === 'sand') add('Laying out Sand', { kind: 'units' });
      else add(`Unrolling the ${place} plan`, { kind });
      answer ||= `${place}, from the architect sheets. Tap a room to select it.`;
    }
    if (kind === 'work') { add('Pulling open work by trade', { kind }); answer = r.rooms.length && !r.counting ? `${answer} ${jobsAnswer()}` : answer && !countsWork ? answer : jobsAnswer(); }
    if (kind === 'brief') { add('Writing the morning brief', { kind }); answer ||= 'The brief reads the work logged on this device.'; }
    if (kind === 'rounds') { add(`Listing stops for ${nameOf(building)}`, { kind }); answer ||= `Rounds for ${nameOf(building)}, top floor down. Tick a stop and the wired panels move to the next one.`; }
    if (kind === 'beds') {
      add('Counting beds by floor', { kind });
      const count = scope.reduce((sum, u) => sum + u.beds, 0);
      answer ||= `${plural(count, 'bed')} ${scopeName}.${split((u) => u.beds)}`;
    }
    if (kind === 'contacts') { add('Opening contacts directory', { kind }); answer ||= 'Drag any contact onto a Projects panel (or pick one) to assign them.'; }
    if (kind === 'projects') { add('Opening projects', { kind }); answer ||= 'Drop a contact on a project card to assign them.'; }
    if (kind === 'shifts') { add('Opening today’s shifts', { kind }); answer ||= 'Daily RA, OA, and Mentor shifts with break and swap status.'; }
    if (kind === 'comms') { add('Opening teamchat', { kind }); answer ||= 'Post updates or open Operations → Teamchat for the full broadcast demo.'; }
    if (kind === 'inventory') { add('Opening supply inventory', { kind }); answer ||= 'Current spare parts and low-stock alerts synced with Maintenance.'; }
    if (kind === 'cameras') { add(`Pointing cameras at ${place}`, { kind }); answer ||= 'Simulated views drawn from the 3D model. No real camera is connected.'; }
    if (kind === 'note') { add('Adding a note', { kind, text: '' }); answer ||= 'A blank note, saved on this device as you type.'; }
  }

  // One panel per kind and subject.
  const unique = steps.filter((s, i) => steps.findIndex((o) => o.spec.kind === s.spec.kind && o.spec.focus?.roomId === s.spec.focus?.roomId) === i);
  if (!unique.length) return none(`I could not match that to the hall records. ${CAN_ANSWER}`);
  return { understood: true, answer, focus, steps: unique };
}
