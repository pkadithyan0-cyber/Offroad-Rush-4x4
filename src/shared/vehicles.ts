// The vehicles, their handling and the customization choices.
import { SHAPES, type Shape } from './shapes';

export type VehicleId =
  | 'trail-boss' | 'classic' | 'ridgeback' | 'nomad' | 'dust-devil'
  | 'desert-buggy' | 'mountain-king' | 'thunder-raptor' | 'rock-crawler' | 'iron-explorer';

export interface Tuning {
  mass: number; // kg
  engineForce: number; // N, all four wheels together at low speed
  enginePower: number; // W, limits the force as speed rises
  topSpeed: number; // m/s
  reverseSpeed: number; // m/s
  brakeDecel: number; // m/s²
  steerSlow: number; // radians of front wheel angle when slow
  steerFast: number; // and at top speed
  springStiffness: number;
  springRest: number; // m
  springTravel: number; // m
  gripMud: number;
  gripGrass: number;
  gripSand: number;
  gripRock: number;
  /** How well it keeps going in bogs and water: 1 is normal, higher is better. */
  wading: number;
}

export interface VehicleDef {
  id: VehicleId; name: string; kind: string; description: string; tuning: Tuning; shape: Shape;
  /** The colour it wears in the showroom. */
  paint: PaintId;
  /** Which of the three drivers sits in it. */
  driver: 1 | 2 | 3;
}

const JEEP: Tuning = {
  mass: 1700, engineForce: 11500, enginePower: 135000, topSpeed: 29, reverseSpeed: 9, brakeDecel: 8.5,
  steerSlow: 0.56, steerFast: 0.1, springStiffness: 27, springRest: 0.45, springTravel: 0.34,
  gripMud: 1.45, gripGrass: 1.15, gripSand: 1.12, gripRock: 1.5, wading: 1,
};
const make = (id: VehicleId, name: string, kind: string, paint: PaintId, driver: 1 | 2 | 3, description: string, tuning: Partial<Tuning>): VehicleDef =>
  ({ id, name, kind, paint, driver, description, tuning: { ...JEEP, ...tuning }, shape: SHAPES[id] });

export const VEHICLES: VehicleDef[] = [
  make('trail-boss', 'Trail Boss', 'Open-top trail 4x4', 'ember', 2, 'The all-rounder. Balanced power, grip and steering, on huge mud tyres.', {}),
  make('classic', 'Classic 4x4', 'Heritage 4x4', 'fern', 1, 'Light, simple and tough. Turns tightly and shrugs off grass and mud.',
    { mass: 1550, engineForce: 10200, enginePower: 118000, topSpeed: 28, steerSlow: 0.6, gripMud: 1.5, gripGrass: 1.25, wading: 1.1 }),
  make('ridgeback', 'Ridgeback Pickup', 'Work pickup', 'brick', 2, 'Heavy and strong. Pulls hard out of mud and up climbs.',
    { mass: 2100, engineForce: 15200, enginePower: 162000, topSpeed: 28.4, steerSlow: 0.52, brakeDecel: 8, gripMud: 1.42, wading: 1.5 }),
  make('nomad', 'Nomad Expedition', 'Expedition wagon', 'bone', 1, 'Packed for a month away. The most grip on grass, fords and tight bends.',
    { mass: 1950, engineForce: 12400, enginePower: 140000, topSpeed: 28, gripMud: 1.62, gripGrass: 1.35, springStiffness: 25, wading: 1.3 }),
  make('dust-devil', 'Dust Devil', 'Rally buggy', 'signal', 3, 'Light and very quick, but it slides and hates deep water.',
    { mass: 1250, engineForce: 9600, enginePower: 118000, topSpeed: 30.6, steerSlow: 0.6, gripMud: 1.32, gripGrass: 1.08, gripSand: 1.24, gripRock: 1.32, brakeDecel: 9, wading: 0.7 }),
  make('desert-buggy', 'Desert Buggy', 'Dune buggy', 'cobalt', 3, 'Long-travel springs and paddle grip. Floats over soft sand.',
    { mass: 1180, engineForce: 9000, enginePower: 110000, topSpeed: 30, steerSlow: 0.6, springStiffness: 23, gripMud: 1.34, gripGrass: 1.12, gripSand: 1.4, gripRock: 1.3, brakeDecel: 9, wading: 0.75 }),
  make('mountain-king', 'Mountain King', 'Heavy 4x4', 'signal', 2, 'Three tonnes of torque. Slow to turn, almost impossible to stop.',
    { mass: 2700, engineForce: 19500, enginePower: 205000, topSpeed: 27.8, steerSlow: 0.5, brakeDecel: 7.6, gripMud: 1.52, gripGrass: 1.24, gripRock: 1.58, wading: 1.7 }),
  make('thunder-raptor', 'Thunder Raptor', 'Desert race truck', 'ember', 3, 'Built to fly. The highest top speed, with long travel to land the jumps.',
    { mass: 2000, engineForce: 15400, enginePower: 188000, topSpeed: 31.4, steerSlow: 0.52, steerFast: 0.095, brakeDecel: 8.8, gripMud: 1.38, gripGrass: 1.12, gripSand: 1.3, gripRock: 1.4, wading: 0.9 }),
  make('rock-crawler', 'Rock Crawler', 'Extreme crawler', 'lagoon', 1, 'Monstrous tyres and low gearing. Climbs what others drive around.',
    { mass: 1900, engineForce: 17000, enginePower: 128000, topSpeed: 26.8, steerSlow: 0.62, springStiffness: 24, gripMud: 1.6, gripGrass: 1.34, gripSand: 1.2, gripRock: 1.85, wading: 1.6 }),
  make('iron-explorer', 'Iron Explorer', 'Long-range expedition 4x4', 'sand', 1, 'Unhurried and unstoppable. Deep wading and steady on any ground.',
    { mass: 2200, engineForce: 14200, enginePower: 146000, topSpeed: 27.6, gripMud: 1.56, gripGrass: 1.3, gripSand: 1.2, gripRock: 1.6, springStiffness: 25, wading: 1.8 }),
];

