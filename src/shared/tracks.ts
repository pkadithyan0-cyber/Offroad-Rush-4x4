// The tracks. Everything here is plain data: edit a route to change the road.
export type TrackId = 'pine-ridge' | 'mudwater' | 'dune-sea' | 'summit' | 'jungle';
/** Decides the plants, rocks, ground pictures and sounds. */
export type Theme = 'mountain' | 'forest' | 'desert' | 'rock' | 'jungle';

export interface TrackDef {
  id: TrackId;
  name: string;
  tagline: string;
  theme: Theme;
  /** What the tyres roll on, on and beside the road. */
  ground: { road: 'road' | 'sand' | 'rock'; land: 'grass' | 'sand' | 'rock' };
  /** Bumpiness of the road: 1 is normal. */
  rough: number;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  /** Moves the noise, so every track has its own hills. */
  seed: number;
  /** Height of the rolling hills, in metres. */
  hills: number;
  /** Height of the hill in the middle of the map. */
  centre: number;
  /** [x, z] points the road passes through. */
  route: [number, number][];
  river: { width: number; points: [number, number][] } | null;
  /** Deep mud, as [start, end] fractions of a lap. */
  bogs: [number, number][];
  /** The sea: straight coasts as [x, z, distance from the middle] and round bays as [x, z, radius]. */
  sea?: { level: number; coasts: [number, number, number][]; bays: [number, number, number][]; /** Huts on posts, as [x, z, turn]. */ huts: [number, number, number][] };
  /** Which river crossings are bridges, counted along the river. The others are fords. */
  bridges?: number[];
  /** Climbs and dips of the road: [where on the lap 0 to 1, length to each side in metres, height]. */
  lifts?: [number, number, number][];
  /** Wooden jumps across the full road, as fractions of a lap. */
  jumps?: number[];
  /** Narrow paths that cut a corner. Each starts and ends on the road, between two checkpoints. */
  shortcuts?: [number, number][][];
  /** Metres beside the road before the land takes its own height. Small numbers make cliffs. */
  verge?: number;
  obstacles: number;
  trees: number;
  sky: { haze: string; sun: string; sunDirection: [number, number, number]; sunPower: number };
  water: string;
  /** Colour multiplier for grass and plants. */
  foliage: string;
}

