// Pure data and route helpers for the studio renders gallery (#/renders).

export type RenderSection = 'all' | 'outside' | 'shared' | 'rooms' | 'compare';
export type RenderCategory = Exclude<RenderSection, 'all' | 'compare'>;

export interface SectionChoice {
  id: RenderSection;
  label: string;
}

export interface StudioRender {
  id: string;
  title: string;
  caption: string;
  alt: string;
  section: RenderCategory;
  roomHash: string;
  roomLabel: string;
  hero?: boolean;
  wide?: boolean;
}

export interface RenderSourceNote {
  heading: string;
  body: string;
}

export const RENDERS_SECTIONS: readonly SectionChoice[] = [
  { id: 'all', label: 'All' },
  { id: 'outside', label: 'Outside' },
  { id: 'shared', label: 'Shared spaces' },
  { id: 'rooms', label: 'Rooms' },
  { id: 'compare', label: 'Before & after' },
];

export const STUDIO_RENDERS: readonly StudioRender[] = [
  {
    id: 'tower_dusk',
    title: 'Surf at dusk',
    caption: 'From Montgomery Street and Victory Drive — illuminated glass corner and street frontage',
    alt: 'Surf residence hall illuminated glass corner at dusk from Montgomery Street and Victory Drive',
    section: 'outside',
    hero: true,
    roomHash: '#/tower/surf',
    roomLabel: 'Open Surf tower',
  },
  {
    id: 'village_aerial',
    title: 'Surf, Sail and Sand',
    caption: 'Three residence halls along Victory Drive at their true footprints',
    alt: 'Aerial dusk render of Surf, Sail and Sand residence halls along Victory Drive',
    section: 'outside',
    wide: true,
    roomHash: '#/progress',
    roomLabel: 'Open progress view',
  },
  {
    id: 'courtyard_day',
    title: 'Surf courtyard, daytime',
    caption: 'Turf, paver walks, palms and umbrella tables from site plan A01-01',
    alt: 'Surf courtyard in daylight with turf, palms and umbrella tables',
    section: 'outside',
    roomHash: '#/tower/surf',
    roomLabel: 'Open Surf tower',
  },
  {
    id: 'courtyard_evening',
    title: 'Surf courtyard, evening',
    caption: 'String lights and uplit palms at dusk',
    alt: 'Surf courtyard in the evening with string lights and uplit palms',
    section: 'outside',
    roomHash: '#/tower/surf',
    roomLabel: 'Open Surf tower',
  },
  {
    id: 'lobby',
    title: 'Surf lobby',
    caption: 'Slatted wood wall, modular seats and view into the lounge (sheet A02-01w)',
    alt: 'Surf lobby featuring slatted wood wall, modular seating and glass partition into the lounge',
    section: 'shared',
    roomHash: '#/tower/surf/1',
    roomLabel: 'Open Surf floor 1',
  },
  {
    id: 'study_lounge',
    title: 'Study lounge',
    caption: 'Long shared study table and evening courtyard view (concept from public photos)',
    alt: 'Study lounge concept with long shared wooden table and evening view outside',
    section: 'shared',
    roomHash: '#/tower/surf/1',
    roomLabel: 'Open Surf floor 1',
  },
  {
    id: 'sand1102_kitchen',
    title: 'Sand 1102 kitchen',
    caption: 'Shaker cabinets, speckled granite, subway tile, pendants and open entry corridor',
    alt: 'Sand 1102 kitchen with white Shaker cabinets, granite counter, subway tile and pendant lights',
    section: 'rooms',
    roomHash: '#/tower/sand/1/sand-1102',
    roomLabel: 'Open Sand 1102',
  },
  {
    id: 'sand1102_living',
    title: 'Sand 1102 living room',
    caption: 'Full-height walls, blinds, dark carpet and daylight from the north-arm window',
    alt: 'Sand 1102 living room with sofa, coffee table, dark carpet and window blinds',
    section: 'rooms',
    roomHash: '#/tower/sand/1/sand-1102',
    roomLabel: 'Open Sand 1102',
  },
  {
    id: 'sand1102_bedroom',
    title: 'Sand 1102 bedroom',
    caption: '1-bedroom suite with ceiling fan, blinds and natural window light',
    alt: 'Sand 1102 bedroom with bed, nightstand and daylight through Venetian blinds',
    section: 'rooms',
    roomHash: '#/tower/sand/1/sand-1102',
    roomLabel: 'Open Sand 1102',
  },
  {
    id: 'sand1103_common',
    title: 'Sand 1103 common room',
    caption: '4-bedroom inline apartment kitchen, island stools, dining table and living area',
    alt: 'Sand 1103 common room showing kitchen, island stools, dining table and red chairs',
    section: 'rooms',
    roomHash: '#/tower/sand/1/sand-1103',
    roomLabel: 'Open Sand 1103',
  },
  {
    id: 'sand1103_bedroom',
    title: 'Sand 1103 bedroom',
    caption: 'Full bed, white study desk, coral chair and Venetian blinds',
    alt: 'Sand 1103 bedroom with bed, white desk, coral chair and window blinds',
    section: 'rooms',
    roomHash: '#/tower/sand/1/sand-1103',
    roomLabel: 'Open Sand 1103',
  },
  {
    id: 'surf_living',
    title: 'Surf suite living room',
    caption: 'Standard 4-person suite layout with estimated finishes',
    alt: 'Surf standard suite living room with charcoal sofa, loveseat, coffee table and blinds',
    section: 'rooms',
    roomHash: '#/tower/surf/4/surf-3407',
    roomLabel: 'Open Surf 3407',
  },
  {
    id: 'surf_bedroom',
    title: 'Surf suite bedroom',
    caption: 'Twin XL beds, walnut desks and wardrobes (standard suite layout, estimated finishes)',
    alt: 'Surf standard suite bedroom with twin XL beds, walnut desks and window blinds',
    section: 'rooms',
    roomHash: '#/tower/surf/4/surf-3407',
    roomLabel: 'Open Surf 3407',
  },
  {
    id: 'surf_cutaway',
    title: 'Surf suite cutaway',
    caption: 'Overhead dollhouse cutaway of the standard Surf suite with upgraded OpenPBR materials',
    alt: 'Overhead cutaway render of the standard Surf 4-person suite layout',
    section: 'rooms',
    roomHash: '#/tower/surf/4/surf-3407',
    roomLabel: 'Open Surf 3407',
  },
];

