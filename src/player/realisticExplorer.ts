import * as THREE from 'three';
import {
  GROUND_PATH_NODES,
  SPAWN_CONFIG,
  STEPPING_STONES,
  getIslandById,
  type IslandId,
  type Vec3Tuple,
} from '../world/worldLayout';

export type ExplorerAnimState = 'idle' | 'walk' | 'sprint' | 'jump' | 'fall' | 'tumble';
export type ExplorerControlMode = 'auto' | 'manual';

export interface SurfaceSupport {
  y: number;
  islandId: IslandId | 'base' | 'slab';
}

export interface AutoWaypoint {
  pos: THREE.Vector3;
  kind: 'walk' | 'jump' | 'pause';
  islandId: IslandId | 'base' | 'slab';
  pauseSec?: number;
  label?: string;
}

export interface ExplorerOptions {
  sampleSupport: (x: number, y: number, z: number) => SurfaceSupport | null;
  resolveHorizontalObstacles?: (x: number, y: number, z: number, radius: number) => { x: number; z: number };
  /** Returns live slab top world position by slab id so auto-explorer hops squarely onto bobbing stones. */
  getSlabTopPosition?: (slabId: string) => THREE.Vector3 | null;
  /** Returns exact island surface Y at world XZ (used for waypoints & relic stops). */
  sampleIslandY?: (islandId: IslandId, wx: number, wz: number) => number;
  onCheckpoint?: (id: IslandId | 'base', pos: THREE.Vector3) => void;
  onRespawnFade?: (opacity: number) => void;
  onModeChange?: (mode: ExplorerControlMode) => void;
  onAutoReachSummit?: () => void;
}

export interface RealisticExplorerController {
  root: THREE.Group;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  yaw: number;
  cameraPitch: number;
  grounded: boolean;
  animState: ExplorerAnimState;
  activeIsland: IslandId | 'base';
  controlMode: ExplorerControlMode;
  getCameraForward: (out: THREE.Vector3) => THREE.Vector3;
  getTorsoWorldPosition: (out: THREE.Vector3) => THREE.Vector3;
  setControlsEnabled: (enabled: boolean) => void;
  setControlMode: (mode: ExplorerControlMode) => void;
  setAudioMuted: (muted: boolean) => void;
  unlockAudio: () => void;
  launchForFinale: (velocity: THREE.Vector3) => void;
  resetToSpawn: () => void;
  teleportTo: (pos: Vec3Tuple, facingYaw?: number) => void;
  update: (
    dt: number,
    elapsed: number,
    camera: THREE.PerspectiveCamera,
    options?: {
      driveCamera?: boolean;
      finaleOverride?: boolean;
      extraShake?: THREE.Vector3;
    },
  ) => void;
  dispose: () => void;
}

/** Subtle procedural fabric weave texture for natural non-plastic cloth roughness/detail. */
function createWeaveTexture(baseHex: string, contrast = 14): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const col = new THREE.Color(baseHex);
  const r0 = Math.round(col.r * 255);
  const g0 = Math.round(col.g * 255);
  const b0 = Math.round(col.b * 255);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const warp = ((x + y) % 4 === 0 ? 1 : -1) * contrast * 0.45;
      const weft = ((x * 3 + y * 5) % 7 === 0 ? 1 : -1) * contrast * 0.35;
      const grain = (Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
      const delta = warp + weft + (grain - 0.5) * contrast * 0.6;
      const r = Math.max(0, Math.min(255, Math.round(r0 + delta)));
      const g = Math.max(0, Math.min(255, Math.round(g0 + delta)));
      const b = Math.max(0, Math.min(255, Math.round(b0 + delta)));
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Subtle procedural stone/gravel footstep synth (Web Audio API). */
function createFootstepAudio() {
  let ctx: AudioContext | null = null;
  let noiseBuf: AudioBuffer | null = null;
  let muted = false;

  const ensure = () => {
    if (!ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      try {
        ctx = new AC();
        const len = Math.floor(ctx.sampleRate * 0.14);
        noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) {
          d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.25));
        }
      } catch {
        return null;
      }
    }
    return ctx;
  };

  return {
    unlock: () => {
      const c = ensure();
      if (c && c.state === 'suspended') {
        void c.resume().catch(() => {
          /* ignore */
        });
      }
    },
    setMuted: (m: boolean) => {
      muted = m;
    },
    playStep: (sprinting: boolean, isLanding = false) => {
      if (muted || !ctx || !noiseBuf || ctx.state !== 'running') return;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = (isLanding ? 190 : sprinting ? 360 : 280) + Math.random() * 85;
      filter.Q.value = 1.2;
      const gain = ctx.createGain();
      const vol = isLanding ? 0.14 : sprinting ? 0.065 : 0.04;
      gain.gain.setValueAtTime(vol, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start();
    },
    dispose: () => {
      if (ctx) {
        void ctx.close().catch(() => {
          /* ignore */
        });
        ctx = null;
      }
    },
  };
}

/**
 * Helper to convert island-local offset into world XZ using Three.js Y-rotation convention.
 */
function islandLocalToWorld(islandId: IslandId, lx: number, lz: number): [number, number] {
  const isl = getIslandById(islandId);
  const c = Math.cos(isl.rotationY);
  const s = Math.sin(isl.rotationY);
  return [isl.center[0] + lx * c + lz * s, isl.center[2] - lx * s + lz * c];
}

/**
 * Builds the exact ordered autonomous ascent route from Base Clearing through Origin Arch,
 * across every stepping stone slab and floating island (visiting each Relic Stone along the way),
 * up to the ceremonial Summit dais before the levitating Resume Relic.
 */