export const TRACKS: TrackDef[] = [
  {
    id: 'pine-ridge',
    name: 'Pine Ridge',
    tagline: 'Flowing mountain road with a river bridge, a ford and a big jump',
    theme: 'mountain', ground: { road: 'road', land: 'grass' }, rough: 1,
    difficulty: 'Easy',
    seed: 0, hills: 20, centre: 26,
    route: [
      [0, -150], [70, -140], [132, -112], [155, -50], [108, -22], [98, 22], [138, 62],
      [146, 122], [88, 154], [28, 116], [-40, 126], [-100, 152], [-154, 108],
      [-128, 40], [-72, 12], [-92, -42], [-150, -72], [-138, -128], [-70, -128],
    ],
    river: { width: 13, points: [[-205, 20], [-165, 45], [-128, 50], [-90, 62], [-45, 78], [0, 80], [48, 76], [85, 62], [122, 48], [165, 40], [205, 55]] },
    bogs: [[0.2, 0.235], [0.84, 0.875]],
    bridges: [1], jumps: [0.07], lifts: [[0.44, 90, 7], [0.82, 80, 6]], verge: 18,
    shortcuts: [[[-42, 127], [-55, 131], [-95, 124], [-136, 133], [-145, 124]]],
    obstacles: 14, trees: 950,
    sky: { haze: '#b7c5d8', sun: '#ffe3b8', sunDirection: [-0.55, 0.52, 0.5], sunPower: 4.8 },
    water: '#2f5a55', foliage: '#ffffff',
  },
  {
    id: 'mudwater',
    name: 'Mudwater Valley',
    tagline: 'Muddy forest: deep bogs, a timber bridge and low sun',
    theme: 'forest', ground: { road: 'road', land: 'grass' }, rough: 1,
    difficulty: 'Medium',
    seed: 311, hills: 13, centre: 14,
    route: [
      [-20, -160], [55, -165], [120, -140], [160, -80], [120, -35], [60, -45], [45, 5],
      [100, 45], [165, 60], [150, 130], [85, 160], [25, 130], [-25, 85],
      [-80, 110], [-130, 150], [-170, 95], [-150, 30], [-95, 15], [-85, -45], [-150, -75], [-140, -140], [-80, -165],
    ],
    river: { width: 17, points: [[-200, -20], [-150, -22], [-100, -18], [-50, -20], [0, -25], [48, -18], [95, 5], [140, -5], [205, -10]] },
    bogs: [[0.07, 0.12], [0.36, 0.4], [0.56, 0.61], [0.9, 0.94]],
    bridges: [1], jumps: [0.05], lifts: [[0.45, 80, 6]], verge: 20,
    shortcuts: [[[18, 125], [8, 115], [-38, 114], [-85, 112], [-95, 123]]],
    obstacles: 16, trees: 800,
    sky: { haze: '#d3c4ac', sun: '#ffc081', sunDirection: [-0.72, 0.34, 0.45], sunPower: 5 },
    water: '#6b5232', foliage: '#fff0c2',
  },
  {
    id: 'dune-sea',
    name: 'Palm Coast',
    tagline: 'Beach roads, piers over the sea and sunny dunes',
    theme: 'desert', ground: { road: 'sand', land: 'sand' }, rough: 0.8,
    difficulty: 'Medium',
    seed: 523, hills: 15, centre: 10,
    route: [
      [0, -155], [65, -150], [125, -125], [162, -70], [148, -12], [98, 8], [92, 62],
      [146, 98], [132, 150], [66, 160], [8, 150], [-20, 108], [-68, 98], [-104, 142], [-150, 128],
      [-158, 66], [-152, 6], [-108, -14], [-66, -8], [-62, -48], [-112, -66], [-154, -108], [-110, -156], [-50, -140],
    ],
    river: null,
    bogs: [],
    sea: { level: -1, coasts: [[-1, 0, 176], [0, 1, 182]], bays: [[-160, 64, 46], [68, 172, 44]], huts: [[-190, 92, 1.2], [-196, 66, 1.6], [-190, 40, 2], [48, 198, 2.8], [72, 204, 3.1], [97, 199, 3.5]] },
    jumps: [0.05, 0.9], lifts: [[0.2, 60, 7]], verge: 20,
    shortcuts: [[[158, -84], [160, -74], [136, -40], [109, -4], [99, 6]]],
    obstacles: 14, trees: 170,
    sky: { haze: '#d8dcdb', sun: '#ffe6bd', sunDirection: [-0.62, 0.42, 0.42], sunPower: 4.2 },
    water: '#2a7f8c', foliage: '#ffffff',
  },
  {
    id: 'summit',
    name: 'Summit Trail',
    tagline: 'Cliff roads, steep drops, hairpins and a high bridge',
    theme: 'rock', ground: { road: 'rock', land: 'rock' }, rough: 1.7,
    difficulty: 'Hard',
    seed: 77, hills: 34, centre: 20,
    route: [
      [10, -165], [80, -164], [146, -138], [166, -78], [128, -50], [88, -96], [44, -108], [28, -66], [72, -34],
      [70, 8], [118, 34], [166, 48], [164, 112], [112, 156], [64, 128], [44, 76], [-6, 66],
      [-26, 118], [-78, 160], [-146, 146], [-164, 88], [-108, 72], [-62, 32], [-98, -8], [-160, -22], [-158, -84], [-96, -76], [-62, -112], [-40, -150],
    ],
    river: { width: 11, points: [[-195, 5], [-150, 10], [-112, 8], [-80, 18], [-45, 32], [0, 38], [40, 34], [75, 5], [120, 15], [195, 0]] },
    bogs: [[0.34, 0.37], [0.74, 0.77]],
    bridges: [1], jumps: [0.07], lifts: [[0.15, 130, 12], [0.6, 150, 14]], verge: 9,
    shortcuts: [[[146, -56], [134, -49], [83, -73], [32, -98], [29, -84]], [[38, 72], [26, 66], [-12, 106], [-50, 146], [-62, 153]]],
    obstacles: 20, trees: 1000,
    sky: { haze: '#a9bdd8', sun: '#fff1dc', sunDirection: [0.5, 0.6, 0.45], sunPower: 3.3 },
    water: '#2b6470', foliage: '#d9ecdf',
  },
  {
    id: 'jungle',
    name: 'Emerald Jungle',
    tagline: 'Tropical trails, palms and flowers, two hidden shortcuts',
    theme: 'jungle', ground: { road: 'road', land: 'grass' }, rough: 1.25,
    difficulty: 'Hard',
    seed: 904, hills: 17, centre: 18,
    route: [
      [15, -158], [70, -165], [128, -148], [165, -95], [130, -52], [78, -62], [52, -20],
      [92, 22], [150, 32], [168, 88], [125, 142], [68, 120], [28, 72], [-20, 108], [-28, 158],
      [-92, 165], [-152, 132], [-165, 72], [-112, 48], [-72, 5], [-112, -38], [-165, -62], [-158, -128], [-98, -158], [-40, -142],
    ],
    river: { width: 14, points: [[-205, -5], [-160, 5], [-118, 12], [-80, 28], [-40, 34], [5, 28], [50, 18], [78, 4], [115, -12], [160, -8], [205, -20]] },
    bogs: [[0.1, 0.14], [0.52, 0.56], [0.86, 0.9]],
    bridges: [1], jumps: [0.05], lifts: [[0.44, 90, 7], [0.9, 90, 6]], verge: 14,
    shortcuts: [[[151, -68], [142, -59], [95, -43], [50, -24], [55, -11]], [[-156, 127], [-162, 114], [-141, 85], [-121, 55], [-110, 47]]],
    obstacles: 16, trees: 1050,
    sky: { haze: '#cbcfcd', sun: '#fff0c9', sunDirection: [0.42, 0.66, -0.4], sunPower: 4.6 },
    water: '#4d6a45', foliage: '#ffffff',
  },
];

export const isTrackId = (v: unknown): v is TrackId => TRACKS.some((t) => t.id === v);
export const trackDef = (id: TrackId): TrackDef => TRACKS.find((t) => t.id === id)!;
