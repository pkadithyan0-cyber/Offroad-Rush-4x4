// What each kind of landscape is made of: sky, ground pictures, plants and rocks.
import type { Theme } from '@/shared/tracks';
import { BUILT } from './tropical';

/** A model in /models/nature, which of its variants, and its size. */
export interface Growth { model: string; node: 'a' | 'b'; scale: number; tint?: string }
export interface Look {
  sky: string;
  /** Where the sun is in the sky picture: left to right (0 to 1), and degrees above the horizon. */
  sunAt: [number, number];
  /** Strength of the light from the sky, and of the shadows' own colour. */
  ambient: number;
  /** Colour of the light that comes back up from the ground. */
  bounce: string;
  fog: [number, number];
  ground: { land: string; road: string; rock: string; landTint: string; roadTint: string; rockTint: string; landSize: number; roadSize: number; /** Brightness of land and road */ lift?: [number, number] };
  /** Bare patches of the road's soil in the land, 0 to 1. */
  patches: number;
  /** Standing water in the ruts, 0 to 1. */
  wet: number;
  conifers: Growth[]; others: Growth[]; rocks: Growth[]; small: Growth[];
  /** Amounts, compared to normal. */
  undergrowth: number; grass: number;
  /** Dense forests show full trees over a shorter distance. */
  dense?: number;
  blade: [string, string]; bladeHeight: number;
  /** Mountains around the map: height, and colours of the foot, the rock and the top. */
  peaks: { height: number; sharp: number; foot: string; rock: string; top: string; topAt: number };
}
const g = (model: string, node: 'a' | 'b', scale = 1, tint?: string): Growth => ({ model, node, scale, tint });