export const BEFORE_AFTER_COMPARE = {
  heading: 'Before and after',
  note: 'Sand 1102 kitchen before and after upgrading materials, lighting and full-height room enclosure.',
  before: {
    id: 'before_kitchen',
    title: 'Original render',
    alt: 'Original Sand 1102 kitchen render before lighting and material upgrades',
  },
  after: {
    id: 'sand1102_kitchen',
    title: 'Updated render',
    alt: 'Updated Sand 1102 kitchen render with OpenPBR materials, full-height walls and daylight',
  },
  roomHash: '#/tower/sand/1/sand-1102',
  roomLabel: 'Open Sand 1102',
} as const;

export const RENDER_SOURCES: readonly RenderSourceNote[] = [
  {
    heading: 'Plans, maps and scans',
    body: 'Surf and Sail outlines from sheets A02-01..05, Sand mapped footprint, Surf courtyard from site plan A01-01, lobby walls from A02-01w, and measured student room layouts.',
  },
  {
    heading: 'Photo references & OpenPBR',
    body: 'Brick, wood, flooring, furniture styles, palms, umbrellas and string lights matched to site and public photos, using OpenPBR reference material values for glass, brushed aluminum, chrome and plastics.',
  },
  {
    heading: 'Visualization choices',
    body: 'Lighting, artwork, shared-space furniture placement, the study lounge concept and surrounding neighborhood houses.',
  },
];

const VALID_SECTIONS = new Set<RenderSection>(RENDERS_SECTIONS.map((s) => s.id));

/** Reads #/renders or #/renders/<section>. Defaults unknown suffixes to 'all'. */
export function readRendersSection(hash: string): RenderSection {
  const match = /^#\/renders(?:\/([a-z]+))?(?:[/?]|$)/.exec(hash);
  const candidate = match?.[1] as RenderSection | undefined;
  return candidate && VALID_SECTIONS.has(candidate) ? candidate : 'all';
}

export function filterRenders(category: RenderCategory): readonly StudioRender[] {
  return STUDIO_RENDERS.filter((item) => item.section === category);
}
