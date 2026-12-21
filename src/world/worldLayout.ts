/**
 * Single source of truth for Phase 1 spatial layout, interconnected path network,
 * island silhouettes, landmark/arch placements, fire positions, camera presets,
 * and jump-gap validation rules.
 *
 * Scale: strictly 1 Three.js unit = 1 meter. Human eye height = 1.7m.
 */

export type Vec3Tuple = [number, number, number];

export type IslandId =
  | 'research_runway'
  | 'signal_spire'
  | 'archive_terrace'
  | 'foundry_shelf'
  | 'summit_stone';

export interface IslandLayout {
  id: IslandId;
  label: string;
  subtitle: string;
  center: Vec3Tuple;
  width: number; // X span (m)
  depth: number; // Z span (m)
  thickness: number; // Vertical rock mass depth below top surface (m)
  rotationY: number; // radians
  seed: number;
  shardCount: number; // 6–10 debris shards drifting beneath
  stepProfile: number; // strata prominence factor
  lobeBias: [number, number]; // subtle asymmetry for non-uniform rock silhouette
}

export interface SteppingStoneLayout {
  id: string;
  segment: string;
  tier: 'primary' | 'cross' | 'ground';
  position: Vec3Tuple; // top-center resting coordinate in world space (m)
  rotationY: number;
  scale: Vec3Tuple;
}

export interface IslandArchLayout {
  id: string;
  islandId: IslandId;
  label: string;
  x: number;
  z: number;
  rotationY: number;
  scale: Vec3Tuple;
  /** Optional subtle ground offset to keep piers seated tightly on sloped rims */
  sink?: number;
}

export interface FireSiteLayout {
  id: string;
  kind: 'brazier' | 'hearth';
  x: number;
  z: number;
  scale: number;
  lightIntensity: number;
}

export interface GapValidationEntry {
  segment: string;
  tier: 'primary' | 'cross';
  fromId: string;
  toId: string;
  from: Vec3Tuple;
  to: Vec3Tuple;
  horizontalDistance: number;
  verticalRise: number;
  horizontalEdgeGap: number;
  horizontalOk: boolean;
  verticalOk: boolean;
  ok: boolean;
}

export interface ClientPillarLayout {
  id: string;
  label: string;
  x: number;
  z: number;
  rotationY: number;
  scale: Vec3Tuple;
}

export interface CameraPreset {
  id: string;
  label: string;
  position: Vec3Tuple;
  target: Vec3Tuple;
}

export const JUMP_LIMITS = {
  maxHorizontalGap: 4.2,
  maxVerticalRise: 2.1,
} as const;

export const HUMAN_EYE_HEIGHT = 1.7;

export const SPAWN_CONFIG = {
  position: [0, 3.2, 42] as Vec3Tuple,
  eyePosition: [0, 3.2 + HUMAN_EYE_HEIGHT, 42] as Vec3Tuple,
  facing: [0, 0, -1] as Vec3Tuple, // North (-Z)
};

export const BASE_TERRAIN_CONFIG = {
  size: 140,
  segments: 96,
  center: [0, 0, 0] as Vec3Tuple,
  minElevation: 0,
  maxElevation: 18,
  spawnClearing: {
    x: 0,
    z: 42,
    radius: 10.5,
    targetElevation: 3.2,
  },
  waterBasin: {
    x: 12,
    y: 1.2,
    z: 26,
    radiusX: 11.5,
    radiusZ: 9.0,
    bedDepth: 1.6,
  },
};

export const ORIGIN_ARCH_LAYOUT = {
  x: 0,
  z: 36.2,
  rotationY: 0, // opening faces North-South (-Z / +Z) along the summit sightline
  scale: [1, 1, 1] as Vec3Tuple,
};

export const SUMMIT_MONOLITH_LAYOUT = {
  islandId: 'summit_stone' as IslandId,
  offsetX: 0,
  offsetZ: -2.6,
  rotationY: 0,
  scale: [1, 1, 1] as Vec3Tuple,
};

export const CLIENT_PILLARS: ClientPillarLayout[] = [
  { id: 'client_01', label: 'Client Pillar I', x: -7.8, z: 38.6, rotationY: 0.14, scale: [1, 1.0, 1] },
  { id: 'client_02', label: 'Client Pillar II', x: 7.4, z: 39.2, rotationY: -0.22, scale: [1, 0.94, 1] },
  { id: 'client_03', label: 'Client Pillar III', x: -8.6, z: 32.8, rotationY: 0.36, scale: [1, 1.06, 1] },
  { id: 'client_04', label: 'Client Pillar IV', x: 6.8, z: 32.2, rotationY: -0.11, scale: [1, 0.98, 1] },
];