/** Gear for a speed: -1 is reverse, 0 is neutral. */
export const GEARS = 5;
export function gearAt(speed: number, topSpeed: number) {
  if (speed < -0.5) return -1;
  if (speed < 0.5) return 0;
  return Math.min(GEARS, 1 + Math.floor((speed / topSpeed) ** 0.85 * GEARS));
}

export const PAINTS = {
  ember: { name: 'Ember orange', color: '#d9560f' },
  signal: { name: 'Signal yellow', color: '#e8a912' },
  brick: { name: 'Brick red', color: '#a81f16' },
  fern: { name: 'Fern green', color: '#3f6b2f' },
  lagoon: { name: 'Lagoon', color: '#12757e' },
  cobalt: { name: 'Cobalt', color: '#1c49a6' },
  sand: { name: 'Desert sand', color: '#b99a69' },
  bone: { name: 'Bone white', color: '#dcd8cb' },
  gunmetal: { name: 'Gunmetal', color: '#4a5157' },
  coal: { name: 'Coal black', color: '#15171a' },
} as const;
export const RIMS = {
  alloy: { name: 'Alloy', color: '#b9bdc0' },
  black: { name: 'Black', color: '#1d1f21' },
  bronze: { name: 'Bronze', color: '#8f6231' },
  white: { name: 'White', color: '#e9e7e0' },
} as const;
export type PaintId = keyof typeof PAINTS;
export type RimId = keyof typeof RIMS;

export interface Loadout { vehicle: VehicleId; paint: PaintId; rims: RimId; rack: boolean; lights: boolean; snorkel: boolean }
export const DEFAULT_LOADOUT: Loadout = { vehicle: 'trail-boss', paint: 'ember', rims: 'alloy', rack: true, lights: true, snorkel: false };

export const vehicleDef = (id: VehicleId): VehicleDef => VEHICLES.find((v) => v.id === id) ?? VEHICLES[0];

/** Accepts anything and returns a valid loadout, or null. */
export function parseLoadout(value: unknown): Loadout | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (!VEHICLES.some((d) => d.id === v.vehicle)) return null;
  if (typeof v.paint !== 'string' || !Object.hasOwn(PAINTS, v.paint)) return null;
  if (typeof v.rims !== 'string' || !Object.hasOwn(RIMS, v.rims)) return null;
  if (typeof v.rack !== 'boolean' || typeof v.lights !== 'boolean' || typeof v.snorkel !== 'boolean') return null;
  return { vehicle: v.vehicle as VehicleId, paint: v.paint as PaintId, rims: v.rims as RimId, rack: v.rack, lights: v.lights, snorkel: v.snorkel };
}
