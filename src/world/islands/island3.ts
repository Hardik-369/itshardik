import * as THREE from 'three';
import { fbm2D, mulberry32, ridgedFbm2D, terraceSteps, valueNoise3D } from '../noise';
import { PORTFOLIO_DATA } from '../portfolioData';
import type { BasaltTextureSet } from '../textures';
import { getIslandById, type IslandLayout } from '../worldLayout';

export interface Island3Models {
  brailleStele: THREE.Group | null;
  memoryLattice: THREE.Group | null;
  churnxPrism: THREE.Group | null;
  sqlBridge: THREE.Group | null;
}

export interface Island3BuildResult {
  group: THREE.Group;
  interactables: THREE.Object3D[];
  getSurfaceHeight: (worldX: number, worldZ: number) => number;
  worldToLocal: (worldX: number, worldY: number, worldZ: number) => THREE.Vector3;
  setHoveredLandmark: (id: string | null) => void;
  setSelectedLandmark: (id: string | null) => void;
  update: (elapsed: number) => void;
  dispose: () => void;
}

/** Exact Three.js Y-rotation local->world helper for Island 3. */
export function localToWorld3XZ(island: IslandLayout, lx: number, lz: number): { wx: number; wz: number } {
  const c = Math.cos(island.rotationY);
  const s = Math.sin(island.rotationY);
  return {
    wx: island.center[0] + lx * c + lz * s,
    wz: island.center[2] - lx * s + lz * c,
  };
}

/** Exact inverse Three.js Y-rotation world->local helper for Island 3. */
export function worldToLocal3XZ(island: IslandLayout, wx: number, wz: number): { lx: number; lz: number } {
  const dx = wx - island.center[0];
  const dz = wz - island.center[2];
  const c = Math.cos(island.rotationY);
  const s = Math.sin(island.rotationY);
  return {
    lx: dx * c - dz * s,
    lz: dx * s + dz * c,
  };
}

/**
 * Angular contour footprint for Island 3's stepped archive quarry mesa (~16.5m x 14.5m walkable top).
 */
export function sampleIsland3RimScale(angle: number, island: IslandLayout): number {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const [bx, bz] = island.lobeBias;
  const rockLow = valueNoise3D(c * 1.9 + island.seed * 0.04, s * 1.9, 0.7, island.seed);
  const rockMid = valueNoise3D(c * 4.2 + 1.4, s * 4.2 - island.seed * 0.05, 1.3, island.seed + 59);
  const lobe = bx * Math.cos(angle * 2 - 0.35) + bz * Math.sin(angle * 3 + 0.45);
  const superEllipse = 1.0 / Math.pow(Math.pow(Math.abs(c), 3.0) + Math.pow(Math.abs(s), 3.0), 0.155);
  return THREE.MathUtils.clamp(superEllipse * (0.99 + lobe * 0.22 + rockLow * 0.095 + rockMid * 0.05), 0.82, 1.18);
}

/**
 * Three carved quarry terrace tiers descending toward the Island 2 arrival edge (+X):
 * - Lower Arrival / Departure Quarry Tier (lx >= +2.35): +0.0m ± 0.13m
 * - Mid Archive Tier (lx ∈ [-1.75, +1.55]): +0.55m ± 0.13m
 * - Upper Lattice Sanctuary Tier (lx <= -2.45): +1.15m ± 0.13m
 */
export function sampleIsland3TopHeight(lx: number, lz: number, seed: number): number {
  const midBlend = 1.0 - THREE.MathUtils.smoothstep(lx, 1.45, 2.55);
  const upperBlend = 1.0 - THREE.MathUtils.smoothstep(lx, -2.55, -1.55);
  const terraceBase = midBlend * 0.55 + upperBlend * 0.6;

  const n = fbm2D(lx * 0.26 + seed * 0.14, lz * 0.26 - seed * 0.11, 3, 2.05, 0.45, seed);
  const micro = fbm2D(lx * 0.72 - 1.2, lz * 0.72 + 1.9, 2, 2.1, 0.38, seed + 31) * 0.03;
  const rawDisp = THREE.MathUtils.clamp(n * 0.15 + micro, -0.14, 0.14);

  // Flatten clean quarry pockets around every landmark footing & central stair corridor
  const flatPocket = (px: number, pz: number, rIn: number, rOut: number) =>
    1.0 - THREE.MathUtils.smoothstep(Math.hypot(lx - px, lz - pz), rIn, rOut);

  const stairCorridor = 1.0 - THREE.MathUtils.smoothstep(Math.abs(lz - 0.15), 0.75, 1.95);
  const flatten = Math.max(
    stairCorridor * 0.78,
    flatPocket(-0.2, 1.85, 1.2, 2.2) * 0.9, // Braille stele
    flatPocket(-4.35, -0.6, 1.8, 2.8) * 0.92, // EnterpriseMemory lattice
    flatPocket(5.3, 0.85, 0.95, 1.8) * 0.88, // ChurnX prism
    flatPocket(3.9, -2.4, 1.8, 2.7) * 0.9, // SQL Bridge span
    flatPocket(4.0, 3.2, 1.4, 2.4) * 0.85, // Arrival arch
  );

  return terraceBase + rawDisp * (1.0 - flatten);
}

function sampleIsland3NormalY(lx: number, lz: number, seed: number): number {
  const eps = 0.25;
  const hL = sampleIsland3TopHeight(lx - eps, lz, seed);
  const hR = sampleIsland3TopHeight(lx + eps, lz, seed);
  const hD = sampleIsland3TopHeight(lx, lz - eps, seed);
  const hU = sampleIsland3TopHeight(lx, lz + eps, seed);
  return (2 * eps) / Math.hypot(hL - hR, 2 * eps, hD - hU);
}