function buildAutoRoute(options: ExplorerOptions): AutoWaypoint[] {
  const wps: AutoWaypoint[] = [];
  const sampleBaseY = (x: number, z: number) =>
    options.sampleSupport(x, 12, z)?.y ?? SPAWN_CONFIG.position[1];
  const sampleIslY = (id: IslandId, x: number, z: number) =>
    options.sampleIslandY?.(id, x, z) ?? getIslandById(id).center[1];

  const pushWalk = (x: number, y: number, z: number, islandId: IslandId | 'base' | 'slab') =>
    wps.push({ pos: new THREE.Vector3(x, y, z), kind: 'walk', islandId });
  const pushJump = (x: number, y: number, z: number, islandId: IslandId | 'base' | 'slab') =>
    wps.push({ pos: new THREE.Vector3(x, y, z), kind: 'jump', islandId });
  const pushPause = (x: number, y: number, z: number, islandId: IslandId | 'base', sec: number, label: string) =>
    wps.push({ pos: new THREE.Vector3(x, y, z), kind: 'pause', islandId, pauseSec: sec, label });

  // 1. Base clearing -> straight through bare Origin Arch -> West trailhead
  pushWalk(0, sampleBaseY(0, 42), 42, 'base');
  for (const g of GROUND_PATH_NODES) {
    pushWalk(g.x, sampleBaseY(g.x, g.z), g.z, 'base');
  }
  pushWalk(-6.5, sampleBaseY(-6.5, 29.0), 29.0, 'base');

  const addSegmentSlabs = (segmentName: string) => {
    const slabs = STEPPING_STONES.filter((s) => s.segment === segmentName);
    for (const s of slabs) {
      const liveTop = options.getSlabTopPosition?.(s.id);
      const px = liveTop ? liveTop.x : s.position[0];
      const py = liveTop ? liveTop.y : s.position[1];
      const pz = liveTop ? liveTop.z : s.position[2];
      pushJump(px, py, pz, 'slab');
      wps[wps.length - 1].label = s.id; // live-tracked during playback!
    }
  };

  // 2. Climb Base -> Island 1 (`research_runway`)
  addSegmentSlabs('Base -> Island 1');
  {
    const [ex, ez] = islandLocalToWorld('research_runway', 7.4, -0.5);
    pushJump(ex, sampleIslY('research_runway', ex, ez), ez, 'research_runway');
    const [rx, rz] = islandLocalToWorld('research_runway', 2.8, -0.4); // Amber Basalt Core
    pushWalk(rx, sampleIslY('research_runway', rx, rz), rz, 'research_runway');
    pushPause(rx, sampleIslY('research_runway', rx, rz), rz, 'research_runway', 1.4, 'Island 1');
    const [ox, oz] = islandLocalToWorld('research_runway', 6.8, -2.5);
    pushWalk(ox, sampleIslY('research_runway', ox, oz), oz, 'research_runway');
  }

  // 3. Climb Island 1 -> Island 2 (`signal_spire`)
  addSegmentSlabs('Island 1 -> Island 2');
  {
    const [ex, ez] = islandLocalToWorld('signal_spire', -5.4, 2.0);
    pushJump(ex, sampleIslY('signal_spire', ex, ez), ez, 'signal_spire');
    const [rx, rz] = islandLocalToWorld('signal_spire', 1.6, 2.2); // Cobalt Signal Core
    pushWalk(rx, sampleIslY('signal_spire', rx, rz), rz, 'signal_spire');
    pushPause(rx, sampleIslY('signal_spire', rx, rz), rz, 'signal_spire', 1.4, 'Island 2');
    const [ox, oz] = islandLocalToWorld('signal_spire', -2.0, -4.8);
    pushWalk(ox, sampleIslY('signal_spire', ox, oz), oz, 'signal_spire');
  }

  // 4. Climb Island 2 -> Island 3 (`archive_terrace`)
  addSegmentSlabs('Island 2 -> Island 3');
  {
    const [ex, ez] = islandLocalToWorld('archive_terrace', 5.8, 2.8);
    pushJump(ex, sampleIslY('archive_terrace', ex, ez), ez, 'archive_terrace');
    const [rx, rz] = islandLocalToWorld('archive_terrace', 0.4, 2.4); // Emerald Archive Core
    pushWalk(rx, sampleIslY('archive_terrace', rx, rz), rz, 'archive_terrace');
    pushPause(rx, sampleIslY('archive_terrace', rx, rz), rz, 'archive_terrace', 1.4, 'Island 3');
    const [ox, oz] = islandLocalToWorld('archive_terrace', 5.8, -3.8);
    pushWalk(ox, sampleIslY('archive_terrace', ox, oz), oz, 'archive_terrace');
  }

  // 5. Climb Island 3 -> Island 4 (`foundry_shelf`)
  addSegmentSlabs('Island 3 -> Island 4');
  {
    const [ex, ez] = islandLocalToWorld('foundry_shelf', -5.2, 1.5);
    pushJump(ex, sampleIslY('foundry_shelf', ex, ez), ez, 'foundry_shelf');
    const [rx, rz] = islandLocalToWorld('foundry_shelf', -1.8, -1.5); // Crimson Foundry Core
    pushWalk(rx, sampleIslY('foundry_shelf', rx, rz), rz, 'foundry_shelf');
    pushPause(rx, sampleIslY('foundry_shelf', rx, rz), rz, 'foundry_shelf', 1.4, 'Island 4');
    const [ox, oz] = islandLocalToWorld('foundry_shelf', -1.2, -4.6);
    pushWalk(ox, sampleIslY('foundry_shelf', ox, oz), oz, 'foundry_shelf');
  }

  // 6. Climb Island 4 -> Summit Floating Stone (`summit_stone`)
  addSegmentSlabs('Island 4 -> Summit');
  {
    const [ex, ez] = islandLocalToWorld('summit_stone', 8.2, 2.8);
    pushJump(ex, sampleIslY('summit_stone', ex, ez), ez, 'summit_stone');
    const [rx, rz] = islandLocalToWorld('summit_stone', 2.4, 2.2); // Obsidian Sovereign Core
    pushWalk(rx, sampleIslY('summit_stone', rx, rz), rz, 'summit_stone');
    const [dx, dz] = islandLocalToWorld('summit_stone', 0.0, 2.9); // Front of ceremonial dais altar
    pushWalk(dx, sampleIslY('summit_stone', dx, dz), dz, 'summit_stone');
    pushPause(dx, sampleIslY('summit_stone', dx, dz), dz, 'summit_stone', 9999, 'Summit');
  }

  return wps;
}

/**
 * Heroic realistically proportioned 3D mountaineer / ronin-traveler (`height = 2.22m`,
 * exact grounded soles at y=0.000m, sculpted tapered anatomy, flowing crimson scarf,
 * articulated knees/elbows/coat-tail, expedition pack, autonomous story climbing AI,
 * and silky-smooth manual override).
 */