export const LOOKS: Record<Theme, Look> = {
  mountain: {
    sky: 'cloudy', sunAt: [0.5952, 48], ambient: 1.6, bounce: '#5b5a3c', fog: [110, 1150],
    ground: { land: 'rocky_terrain_02', road: 'forest_ground_04', rock: 'rock_boulder_dry', landTint: '#f4ffe0', roadTint: '#ffffff', rockTint: '#cfc8bd', landSize: 7, roadSize: 5 },
    patches: 0.55, wet: 1,
    conifers: [g('pine', 'a', 1.1), g('pine', 'b', 1.1), g('fir', 'a', 1.05)], others: [g('fir', 'b', 1.1), g('fir', 'a', 0.9)],
    rocks: [g('slab', 'a'), g('stone', 'a', 1, '#d8d3cb'), g('shard', 'a')],
    small: [g('weed', 'a', 1.2), g('flower', 'b', 1.1), g('bush', 'a', 0.8), g('fern', 'b', 1.1), g('weed', 'b', 1.3), g('bush', 'b', 0.65), g('shrub', 'b', 0.7)],
    undergrowth: 0.9, grass: 1, blade: ['#3f5120', '#8f9c4a'], bladeHeight: 1,
    peaks: { height: 0.9, sharp: 1.5, foot: '#3f5230', rock: '#6f6a63', top: '#eef2f6', topAt: 118 },
  },
  forest: {
    sky: 'golden', sunAt: [0.6001, 19.2], ambient: 2.3, bounce: '#4a3d26', fog: [60, 760],
    ground: { land: 'forest_leaves_02', road: 'brown_mud_02', rock: 'mossy_rock', landTint: '#b9c29a', roadTint: '#c9ad8e', rockTint: '#d6d6c4', landSize: 5, roadSize: 4.5, lift: [1.25, 1.7] },
    patches: 0.5, wet: 1,
    conifers: [g('fir', 'a', 1.15), g('fir', 'b', 1.2), g('pine', 'b', 1.15)], others: [g('broadleaf', 'a', 1), g('spreading', 'a', 1)],
    rocks: [g('slab', 'a', 1, '#a9b08e'), g('stone', 'a', 1, '#b4b79c'), g('shard', 'a', 1, '#aeb097')],
    small: [g('fern', 'a', 1.2), g('fern', 'b', 1.4), g('bush', 'a', 0.8), g('stump', 'a', 0.9), g('fern', 'a', 0.9), g('shrub', 'a', 1), g('weed', 'a', 1.4)],
    undergrowth: 1.3, grass: 0.7, dense: 0.8, blade: ['#3a4419', '#8c8a3c'], bladeHeight: 1,
    peaks: { height: 0.5, sharp: 1.1, foot: '#3b4a2a', rock: '#56603f', top: '#66704c', topAt: 200 },
  },
  desert: {
    sky: 'clear', sunAt: [0.6001, 43.1], ambient: 1.2, bounce: '#a8845a', fog: [130, 1100],
    ground: { land: 'aerial_sand', road: 'gravelly_sand', rock: 'rock_face_03', landTint: '#ffe9bd', roadTint: '#ffedd2', rockTint: '#ffd9b0', landSize: 9, roadSize: 5 },
    patches: 0.12, wet: 0,
    conifers: [g('palm', 'a', 1.05), g('palm', 'b', 1.05), g('palm', 'a', 0.85)], others: [g('palmbush', 'a', 0.9), g('palm', 'b', 0.8)],
    rocks: [g('slab', 'a', 1, '#e8b98a'), g('stone', 'a', 1, '#f0c49a'), g('shard', 'a', 1, '#e8bf95')],
    small: [g('broadplant', 'a', 0.9), g('flower', 'a', 1.5), g('palmbush', 'b', 0.35), g('flower', 'b', 1.5), g('aloe', 'a', 0.28), g('shrub', 'b', 0.7), g('fern', 'a', 1.1)],
    undergrowth: 0.7, grass: 0.4, blade: ['#5f7a2c', '#b9c25e'], bladeHeight: 1.1,
    peaks: { height: 0.36, sharp: 0.9, foot: '#cfa673', rock: '#a96f47', top: '#c48b5c', topAt: 60 },
  },
  rock: {
    sky: 'clear', sunAt: [0.6001, 43.1], ambient: 1.2, bounce: '#6d675d', fog: [120, 1200],
    ground: { land: 'grass_path_2', road: 'rocky_trail', rock: 'rock_boulder_dry', landTint: '#e3e0d2', roadTint: '#e9e2d8', rockTint: '#d9d2c7', landSize: 6, roadSize: 4.5 },
    patches: 0.8, wet: 0.7,
    conifers: [g('fir', 'a', 0.85), g('pine', 'a', 0.8), g('fir', 'b', 0.8)], others: [g('fir', 'b', 0.6), g('bush', 'a', 1.4)],
    rocks: [g('slab', 'a', 1.1), g('stone', 'a', 1.1, '#d6d2cb'), g('shard', 'a', 1.1)],
    small: [g('weed', 'b', 1.2), g('shard', 'a', 0.4), g('shrub', 'b', 0.6), g('stone', 'a', 0.35, '#d6d2cb'), g('bush', 'b', 0.5)],
    undergrowth: 0.8, grass: 0.35, blade: ['#5b5d2c', '#b0a662'], bladeHeight: 0.8,
    peaks: { height: 0.98, sharp: 1.5, foot: '#5c5f4c', rock: '#77716a', top: '#f4f7fb', topAt: 78 },
  },
  jungle: {
    sky: 'misty', sunAt: [0.6196, 44.5], ambient: 1.6, bounce: '#55662f', fog: [26, 430],
    ground: { land: 'brown_mud_leaves_01', road: 'gravel_road', rock: 'mossy_rock', landTint: '#c3d6a0', roadTint: '#e8cbb0', rockTint: '#c6d3a8', landSize: 4.5, roadSize: 5 },
    patches: 0.3, wet: 1,
    conifers: [g('broadleaf', 'a', 1.35, '#e2ff9e'), g('palmbush', 'a', 1.5), g('spreading', 'a', 1.4, '#d8ff94')], others: [g('palm', 'a', 1.35), g('palmbush', 'b', 1.5), g('palm', 'b', 1.3)],
    rocks: [g('slab', 'a', 1, '#8f9f6c'), g('stone', 'a', 1, '#99a87a'), g('shard', 'a', 1, '#97a27a')],
    small: [g('fern', 'a', 1.9), g('flower', 'a', 1.9), g('flower', 'b', 1.9), g('broadplant', 'a', 1.3), g('palmbush', 'b', 0.42), g('fern', 'b', 2), g('broadplant', 'b', 1.5), g('fern', 'a', 1.4), g('shrub', 'b', 1.1)],
    undergrowth: 2, grass: 1.1, dense: 0.62, blade: ['#2c4a17', '#7fa03c'], bladeHeight: 1.35,
    peaks: { height: 0.62, sharp: 0.9, foot: '#33502a', rock: '#3f5f31', top: '#4a6b3a', topAt: 200 },
  },
};

/** Everything the landscape loads. */
export const modelsOf = ({ conifers, others, rocks, small }: Look) => [...new Set([...conifers, ...others, ...rocks, ...small].map((x) => x.model).filter((m) => !BUILT.includes(m))), 'log', 'tyre'];
