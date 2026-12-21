import * as THREE from 'three';
import { getIslandById, type IslandId } from './worldLayout';

export interface RelicStoneDef {
  id: string;
  islandId: IslandId;
  name: string;
  color: string;
  emissive: string;
  localOffset: [number, number, number];
}

export const RELIC_STONE_DEFS: RelicStoneDef[] = [
  {
    id: 'stone_amber',
    islandId: 'research_runway',
    name: 'Amber Basalt Core',
    color: '#c88a2e',
    emissive: '#a0681a',
    localOffset: [2.8, 1.15, -0.4],
  },
  {
    id: 'stone_cobalt',
    islandId: 'signal_spire',
    name: 'Cobalt Signal Core',
    color: '#2d6ea3',
    emissive: '#1f5380',
    localOffset: [1.6, 1.15, 2.2],
  },
  {
    id: 'stone_emerald',
    islandId: 'archive_terrace',
    name: 'Emerald Archive Core',
    color: '#2d7d59',
    emissive: '#1d5a3e',
    localOffset: [0.4, 1.15, 2.4],
  },
  {
    id: 'stone_crimson',
    islandId: 'foundry_shelf',
    name: 'Crimson Foundry Core',
    color: '#9e3636',
    emissive: '#782222',
    localOffset: [-1.8, 1.15, -1.5],
  },
  {
    id: 'stone_obsidian',
    islandId: 'summit_stone',
    name: 'Obsidian Sovereign Core',
    color: '#7a5fa8',
    emissive: '#594282',
    localOffset: [2.4, 1.15, 2.2],
  },
];

export interface CollectiblesController {
  group: THREE.Group;
  getCollectedCount: () => number;
  getCollectedIds: () => string[];
  setAudioMuted: (muted: boolean) => void;
  unlockAudio: () => void;
  reset: () => void;
  update: (
    dt: number,
    elapsed: number,
    playerTorsoWorld: THREE.Vector3,
    islandWorldPos: Map<IslandId, THREE.Vector3>,
    islandVisible: (id: IslandId) => boolean,
  ) => void;
  dispose: () => void;
}

