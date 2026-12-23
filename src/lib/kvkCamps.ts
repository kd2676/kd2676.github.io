/** Camp names and colours of each KvK story. Keyed by ROKStats storyId, camps are numbered from 1. */
export interface CampStyle {
  name: string;
  /** Readable on the dark cards (dots, borders, headings). */
  color: string;
}

const FIRE = { name: 'Fire', color: '#f87171' };
const EARTH = { name: 'Earth', color: '#f0a63c' };
const WIND = { name: 'Wind', color: '#c084fc' };
const WATER = { name: 'Water', color: '#60a5fa' };
const GREENWOOD = { name: 'Greenwood', color: '#4ade80' };
const DAYBREAK = { name: 'Daybreak', color: '#f9a8d4' };

const NUMBER_COLORS = ['#60a5fa', '#f87171', '#34d399', '#fbbf24', '#a78bfa', '#22d3ee', '#a3e635', '#fb923c'];
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];

const named = (...names: string[]): CampStyle[] => names.map((name, i) => ({ name, color: NUMBER_COLORS[i] }));

const ELEMENTS = [FIRE, EARTH, WIND, WATER, GREENWOOD, DAYBREAK];

const STORY_CAMPS: Record<number, CampStyle[]> = {
  4: ELEMENTS,
  5: named('Seth I', 'Horus II', 'Seth III', 'Horus IV', 'Seth V', 'Horus VI'),
  9: named('Seth I', 'Horus II', 'Seth III', 'Horus IV', 'Seth V', 'Horus VI'),
  10: named('Brittany', 'Picardy', 'Bourbon', 'Auvergne', 'La Marche', 'Poitou'),
  11: ELEMENTS,
  12: ELEMENTS,
  14: ELEMENTS,
  15: ELEMENTS,
  16: ELEMENTS,
  18: named('Northumbria', 'East Anglia', 'Wessex', 'Mercia'),
  19: named('Northumbria', 'East Anglia', 'Wessex', 'Mercia'),
  20: named('Aeolia', 'Dardania', 'Lycia', 'Mycenae'),
  21: ELEMENTS,
  22: [
    { name: 'Legion X · Equestris', color: '#ee7d6c' },
    { name: 'Legion XIII · Gemina', color: '#dfb850' },
    { name: 'Legion VIII · Augusta', color: '#b3a6e0' },
    { name: 'Legion V · Alaudae', color: '#5fc3d6' },
  ],
};

/** Season map: our own render of the terrain; pin = centre of each camp's land, in % of the image. */
export interface KvkMap {
  src: string;
  width: number;
  height: number;
  /** side: which column the camp's panel sits in */
  pins: Record<number, { x: number; y: number; side: 'left' | 'right'; label: string }>;
}

const STORY_MAPS: Record<number, KvkMap> = {
  22: {
    src: '/maps/march-of-the-legions.webp',
    width: 1600,
    height: 1100,
    pins: {
      1: { x: 32, y: 13.6, side: 'left', label: 'X' },
      2: { x: 77.7, y: 14.1, side: 'right', label: 'XIII' },
      3: { x: 82.8, y: 65.9, side: 'right', label: 'VIII' },
      4: { x: 32.8, y: 65, side: 'left', label: 'V' },
    },
  },
};

export function getKvkMap(storyId: number | undefined): KvkMap | undefined {
  return STORY_MAPS[storyId ?? 0];
}

export function getCampStyle(storyId: number | undefined, camp: number): CampStyle {
  return STORY_CAMPS[storyId ?? 0]?.[camp - 1] ?? {
    name: `Camp ${ROMAN[camp - 1] ?? camp}`,
    color: NUMBER_COLORS[(camp - 1 + NUMBER_COLORS.length) % NUMBER_COLORS.length] ?? '#94a3b8',
  };
}