function buildIsland3Geometry(island: IslandLayout): THREE.BufferGeometry {
  const radialSegs = 42;
  const topRings = 6;
  const rimWallRings = 4;
  const undersideRings = 9;

  const rx = island.width * 0.5;
  const rz = island.depth * 0.5;
  const depth = island.thickness;

  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  // Island 3 exact archive quarry Deccan basalt palette
  const colOuterBasalt = new THREE.Color('#262a2e');
  const colDeepCliff = new THREE.Color('#191c20');
  const colQuarrySlab = new THREE.Color('#3b3d40');
  const colSoil = new THREE.Color('#373028');
  const colMoss = new THREE.Color('#4b5037');
  const colLipDust = new THREE.Color('#5a554c');
  const tmpColor = new THREE.Color();

  interface RingPt {
    x: number;
    y: number;
    z: number;
    u: number;
    v: number;
    zone: 'top' | 'rim' | 'under';
    vFrac: number;
    edgeFrac: number;
  }

  positions.push(0, sampleIsland3TopHeight(0, 0, island.seed), 0);
  uvs.push(0.5, 0.5);
  tmpColor.copy(colQuarrySlab);
  colors.push(tmpColor.r, tmpColor.g, tmpColor.b);

  const ringStarts: number[] = [];
  const pushRing = (pts: RingPt[]) => {
    ringStarts.push(positions.length / 3);
    for (const p of pts) {
      positions.push(p.x, p.y, p.z);
      uvs.push(p.u, p.v);

      if (p.zone === 'top') {
        const n = fbm2D(p.x * 0.34 + island.seed, p.z * 0.34, 3, 2.0, 0.5, island.seed + 17) * 0.5 + 0.5;
        const riserA = Math.exp(-Math.pow((p.x - 2.0) / 0.48, 2));
        const riserB = Math.exp(-Math.pow((p.x + 2.05) / 0.48, 2));
        const riserMask = Math.max(riserA, riserB);

        // Hand-dressed quarry slab interior softening into damp soil seams & olive moss toward outer lips
        const edgeSoil = THREE.MathUtils.smoothstep(p.edgeFrac, 0.52, 0.94);
        tmpColor.copy(colQuarrySlab).lerp(colSoil, n * 0.36 + edgeSoil * 0.44);
        tmpColor.lerp(colMoss, edgeSoil * (1 - n * 0.5) * 0.58);
        // Subtle quarry ashlar tint contrast on the elevated archive terrace
        const isUpper = 1.0 - THREE.MathUtils.smoothstep(p.x, -2.5, -1.6);
        tmpColor.lerp(new THREE.Color('#424447'), isUpper * 0.22 * (1 - edgeSoil));
        // Exposed dark basalt on the stepped quarry terrace risers
        tmpColor.lerp(colOuterBasalt, riserMask * 0.8);
        // Subtle dry lichen dust along the extreme outer cliff lip
        tmpColor.lerp(colLipDust, THREE.MathUtils.smoothstep(p.edgeFrac, 0.8, 1.0) * 0.62);
      } else if (p.zone === 'rim') {
        const strata = Math.sin(p.y * 5.2 + Math.sin(p.u * 6.283) * 0.45) * 0.5 + 0.5;
        const crack = ridgedFbm2D(p.x * 0.38, p.y * 0.9 + p.z * 0.38, 3, 2.05, 0.5, island.seed + 71);
        tmpColor.copy(colOuterBasalt).lerp(colLipDust, (1 - p.vFrac) * 0.32 * (0.4 + strata * 0.6));
        tmpColor.lerp(colSoil, Math.max(0, 0.26 - p.vFrac) * 0.34);
        tmpColor.multiplyScalar(0.84 + strata * 0.24 - crack * 0.14);
      } else {
        const strata = Math.sin(p.y * 2.8 + p.u * 3.1) * 0.5 + 0.5;
        const crag = ridgedFbm2D(p.x * 0.22 - 1.2, p.y * 0.5 + p.z * 0.22, 3, 2.05, 0.5, island.seed + 113);
        tmpColor.copy(colOuterBasalt).lerp(colDeepCliff, THREE.MathUtils.smoothstep(p.vFrac, 0.14, 0.95) * 0.82);
        tmpColor.lerp(colLipDust, Math.max(0, (1 - p.vFrac * 2.3) * strata * 0.2));
        tmpColor.multiplyScalar(0.82 + strata * 0.2 + crag * 0.17);
      }
      colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
    }
  };

  // 1. Three-tier carved quarry top surface
  for (let r = 1; r <= topRings; r++) {
    const f = r / topRings;
    const pts: RingPt[] = [];
    for (let s = 0; s <= radialSegs; s++) {
      const theta = (s / radialSegs) * Math.PI * 2;
      const rimScale = sampleIsland3RimScale(theta, island);
      const x = Math.cos(theta) * rx * rimScale * f;
      const z = Math.sin(theta) * rz * rimScale * f;
      const edgeDrop = f === 1 ? -0.15 : f >= 0.92 ? -0.04 : 0;
      const y = sampleIsland3TopHeight(x, z, island.seed) + edgeDrop;
      pts.push({
        x,
        y,
        z,
        u: 0.5 + x / (island.width * 1.1),
        v: 0.5 + z / (island.depth * 1.1),
        zone: 'top',
        vFrac: 0,
        edgeFrac: f,
      });
    }
    pushRing(pts);
  }

  // 2. Steep horizontally banded Deccan trap cliff rim (tracks all 3 terrace lips!)
  for (let w = 1; w <= rimWallRings; w++) {
    const wt = w / rimWallRings;
    const shelfLedge = Math.sin(wt * Math.PI * 3.8) * 0.036 + (w === 2 || w === 5 ? 0.035 : -0.014);
    const pts: RingPt[] = [];
    for (let s = 0; s <= radialSegs; s++) {
      const theta = (s / radialSegs) * Math.PI * 2;
      const rimScale = sampleIsland3RimScale(theta, island);
      const xRim = Math.cos(theta) * rx * rimScale;
      const zRim = Math.sin(theta) * rz * rimScale;
      const lipY = sampleIsland3TopHeight(xRim, zRim, island.seed) - 0.15;
      const vertFracture = valueNoise3D(Math.cos(theta) * 5.2, wt * 3.8, Math.sin(theta) * 5.2, island.seed + 41);
      const bandScale = rimScale * (1.0 - wt * 0.075 + shelfLedge + vertFracture * 0.045);
      const x = Math.cos(theta) * rx * bandScale;
      const z = Math.sin(theta) * rz * bandScale;
      const targetLowY = -2.25;
      const y = THREE.MathUtils.lerp(lipY, targetLowY, wt) + vertFracture * 0.11;
      pts.push({
        x,
        y,
        z,
        u: (s / radialSegs) * 4.0,
        v: wt * 0.72,
        zone: 'rim',
        vFrac: wt,
        edgeFrac: 1,
      });
    }
    pushRing(pts);
  }

  // 3. Dramatic fractured cantilevered underside (~10m total depth)
  const startDepth = 2.25;
  const remDepth = depth - startDepth;
  for (let k = 1; k <= undersideRings; k++) {
    const t = k / undersideRings;
    const baseTaper = Math.pow(Math.max(0, 1 - Math.pow(t, 1.32)), 0.85);
    const strataShelf = terraceSteps(baseTaper, 0.19, 0.34) * 0.76 + baseTaper * 0.24;
    const overhang = Math.sin(t * Math.PI * 6.8 + 0.5) * 0.088 * (1 - t);
    const pts: RingPt[] = [];
    for (let s = 0; s <= radialSegs; s++) {
      const theta = (s / radialSegs) * Math.PI * 2;
      const rimScale = sampleIsland3RimScale(theta, island);
      const fracA = valueNoise3D(Math.cos(theta) * 3.1, t * 5.4, Math.sin(theta) * 3.1, island.seed + 89);
      const fracB = valueNoise3D(Math.cos(theta) * 6.8 + 1.6, t * 9.5, Math.sin(theta) * 6.8 - 1.3, island.seed + 173);
      const scale =
        k === undersideRings
          ? 0.05 * rimScale
          : Math.max(0.06, (strataShelf * 0.94 + overhang + fracA * 0.19 * (1 - t * 0.3) + fracB * 0.065) * rimScale);
      const x = Math.cos(theta) * rx * scale;
      const z = Math.sin(theta) * rz * scale;
      const yCrag = Math.sin(theta * 3 + island.seed * 0.12) * 0.4 * t + fracA * 0.78 * t;
      const y = -startDepth - t * remDepth + yCrag;
      pts.push({
        x,
        y,
        z,
        u: (s / radialSegs) * 4.0,
        v: 0.72 + t * 2.5,
        zone: 'under',
        vFrac: t,
        edgeFrac: 1,
      });
    }
    pushRing(pts);
  }

  const keelIdx = positions.length / 3;
  positions.push(-0.6, -depth * 1.07, 0.35);
  uvs.push(0.5, 1.0);
  colors.push(colDeepCliff.r, colDeepCliff.g, colDeepCliff.b);

  const firstRing = ringStarts[0];
  for (let s = 0; s < radialSegs; s++) {
    indices.push(0, firstRing + s + 1, firstRing + s);
  }
  for (let r = 0; r < ringStarts.length - 1; r++) {
    const a = ringStarts[r];
    const b = ringStarts[r + 1];
    for (let s = 0; s < radialSegs; s++) {
      indices.push(a + s, a + s + 1, b + s + 1);
      indices.push(a + s, b + s + 1, b + s);
    }
  }
  const lastRing = ringStarts[ringStarts.length - 1];
  for (let s = 0; s < radialSegs; s++) {
    indices.push(lastRing + s, lastRing + s + 1, keelIdx);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Triplanar PBR shader (WebGL2 vertex normalMatrix basis varyings — zero undeclared identifiers)
 * keeping horizontal basalt strata crisp on vertical cliff faces and stepped quarry walls.
 */
function createTriplanarIsland3Material(textures: BasaltTextureSet): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: textures.albedoDetail,
    roughnessMap: textures.roughnessMap,
    normalMap: textures.normalMap,
    normalScale: new THREE.Vector2(1.06, 1.06),
    roughness: 0.88,
    metalness: 0.04,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTriScale = { value: 0.25 };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vTriLocalPos;
        varying vec3 vTriLocalNormal;
        varying vec3 vTriAxisX;
        varying vec3 vTriAxisY;
        varying vec3 vTriAxisZ;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vTriLocalPos = position;
        vTriLocalNormal = normalize(normal);
        vTriAxisX = normalMatrix[0];
        vTriAxisY = normalMatrix[1];
        vTriAxisZ = normalMatrix[2];`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTriScale;
        varying vec3 vTriLocalPos;
        varying vec3 vTriLocalNormal;
        varying vec3 vTriAxisX;
        varying vec3 vTriAxisY;
        varying vec3 vTriAxisZ;

        vec3 triWeights(vec3 n) {
          vec3 w = pow(abs(n), vec3(4.5));
          return w / max(w.x + w.y + w.z, 0.0001);
        }`,
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
          vec3 tw = triWeights(vTriLocalNormal);
          vec2 uvX = vec2(vTriLocalPos.z * 0.68, vTriLocalPos.y * 1.48) * uTriScale;
          vec2 uvY = vTriLocalPos.xz * uTriScale * 0.94;
          vec2 uvZ = vec2(vTriLocalPos.x * 0.68, vTriLocalPos.y * 1.48) * uTriScale;
          vec4 tx = texture2D(map, uvX);
          vec4 ty = texture2D(map, uvY);
          vec4 tz = texture2D(map, uvZ);
          vec4 sampledDiffuseColor = tx * tw.x + ty * tw.y + tz * tw.z;
          float cliffMask = 1.0 - smoothstep(0.62, 0.88, abs(vTriLocalNormal.y));
          float band = sin(vTriLocalPos.y * 5.0 + cos(vTriLocalPos.z * 0.45) * 0.6) * 0.5 + 0.5;
          sampledDiffuseColor.rgb *= mix(1.0, 0.85 + band * 0.23, cliffMask);
          diffuseColor *= sampledDiffuseColor;
        #endif`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `float roughnessFactor = roughness;
        #ifdef USE_ROUGHNESSMAP
          vec3 twR = triWeights(vTriLocalNormal);
          vec2 uvRX = vec2(vTriLocalPos.z * 0.68, vTriLocalPos.y * 1.48) * uTriScale;
          vec2 uvRY = vTriLocalPos.xz * uTriScale * 0.94;
          vec2 uvRZ = vec2(vTriLocalPos.x * 0.68, vTriLocalPos.y * 1.48) * uTriScale;
          float triRough = texture2D(roughnessMap, uvRX).g * twR.x
                         + texture2D(roughnessMap, uvRY).g * twR.y
                         + texture2D(roughnessMap, uvRZ).g * twR.z;
          // Hand-dressed quarry slabs slightly smoother than raw fractured basalt rim
          float dressedTop = smoothstep(0.84, 0.98, vTriLocalNormal.y) * 0.14;
          float underDamp = smoothstep(-0.9, -5.2, vTriLocalPos.y) * 0.14;
          roughnessFactor *= clamp(triRough - dressedTop - underDamp, 0.44, 1.0);
        #endif`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#ifdef USE_NORMALMAP_TANGENTSPACE
          vec3 twN = triWeights(vTriLocalNormal);
          vec2 uvNX = vec2(vTriLocalPos.z * 0.68, vTriLocalPos.y * 1.48) * uTriScale;
          vec2 uvNY = vTriLocalPos.xz * uTriScale * 0.94;
          vec2 uvNZ = vec2(vTriLocalPos.x * 0.68, vTriLocalPos.y * 1.48) * uTriScale;

          vec3 tNX = texture2D(normalMap, uvNX).xyz * 2.0 - 1.0;
          vec3 tNY = texture2D(normalMap, uvNY).xyz * 2.0 - 1.0;
          vec3 tNZ = texture2D(normalMap, uvNZ).xyz * 2.0 - 1.0;
          tNX.xy *= normalScale;
          tNY.xy *= normalScale;
          tNZ.xy *= normalScale;

          vec3 nObj = vTriLocalNormal;
          vec3 nX = vec3(0.0, tNX.y, tNX.x) + vec3(nObj.x, 0.0, 0.0);
          vec3 nY = vec3(tNY.x, 0.0, tNY.y) + vec3(0.0, nObj.y, 0.0);
          vec3 nZ = vec3(tNZ.x, tNZ.y, 0.0) + vec3(0.0, 0.0, nObj.z);
          vec3 blendedObjN = normalize(nX * twN.x + nY * twN.y + nZ * twN.z);
          normal = normalize(vTriAxisX * blendedObjN.x + vTriAxisY * blendedObjN.y + vTriAxisZ * blendedObjN.z);
        #endif`,
      );
  };

  mat.customProgramCacheKey = () => 'island3-triplanar-archive-v1';
  return mat;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.06, size / 2, size / 2, size * 0.49);
  g.addColorStop(0.0, 'rgba(8, 10, 12, 0.68)');
  g.addColorStop(0.5, 'rgba(8, 10, 12, 0.34)');
  g.addColorStop(0.84, 'rgba(8, 10, 12, 0.08)');
  g.addColorStop(1.0, 'rgba(8, 10, 12, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function createMistWispTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.48);
  g.addColorStop(0.0, 'rgba(208, 218, 224, 0.34)');
  g.addColorStop(0.45, 'rgba(192, 204, 212, 0.15)');
  g.addColorStop(1.0, 'rgba(184, 194, 200, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildAngularRockGeometry(seed: number): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1.0, 1);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n1 = valueNoise3D(v.x * 1.65, v.y * 1.9, v.z * 1.65, seed);
    const n2 = valueNoise3D(v.x * 3.1 + 2.1, v.y * 2.7 - 1.2, v.z * 3.1, seed + 51);
    const disp = 0.74 + n1 * 0.34 + n2 * 0.1;
    v.set(v.x * disp * 1.16, v.y * disp * (0.56 + Math.abs(v.y) * 0.24), v.z * disp * 0.94);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

function createGrassTuftGeometry(): THREE.BufferGeometry {
  const blades = 6;
  const segments = 3;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const rng = mulberry32(9431);
  let offset = 0;
  for (let b = 0; b < blades; b++) {
    const yaw = (b / blades) * Math.PI * 2 + (rng() - 0.5) * 0.45;
    const h = 0.22 + rng() * 0.27;
    const hw = 0.02 + rng() * 0.012;
    const lean = 0.08 + rng() * 0.17;
    const rad = 0.02 + rng() * 0.065;
    const dx = Math.cos(yaw);
    const dz = Math.sin(yaw);
    const px = -dz;
    const pz = dx;
    for (let s = 0; s <= segments; s++) {
      const t = s / segments;
      const bend = t * t * lean;
      const cx = dx * (rad + bend);
      const cz = dz * (rad + bend);
      const y = t * h;
      const w = hw * (1 - t * 0.88);
      const shade = 0.48 + t * 0.54;
      if (s < segments) {
        positions.push(cx - px * w, y, cz - pz * w, cx + px * w, y, cz + pz * w);
        colors.push(shade * 0.97, shade * 0.96, shade * 0.72, shade * 0.98, shade * 0.97, shade * 0.74);
      } else {
        positions.push(cx, y, cz);
        colors.push(shade * 1.06, shade * 1.02, shade * 0.74);
      }
    }
    for (let s = 0; s < segments - 1; s++) {
      const a = offset + s * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const lastPair = offset + (segments - 1) * 2;
    indices.push(lastPair, lastPair + 1, lastPair + 2);
    offset += segments * 2 + 1;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function tagLandmark(root: THREE.Object3D, landmarkId: string, interactRadius: number) {
  root.userData.landmarkId = landmarkId;
  root.userData.interactable = true;
  root.userData.interactRadius = interactRadius;
  root.traverse((child) => {
    child.userData.landmarkId = landmarkId;
    child.userData.interactable = true;
    child.userData.interactRadius = interactRadius;
  });
}

function cloneAndStyleLandmark(
  src: THREE.Group,
  textures: BasaltTextureSet,
  baseColorHex: string,
  roughness: number,
  metalness: number,
  bumpScale: number,
): THREE.Group {
  const clone = src.clone(true);
  clone.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const m = child as THREE.Mesh;
      m.castShadow = true;
      m.receiveShadow = true;
      const hasVC = Boolean(m.geometry.attributes.color);
      m.material = new THREE.MeshStandardMaterial({
        vertexColors: hasVC,
        color: hasVC ? '#d4d6d4' : baseColorHex,
        map: textures.albedoDetail,
        roughnessMap: textures.roughnessMap,
        bumpMap: textures.bumpMap,
        bumpScale,
        roughness,
        metalness,
        envMapIntensity: metalness > 0.35 ? 1.15 : 0.72,
      });
    }
  });
  return clone;
}

/**
 * Builds the bespoke hero Island 3 (`archive_terrace`) dedicated to AI, Knowledge & Indic NLP:
 * - Three-tier stepped Deccan quarry plateau (0.0m, +0.55m, +1.15m) connected by carved stone steps
 * - 16.5m x 14.5m walkable top, ~10m thick cantilevered fractured underside at (-14, 42, -12), ry=0.42
 * - Triplanar PBR material keeping quarry walls & vertical strata unstretched
 * - 11 drifting basalt shards, hanging root silhouettes, mist wisps & updraft motes
 * - Instanced olive-ochre grass along terrace seams + cut-stone chips, moss cushions & basalt scree
 * - All 4 Sculta landmarks (`braille_tactile_stele`, `memory_lattice_frame`, `churnx_prism`, `sql_bridge_span`)
 */
export function buildIsland3(
  textures: BasaltTextureSet,
  models: Island3Models,
  isSoftwareGl: boolean,
): Island3BuildResult {
  const island = getIslandById('archive_terrace');
  const group = new THREE.Group();
  group.name = `island_${island.id}`;
  group.position.set(island.center[0], island.center[1], island.center[2]);
  group.rotation.y = island.rotationY;

  const disposables: { geos: THREE.BufferGeometry[]; mats: THREE.Material[]; texs: THREE.Texture[] } = {
    geos: [],
    mats: [],
    texs: [],
  };

  const stoneAlbedo = textures.albedoDetail.clone();
  const stoneRough = textures.roughnessMap.clone();
  const stoneBump = textures.bumpMap.clone();
  for (const t of [stoneAlbedo, stoneRough, stoneBump]) {
    t.repeat.set(2.2, 2.2);
    t.needsUpdate = true;
    disposables.texs.push(t);
  }
  const stoneTextures: BasaltTextureSet = {
    ...textures,
    albedoDetail: stoneAlbedo,
    roughnessMap: stoneRough,
    bumpMap: stoneBump,
  };

  // 1. Three-tier quarry basalt mesa with triplanar PBR shader
  const islandGeo = buildIsland3Geometry(island);
  const islandMat = createTriplanarIsland3Material(textures);
  disposables.geos.push(islandGeo);
  disposables.mats.push(islandMat);
  const islandMesh = new THREE.Mesh(islandGeo, islandMat);
  islandMesh.name = 'island_mesh_archive_terrace';
  islandMesh.castShadow = true;
  islandMesh.receiveShadow = true;
  group.add(islandMesh);

  // 2. Carved quarry stone steps linking Lower (0.0m) -> Mid (+0.55m) -> Upper (+1.15m)
  const stepMat = new THREE.MeshStandardMaterial({
    color: '#434548',
    map: stoneAlbedo,
    roughnessMap: stoneRough,
    bumpMap: stoneBump,
    bumpScale: 0.07,
    roughness: 0.87,
    metalness: 0.04,
  });
  const curbMat = new THREE.MeshStandardMaterial({
    color: '#34373a',
    map: stoneAlbedo,
    roughnessMap: stoneRough,
    roughness: 0.91,
    metalness: 0.03,
  });
  disposables.mats.push(stepMat, curbMat);

  const stepsGroup = new THREE.Group();
  stepsGroup.name = 'island3_quarry_steps';

  // Flight A: Lower (0.0m) -> Mid (+0.55m) at lx = 1.45..2.50
  for (let i = 0; i < 3; i++) {
    const t = i / 2;
    const sx = 2.42 - t * 0.96;
    const sh = 0.19 + i * 0.18;
    const stepGeo = new THREE.BoxGeometry(0.46, sh + 0.14, 2.3);
    disposables.geos.push(stepGeo);
    const step = new THREE.Mesh(stepGeo, stepMat);
    step.position.set(sx, (sh - 0.14) * 0.5, 0.15);
    step.castShadow = true;
    step.receiveShadow = true;
    stepsGroup.add(step);
  }
  // Flight B: Mid (+0.55m) -> Upper (+1.15m) at lx = -1.55..-2.55
  for (let i = 0; i < 3; i++) {
    const t = i / 2;
    const sx = -1.58 - t * 0.96;
    const sh = 0.2 + i * 0.2;
    const stepGeo = new THREE.BoxGeometry(0.46, sh + 0.16, 2.2);
    disposables.geos.push(stepGeo);
    const step = new THREE.Mesh(stepGeo, stepMat);
    step.position.set(sx, 0.55 + (sh - 0.16) * 0.5, 0.15);
    step.castShadow = true;
    step.receiveShadow = true;
    stepsGroup.add(step);
  }
  // Flanking low cut-stone retaining curbs
  const curbGeo = new THREE.BoxGeometry(1.45, 0.2, 0.22);
  disposables.geos.push(curbGeo);
  for (const side of [-1, 1]) {
    const curbA = new THREE.Mesh(curbGeo, curbMat);
    curbA.position.set(1.94, 0.34, 0.15 + side * 1.24);
    curbA.rotation.z = -0.34;
    curbA.castShadow = true;
    curbA.receiveShadow = true;
    stepsGroup.add(curbA);

    const curbB = new THREE.Mesh(curbGeo, curbMat);
    curbB.position.set(-2.06, 0.9, 0.15 + side * 1.19);
    curbB.rotation.z = -0.36;
    curbB.castShadow = true;
    curbB.receiveShadow = true;
    stepsGroup.add(curbB);
  }
  group.add(stepsGroup);

  // Contact shadow decals
  const contactTex = createContactShadowTexture();
  disposables.texs.push(contactTex);
  const contactGeo = new THREE.PlaneGeometry(1, 1);
  contactGeo.rotateX(-Math.PI / 2);
  disposables.geos.push(contactGeo);
  const contactMat = new THREE.MeshBasicMaterial({
    map: contactTex,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  disposables.mats.push(contactMat);
  const addContactShadow = (lx: number, ly: number, lz: number, sx: number, sz: number, rotY = 0) => {
    const d = new THREE.Mesh(contactGeo, contactMat);
    d.position.set(lx, ly + 0.025, lz);
    d.scale.set(sx, 1, sz);
    d.rotation.y = rotY;
    d.renderOrder = 1;
    group.add(d);
  };

  // Track materials per landmark for subtle steel/basalt hover rim sheen
  const landmarkMats = new Map<
    string,
    Array<{ mat: THREE.MeshStandardMaterial; baseEmissive: THREE.Color; baseIntensity: number }>
  >();
  const registerHighlight = (landmarkId: string, root: THREE.Object3D) => {
    const list = landmarkMats.get(landmarkId) ?? [];
    root.traverse((ch) => {
      if ((ch as THREE.Mesh).isMesh) {
        const mat = (ch as THREE.Mesh).material;
        if (mat instanceof THREE.MeshStandardMaterial) {
          list.push({ mat, baseEmissive: mat.emissive.clone(), baseIntensity: mat.emissiveIntensity });
        }
      }
    });
    landmarkMats.set(landmarkId, list);
  };

  const interactables: THREE.Object3D[] = [];
  const occupied: Array<{ x: number; z: number; r: number }> = [
    { x: 1.95, z: 0.15, r: 1.45 }, // Lower->Mid stairs
    { x: -2.05, z: 0.15, r: 1.45 }, // Mid->Upper stairs
    { x: 4.0, z: 3.2, r: 1.95 }, // Arrival arch clearance
  ];
  const boulderAnchors: Array<{ x: number; z: number; minR: number; maxR: number; count: number }> = [
    { x: 1.95, z: 1.5, minR: 0.45, maxR: 1.0, count: 3 },
    { x: 1.95, z: -1.2, minR: 0.45, maxR: 1.0, count: 3 },
    { x: -2.05, z: 1.45, minR: 0.45, maxR: 1.0, count: 3 },
    { x: -2.05, z: -1.15, minR: 0.45, maxR: 1.0, count: 3 },
  ];

  // 3A. Multilingual Braille Converter (`braille_tactile_stele.glb`) — center-left of mid terrace (+0.55m)
  // Front (-Y in Sculta -> -Z in Three.js glTF) turned diagonally toward golden-hour sun & arriving visitor
  if (models.brailleStele) {
    const data = PORTFOLIO_DATA.proj_braille;
    const lx = -0.2;
    const lz = 1.85;
    const ly = sampleIsland3TopHeight(lx, lz, island.seed) - 0.08;
    const root = cloneAndStyleLandmark(models.brailleStele, stoneTextures, '#2d3034', 0.80, 0.08, 0.06);
    root.name = 'landmark_proj_braille';
    root.position.set(lx, ly, lz);
    // Rotate so the sculpted 3D raised Braille dot front face (-Z local) catches raking light & faces approach
    root.rotation.y = Math.PI + 0.58;

    tagLandmark(root, data.id, data.interactRadius);
    registerHighlight(data.id, root);
    group.add(root);
    interactables.push(root);

    addContactShadow(lx, ly + 0.08, lz, 2.7, 1.45, root.rotation.y);
    occupied.push({ x: lx, z: lz, r: 1.55 });
    boulderAnchors.push({ x: lx - 0.85, z: lz + 0.2, minR: 0.4, maxR: 0.95, count: 3 });
    boulderAnchors.push({ x: lx + 0.85, z: lz - 0.2, minR: 0.4, maxR: 0.95, count: 3 });
  }

  // 3B. EnterpriseMemory (`memory_lattice_frame.glb`) — upper terrace centerpiece (+1.15m)
  if (models.memoryLattice) {
    const data = PORTFOLIO_DATA.proj_enterprisememory;
    const lx = -4.35;
    const lz = -0.6;
    const ly = sampleIsland3TopHeight(lx, lz, island.seed) - 0.09;
    const root = cloneAndStyleLandmark(models.memoryLattice, stoneTextures, '#2a2e32', 0.58, 0.54, 0.045);
    root.name = 'landmark_proj_enterprisememory';
    root.position.set(lx, ly, lz);
    root.rotation.y = 0.18;

    tagLandmark(root, data.id, data.interactRadius);
    registerHighlight(data.id, root);
    group.add(root);
    interactables.push(root);

    addContactShadow(lx, ly + 0.09, lz, 3.85, 3.85, root.rotation.y);
    occupied.push({ x: lx, z: lz, r: 2.25 });
    boulderAnchors.push({ x: lx, z: lz, minR: 1.65, maxR: 2.45, count: 7 });
  }

  // 3C. ChurnX (`churnx_prism.glb`) — eastern terrace overlook facing outward across valley
  let churnPipMat: THREE.MeshStandardMaterial | null = null;
  if (models.churnxPrism) {
    const data = PORTFOLIO_DATA.proj_churnx;
    const lx = 5.3;
    const lz = 0.85;
    const ly = sampleIsland3TopHeight(lx, lz, island.seed) - 0.08;
    const root = cloneAndStyleLandmark(models.churnxPrism, stoneTextures, '#2c3034', 0.64, 0.36, 0.05);
    root.name = 'landmark_proj_churnx';
    root.position.set(lx, ly, lz);
    root.rotation.y = Math.PI + 0.72; // collar notch faces southeast viewer

    // Extremely subtle recessed warm-amber indicator pip inside collar notch (never neon)
    const pipGeo = new THREE.BoxGeometry(0.036, 0.044, 0.032);
    churnPipMat = new THREE.MeshStandardMaterial({
      color: '#5a3a18',
      emissive: new THREE.Color('#c87b28'),
      emissiveIntensity: 0.16,
      roughness: 0.28,
      metalness: 0.35,
    });
    disposables.geos.push(pipGeo);
    disposables.mats.push(churnPipMat);
    const pip = new THREE.Mesh(pipGeo, churnPipMat);
    pip.position.set(0, 1.18, -0.375);
    root.add(pip);

    tagLandmark(root, data.id, data.interactRadius);
    registerHighlight(data.id, root);
    group.add(root);
    interactables.push(root);

    addContactShadow(lx, ly + 0.08, lz, 1.65, 1.65, root.rotation.y);
    occupied.push({ x: lx, z: lz, r: 1.15 });
    boulderAnchors.push({ x: lx, z: lz, minR: 0.62, maxR: 1.18, count: 5 });
  }

  // 3D. MCP Legacy SQL Bridge (`sql_bridge_span.glb`) — framing north-east departure edge toward Island 4
  if (models.sqlBridge) {
    const data = PORTFOLIO_DATA.oss_mcp_sql;
    const lx = 3.9;
    const lz = -2.4;
    const ly = sampleIsland3TopHeight(lx, lz, island.seed) - 0.09;
    const root = cloneAndStyleLandmark(models.sqlBridge, stoneTextures, '#2b2f33', 0.62, 0.42, 0.05);
    root.name = 'landmark_oss_mcp_sql';
    root.position.set(lx, ly, lz);
    // Align flanged steel (+X) toward Island 4 (11, 54, -22) while heavy stone masonry (-X) anchors Island 3
    root.rotation.y = Math.atan2(11 - island.center[0], -22 - island.center[2]) - island.rotationY - Math.PI / 2;

    tagLandmark(root, data.id, data.interactRadius);
    registerHighlight(data.id, root);
    group.add(root);
    interactables.push(root);

    addContactShadow(lx, ly + 0.09, lz, 4.1, 2.25, root.rotation.y);
    occupied.push({ x: lx, z: lz, r: 2.1 });
    boulderAnchors.push({ x: lx - 1.3, z: lz + 0.25, minR: 0.55, maxR: 1.15, count: 4 });
    boulderAnchors.push({ x: lx + 1.25, z: lz - 0.25, minR: 0.5, maxR: 1.1, count: 3 });
  }

  // 4. Natural Surface Dressing (InstancedMesh): olive-ochre grass along terrace seams + cut stone chips & scree
  const rng = mulberry32(30917);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const rx = island.width * 0.5;
  const rz = island.depth * 0.5;

  const grassGeo = createGrassTuftGeometry();
  const grassTime = { value: 0 };
  const grassMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.9,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  grassMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = grassTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float hMask = clamp(position.y / 0.44, 0.0, 1.0);
        vec4 instW = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          instW = instanceMatrix * instW;
        #endif
        float gust = sin(uTime * 1.45 + instW.x * 0.52 + instW.z * 0.44) * 0.068
                   + sin(uTime * 2.55 + instW.x * 1.1) * 0.022;
        transformed.x += gust * hMask * hMask;
        transformed.z += gust * 0.45 * hMask * hMask;`,
      );
  };
  grassMat.customProgramCacheKey = () => 'island3-grass-wind-v1';
  disposables.geos.push(grassGeo);
  disposables.mats.push(grassMat);

  const grassCount = isSoftwareGl ? 170 : 320;
  const grassSamples: Array<{ x: number; y: number; z: number; yaw: number; sx: number; sy: number; sz: number }> = [];
  for (let i = 0; i < grassCount * 6 && grassSamples.length < grassCount; i++) {
    const theta = rng() * Math.PI * 2;
    const rim = sampleIsland3RimScale(theta, island);
    // Concentrate tufts along terrace seams and outer cliff edges
    const pickSeam = rng();
    let lx: number;
    let lz: number;
    if (pickSeam < 0.34) {
      const seamX = rng() < 0.5 ? 2.0 : -2.05;
      lx = seamX + (rng() - 0.5) * 0.9;
      lz = (rng() - 0.5) * (rz * 1.55);
      if (Math.abs(lz - 0.15) < 1.35) continue;
    } else {
      const rFrac = 0.54 + Math.pow(rng(), 0.65) * 0.4;
      lx = Math.cos(theta) * rx * rim * rFrac;
      lz = Math.sin(theta) * rz * rim * rFrac;
    }
    const nx = lx / rx;
    const nz = lz / rz;
    if (Math.hypot(nx, nz) / rim > 0.93) continue;
    if (sampleIsland3NormalY(lx, lz, island.seed) <= 0.85) continue;
    if (occupied.some((o) => Math.hypot(lx - o.x, lz - o.z) < o.r * 0.72)) continue;
    const ly = sampleIsland3TopHeight(lx, lz, island.seed);
    grassSamples.push({
      x: lx,
      y: ly - 0.03,
      z: lz,
      yaw: rng() * Math.PI * 2,
      sx: 0.72 + rng() * 0.68,
      sy: 0.68 + rng() * 0.72,
      sz: 0.72 + rng() * 0.68,
    });
  }
  const grassMesh = new THREE.InstancedMesh(grassGeo, grassMat, grassSamples.length);
  grassMesh.name = 'island3_grass_tufts';
  grassMesh.receiveShadow = true;
  const grassColors = ['#4b5037', '#5a5837', '#6a5e39', '#414732'];
  grassSamples.forEach((g, idx) => {
    dummy.position.set(g.x, g.y, g.z);
    dummy.rotation.set(0, g.yaw, 0);
    dummy.scale.set(g.sx, g.sy, g.sz);
    dummy.updateMatrix();
    grassMesh.setMatrixAt(idx, dummy.matrix);
    color.set(grassColors[idx % grassColors.length]).offsetHSL((rng() - 0.5) * 0.025, 0, (rng() - 0.5) * 0.05);
    grassMesh.setColorAt(idx, color);
  });
  grassMesh.instanceMatrix.needsUpdate = true;
  if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
  group.add(grassMesh);

  // Scree pebbles, chipped cut-stone blocks & aged moss cushions
  const screeGeo = buildAngularRockGeometry(319);
  const screeMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: stoneAlbedo,
    roughnessMap: stoneRough,
    roughness: 0.92,
    metalness: 0.04,
  });
  disposables.geos.push(screeGeo);
  disposables.mats.push(screeMat);

  const rockData: Array<{ x: number; y: number; z: number; rx: number; ry: number; rz: number; sx: number; sy: number; sz: number; isMoss?: boolean }> = [];
  for (const anchor of boulderAnchors) {
    for (let k = 0; k < anchor.count; k++) {
      const ang = rng() * Math.PI * 2;
      const dist = anchor.minR + rng() * (anchor.maxR - anchor.minR);
      const lx = anchor.x + Math.cos(ang) * dist;
      const lz = anchor.z + Math.sin(ang) * dist;
      const nx = lx / rx;
      const nz = lz / rz;
      if (Math.hypot(nx, nz) / sampleIsland3RimScale(Math.atan2(nz, nx), island) > 0.91) continue;
      const ly = sampleIsland3TopHeight(lx, lz, island.seed);
      const sc = 0.09 + rng() * 0.22;
      rockData.push({
        x: lx,
        y: ly - sc * 0.28,
        z: lz,
        rx: (rng() - 0.5) * 0.6,
        ry: rng() * Math.PI * 2,
        rz: (rng() - 0.5) * 0.6,
        sx: sc * (0.95 + rng() * 0.55),
        sy: sc * (0.55 + rng() * 0.55),
        sz: sc * (0.85 + rng() * 0.55),
        isMoss: rng() < 0.22,
      });
    }
  }
  const scatteredRocks = isSoftwareGl ? 75 : 130;
  for (let i = 0; i < scatteredRocks; i++) {
    const theta = rng() * Math.PI * 2;
    const rim = sampleIsland3RimScale(theta, island);
    const f = 0.28 + Math.pow(rng(), 0.7) * 0.66;
    const lx = Math.cos(theta) * rx * rim * f;
    const lz = Math.sin(theta) * rz * rim * f;
    if (occupied.some((o) => Math.hypot(lx - o.x, lz - o.z) < o.r * 0.68)) continue;
    const ly = sampleIsland3TopHeight(lx, lz, island.seed);
    const sc = 0.06 + rng() * 0.14;
    rockData.push({
      x: lx,
      y: ly - sc * 0.26,
      z: lz,
      rx: rng() * 1.4,
      ry: rng() * Math.PI * 2,
      rz: rng() * 1.4,
      sx: sc * (0.85 + rng() * 0.75),
      sy: sc * (0.45 + rng() * 0.45),
      sz: sc * (0.85 + rng() * 0.65),
      isMoss: rng() < 0.18,
    });
  }
  const screeMesh = new THREE.InstancedMesh(screeGeo, screeMat, rockData.length);
  screeMesh.name = 'island3_scree_and_boulders';
  screeMesh.castShadow = false;
  screeMesh.receiveShadow = true;
  const rockShades = ['#2c3034', '#393b3e', '#464542', '#35393c'];
  rockData.forEach((rk, idx) => {
    dummy.position.set(rk.x, rk.y, rk.z);
    dummy.rotation.set(rk.rx, rk.ry, rk.rz);
    dummy.scale.set(rk.sx, rk.sy, rk.sz);
    dummy.updateMatrix();
    screeMesh.setMatrixAt(idx, dummy.matrix);
    color.set(rk.isMoss ? '#434a34' : rockShades[idx % rockShades.length]);
    screeMesh.setColorAt(idx, color);
  });
  screeMesh.instanceMatrix.needsUpdate = true;
  if (screeMesh.instanceColor) screeMesh.instanceColor.needsUpdate = true;
  group.add(screeMesh);

  // 5. 11 Drifting basalt debris shards beneath (-2.0m to -8.2m below underside)
  const shardGeo = buildAngularRockGeometry(389);
  const shardMat = new THREE.MeshStandardMaterial({
    color: '#25292d',
    map: stoneAlbedo,
    roughnessMap: stoneRough,
    roughness: 0.91,
    metalness: 0.05,
  });
  disposables.geos.push(shardGeo);
  disposables.mats.push(shardMat);
  const shardCount = 11;
  const shardInfos: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number; phase: number; amp: number }> = [];
  const shardMesh = new THREE.InstancedMesh(shardGeo, shardMat, shardCount);
  shardMesh.name = 'island3_drifting_shards';
  for (let i = 0; i < shardCount; i++) {
    const ang = (i / shardCount) * Math.PI * 2 + (rng() - 0.5) * 0.45;
    const rad = 0.25 + rng() * 0.72;
    const sx = 0.42 + rng() * 0.85;
    const sy = 0.34 + rng() * 0.98;
    const sz = 0.38 + rng() * 0.75;
    const sh = {
      x: Math.cos(ang) * rx * rad,
      y: -island.thickness - 2.0 - rng() * 6.2,
      z: Math.sin(ang) * rz * rad,
      sx,
      sy,
      sz,
      ry: rng() * Math.PI * 2,
      phase: rng() * Math.PI * 2,
      amp: 0.14 + rng() * 0.26,
    };
    shardInfos.push(sh);
    dummy.position.set(sh.x, sh.y, sh.z);
    dummy.rotation.set(rng() * 0.5, sh.ry, rng() * 0.5);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    shardMesh.setMatrixAt(i, dummy.matrix);
  }
  shardMesh.instanceMatrix.needsUpdate = true;
  group.add(shardMesh);

  // 6. Hanging root / vine silhouettes along outer basalt rim cracks
  const rootMat = new THREE.MeshStandardMaterial({
    color: '#2c251d',
    roughness: 0.95,
    metalness: 0.02,
  });
  disposables.mats.push(rootMat);
  const rootGroup = new THREE.Group();
  rootGroup.name = 'island3_hanging_roots';
  for (let i = 0; i < 16; i++) {
    const theta = rng() * Math.PI * 2;
    const rim = sampleIsland3RimScale(theta, island);
    const lx = Math.cos(theta) * rx * rim * 0.96;
    const lz = Math.sin(theta) * rz * rim * 0.96;
    const startY = sampleIsland3TopHeight(lx, lz, island.seed) - 0.18;
    const len = 1.45 + rng() * 3.1;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(lx, startY, lz),
      new THREE.Vector3(lx * 1.02 + (rng() - 0.5) * 0.35, startY - len * 0.38, lz * 1.02 + (rng() - 0.5) * 0.35),
      new THREE.Vector3(lx * 0.99 + (rng() - 0.5) * 0.5, startY - len * 0.72, lz * 0.99 + (rng() - 0.5) * 0.5),
      new THREE.Vector3(lx * 0.97 + (rng() - 0.5) * 0.55, startY - len, lz * 0.97 + (rng() - 0.5) * 0.55),
    ]);
    const tubeGeo = new THREE.TubeGeometry(curve, 10, 0.026 + rng() * 0.018, 5, false);
    disposables.geos.push(tubeGeo);
    const vine = new THREE.Mesh(tubeGeo, rootMat);
    rootGroup.add(vine);
  }
  group.add(rootGroup);

  // 7. Mist wisps & updraft motes reinforcing altitude & buoyancy
  const mistTex = createMistWispTexture();
  disposables.texs.push(mistTex);
  const mistGeo = new THREE.PlaneGeometry(1, 1);
  mistGeo.rotateX(-Math.PI / 2);
  disposables.geos.push(mistGeo);
  const mistMats: THREE.MeshBasicMaterial[] = [];
  for (let m = 0; m < 3; m++) {
    const mat = new THREE.MeshBasicMaterial({
      map: mistTex,
      transparent: true,
      opacity: 0.24 - m * 0.05,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    disposables.mats.push(mat);
    mistMats.push(mat);
    const sheet = new THREE.Mesh(mistGeo, mat);
    const my = -island.thickness * (0.48 + m * 0.28);
    sheet.position.set(0, my, 0);
    sheet.scale.set(island.width * (1.1 + m * 0.26), 1, island.depth * (1.12 + m * 0.26));
    sheet.rotation.y = m * 1.1;
    sheet.renderOrder = 0;
    group.add(sheet);
  }

  const moteCount = isSoftwareGl ? 14 : 26;
  const motePos = new Float32Array(moteCount * 3);
  const moteBaseY = new Float32Array(moteCount);
  const moteSpeed = new Float32Array(moteCount);
  for (let i = 0; i < moteCount; i++) {
    const theta = rng() * Math.PI * 2;
    const rad = rx * (0.72 + rng() * 0.48);
    motePos[i * 3] = Math.cos(theta) * rad;
    const y0 = -island.thickness + rng() * (island.thickness + 3.6);
    motePos[i * 3 + 1] = y0;
    moteBaseY[i] = y0;
    motePos[i * 3 + 2] = Math.sin(theta) * (rz * (0.72 + rng() * 0.48));
    moteSpeed[i] = 0.22 + rng() * 0.34;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = new THREE.PointsMaterial({
    color: '#c9d4da',
    size: 0.11,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
  });
  disposables.geos.push(moteGeo);
  disposables.mats.push(moteMat);
  const motes = new THREE.Points(moteGeo, moteMat);
  motes.name = 'island3_updraft_motes';
  group.add(motes);

  // Subtle hover / selection rim sheen controller (never loud neon glow)
  let hoveredId: string | null = null;
  let selectedId: string | null = null;
  const applyHighlight = (elapsed: number) => {
    for (const [id, list] of landmarkMats.entries()) {
      const isSelected = id === selectedId;
      const isHovered = id === hoveredId;
      const active = isSelected || isHovered;
      for (const entry of list) {
        if (entry.mat === churnPipMat) {
          const basePip = 0.15 + Math.sin(elapsed * 1.1) * 0.04;
          entry.mat.emissiveIntensity = isSelected ? 0.42 : isHovered ? 0.3 : basePip;
          continue;
        }
        if (active) {
          entry.mat.emissive.set('#6d7f8d');
          entry.mat.emissiveIntensity = isSelected ? 0.2 : 0.11;
        } else {
          entry.mat.emissive.copy(entry.baseEmissive);
          entry.mat.emissiveIntensity = entry.baseIntensity;
        }
      }
    }
  };

  return {
    group,
    interactables,
    getSurfaceHeight: (worldX: number, worldZ: number) => {
      const { lx, lz } = worldToLocal3XZ(island, worldX, worldZ);
      return group.position.y + sampleIsland3TopHeight(lx, lz, island.seed);
    },
    worldToLocal: (worldX: number, worldY: number, worldZ: number) => {
      const { lx, lz } = worldToLocal3XZ(island, worldX, worldZ);
      return new THREE.Vector3(lx, worldY - group.position.y, lz);
    },
    setHoveredLandmark: (id: string | null) => {
      hoveredId = id;
    },
    setSelectedLandmark: (id: string | null) => {
      selectedId = id;
    },
    update: (elapsed: number) => {
      grassTime.value = elapsed;

      // Subtle buoyancy heave matching Islands 1 & 2
      group.position.y = island.center[1] + Math.sin(elapsed * 0.4 + 2.4) * 0.16;

      // Drifting basalt debris shards beneath the underside
      for (let i = 0; i < shardInfos.length; i++) {
        const sh = shardInfos[i];
        dummy.position.set(sh.x, sh.y + Math.sin(elapsed * 0.78 + sh.phase) * sh.amp, sh.z);
        dummy.rotation.set(
          Math.sin(elapsed * 0.2 + sh.phase) * 0.08,
          sh.ry + elapsed * 0.04 * (i % 2 === 0 ? 1 : -1),
          Math.cos(elapsed * 0.16 + sh.phase) * 0.06,
        );
        dummy.scale.set(sh.sx, sh.sy, sh.sz);
        dummy.updateMatrix();
        shardMesh.setMatrixAt(i, dummy.matrix);
      }
      shardMesh.instanceMatrix.needsUpdate = true;

      // Slow updraft motes
      const attr = moteGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < moteCount; i++) {
        const range = island.thickness + 3.6;
        const y = -island.thickness + ((moteBaseY[i] + island.thickness + elapsed * moteSpeed[i]) % range);
        attr.setY(i, y);
      }
      attr.needsUpdate = true;

      applyHighlight(elapsed);
    },
    dispose: () => {
      for (const g of disposables.geos) g.dispose();
      for (const m of disposables.mats) m.dispose();
      for (const t of disposables.texs) t.dispose();
    },
  };
}
