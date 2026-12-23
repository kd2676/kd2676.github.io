import type { CampIconName } from '../components/CampIcon';

/** Camp names, colours and emblems of each KvK story. Keyed by ROKStats storyId, camps are numbered from 1. */
export interface CampStyle {
  name: string;
  /** Readable on the dark cards (dots, borders, headings). */
  color: string;
  icon?: CampIconName;
}

const FIRE: CampStyle = { name: 'Fire', icon: 'fire', color: '#f87171' };
const EARTH: CampStyle = { name: 'Earth', icon: 'earth', color: '#f0a63c' };
const WIND: CampStyle = { name: 'Wind', icon: 'wind', color: '#c084fc' };
const WATER: CampStyle = { name: 'Water', icon: 'water', color: '#60a5fa' };
const GREENWOOD: CampStyle = { name: 'Greenwood', icon: 'greenwood', color: '#4ade80' };
const DAYBREAK: CampStyle = { name: 'Daybreak', icon: 'daybreak', color: '#e3cf5a' };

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
  19: [
    { name: 'Northumbria', icon: 'northumbria', color: '#cf9bdc' },
    { name: 'East Anglia', icon: 'eastAnglia', color: '#60a5fa' },
    { name: 'Wessex', icon: 'wessex', color: '#e8bd45' },
    { name: 'Mercia', icon: 'mercia', color: '#f87171' },
  ],
  20: [
    { name: 'Aeolia', icon: 'aeolia', color: '#4fb8f5' },
    { name: 'Dardania', icon: 'dardania', color: '#f87171' },
    { name: 'Lycia', icon: 'lycia', color: '#e8d44a' },
    { name: 'Mycenae', icon: 'mycenae', color: '#f0a03c' },
  ],
  21: ELEMENTS,
  22: [
    { name: 'Legion X · Equestris', icon: 'legionX', color: '#ee7d6c' },
    { name: 'Legion XIII · Gemina', icon: 'legionXiii', color: '#dfb850' },
    { name: 'Legion VIII · Augusta', icon: 'legionViii', color: '#b3a6e0' },
    { name: 'Legion V · Alaudae', icon: 'legionV', color: '#5fc3d6' },
  ],
};

/** Season map: our own render of the terrain; pin = centre of each camp's land, in % of the image. */
export interface KvkMap {
  src: string;
  width: number;
  height: number;
  /** side: which column the camp's panel sits in */
  pins: Record<number, { x: number; y: number; side: 'left' | 'right' }>;
}

type Pin = [x: number, y: number, side: 'left' | 'right'];

/** Pins in camp order. */
const map = (file: string, height: number, ...pins: Pin[]): KvkMap => ({
  src: `/maps/${file}.webp`,
  width: 1400,
  height,
  pins: Object.fromEntries(pins.map(([x, y, side], i) => [i + 1, { x, y, side }])),
});

const STORY_MAPS: Record<number, KvkMap> = {
  4: map('heroic-anthem', 962, [23.3, 18.9, 'left'], [76, 19.4, 'right'], [74.7, 69.4, 'right'], [22, 68.4, 'left']),
  12: map('storm-of-stratagems', 926, [18.7, 15.7, 'left'], [46.7, 14, 'right'], [78.3, 15, 'right'], [83, 74.7, 'right'], [46, 79, 'left'], [15, 72.2, 'left']),
  14: map('tides-of-war', 974, [24.3, 13.9, 'left'], [78, 14.4, 'right'], [80.7, 73.6, 'right'], [20, 72.6, 'left']),
  16: map('keener-blades', 936, [31, 8, 'left'], [78, 8.5, 'right'], [79, 36.5, 'right'], [58.7, 82.5, 'right'], [33.3, 79, 'left'], [22.7, 32, 'left']),
  19: map('king-of-all-britain', 1087, [41.3, 10.5, 'right'], [76.3, 47, 'right'], [38.3, 77.6, 'left'], [18.7, 35.3, 'left']),
  20: map('song-of-troy', 931, [22, 32.7, 'left'], [77, 15.6, 'right'], [84, 73.4, 'right'], [24, 76.9, 'left']),
  21: map('mighty-assembly', 962, [18.3, 43.2, 'left'], [48.7, 13, 'right'], [81.7, 42.2, 'right'], [47, 79.1, 'left']),
  22: {
    src: '/maps/march-of-the-legions.webp',
    width: 1600,
    height: 1100,
    pins: {
      1: { x: 32, y: 13.6, side: 'left' },
      2: { x: 77.7, y: 14.1, side: 'right' },
      3: { x: 82.8, y: 65.9, side: 'right' },
      4: { x: 32.8, y: 65, side: 'left' },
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