/** Resonant harmonic chime via Web Audio API when collecting a mineral Relic Stone. */
function createRelicChimeAudio() {
  let ctx: AudioContext | null = null;
  let muted = false;

  const ensure = () => {
    if (!ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      try {
        ctx = new AC();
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
    play: (index: number) => {
      if (muted || !ctx || ctx.state !== 'running') return;
      const now = ctx.currentTime;
      const baseFreqs = [392.0, 440.0, 493.88, 587.33, 659.25];
      const f = baseFreqs[index % baseFreqs.length];
      [f, f * 1.5, f * 2.0].forEach((freq, i) => {
        const osc = ctx!.createOscillator();
        const gain = ctx!.createGain();
        osc.type = i === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, now + i * 0.045);
        gain.gain.setValueAtTime(0.001, now + i * 0.045);
        gain.gain.linearRampToValueAtTime(i === 0 ? 0.14 : 0.06, now + i * 0.045 + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + i * 0.045 + 1.15);
        osc.connect(gain);
        gain.connect(ctx!.destination);
        osc.start(now + i * 0.045);
        osc.stop(now + i * 0.045 + 1.2);
      });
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

interface SparkParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

/**
 * Places 5 floating mineral Relic Stones (1 per resume island) with faceted octahedral cores,
 * gentle bob/spin, soft 5m point lights, magnetic player pull (< 2.0m), 26 spark bursts,
 * and harmonic chime feedback.
 */
export function buildRelicCollectibles(
  sampleIslandSurfaceY: (islandId: IslandId, worldX: number, worldZ: number) => number,
  onCollect: (collectedIds: string[], latest: RelicStoneDef) => void,
): CollectiblesController {
  const group = new THREE.Group();
  group.name = 'island_relic_stones';

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const chime = createRelicChimeAudio();

  // Crisp faceted octahedral crystal core + inner mineral bevel ring
  const coreGeo = new THREE.OctahedronGeometry(0.32, 0);
  const haloGeo = new THREE.TorusGeometry(0.46, 0.016, 6, 24);
  const moteGeo = new THREE.BufferGeometry();
  const moteCount = 12;
  const moteInit = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    const a = (i / moteCount) * Math.PI * 2;
    const r = 0.35 + (i % 3) * 0.14;
    moteInit[i * 3] = Math.cos(a) * r;
    moteInit[i * 3 + 1] = -0.35 + (i / moteCount) * 0.85;
    moteInit[i * 3 + 2] = Math.sin(a) * r;
  }
  moteGeo.setAttribute('position', new THREE.BufferAttribute(moteInit, 3));
  const sparkGeo = new THREE.BoxGeometry(0.055, 0.055, 0.055);
  geos.push(coreGeo, haloGeo, moteGeo, sparkGeo);

  const haloMat = new THREE.MeshStandardMaterial({
    color: '#9d8556',
    roughness: 0.35,
    metalness: 0.84,
  });
  mats.push(haloMat);

  interface StoneRuntime {
    def: RelicStoneDef;
    holder: THREE.Group;
    coreMesh: THREE.Mesh;
    ringMesh: THREE.Mesh;
    light: THREE.PointLight;
    baseWorld: THREE.Vector3;
    collected: boolean;
    pulling: boolean;
    pullProgress: number;
    phase: number;
  }

  const stones: StoneRuntime[] = [];
  const sparks: SparkParticle[] = [];

  RELIC_STONE_DEFS.forEach((def, idx) => {
    const isl = getIslandById(def.islandId);
    const c = Math.cos(isl.rotationY);
    const s = Math.sin(isl.rotationY);
    const wx = isl.center[0] + def.localOffset[0] * c + def.localOffset[2] * s;
    const wz = isl.center[2] - def.localOffset[0] * s + def.localOffset[2] * c;
    const surfaceY = sampleIslandSurfaceY(def.islandId, wx, wz);

    const holder = new THREE.Group();
    holder.name = def.id;

    const crystalMat = new THREE.MeshPhysicalMaterial({
      color: def.color,
      emissive: new THREE.Color(def.emissive),
      emissiveIntensity: 0.42,
      roughness: 0.16,
      metalness: 0.18,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
      reflectivity: 0.85,
    });
    const moteMat = new THREE.PointsMaterial({
      color: def.color,
      size: 0.08,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    mats.push(crystalMat, moteMat);

    const coreMesh = new THREE.Mesh(coreGeo, crystalMat);
    coreMesh.scale.set(0.88, 1.38, 0.88);
    coreMesh.castShadow = true;
    holder.add(coreMesh);

    const ringMesh = new THREE.Mesh(haloGeo, haloMat);
    ringMesh.rotation.x = Math.PI * 0.42;
    holder.add(ringMesh);

    const dust = new THREE.Points(moteGeo, moteMat);
    holder.add(dust);

    const light = new THREE.PointLight(def.color, 1.85, 5.2, 2);
    holder.add(light);

    const baseWorld = new THREE.Vector3(wx, surfaceY + def.localOffset[1], wz);
    holder.position.copy(baseWorld);
    group.add(holder);

    stones.push({
      def,
      holder,
      coreMesh,
      ringMesh,
      light,
      baseWorld,
      collected: false,
      pulling: false,
      pullProgress: 0,
      phase: idx * 1.35,
    });
  });

  const spawnBurst = (origin: THREE.Vector3, hexColor: string) => {
    const mat = new THREE.MeshBasicMaterial({ color: hexColor });
    mats.push(mat);
    const count = 26;
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(sparkGeo, mat);
      m.position.copy(origin);
      const a = Math.random() * Math.PI * 2;
      const elev = (Math.random() - 0.15) * Math.PI * 0.8;
      const spd = 2.2 + Math.random() * 4.4;
      const vel = new THREE.Vector3(
        Math.cos(a) * Math.cos(elev) * spd,
        Math.sin(elev) * spd + 1.4,
        Math.sin(a) * Math.cos(elev) * spd,
      );
      group.add(m);
      sparks.push({ mesh: m, vel, life: 0, maxLife: 0.48 + Math.random() * 0.35 });
    }
  };

  const tmpPos = new THREE.Vector3();

  return {
    group,
    getCollectedCount: () => stones.filter((s) => s.collected).length,
    getCollectedIds: () => stones.filter((s) => s.collected).map((s) => s.def.id),
    setAudioMuted: (muted: boolean) => chime.setMuted(muted),
    unlockAudio: () => chime.unlock(),
    reset: () => {
      for (const st of stones) {
        st.collected = false;
        st.pulling = false;
        st.pullProgress = 0;
        st.holder.visible = true;
        st.holder.scale.setScalar(1);
        st.holder.position.copy(st.baseWorld);
      }
      for (const sp of sparks) {
        group.remove(sp.mesh);
      }
      sparks.length = 0;
      onCollect([], RELIC_STONE_DEFS[0]);
    },
    update: (dt, elapsed, playerTorsoWorld, islandWorldPos, islandVisible) => {
      for (let i = 0; i < stones.length; i++) {
        const st = stones[i];
        if (st.collected) continue;

        const vis = islandVisible(st.def.islandId);
        st.holder.visible = vis;
        if (!vis) continue;

        const islPos = islandWorldPos.get(st.def.islandId);
        const islLayout = getIslandById(st.def.islandId);
        const heaveOffset = islPos ? islPos.y - islLayout.center[1] : 0;

        const targetBaseY = st.baseWorld.y + heaveOffset + Math.sin(elapsed * 2.1 + st.phase) * 0.14;
        tmpPos.set(st.baseWorld.x, targetBaseY, st.baseWorld.z);

        const dist = tmpPos.distanceTo(playerTorsoWorld);
        if (!st.pulling && dist < 2.2) {
          st.pulling = true;
          st.pullProgress = 0;
        }

        if (st.pulling) {
          st.pullProgress = Math.min(1, st.pullProgress + dt * 3.4);
          st.holder.position.lerpVectors(tmpPos, playerTorsoWorld, st.pullProgress * st.pullProgress);
          st.holder.scale.setScalar(1 - st.pullProgress * 0.72);
          st.coreMesh.rotation.y += dt * 10.5;
          if (st.pullProgress >= 1) {
            st.collected = true;
            st.holder.visible = false;
            spawnBurst(playerTorsoWorld, st.def.color);
            chime.play(stones.filter((s) => s.collected).length - 1);
            onCollect(
              stones.filter((s) => s.collected).map((s) => s.def.id),
              st.def,
            );
          }
        } else {
          st.holder.position.copy(tmpPos);
          st.coreMesh.rotation.y = elapsed * 0.9 + st.phase;
          st.ringMesh.rotation.z = -elapsed * 0.65;
          st.light.intensity = 1.6 + Math.sin(elapsed * 2.8 + st.phase) * 0.35;
        }
      }

      // Update spark burst particles
      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i];
        sp.life += dt;
        sp.vel.y -= 9.8 * dt;
        sp.mesh.position.addScaledVector(sp.vel, dt);
        const t = sp.life / sp.maxLife;
        sp.mesh.scale.setScalar(Math.max(0.01, 1 - t));
        if (sp.life >= sp.maxLife) {
          group.remove(sp.mesh);
          sparks.splice(i, 1);
        }
      }
    },
    dispose: () => {
      chime.dispose();
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}