/**
 * Starting-area basalt fire braziers and stone campfire hearth framing the Origin Arch
 * and spawn walkway so warm amber light contrasts against the cool overcast Deccan mist.
 */
export const FIRE_SITES: FireSiteLayout[] = [
  { id: 'brazier_arch_sw', kind: 'brazier', x: -3.55, z: 38.0, scale: 1.05, lightIntensity: 30 },
  { id: 'brazier_arch_se', kind: 'brazier', x: 3.55, z: 38.0, scale: 1.05, lightIntensity: 30 },
  { id: 'brazier_arch_nw', kind: 'brazier', x: -3.45, z: 34.4, scale: 0.88, lightIntensity: 18 },
  { id: 'brazier_arch_ne', kind: 'brazier', x: 3.45, z: 34.4, scale: 0.88, lightIntensity: 18 },
  { id: 'hearth_spawn_east', kind: 'hearth', x: 3.6, z: 42.2, scale: 1.0, lightIntensity: 26 },
  { id: 'brazier_spawn_west', kind: 'brazier', x: -3.8, z: 42.0, scale: 0.92, lightIntensity: 20 },
];

/**
 * Grounded stepping-stone walkway connecting the Origin Arch clearing directly
 * to the original West ascending trailhead (-6.5, 29.0).
 * Y values are resolved dynamically on exact terrain height during scene assembly.
 */
export const GROUND_PATH_NODES: Array<{ id: string; segment: string; x: number; z: number; rotationY: number }> = [
  // Central threshold from spawn through arch
  { id: 'ground_c1', segment: 'Spawn Approach', x: 0.0, z: 39.2, rotationY: 0.04 },
  { id: 'ground_c2', segment: 'Spawn Approach', x: 0.0, z: 33.4, rotationY: -0.05 },
  // West branch -> Island 1 trailhead (-6.5, 29.0)
  { id: 'ground_w1', segment: 'Base West Trail', x: -2.4, z: 31.8, rotationY: -0.68 },
  { id: 'ground_w2', segment: 'Base West Trail', x: -4.6, z: 30.4, rotationY: -0.78 },
];

/**
 * The 5 floating Deccan basalt islands ascending toward the Summit.
 * `center[1]` denotes the mean top plateau elevation (walkable surface).
 */
export const ISLANDS: IslandLayout[] = [
  {
    id: 'research_runway',
    label: 'Island 1 · Foundation Runway',
    subtitle: 'Elongated plateau · 20 × 11 × 7m',
    center: [-18, 20, 16],
    width: 20,
    depth: 11,
    thickness: 7,
    rotationY: 0.28,
    seed: 101,
    shardCount: 10,
    stepProfile: 0.85,
    lobeBias: [0.14, -0.06],
  },
  {
    id: 'signal_spire',
    label: 'Island 2 · Signal Spire',
    subtitle: 'Terraced rock · 15.5 × 13.5 × 9m',
    center: [16, 31, 4],
    width: 15.5,
    depth: 13.5,
    thickness: 9,
    rotationY: -0.35,
    seed: 207,
    shardCount: 11,
    stepProfile: 1.0,
    lobeBias: [-0.12, 0.12],
  },
  {
    id: 'archive_terrace',
    label: 'Island 3 · Archive Terrace',
    subtitle: 'Stepped quarry plateau · 17.2 × 15.2 × 10m',
    center: [-14, 42, -12],
    width: 17.2,
    depth: 15.2,
    thickness: 10,
    rotationY: 0.42,
    seed: 313,
    shardCount: 11,
    stepProfile: 0.95,
    lobeBias: [0.12, 0.14],
  },
  {
    id: 'foundry_shelf',
    label: 'Island 4 · Foundry Shelf',
    subtitle: 'Cantilevered shelf · 14.5 × 12.2 × 8m',
    center: [11, 54, -22],
    width: 14.5,
    depth: 12.2,
    thickness: 8,
    rotationY: -0.52,
    seed: 419,
    shardCount: 10,
    stepProfile: 1.05,
    lobeBias: [-0.2, -0.1],
  },
  {
    id: 'summit_stone',
    label: 'Summit · Floating Stone',
    subtitle: 'Monumental basalt mesa · 22 × 22 × 13m',
    center: [0, 68, -32],
    width: 22,
    depth: 22,
    thickness: 13,
    rotationY: 0.04,
    seed: 523,
    shardCount: 16,
    stepProfile: 1.1,
    lobeBias: [0.06, -0.05],
  },
];

interface PathDefinition {
  segment: string;
  tier: 'primary' | 'cross';
  fromLabel: string;
  toLabel: string;
  fromIsland?: IslandId;
  toIsland?: IslandId;
  from: Vec3Tuple;
  to: Vec3Tuple;
  control: Vec3Tuple;
  stoneCount: number;
  seed: number;
  addFromArch?: boolean;
  addToArch?: boolean;
  archScale?: Vec3Tuple;
}

