// The makers of the 3D models. Their licence asks for this list to stay in the game.
import type { VehicleId } from './vehicles';

export const LICENCE = 'https://creativecommons.org/licenses/by/4.0/';
const on = 'https://sketchfab.com/3d-models/';
export const VEHICLE_CREDITS: { id: VehicleId; title: string; author: string; url: string }[] = [
  { id: 'trail-boss', title: 'Jeep Wrangler (free)', author: 'Dfuxxc', url: `${on}jeep-wrangler-free-4528c95e2c0c425585fc3a3f49f6bad9` },
  { id: 'classic', title: 'Red Expedition (UAZ Hunter)', author: 'tafooR', url: `${on}red-expedition-uaz-hunter-01de3d58f22c4f34b056c03cadb4e7d0` },
  { id: 'ridgeback', title: 'Lightbody Lifted ’85', author: 'Daniel Zhabotinsky', url: `${on}lightbody-lifted-85-low-poly-model-67beae18c3d24be68f9c8f0ec382d8e3` },
  { id: 'nomad', title: 'A Land Explorer (Free)', author: 'Danila Davydov', url: `${on}a-land-explorer-free-343551d39d87444997962ed73a924917` },
  { id: 'dust-devil', title: 'Dune Buggy “jump”', author: 'XP_Frost', url: `${on}dune-buggy-jump-c9838cac69904010923d5024168b0893` },
  { id: 'desert-buggy', title: 'Dune Buggy', author: 'yellingorange', url: `${on}dune-buggy-0c914465dcfa455b8cff170c6ed75d47` },
  { id: 'mountain-king', title: 'HUMMER H2', author: 'Peter_D', url: `${on}hummer-h2-5cd3ea8eb94c4f5597cc086b2df40e58` },
  { id: 'thunder-raptor', title: '’95 Ford F-150 prerunner baja truck', author: 'moto man 135', url: `${on}95-ford-f-150-prerunner-baja-truck-973a0057707345d78a818f4c8fde82d4` },
  { id: 'rock-crawler', title: 'Hatchback swapped Rock Crawler', author: 'RigaTony', url: `${on}hatchback-swapped-rock-crawler-7e1e6ef939494a24be53ef30a2142dae` },
  { id: 'iron-explorer', title: 'Land Rover Defender 110', author: 'meeww', url: `${on}land-rover-defender-110-5773ec04488b46148816b5f7a9f3f44f` },
];
