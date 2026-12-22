// Measured from the 3D models by the asset pipeline. Metres, with the ground at y = 0 and the middle of the wheelbase at z = 0.
import type { VehicleId } from './vehicles';

export interface Shape {
  /** Half the distance between the wheels, front and rear. */
  front: number; rear: number;
  wheelbase: number; radius: number;
  /** Steering wheel: centre, lean (radians) and radius. */
  steer: { at: [number, number, number]; tilt: number; r: number };
  min: [number, number, number]; max: [number, number, number];
  /** Equipment that is part of the 3D model. */
  rack: boolean; lights: boolean;
}

export const SHAPES: Record<VehicleId, Shape> = {
  'trail-boss': { front: 0.809, rear: 0.821, wheelbase: 2.697, radius: 0.516, steer: { at: [0.346, 1.538, -0.213], tilt: 0.336, r: 0.181 }, min: [-1.01, 0.37, -1.99], max: [1.02, 2.21, 2.01], rack: false, lights: false },
  'classic': { front: 0.789, rear: 0.789, wheelbase: 2.381, radius: 0.366, steer: { at: [0.425, 1.379, 0.216], tilt: 0.468, r: 0.166 }, min: [-1.08, 0.21, -2.14], max: [1.08, 1.95, 1.96], rack: false, lights: false },
  'ridgeback': { front: 0.758, rear: 0.757, wheelbase: 2.794, radius: 0.336, steer: { at: [0.365, 1.097, 0.418], tilt: 0.418, r: 0.156 }, min: [-1.03, 0.17, -2.5], max: [1.03, 1.85, 2.25], rack: false, lights: true },
  'nomad': { front: 0.781, rear: 0.781, wheelbase: 2.627, radius: 0.371, steer: { at: [0.363, 1.277, 0.296], tilt: 0.524, r: 0.168 }, min: [-0.92, 0.2, -2.79], max: [0.92, 2.47, 2.04], rack: true, lights: false },
  'dust-devil': { front: 1.033, rear: 1.335, wheelbase: 2.12, radius: 0.416, steer: { at: [-0.001, 1.061, 0.041], tilt: 0.201, r: 0.211 }, min: [-1.21, 0.33, -1.7], max: [1.21, 1.6, 1.6], rack: false, lights: false },
  'desert-buggy': { front: 0.893, rear: 0.893, wheelbase: 2.33, radius: 0.379, steer: { at: [0.331, 1.053, 0.253], tilt: 0.321, r: 0.196 }, min: [-1.03, 0.26, -1.94], max: [1.03, 1.84, 1.86], rack: false, lights: false },
  'mountain-king': { front: 0.971, rear: 0.97, wheelbase: 3.258, radius: 0.532, steer: { at: [0.525, 1.661, 0.613], tilt: 1.012, r: 0.222 }, min: [-1.35, 0.39, -2.48], max: [1.35, 2.37, 2.52], rack: false, lights: false },
  'thunder-raptor': { front: 0.946, rear: 0.946, wheelbase: 3.129, radius: 0.437, steer: { at: [0.446, 1.23, 0.215], tilt: 0.393, r: 0.221 }, min: [-1.29, 0.22, -2.83], max: [1.29, 2.21, 2.57], rack: false, lights: false },
  'rock-crawler': { front: 1.068, rear: 1.062, wheelbase: 2.73, radius: 0.624, steer: { at: [0.37, 1.68, 0.0], tilt: 0.42, r: 0.18 }, min: [-0.92, 0.49, -1.91], max: [0.92, 2.35, 2.09], rack: false, lights: false },
  'iron-explorer': { front: 0.857, rear: 0.842, wheelbase: 3.006, radius: 0.414, steer: { at: [-0.51, 1.36, 0.398], tilt: 0.5, r: 0.2 }, min: [-1.22, 0.12, -2.79], max: [1.22, 2.22, 2.11], rack: true, lights: false },
};