/**
 * Original single ascending stone spine: Base -> I1 -> I2 -> I3 -> I4 -> Summit.
 * Every single hop enforces center-to-center horizontal <= 4.2m and vertical rise <= 2.1m.
 */
const PATH_DEFINITIONS: PathDefinition[] = [
  {
    segment: 'Base -> Island 1',
    tier: 'primary',
    fromLabel: 'Base West Ridge',
    toLabel: 'research_runway',
    toIsland: 'research_runway',
    from: [-6.5, 4.1, 29.0],
    to: [-10.0, 20.0, 15.2],
    control: [-2.4, 12.2, 20.6],
    stoneCount: 9,
    seed: 11,
  },
  {
    segment: 'Island 1 -> Island 2',
    tier: 'primary',
    fromLabel: 'research_runway',
    toLabel: 'signal_spire',
    fromIsland: 'research_runway',
    toIsland: 'signal_spire',
    from: [-9.8, 20.0, 12.9],
    to: [9.3, 31.0, 6.2],
    control: [-0.2, 25.5, 11.4],
    stoneCount: 6,
    seed: 22,
  },
  {
    segment: 'Island 2 -> Island 3',
    tier: 'primary',
    fromLabel: 'signal_spire',
    toLabel: 'archive_terrace',
    fromIsland: 'signal_spire',
    toIsland: 'archive_terrace',
    from: [12.1, 31.0, -1.6],
    to: [-7.2, 42.0, -8.5],
    control: [3.2, 36.5, -3.2],
    stoneCount: 6,
    seed: 33,
  },
  {
    segment: 'Island 3 -> Island 4',
    tier: 'primary',
    fromLabel: 'archive_terrace',
    toLabel: 'foundry_shelf',
    fromIsland: 'archive_terrace',
    toIsland: 'foundry_shelf',
    from: [-7.0, 42.0, -14.8],
    to: [5.4, 54.0, -19.8],
    control: [-0.8, 48.0, -12.8],
    stoneCount: 6,
    seed: 44,
  },
  {
    segment: 'Island 4 -> Summit',
    tier: 'primary',
    fromLabel: 'foundry_shelf',
    toLabel: 'summit_stone',
    fromIsland: 'foundry_shelf',
    toIsland: 'summit_stone',
    from: [6.6, 54.0, -25.8],
    to: [9.4, 68.0, -29.0],
    control: [16.5, 61.0, -32.2],
    stoneCount: 7,
    seed: 55,
  },
];

function evalQuadBezier(p0: Vec3Tuple, c: Vec3Tuple, p1: Vec3Tuple, t: number): Vec3Tuple {
  const u = 1 - t;
  return [
    u * u * p0[0] + 2 * u * t * c[0] + t * t * p1[0],
    u * u * p0[1] + 2 * u * t * c[1] + t * t * p1[1],
    u * u * p0[2] + 2 * u * t * c[2] + t * t * p1[2],
  ];
}