export function buildRealisticExplorer(
  canvasEl: HTMLElement,
  options: ExplorerOptions,
): RealisticExplorerController {
  const root = new THREE.Group();
  root.name = 'realistic_explorer_player';

  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'explorer_body_pivot';
  root.add(bodyPivot);

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  // Authentic tactile weathered cloth, crimson silk scarf, saddle leather, and dark iron PBR materials
  const coatTex = createWeaveTexture('#222830', 14);
  const trouserTex = createWeaveTexture('#34392f', 12);
  const scarfTex = createWeaveTexture('#9e241b', 16);
  texs.push(coatTex, trouserTex, scarfTex);

  const coatMat = trackMat(
    new THREE.MeshStandardMaterial({ map: coatTex, roughness: 0.86, metalness: 0.05 }),
  );
  const innerTunicMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#1b1f24', roughness: 0.88, metalness: 0.06 }),
  );
  const trouserMat = trackMat(
    new THREE.MeshStandardMaterial({ map: trouserTex, roughness: 0.9, metalness: 0.03 }),
  );
  const scarfMat = trackMat(
    new THREE.MeshStandardMaterial({ map: scarfTex, roughness: 0.72, metalness: 0.04, side: THREE.DoubleSide }),
  );
  const leatherMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#3b2b20', roughness: 0.66, metalness: 0.08 }),
  );
  const bootMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#211c18', roughness: 0.74, metalness: 0.1 }),
  );
  const armorMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#30363d', roughness: 0.42, metalness: 0.68 }),
  );
  const bronzeMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#b58d52', roughness: 0.34, metalness: 0.82 }),
  );
  const skinMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#b98867', roughness: 0.68, metalness: 0.02 }),
  );
  const hairMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#171515', roughness: 0.82, metalness: 0.04 }),
  );
  const lanternGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffcf86',
      emissive: new THREE.Color('#f09d38'),
      emissiveIntensity: 1.4,
      roughness: 0.25,
    }),
  );

  // Total realistic heroic scale: ~2.22m tall so explorer commands attention on giant basalt stairs!
  // Ground y = 0.00 -> ankle 0.12 -> knee 0.60 -> hip 1.12 -> waist 1.24 -> shoulder 1.78 -> head crown 2.22
  const hipY = 1.12;

  // --- PELVIS / WAIST SASH ---
  const pelvis = new THREE.Group();
  pelvis.position.y = hipY;
  bodyPivot.add(pelvis);

  const pelvisMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.19, 0.21, 0.2, 14)), trouserMat);
  pelvisMesh.scale.set(1.08, 1, 0.78);
  pelvisMesh.castShadow = true;
  pelvis.add(pelvisMesh);

  // Crimson silk waist sash & bronze buckle
  const sashMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.215, 0.215, 0.095, 16)), scarfMat);
  sashMesh.position.y = 0.08;
  sashMesh.scale.set(1.06, 1, 0.82);
  sashMesh.castShadow = true;
  pelvis.add(sashMesh);

  const buckleMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.1, 0.075, 0.04)), bronzeMat);
  buckleMesh.position.set(0, 0.08, -0.178);
  pelvis.add(buckleMesh);

  // Split weathered coat-tails hanging cleanly from waist to mid-thigh
  const coatTailFront = new THREE.Group();
  coatTailFront.position.set(0, 0.04, 0.14);
  pelvis.add(coatTailFront);
  const backSkirtGeo = trackGeo(new THREE.CylinderGeometry(0.21, 0.34, 0.56, 14, 1, true, Math.PI * 0.55, Math.PI * 1.9));
  const backSkirt = new THREE.Mesh(backSkirtGeo, coatMat);
  backSkirt.rotation.y = Math.PI * 0.5;
  backSkirt.position.set(0, -0.28, -0.12);
  backSkirt.castShadow = true;
  coatTailFront.add(backSkirt);

  // Small warm brass hip lantern on right hip for subtle readability in mist & twilight
  const lanternBody = new THREE.Group();
  lanternBody.position.set(0.23, 0.0, 0.02);
  const lCap = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.052, 0.042, 0.04, 8)), bronzeMat);
  lCap.position.y = 0.05;
  const lGlass = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.085, 8)), lanternGlowMat);
  const lBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.045, 0.052, 0.032, 8)), bronzeMat);
  lBase.position.y = -0.05;
  lanternBody.add(lCap, lGlass, lBase);
  const lanternLight = new THREE.PointLight('#f5b462', 0.85, 4.2, 2);
  lanternBody.add(lanternLight);
  pelvis.add(lanternBody);

  // --- TORSO / ATHLETIC UPPER BODY ---
  const spine = new THREE.Group();
  spine.position.y = 0.1;
  pelvis.add(spine);

  // Tapered athletic torso jacket
  const chestMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.27, 0.195, 0.58, 16)), coatMat);
  chestMesh.position.y = 0.29;
  chestMesh.scale.set(1.08, 1, 0.72);
  chestMesh.castShadow = true;
  chestMesh.receiveShadow = true;
  spine.add(chestMesh);

  // Inner dark cuirass vest plate + diagonal leather strap harness
  const vestMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.18, 0.44, 12)), innerTunicMat);
  vestMesh.position.set(0, 0.31, -0.04);
  vestMesh.scale.set(0.95, 1, 0.7);
  spine.add(vestMesh);

  const strapGeo = trackGeo(new THREE.BoxGeometry(0.055, 0.64, 0.32));
  const strap = new THREE.Mesh(strapGeo, leatherMat);
  strap.position.set(0.0, 0.3, -0.01);
  strap.rotation.z = 0.58;
  spine.add(strap);

  // Bronze shoulder pauldrons & draped mantle collar
  const mantleMesh = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.22, 0.068, 10, 22)), coatMat);
  mantleMesh.rotation.x = Math.PI * 0.5;
  mantleMesh.position.set(0, 0.56, 0.0);
  mantleMesh.scale.set(1.18, 0.92, 0.9);
  mantleMesh.castShadow = true;
  spine.add(mantleMesh);

  // Sculpted weathered field pack + bedroll + coiled rope on back (+Z)
  const packGroup = new THREE.Group();
  packGroup.position.set(0, 0.32, 0.24);
  const packMain = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.36, 0.46, 0.17)), leatherMat);
  packMain.castShadow = true;
  const bedroll = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.072, 0.072, 0.42, 10)), trouserMat);
  bedroll.rotation.z = Math.PI * 0.5;
  bedroll.position.set(0, 0.25, 0.02);
  bedroll.castShadow = true;
  const rope = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.095, 0.022, 8, 16)), bronzeMat);
  rope.position.set(0.04, -0.05, 0.095);
  packGroup.add(packMain, bedroll, rope);
  spine.add(packGroup);

  // --- FLOWING CRIMSON SCARF (5-segment wind-rippled tail!) ---
  const scarfCollar = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.155, 0.042, 8, 18)), scarfMat);
  scarfCollar.rotation.x = Math.PI * 0.5;
  scarfCollar.position.set(0, 0.61, 0);
  scarfCollar.castShadow = true;
  spine.add(scarfCollar);

  const scarfSegments: THREE.Group[] = [];
  let scarfParent: THREE.Object3D = spine;
  for (let s = 0; s < 5; s++) {
    const segPivot = new THREE.Group();
    if (s === 0) {
      segPivot.position.set(0.06, 0.6, 0.14);
      segPivot.rotation.x = 0.28;
    } else {
      segPivot.position.set(0, -0.21, 0.03);
    }
    const w = 0.145 - s * 0.015;
    const len = 0.23;
    const segMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, len, 0.022)), scarfMat);
    segMesh.position.y = -len * 0.5;
    segMesh.castShadow = true;
    segPivot.add(segMesh);
    scarfParent.add(segPivot);
    scarfSegments.push(segPivot);
    scarfParent = segPivot;
  }

  // --- SCULPTED HEAD, HAIR CREST & HEADBAND ---
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.62, -0.01);
  spine.add(headPivot);

  const neckMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.072, 0.088, 0.14, 12)), skinMat);
  neckMesh.position.y = 0.06;
  headPivot.add(neckMesh);

  // Realistic tapered oval skull (facing -Z)
  const skullMesh = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.145, 16, 14)), skinMat);
  skullMesh.scale.set(0.88, 1.08, 0.96);
  skullMesh.position.set(0, 0.22, -0.01);
  skullMesh.castShadow = true;
  headPivot.add(skullMesh);

  // Subtle nose bridge & brow contour facing -Z
  const noseMesh = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.028, 0.08, 6)), skinMat);
  noseMesh.rotation.x = -Math.PI * 0.45;
  noseMesh.position.set(0, 0.2, -0.155);
  headPivot.add(noseMesh);

  // Swept-back dark traveler hair silhouette (refined realistic volume)
  const hairCrown = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.156, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.65)), hairMat);
  hairCrown.scale.set(0.92, 1.06, 1.02);
  hairCrown.position.set(0, 0.24, 0.015);
  hairCrown.castShadow = true;
  headPivot.add(hairCrown);

  // Compact tied warrior/mountaineer ponytail sweeping backward
  const tailGeo = trackGeo(new THREE.ConeGeometry(0.055, 0.26, 8));
  tailGeo.rotateX(Math.PI * 0.62);
  const hairTail = new THREE.Mesh(tailGeo, hairMat);
  hairTail.position.set(0, 0.21, 0.2);
  headPivot.add(hairTail);

  // Subtle crimson traveler headband
  const bandMesh = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.138, 0.014, 6, 20)), scarfMat);
  bandMesh.rotation.x = Math.PI * 0.5 - 0.14;
  bandMesh.position.set(0, 0.28, -0.01);
  bandMesh.scale.set(0.94, 1.0, 1.0);
  headPivot.add(bandMesh);

  // --- ARTICULATED ARMS (shoulders -> elbows -> bracers -> gloved hands) ---
  const buildArm = (side: -1 | 1) => {
    const shoulderPivot = new THREE.Group();
    shoulderPivot.position.set(side * 0.31, 0.53, 0);
    spine.add(shoulderPivot);

    const pauldron = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.105, 12, 10)), armorMat);
    pauldron.scale.set(1.05, 0.85, 0.95);
    pauldron.position.set(side * 0.01, 0.02, 0);
    pauldron.castShadow = true;
    shoulderPivot.add(pauldron);

    const upperArm = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.072, 0.06, 0.33, 12)), coatMat);
    upperArm.position.y = -0.17;
    upperArm.castShadow = true;
    shoulderPivot.add(upperArm);

    const elbowPivot = new THREE.Group();
    elbowPivot.position.y = -0.34;
    shoulderPivot.add(elbowPivot);

    const elbowJoint = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.056, 10, 8)), coatMat);
    elbowPivot.add(elbowJoint);

    const forearm = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.058, 0.048, 0.28, 12)), armorMat);
    forearm.position.y = -0.14;
    forearm.castShadow = true;
    elbowPivot.add(forearm);

    const hand = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.05, 10, 8)), bootMat);
    hand.scale.set(0.85, 1.15, 0.72);
    hand.position.y = -0.31;
    hand.castShadow = true;
    elbowPivot.add(hand);

    return { shoulderPivot, elbowPivot };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // --- ARTICULATED LEGS (thighs -> knees -> greaves -> lugged boots seated strictly at y = 0.000m!) ---
  const buildLeg = (side: -1 | 1) => {
    const hipPivot = new THREE.Group();
    hipPivot.position.set(side * 0.125, 0.0, 0);
    pelvis.add(hipPivot);

    const thigh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.106, 0.084, 0.54, 12)), trouserMat);
    thigh.position.y = -0.27;
    thigh.castShadow = true;
    hipPivot.add(thigh);

    const kneePivot = new THREE.Group();
    kneePivot.position.y = -0.54;
    hipPivot.add(kneePivot);

    const kneePad = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.078, 10, 8)), armorMat);
    kneePad.position.set(0, 0, -0.015);
    kneePivot.add(kneePad);

    // Calf / armored shin greave descending cleanly to ankle (y = -0.46)
    const shin = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.082, 0.068, 0.48, 12)), armorMat);
    shin.position.y = -0.24;
    shin.castShadow = true;
    kneePivot.add(shin);

    // Sturdy mountain boot: total drop from hip = 0.54 + 0.58 = 1.12m => sole rests FLUSH at y = 0.000m!
    const bootSole = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.125, 0.095, 0.27)), bootMat);
    bootSole.position.set(0, -0.5325, -0.055);
    bootSole.castShadow = true;
    kneePivot.add(bootSole);

    const bootToe = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.062, 10, 8)), bootMat);
    bootToe.scale.set(1.0, 0.72, 1.0);
    bootToe.position.set(0, -0.535, -0.175);
    kneePivot.add(bootToe);

    return { hipPivot, kneePivot };
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // Subtle grounded contact shadow blob directly at y = 0.025m
  const shadowGeo = trackGeo(new THREE.CircleGeometry(0.52, 24));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#090c0f',
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    }),
  );
  const contactBlob = new THREE.Mesh(shadowGeo, shadowMat);
  contactBlob.position.y = 0.025;
  root.add(contactBlob);

  // --- PHYSICS, CAMERA & AUTONOMOUS EXPLORATION STATE ---
  const position = new THREE.Vector3(...SPAWN_CONFIG.position);
  const velocity = new THREE.Vector3();
  let yaw = 0; // 0 = facing North (-Z) through Origin Arch
  let cameraYaw = 0;
  let cameraPitch = 0.22;
  let cameraDist = 6.2; // comfortable heroic framing showing explorer + stairs ahead
  let grounded = true;
  let coyoteTimer = 0.16;
  let jumpBufferTimer = 0;
  let landingDip = 0;
  let walkPhase = 0;
  let stepAccum = 0;
  let animState: ExplorerAnimState = 'idle';
  let activeIsland: IslandId | 'base' = 'base';
  let checkpointPos = new THREE.Vector3(...SPAWN_CONFIG.position);
  let checkpointIsland: IslandId | 'base' = 'base';
  let respawning = false;
  let respawnTimer = 0;
  let controlsEnabled = false;
  let controlMode: ExplorerControlMode = 'auto';
  let finaleTumble = false;

  // Autonomous story climb state
  let autoWaypoints: AutoWaypoint[] = [];
  let autoWpIndex = 0;
  let autoPauseTimer = 0;
  let autoJumpActive = false;
  let autoJumpTime = 0;
  let autoJumpDuration = 0.65;
  const autoJumpStart = new THREE.Vector3();
  const autoJumpEnd = new THREE.Vector3();
  let autoSummitReached = false;
  let userOrbitIdleTimer = 99;

  const footAudio = createFootstepAudio();

  // Input listeners (smooth drag-look in BOTH auto & manual modes; scroll zoom)
  const keys = new Set<string>();
  let isDragging = false;
  let lastPointerX = 0;
  let lastPointerY = 0;

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.code === 'Space' && controlsEnabled && controlMode === 'manual') {
      jumpBufferTimer = 0.14;
      e.preventDefault();
    }
    keys.add(e.code);
  };
  const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code);
  const onBlur = () => {
    keys.clear();
    isDragging = false;
  };
  const onMouseMove = (e: MouseEvent) => {
    if (!controlsEnabled) return;
    if (document.pointerLockElement === canvasEl) {
      cameraYaw -= e.movementX * 0.0022;
      cameraPitch = THREE.MathUtils.clamp(cameraPitch + e.movementY * 0.002, -0.42, 0.95);
      userOrbitIdleTimer = 0;
    } else if (isDragging) {
      const dx = e.clientX - lastPointerX;
      const dy = e.clientY - lastPointerY;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      cameraYaw -= dx * 0.0044;
      cameraPitch = THREE.MathUtils.clamp(cameraPitch + dy * 0.0038, -0.42, 0.95);
      userOrbitIdleTimer = 0;
    }
  };
  const onPointerDown = (e: PointerEvent) => {
    if (!controlsEnabled || e.button !== 0) return;
    isDragging = true;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
  };
  const onPointerUp = () => {
    isDragging = false;
  };
  const onWheel = (e: WheelEvent) => {
    if (!controlsEnabled) return;
    cameraDist = THREE.MathUtils.clamp(cameraDist + e.deltaY * 0.0045, 3.8, 12.0);
  };
  const onDoubleClick = () => {
    if (!controlsEnabled || controlMode !== 'manual') return;
    try {
      void canvasEl.requestPointerLock?.();
    } catch {
      /* drag fallback stays active */
    }
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  window.addEventListener('mousemove', onMouseMove);
  canvasEl.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointerup', onPointerUp);
  canvasEl.addEventListener('wheel', onWheel, { passive: true });
  canvasEl.addEventListener('dblclick', onDoubleClick);

  const forwardVec = new THREE.Vector3();
  const rightVec = new THREE.Vector3();
  const moveDir = new THREE.Vector3();
  const desiredCamPos = new THREE.Vector3();
  const lookTarget = new THREE.Vector3();
  const camFwd = new THREE.Vector3();
  const smoothCamPos = new THREE.Vector3(SPAWN_CONFIG.position[0], SPAWN_CONFIG.position[1] + 3.2, SPAWN_CONFIG.position[2] + 6.2);
  let camInitialized = false;

  const playerRadius = 0.36;
  const gravity = 23.0;
  const jumpVelocity = 10.4; // generously clears every basalt slab rise
  const walkSpeed = 5.4;
  const sprintSpeed = 8.6;
  const autoWalkSpeed = 4.6;
  const stepUpHeight = 0.78; // glides cleanly onto stone lips & ground stairs with zero snagging!

  const resetToSpawn = () => {
    const startSup = options.sampleSupport(SPAWN_CONFIG.position[0], 15, SPAWN_CONFIG.position[2]);
    const startY = startSup ? startSup.y : SPAWN_CONFIG.position[1];
    position.set(SPAWN_CONFIG.position[0], startY, SPAWN_CONFIG.position[2]);
    velocity.set(0, 0, 0);
    yaw = 0;
    cameraYaw = 0;
    cameraPitch = 0.22;
    cameraDist = 6.2;
    grounded = true;
    coyoteTimer = 0.16;
    jumpBufferTimer = 0;
    landingDip = 0;
    finaleTumble = false;
    animState = 'idle';
    activeIsland = 'base';
    checkpointIsland = 'base';
    checkpointPos.copy(position);
    respawning = false;
    respawnTimer = 0;
    autoWaypoints = buildAutoRoute(options);
    autoWpIndex = 1; // start heading straight toward origin arch
    autoPauseTimer = 0;
    autoJumpActive = false;
    autoSummitReached = false;
    camInitialized = false;
    options.onRespawnFade?.(0);
    bodyPivot.rotation.set(0, 0, 0);
    bodyPivot.position.set(0, 0, 0);
    root.position.copy(position);
    root.rotation.set(0, yaw, 0);
  };

  const setControlMode = (mode: ExplorerControlMode) => {
    if (controlMode === mode) return;
    controlMode = mode;
    autoJumpActive = false;
    autoPauseTimer = 0;
    if (mode === 'auto') {
      // Rebuild route & snap to closest upcoming waypoint so explorer resumes seamlessly from current spot
      autoWaypoints = buildAutoRoute(options);
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < autoWaypoints.length; i++) {
        const d = position.distanceTo(autoWaypoints[i].pos);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      autoWpIndex = Math.min(autoWaypoints.length - 1, bestIdx + (bestDist < 1.8 ? 1 : 0));
      autoSummitReached = false;
    } else if (document.pointerLockElement === canvasEl) {
      document.exitPointerLock?.();
    }
    options.onModeChange?.(mode);
  };

  resetToSpawn();

  const smoothAngleLerp = (curr: number, target: number, alpha: number) => {
    let diff = target - curr;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return curr + diff * Math.min(1, alpha);
  };

  return {
    root,
    position,
    velocity,
    get yaw() {
      return yaw;
    },
    get cameraPitch() {
      return cameraPitch;
    },
    get grounded() {
      return grounded;
    },
    get animState() {
      return animState;
    },
    get activeIsland() {
      return activeIsland;
    },
    get controlMode() {
      return controlMode;
    },
    getCameraForward: (out: THREE.Vector3) => out.copy(camFwd),
    getTorsoWorldPosition: (out: THREE.Vector3) => out.set(position.x, position.y + 1.25, position.z),
    setControlsEnabled: (enabled: boolean) => {
      controlsEnabled = enabled;
      if (!enabled) {
        keys.clear();
        isDragging = false;
        if (document.pointerLockElement === canvasEl) {
          document.exitPointerLock?.();
        }
      }
    },
    setControlMode,
    setAudioMuted: (muted: boolean) => footAudio.setMuted(muted),
    unlockAudio: () => footAudio.unlock(),
    launchForFinale: (launchVel: THREE.Vector3) => {
      finaleTumble = true;
      controlsEnabled = false;
      autoJumpActive = false;
      grounded = false;
      velocity.copy(launchVel);
      animState = 'tumble';
    },
    resetToSpawn,
    teleportTo: (pos: Vec3Tuple, facingYaw = 0) => {
      position.set(pos[0], pos[1], pos[2]);
      velocity.set(0, 0, 0);
      yaw = facingYaw;
      cameraYaw = facingYaw;
      grounded = true;
      autoJumpActive = false;
      finaleTumble = false;
      bodyPivot.rotation.set(0, 0, 0);
      root.position.copy(position);
      root.rotation.set(0, yaw, 0);
    },
    update: (dt, elapsed, camera, opts) => {
      const driveCamera = opts?.driveCamera ?? true;
      const finaleOverride = opts?.finaleOverride ?? false;
      userOrbitIdleTimer += dt;

      // Silent mist respawn fade if manual player falls off prior to finale
      if (respawning && !finaleTumble) {
        respawnTimer += dt;
        const fade = respawnTimer < 0.35 ? respawnTimer / 0.35 : Math.max(0, 1 - (respawnTimer - 0.5) / 0.35);
        options.onRespawnFade?.(THREE.MathUtils.clamp(fade, 0, 1));
        if (respawnTimer >= 0.36 && respawnTimer - dt < 0.36) {
          position.copy(checkpointPos);
          position.y += 0.25;
          velocity.set(0, 0, 0);
          grounded = false;
        }
        if (respawnTimer >= 0.85) {
          respawning = false;
          options.onRespawnFade?.(0);
        }
      }

      // Dramatic gravity-accelerated tumbling fall during Summit Dragon Finale
      if (finaleTumble) {
        velocity.y -= 17.5 * dt;
        position.addScaledVector(velocity, dt);
        bodyPivot.rotation.x += dt * 2.9;
        bodyPivot.rotation.z += dt * 1.8;
        bodyPivot.rotation.y += dt * 1.25;
        leftArm.shoulderPivot.rotation.x = -2.1 + Math.sin(elapsed * 9) * 0.4;
        rightArm.shoulderPivot.rotation.x = -1.9 + Math.cos(elapsed * 8.2) * 0.4;
        leftLeg.hipPivot.rotation.x = 0.5 + Math.sin(elapsed * 7.5) * 0.35;
        rightLeg.hipPivot.rotation.x = -0.45 + Math.cos(elapsed * 7.1) * 0.35;
        scarfSegments.forEach((sg, idx) => {
          sg.rotation.x = 0.55 + Math.sin(elapsed * 16 + idx) * 0.35;
        });
        contactBlob.visible = false;
        root.position.copy(position);
        return;
      }

      contactBlob.visible = true;
      moveDir.set(0, 0, 0);
      let sprinting = false;
      const wasGrounded = grounded;
      const prevFallSpeed = velocity.y;

      // === AUTONOMOUS STORY EXPLORATION ===
      if (controlsEnabled && controlMode === 'auto' && autoWaypoints.length > 0) {
        if (autoJumpActive) {
          // Smooth exact parabolic jump arc landing squarely on top of the live stepping slab / island lip
          autoJumpTime += dt;
          const u = Math.min(1, autoJumpTime / autoJumpDuration);
          const wp = autoWaypoints[autoWpIndex];
          if (wp && wp.islandId === 'slab' && wp.label && options.getSlabTopPosition) {
            const liveTop = options.getSlabTopPosition(wp.label);
            if (liveTop) autoJumpEnd.copy(liveTop);
          }
          const prevX = position.x;
          const prevZ = position.z;
          const dx = autoJumpEnd.x - autoJumpStart.x;
          const dz = autoJumpEnd.z - autoJumpStart.z;
          const arcHeight = Math.max(1.25, Math.abs(autoJumpEnd.y - autoJumpStart.y) * 0.55 + 1.05);
          const x = THREE.MathUtils.lerp(autoJumpStart.x, autoJumpEnd.x, u);
          const z = THREE.MathUtils.lerp(autoJumpStart.z, autoJumpEnd.z, u);
          const y = THREE.MathUtils.lerp(autoJumpStart.y, autoJumpEnd.y, u) + Math.sin(u * Math.PI) * arcHeight;
          position.set(x, y, z);
          velocity.set((x - prevX) / Math.max(dt, 0.001), (u < 0.5 ? 1 : -1) * arcHeight * 2, (z - prevZ) / Math.max(dt, 0.001));
          yaw = smoothAngleLerp(yaw, Math.atan2(-dx, -dz), dt * 10.0);
          grounded = false;

          if (u >= 1) {
            position.copy(autoJumpEnd);
            velocity.set(0, 0, 0);
            grounded = true;
            autoJumpActive = false;
            landingDip = 0.11;
            footAudio.playStep(false, true);
            const reached = autoWaypoints[autoWpIndex];
            if (reached.islandId !== 'slab') {
              activeIsland = reached.islandId;
              checkpointIsland = reached.islandId;
              checkpointPos.copy(position);
              options.onCheckpoint?.(reached.islandId, checkpointPos.clone());
            }
            autoWpIndex = Math.min(autoWaypoints.length - 1, autoWpIndex + 1);
          }
        } else {
          const wp = autoWaypoints[autoWpIndex];
          // Update target Y if waypoint tracks a live bobbing slab
          if (wp.islandId === 'slab' && wp.label && options.getSlabTopPosition) {
            const liveTop = options.getSlabTopPosition(wp.label);
            if (liveTop) wp.pos.copy(liveTop);
          }

          if (autoPauseTimer > 0) {
            autoPauseTimer -= dt;
            velocity.multiplyScalar(Math.max(0, 1 - dt * 10));
            // Gently gaze toward the summit / dragon during pause
            const summit = getIslandById('summit_stone');
            if (wp.label !== 'Summit') {
              const gazeYaw = Math.atan2(-(summit.center[0] - position.x), -(summit.center[2] - position.z));
              yaw = smoothAngleLerp(yaw, gazeYaw, dt * 1.4);
            } else {
              // Face north straight at the levitating Resume Relic Altar
              yaw = smoothAngleLerp(yaw, 0, dt * 2.5);
            }
            if (autoPauseTimer <= 0) {
              autoWpIndex = Math.min(autoWaypoints.length - 1, autoWpIndex + 1);
            }
          } else {
            const dx = wp.pos.x - position.x;
            const dz = wp.pos.z - position.z;
            const hDist = Math.hypot(dx, dz);
            const dy = wp.pos.y - position.y;

            if (wp.kind === 'jump' && hDist > 0.35 && (hDist < 4.9 || dy > 0.65)) {
              // Launch silky parabolic leap directly onto target stone top!
              autoJumpActive = true;
              autoJumpTime = 0;
              autoJumpDuration = THREE.MathUtils.clamp(0.46 + hDist * 0.08 + Math.max(0, dy) * 0.1, 0.48, 0.86);
              autoJumpStart.copy(position);
              autoJumpEnd.copy(wp.pos);
              footAudio.playStep(true, false);
            } else if (hDist < 0.45) {
              if (wp.kind === 'pause') {
                autoPauseTimer = wp.pauseSec ?? 1.2;
                if (wp.label === 'Summit' && !autoSummitReached) {
                  autoSummitReached = true;
                  options.onAutoReachSummit?.();
                }
              } else {
                autoWpIndex = Math.min(autoWaypoints.length - 1, autoWpIndex + 1);
              }
            } else {
              // Walk briskly & smoothly toward next waypoint along terrain/island contour
              moveDir.set(dx / hDist, 0, dz / hDist);
              velocity.x = THREE.MathUtils.lerp(velocity.x, moveDir.x * autoWalkSpeed, Math.min(1, 10 * dt));
              velocity.z = THREE.MathUtils.lerp(velocity.z, moveDir.z * autoWalkSpeed, Math.min(1, 10 * dt));
              position.x += velocity.x * dt;
              position.z += velocity.z * dt;
              yaw = smoothAngleLerp(yaw, Math.atan2(-moveDir.x, -moveDir.z), dt * 9.5);

              const sup = options.sampleSupport(position.x, position.y + stepUpHeight, position.z);
              if (sup) {
                position.y = THREE.MathUtils.lerp(position.y, sup.y, Math.min(1, dt * 16));
                grounded = true;
                if (sup.islandId !== 'slab') activeIsland = sup.islandId;
              } else {
                position.y = THREE.MathUtils.lerp(position.y, wp.pos.y, Math.min(1, dt * 8));
              }
            }
          }
        }

        // Gently guide camera behind the explorer when user hasn't dragged recently
        if (userOrbitIdleTimer > 2.4) {
          cameraYaw = smoothAngleLerp(cameraYaw, yaw, dt * 1.9);
          cameraPitch = THREE.MathUtils.lerp(cameraPitch, 0.22, dt * 1.6);
        }
      } else {
        // === SILKY-SMOOTH MANUAL CONTROL ===
        if (controlsEnabled && controlMode === 'manual') {
          forwardVec.set(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw));
          rightVec.set(Math.cos(cameraYaw), 0, -Math.sin(cameraYaw));
          if (keys.has('KeyW') || keys.has('ArrowUp')) moveDir.add(forwardVec);
          if (keys.has('KeyS') || keys.has('ArrowDown')) moveDir.sub(forwardVec);
          if (keys.has('KeyD') || keys.has('ArrowRight')) moveDir.add(rightVec);
          if (keys.has('KeyA') || keys.has('ArrowLeft')) moveDir.sub(rightVec);
          sprinting = keys.has('ShiftLeft') || keys.has('ShiftRight');
        }

        const hasMove = moveDir.lengthSq() > 0.001;
        if (hasMove) moveDir.normalize();

        const targetSpeed = hasMove ? (sprinting ? sprintSpeed : walkSpeed) : 0;
        const accel = grounded ? 13.5 : 6.4;
        velocity.x = THREE.MathUtils.lerp(velocity.x, moveDir.x * targetSpeed, Math.min(1, accel * dt));
        velocity.z = THREE.MathUtils.lerp(velocity.z, moveDir.z * targetSpeed, Math.min(1, accel * dt));

        // Coyote time & jump buffering
        if (grounded) coyoteTimer = 0.16;
        else coyoteTimer = Math.max(0, coyoteTimer - dt);
        if (jumpBufferTimer > 0) jumpBufferTimer = Math.max(0, jumpBufferTimer - dt);

        if (jumpBufferTimer > 0 && coyoteTimer > 0 && controlsEnabled && controlMode === 'manual') {
          velocity.y = jumpVelocity;
          grounded = false;
          coyoteTimer = 0;
          jumpBufferTimer = 0;
          footAudio.playStep(true, false);
        }

        // Gravity & integrate
        velocity.y -= gravity * dt;
        position.x += velocity.x * dt;
        position.z += velocity.z * dt;
        position.y += velocity.y * dt;

        // Solid obstacle push-out
        if (options.resolveHorizontalObstacles) {
          const resolved = options.resolveHorizontalObstacles(position.x, position.y, position.z, playerRadius);
          position.x = resolved.x;
          position.z = resolved.z;
        }

        // Exact top-surface support check with smooth step-up tolerance so stairs never snag or clip!
        const support = options.sampleSupport(position.x, position.y + stepUpHeight, position.z);
        if (support && position.y <= support.y + 0.12 && velocity.y <= 0.25 && position.y >= support.y - 1.35) {
          position.y = THREE.MathUtils.lerp(position.y, support.y, support.y - position.y > 0.15 ? 0.55 : 1.0);
          velocity.y = 0;
          grounded = true;
          if (!wasGrounded && prevFallSpeed < -3.5) {
            landingDip = Math.min(0.18, Math.abs(prevFallSpeed) * 0.011);
            footAudio.playStep(false, true);
          }
          if (support.islandId !== 'slab') {
            activeIsland = support.islandId;
            if (support.islandId !== checkpointIsland) {
              checkpointIsland = support.islandId;
              checkpointPos.copy(support.islandId === 'base' ? new THREE.Vector3(...SPAWN_CONFIG.position) : position);
              checkpointPos.y += 0.1;
              options.onCheckpoint?.(support.islandId, checkpointPos.clone());
            }
          }
        } else {
          grounded = false;
        }

        const fallThreshold = checkpointPos.y > 16 ? Math.max(-6, checkpointPos.y - 26) : -8;
        if (position.y < fallThreshold && !respawning && !finaleOverride) {
          respawning = true;
          respawnTimer = 0;
        }

        if (hasMove) {
          yaw = smoothAngleLerp(yaw, Math.atan2(-moveDir.x, -moveDir.z), dt * 12.5);
        }
      }

      // === REALISTIC HUMAN KINEMATICS & ANIMATION ===
      const horizSpeed = Math.hypot(velocity.x, velocity.z);
      landingDip = Math.max(0, landingDip - dt * 0.9);
      if (!grounded) {
        animState = autoJumpActive ? (autoJumpTime < autoJumpDuration * 0.52 ? 'jump' : 'fall') : velocity.y > 0.4 ? 'jump' : 'fall';
      } else if (horizSpeed > 6.6) {
        animState = 'sprint';
      } else if (horizSpeed > 0.35) {
        animState = 'walk';
      } else {
        animState = 'idle';
      }

      bodyPivot.position.y = -landingDip;
      const breath = Math.sin(elapsed * 2.0);

      if (animState === 'idle') {
        spine.rotation.x = THREE.MathUtils.lerp(spine.rotation.x, 0.02 + breath * 0.014, dt * 8);
        pelvis.rotation.z = THREE.MathUtils.lerp(pelvis.rotation.z, 0, dt * 8);
        leftLeg.hipPivot.rotation.x = THREE.MathUtils.lerp(leftLeg.hipPivot.rotation.x, -0.02, dt * 8);
        rightLeg.hipPivot.rotation.x = THREE.MathUtils.lerp(rightLeg.hipPivot.rotation.x, 0.02, dt * 8);
        leftLeg.kneePivot.rotation.x = THREE.MathUtils.lerp(leftLeg.kneePivot.rotation.x, 0.04, dt * 8);
        rightLeg.kneePivot.rotation.x = THREE.MathUtils.lerp(rightLeg.kneePivot.rotation.x, 0.04, dt * 8);
        leftArm.shoulderPivot.rotation.x = THREE.MathUtils.lerp(leftArm.shoulderPivot.rotation.x, breath * 0.03, dt * 8);
        rightArm.shoulderPivot.rotation.x = THREE.MathUtils.lerp(rightArm.shoulderPivot.rotation.x, -breath * 0.03, dt * 8);
        leftArm.elbowPivot.rotation.x = THREE.MathUtils.lerp(leftArm.elbowPivot.rotation.x, 0.22, dt * 8);
        rightArm.elbowPivot.rotation.x = THREE.MathUtils.lerp(rightArm.elbowPivot.rotation.x, 0.22, dt * 8);
        leftArm.shoulderPivot.rotation.z = -0.08;
        rightArm.shoulderPivot.rotation.z = 0.08;
        headPivot.rotation.x = Math.sin(elapsed * 1.1) * 0.025;
        coatTailFront.rotation.x = 0.08 + breath * 0.02;
      } else if (animState === 'walk' || animState === 'sprint') {
        const isSp = animState === 'sprint';
        const rate = isSp ? 10.6 : 7.0;
        const hipAmp = isSp ? 0.72 : 0.48;
        walkPhase += dt * rate;
        stepAccum += dt * (isSp ? 3.0 : 2.0);
        if (stepAccum >= 1.0) {
          stepAccum -= 1.0;
          footAudio.playStep(isSp, false);
        }
        const s = Math.sin(walkPhase);
        const c = Math.cos(walkPhase);
        bodyPivot.position.y += Math.abs(c) * (isSp ? 0.065 : 0.035);
        spine.rotation.x = THREE.MathUtils.lerp(spine.rotation.x, isSp ? 0.22 : 0.08, dt * 9);
        pelvis.rotation.z = s * (isSp ? 0.045 : 0.025);

        leftLeg.hipPivot.rotation.x = s * hipAmp;
        rightLeg.hipPivot.rotation.x = -s * hipAmp;
        leftLeg.kneePivot.rotation.x = Math.max(0.06, -c * (isSp ? 0.85 : 0.52) + 0.14);
        rightLeg.kneePivot.rotation.x = Math.max(0.06, c * (isSp ? 0.85 : 0.52) + 0.14);

        leftArm.shoulderPivot.rotation.x = -s * hipAmp * 0.78;
        rightArm.shoulderPivot.rotation.x = s * hipAmp * 0.78;
        leftArm.elbowPivot.rotation.x = isSp ? 0.95 : 0.42;
        rightArm.elbowPivot.rotation.x = isSp ? 0.95 : 0.42;
        leftArm.shoulderPivot.rotation.z = -0.09;
        rightArm.shoulderPivot.rotation.z = 0.09;
        headPivot.rotation.x = isSp ? -0.14 : -0.03;
        coatTailFront.rotation.x = isSp ? 0.42 : 0.24 + Math.abs(s) * 0.08;
      } else if (animState === 'jump') {
        spine.rotation.x = 0.14;
        leftLeg.hipPivot.rotation.x = 0.48;
        rightLeg.hipPivot.rotation.x = -0.26;
        leftLeg.kneePivot.rotation.x = 0.72;
        rightLeg.kneePivot.rotation.x = 0.38;
        leftArm.shoulderPivot.rotation.x = -0.65;
        rightArm.shoulderPivot.rotation.x = -0.45;
        leftArm.elbowPivot.rotation.x = 0.7;
        rightArm.elbowPivot.rotation.x = 0.65;
        coatTailFront.rotation.x = 0.48;
      } else {
        spine.rotation.x = 0.06;
        leftLeg.hipPivot.rotation.x = 0.22;
        rightLeg.hipPivot.rotation.x = -0.32;
        leftLeg.kneePivot.rotation.x = 0.35;
        rightLeg.kneePivot.rotation.x = 0.22;
        leftArm.shoulderPivot.rotation.x = -1.05 + Math.sin(elapsed * 6) * 0.12;
        rightArm.shoulderPivot.rotation.x = -0.95 + Math.cos(elapsed * 5.6) * 0.12;
        coatTailFront.rotation.x = 0.65;
      }

      // Wind-driven flowing crimson scarf kinematics
      const windLift = 0.28 + Math.min(0.95, horizSpeed * 0.12);
      scarfSegments.forEach((seg, idx) => {
        const wave = Math.sin(elapsed * (5.0 + horizSpeed * 0.6) - idx * 0.85);
        seg.rotation.x = (idx === 0 ? windLift : 0.08) + wave * (0.14 + idx * 0.04);
        seg.rotation.z = Math.cos(elapsed * 3.4 - idx * 0.6) * (0.06 + idx * 0.025);
      });

      // Soft contact shadow scales with ground height
      const surf = options.sampleSupport(position.x, position.y + 0.5, position.z);
      const distGround = surf ? Math.max(0, position.y - surf.y) : 5;
      shadowMat.opacity = Math.max(0, 0.38 * (1 - distGround / 3.8));
      contactBlob.scale.setScalar(1 + Math.min(0.45, distGround * 0.12));

      root.position.copy(position);
      root.rotation.set(0, yaw, 0);

      // Silky-smooth third-person chase camera with terrain clearance clamp
      if (driveCamera && !finaleOverride) {
        const shoulderY = 2.02;
        const sinP = Math.sin(cameraPitch);
        const cosP = Math.cos(cameraPitch);
        const offX = Math.sin(cameraYaw) * cosP * cameraDist;
        const offY = sinP * cameraDist + 0.72;
        const offZ = Math.cos(cameraYaw) * cosP * cameraDist;

        desiredCamPos.set(position.x + offX, position.y + shoulderY + offY * 0.75, position.z + offZ);
        const camGround = options.sampleSupport(desiredCamPos.x, desiredCamPos.y + 2.5, desiredCamPos.z);
        if (camGround && desiredCamPos.y < camGround.y + 0.9) {
          desiredCamPos.y = camGround.y + 0.9;
        }
        lookTarget.set(position.x, position.y + 1.72, position.z);

        if (!camInitialized) {
          smoothCamPos.copy(desiredCamPos);
          camera.position.copy(desiredCamPos);
          camInitialized = true;
        } else {
          const alpha = 1 - Math.exp(-8.5 * dt);
          smoothCamPos.lerp(desiredCamPos, alpha);
          camera.position.copy(smoothCamPos);
        }
        if (opts?.extraShake) {
          camera.position.add(opts.extraShake);
        }
        camera.lookAt(lookTarget);
      }

      camera.getWorldDirection(camFwd);
    },
    dispose: () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('mousemove', onMouseMove);
      canvasEl.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      canvasEl.removeEventListener('wheel', onWheel);
      canvasEl.removeEventListener('dblclick', onDoubleClick);
      footAudio.dispose();
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
    },
  };
}