function pseudoRandom(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * Portal Navigation Refactor: all cross-island floating stepping slabs and stairs removed
 * so every floating Deccan basalt island hangs isolated and dramatic in the mist.
 */
function buildSteppingStones(): SteppingStoneLayout[] {
  return [];
}

/**
 * Places strictly ONE weathered monolithic basalt arch on each of the 5 floating stones,
 * positioned at its primary arrival threshold and oriented toward the incoming climb.
 * (Paired with the single Origin Arch on the base clearing = 6 arches total.)
 */
export const ISLAND_ARCHES: IslandArchLayout[] = [
  {
    id: 'arch_island_1',
    islandId: 'research_runway',
    label: 'Island 1 Arch · Foundation Runway',
    x: -12.43,
    z: 14.4,
    rotationY: Math.PI / 2 + 0.28,
    scale: [0.68, 0.72, 0.72],
    sink: 0.14,
  },
  {
    id: 'arch_island_2',
    islandId: 'signal_spire',
    label: 'Island 2 Arch · Signal Spire',
    x: 11.73,
    z: 4.04,
    rotationY: -Math.PI / 2 - 0.35,
    scale: [0.58, 0.64, 0.64],
    sink: 0.14,
  },
  {
    id: 'arch_island_3',
    islandId: 'archive_terrace',
    label: 'Island 3 Arch · Archive Terrace',
    x: -9.04,
    z: -10.71,
    rotationY: 0.42,
    scale: [0.55, 0.63, 0.62],
    sink: 0.14,
  },
  {
    id: 'arch_island_4',
    islandId: 'foundry_shelf',
    label: 'Island 4 Arch · Foundry Shelf',
    x: 7.85,
    z: -20.92,
    rotationY: -0.52,
    scale: [0.54, 0.62, 0.62],
    sink: 0.14,
  },
  {
    id: 'arch_summit',
    islandId: 'summit_stone',
    label: 'Summit Arch · Floating Stone',
    x: 0.0,
    z: -24.0,
    rotationY: 0, // Faces straight South toward Origin Arch on flat outer court, framing dais & relic behind
    scale: [0.68, 0.76, 0.72],
    sink: 0.14,
  },
];

export const STEPPING_STONES: SteppingStoneLayout[] = buildSteppingStones();

/** Nominal slab radius used for reporting edge-to-edge gap alongside center-to-center distance. */
const NOMINAL_SLAB_HALF_SPAN = 1.15;

export function validateSteppingGaps(
  overrideStarts?: Record<string, Vec3Tuple>,
): { entries: GapValidationEntry[]; maxHorizontal: number; maxVertical: number; violations: GapValidationEntry[] } {
  const entries: GapValidationEntry[] = [];
  let maxHorizontal = 0;
  let maxVertical = 0;

  for (const path of PATH_DEFINITIONS) {
    const start: Vec3Tuple = overrideStarts?.[path.segment] ?? path.from;
    const segStones = STEPPING_STONES.filter((s) => s.segment === path.segment);

    const nodes: Array<{ id: string; pos: Vec3Tuple; radius: number }> = [
      { id: path.fromLabel, pos: start, radius: 0.4 },
      ...segStones.map((s) => ({ id: s.id, pos: s.position, radius: NOMINAL_SLAB_HALF_SPAN })),
      { id: path.toLabel, pos: path.to, radius: 0.6 },
    ];

    for (let i = 0; i < nodes.length - 1; i++) {
      const a = nodes[i];
      const b = nodes[i + 1];
      const dx = b.pos[0] - a.pos[0];
      const dz = b.pos[2] - a.pos[2];
      const horiz = Math.hypot(dx, dz);
      const edgeGap = Math.max(0, horiz - (a.radius + b.radius) * 0.5);
      const dy = Math.abs(b.pos[1] - a.pos[1]);

      if (horiz > maxHorizontal) maxHorizontal = horiz;
      if (dy > maxVertical) maxVertical = dy;

      const horizontalOk = horiz <= JUMP_LIMITS.maxHorizontalGap;
      const verticalOk = dy <= JUMP_LIMITS.maxVerticalRise;

      entries.push({
        segment: path.segment,
        tier: path.tier,
        fromId: a.id,
        toId: b.id,
        from: a.pos,
        to: b.pos,
        horizontalDistance: Number(horiz.toFixed(2)),
        verticalRise: Number(dy.toFixed(2)),
        horizontalEdgeGap: Number(edgeGap.toFixed(2)),
        horizontalOk,
        verticalOk,
        ok: horizontalOk && verticalOk,
      });
    }
  }

  const violations = entries.filter((e) => !e.ok);
  if (violations.length > 0) {
    console.warn(
      `[worldLayout] ${violations.length} jump-gap violation(s) exceed limits (horiz <= ${JUMP_LIMITS.maxHorizontalGap}m, rise <= ${JUMP_LIMITS.maxVerticalRise}m):`,
      violations,
    );
  }
  return { entries, maxHorizontal, maxVertical, violations };
}

export const CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'overview',
    label: 'Overview',
    position: [28, 30, 68],
    target: [-1, 29, -4],
  },
  {
    id: 'spawn',
    label: 'Base Sightline',
    position: [0, 3.2 + HUMAN_EYE_HEIGHT, 44.2],
    target: [0, 26, -24],
  },
  {
    id: 'base',
    label: 'Arch & Fire',
    position: [9.5, 6.2, 46.5],
    target: [0, 4.6, 36.2],
  },
  {
    id: 'island_1',
    label: 'Island 1',
    position: [-5.5, 25.5, 28.5],
    target: [-19.2, 20.6, 15.8],
  },
  {
    id: 'island_2',
    label: 'Island 2',
    position: [5.5, 36.8, 17.5],
    target: [16.8, 32.0, 3.6],
  },
  {
    id: 'island_3',
    label: 'Island 3',
    position: [-6.5, 47.6, 2.2],
    target: [-14.2, 42.9, -11.8],
  },
  {
    id: 'island_4',
    label: 'Island 4',
    position: [19.8, 59.2, -11.4],
    target: [9.8, 55.2, -22.8],
  },
  {
    id: 'summit',
    label: 'Summit',
    position: [16.5, 77.5, -11.5],
    target: [0, 70.6, -32.2],
  },
];

export function getIslandById(id: IslandId): IslandLayout {
  const found = ISLANDS.find((i) => i.id === id);
  if (!found) throw new Error(`Unknown island id: ${id}`);
  return found;
}
