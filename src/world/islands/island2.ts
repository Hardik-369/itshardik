import * as THREE from 'three';
import { fbm2D, mulberry32, ridgedFbm2D, terraceSteps, valueNoise3D } from '../noise';
import { PORTFOLIO_DATA } from '../portfolioData';
import type { BasaltTextureSet } from '../textures';
import { getIslandById, type IslandLayout } from '../worldLayout';

export interface Island2Models {
  relayTower: THREE.Group | null;
  seenpingBeacon: THREE.Group | null;
  reddfindPedestal: THREE.Group | null;
  encryptedGate: THREE.Group | null;
}

export interface Island2BuildResult {
  group: THREE.Group;
  interactables: THREE.Object3D[];
  getSurfaceHeight: (worldX: number, worldZ: number) => number;
  worldToLocal: (worldX: number, worldY: number, worldZ: number) => THREE.Vector3;
  setHoveredLandmark: (id: string | null) => void;
  setSelectedLandmark: (id: string | null) => void;
  update: (elapsed: number) => void;
  dispose: () => void;
}

/** Exact Three.js Y-rotation local->world helper for Island 2. */
export function localToWorld2XZ(island: IslandLayout, lx: number, lz: number): { wx: number; wz: number } {
  const c = Math.cos(island.rotationY);
  const s = Math.sin(island.rotationY);
  return {
    wx: island.center[0] + lx * c + lz * s,
    wz: island.center[2] - lx * s + lz * c,
  };
}

/** Exact inverse Three.js Y-rotation world->local helper for Island 2. */
export function worldToLocal2XZ(island: IslandLayout, wx: number, wz: number): { lx: number; lz: number } {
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
 * Angular contour footprint for Island 2's terraced rock mesa (~15.5m × 13.5m walkable top).
 */
export function sampleIsland2RimScale(angle: number, island: IslandLayout): number {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const [bx, bz] = island.lobeBias;
  const rockLow = valueNoise3D(c * 1.85 + island.seed * 0.03, s * 1.85, 0.5, island.seed);
  const rockMid = valueNoise3D(c * 4.1 - 1.9, s * 4.1 + island.seed * 0.06, 1.2, island.seed + 43);
  const lobe = bx * Math.cos(angle * 2 + 0.6) + bz * Math.sin(angle * 3 - 0.5);
  const superEllipse = 1.0 / Math.pow(Math.pow(Math.abs(c), 2.9) + Math.pow(Math.abs(s), 2.9), 0.155);
  return THREE.MathUtils.clamp(superEllipse * (0.98 + lobe * 0.24 + rockLow * 0.1 + rockMid * 0.055), 0.80, 1.18);
}

/**
 * Two-level terraced basalt plateau top height:
 * - Lower deck (lx <= -0.55): +0.0m ± 0.16m
 * - Transition slope (lx ∈ [-0.55, +0.95]): rises cleanly to +1.1m (clad by 4 worn stone steps along |lz| < 1.35)
 * - Upper spire shelf (lx >= +0.95): +1.1m ± 0.16m
 */
export function sampleIsland2TopHeight(lx: number, lz: number, seed: number): number {
  const stepBlend = THREE.MathUtils.smoothstep(lx, -0.55, 0.95);
  const terraceBase = stepBlend * 1.1;

  const n = fbm2D(lx * 0.28 + seed * 0.15, lz * 0.28 - seed * 0.13, 3, 2.05, 0.45, seed);
  const micro = fbm2D(lx * 0.78 + 1.4, lz * 0.78 - 2.2, 2, 2.1, 0.4, seed + 23) * 0.035;
  const rawDisp = THREE.MathUtils.clamp(n * 0.18 + micro, -0.16, 0.16);

  // Smooth the carved path leading from arrival -> steps -> relay tower & north gate
  const mainPathMask = 1.0 - THREE.MathUtils.smoothstep(Math.abs(lz - 0.1), 0.65, 1.85);
  const gatePathMask =
    (1.0 - THREE.MathUtils.smoothstep(Math.abs(lx + 1.8), 0.75, 1.8)) *
    THREE.MathUtils.smoothstep(-lz, 0.2, 4.5);
  const flatten = Math.max(mainPathMask * 0.7, gatePathMask * 0.65);

  return terraceBase + rawDisp * (1.0 - flatten);
}

function sampleIsland2NormalY(lx: number, lz: number, seed: number): number {
  const eps = 0.25;
  const hL = sampleIsland2TopHeight(lx - eps, lz, seed);
  const hR = sampleIsland2TopHeight(lx + eps, lz, seed);
  const hD = sampleIsland2TopHeight(lx, lz - eps, seed);
  const hU = sampleIsland2TopHeight(lx, lz + eps, seed);
  return (2 * eps) / Math.hypot(hL - hR, 2 * eps, hD - hU);
}

function buildIsland2Geometry(island: IslandLayout): THREE.BufferGeometry {
  const radialSegs = 40;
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

  // Exact Island 2 cooler, damper Deccan basalt mineral palette
  const colCliff = new THREE.Color('#24282c');
  const colDeepCliff = new THREE.Color('#191d20');
  const colSoil = new THREE.Color('#3a332b');
  const colMoss = new THREE.Color('#4a5038');
  const colLipDust = new THREE.Color('#5d5850');
  const colPathStone = new THREE.Color('#4b4b48');
  const colUpperShade = new THREE.Color('#2f3538');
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

  positions.push(0, sampleIsland2TopHeight(0, 0, island.seed), 0);
  uvs.push(0.5, 0.5);
  tmpColor.copy(colPathStone);
  colors.push(tmpColor.r, tmpColor.g, tmpColor.b);

  const ringStarts: number[] = [];
  const pushRing = (pts: RingPt[]) => {
    ringStarts.push(positions.length / 3);
    for (const p of pts) {
      positions.push(p.x, p.y, p.z);
      uvs.push(p.u, p.v);

      if (p.zone === 'top') {
        const n = fbm2D(p.x * 0.34 + island.seed, p.z * 0.34, 3, 2.0, 0.5, island.seed + 19) * 0.5 + 0.5;
        const isUpper = THREE.MathUtils.smoothstep(p.x, -0.3, 1.0);
        const riserSteep = Math.exp(-Math.pow((p.x - 0.2) / 0.55, 2));

        // Base moss/grass blending with damp dark soil seams
        tmpColor.copy(colMoss).lerp(colSoil, n * 0.48);
        // Slightly cooler, damper mineral tone on upper terrace shaded by the relay frame
        tmpColor.lerp(colUpperShade, isUpper * 0.34);
        // Exposed dark cliff basalt on the step riser face between levels
        tmpColor.lerp(colCliff, riserSteep * 0.72);
        // Sun-bleached lip dust around outer cliff edge
        tmpColor.lerp(colLipDust, THREE.MathUtils.smoothstep(p.edgeFrac, 0.76, 1.0) * 0.72);
        // Subtle carved stone path running between arrival, steps, relay tower, and north gate
        const pathBand = 1.0 - THREE.MathUtils.smoothstep(Math.abs(p.z - 0.1), 0.72, 1.45);
        tmpColor.lerp(colPathStone, pathBand * (1 - riserSteep) * 0.52);
      } else if (p.zone === 'rim') {
        const strata = Math.sin(p.y * 5.0 + Math.sin(p.u * 6.283) * 0.5) * 0.5 + 0.5;
        const crack = ridgedFbm2D(p.x * 0.36, p.y * 0.85 + p.z * 0.36, 3, 2.05, 0.5, island.seed + 67);
        tmpColor.copy(colCliff).lerp(colLipDust, (1 - p.vFrac) * 0.36 * (0.4 + strata * 0.6));
        tmpColor.lerp(colSoil, Math.max(0, 0.3 - p.vFrac) * 0.35);
        tmpColor.multiplyScalar(0.84 + strata * 0.24 - crack * 0.15);
      } else {
        const strata = Math.sin(p.y * 2.9 + p.u * 3.2) * 0.5 + 0.5;
        const crag = ridgedFbm2D(p.x * 0.24 + 1.5, p.y * 0.52 + p.z * 0.24, 3, 2.05, 0.5, island.seed + 109);
        tmpColor.copy(colCliff).lerp(colDeepCliff, THREE.MathUtils.smoothstep(p.vFrac, 0.15, 0.94) * 0.8);
        tmpColor.lerp(colLipDust, Math.max(0, (1 - p.vFrac * 2.4) * strata * 0.22));
        tmpColor.multiplyScalar(0.82 + strata * 0.2 + crag * 0.17);
      }
      colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
    }
  };

  // 1. Two-level terraced walkable top surface
  for (let r = 1; r <= topRings; r++) {
    const f = r / topRings;
    const pts: RingPt[] = [];
    for (let s = 0; s <= radialSegs; s++) {
      const theta = (s / radialSegs) * Math.PI * 2;
      const rimScale = sampleIsland2RimScale(theta, island);
      const x = Math.cos(theta) * rx * rimScale * f;
      const z = Math.sin(theta) * rz * rimScale * f;
      const edgeDrop = f === 1 ? -0.15 : f >= 0.9 ? -0.04 : 0;
      const y = sampleIsland2TopHeight(x, z, island.seed) + edgeDrop;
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

  // 2. Steep horizontally banded Deccan trap cliff rim (tracks upper/lower lip elevation!)
  for (let w = 1; w <= rimWallRings; w++) {
    const wt = w / rimWallRings;
    const shelfLedge = Math.sin(wt * Math.PI * 3.5) * 0.036 + (w === 2 || w === 5 ? 0.034 : -0.015);
    const pts: RingPt[] = [];
    for (let s = 0; s <= radialSegs; s++) {
      const theta = (s / radialSegs) * Math.PI * 2;
      const rimScale = sampleIsland2RimScale(theta, island);
      const xRim = Math.cos(theta) * rx * rimScale;
      const zRim = Math.sin(theta) * rz * rimScale;
      const lipY = sampleIsland2TopHeight(xRim, zRim, island.seed) - 0.15;
      const vertFracture = valueNoise3D(Math.cos(theta) * 5.0, wt * 3.6, Math.sin(theta) * 5.0, island.seed + 37);
      const bandScale = rimScale * (1.0 - wt * 0.08 + shelfLedge + vertFracture * 0.045);
      const x = Math.cos(theta) * rx * bandScale;
      const z = Math.sin(theta) * rz * bandScale;
      // Blend smoothly from stepped lipY down to flat underside strata ring at y = -2.0m
      const targetLowY = -2.1;
      const y = THREE.MathUtils.lerp(lipY, targetLowY, wt) + vertFracture * 0.1;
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

  // 3. Dramatic fractured inverted basalt underside with overhanging strata ledges
  const startDepth = 2.1;
  const remDepth = depth - startDepth;
  for (let k = 1; k <= undersideRings; k++) {
    const t = k / undersideRings;
    const baseTaper = Math.pow(Math.max(0, 1 - Math.pow(t, 1.3)), 0.86);
    const strataShelf = terraceSteps(baseTaper, 0.2, 0.32) * 0.74 + baseTaper * 0.26;
    const overhang = Math.sin(t * Math.PI * 6.5 + 0.4) * 0.08 * (1 - t);
    const pts: RingPt[] = [];
    for (let s = 0; s <= radialSegs; s++) {
      const theta = (s / radialSegs) * Math.PI * 2;
      const rimScale = sampleIsland2RimScale(theta, island);
      const fracA = valueNoise3D(Math.cos(theta) * 3.0, t * 5.2, Math.sin(theta) * 3.0, island.seed + 79);
      const fracB = valueNoise3D(Math.cos(theta) * 6.5 + 1.4, t * 9.8, Math.sin(theta) * 6.5 - 1.1, island.seed + 163);
      const scale =
        k === undersideRings
          ? 0.05 * rimScale
          : Math.max(0.06, (strataShelf * 0.94 + overhang + fracA * 0.18 * (1 - t * 0.35) + fracB * 0.06) * rimScale);
      const x = Math.cos(theta) * rx * scale;
      const z = Math.sin(theta) * rz * scale;
      const yCrag = Math.sin(theta * 3 + island.seed * 0.15) * 0.36 * t + fracA * 0.72 * t;
      const y = -startDepth - t * remDepth + yCrag;
      pts.push({
        x,
        y,
        z,
        u: (s / radialSegs) * 4.0,
        v: 0.72 + t * 2.4,
        zone: 'under',
        vFrac: t,
        edgeFrac: 1,
      });
    }
    pushRing(pts);
  }

  const keelIdx = positions.length / 3;
  positions.push(0.5, -depth * 1.07, -0.3);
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
 * Triplanar PBR basalt shader (fixed vertex normalMatrix basis varyings for WebGL2!)
 * preventing strata stretching on vertical rims and adding cooler dampness on upper shelf.
 */
function createTriplanarIsland2Material(textures: BasaltTextureSet): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: textures.albedoDetail,
    roughnessMap: textures.roughnessMap,
    normalMap: textures.normalMap,
    normalScale: new THREE.Vector2(1.08, 1.08),
    roughness: 0.9,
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
          vec2 uvX = vec2(vTriLocalPos.z * 0.68, vTriLocalPos.y * 1.44) * uTriScale;
          vec2 uvY = vTriLocalPos.xz * uTriScale * 0.92;
          vec2 uvZ = vec2(vTriLocalPos.x * 0.68, vTriLocalPos.y * 1.44) * uTriScale;
          vec4 tx = texture2D(map, uvX);
          vec4 ty = texture2D(map, uvY);
          vec4 tz = texture2D(map, uvZ);
          vec4 sampledDiffuseColor = tx * tw.x + ty * tw.y + tz * tw.z;
          float cliffMask = 1.0 - smoothstep(0.62, 0.88, abs(vTriLocalNormal.y));
          float band = sin(vTriLocalPos.y * 4.8 + cos(vTriLocalPos.x * 0.5) * 0.6) * 0.5 + 0.5;
          sampledDiffuseColor.rgb *= mix(1.0, 0.84 + band * 0.24, cliffMask);
          diffuseColor *= sampledDiffuseColor;
        #endif`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `float roughnessFactor = roughness;
        #ifdef USE_ROUGHNESSMAP
          vec3 twR = triWeights(vTriLocalNormal);
          vec2 uvRX = vec2(vTriLocalPos.z * 0.68, vTriLocalPos.y * 1.44) * uTriScale;
          vec2 uvRY = vTriLocalPos.xz * uTriScale * 0.92;
          vec2 uvRZ = vec2(vTriLocalPos.x * 0.68, vTriLocalPos.y * 1.44) * uTriScale;
          float triRough = texture2D(roughnessMap, uvRX).g * twR.x
                         + texture2D(roughnessMap, uvRY).g * twR.y
                         + texture2D(roughnessMap, uvRZ).g * twR.z;
          // Cooler damp sheen on upper terrace shaded by the relay tower
          float upperDamp = smoothstep(0.0, 1.4, vTriLocalPos.x) * smoothstep(0.75, 0.96, vTriLocalNormal.y) * 0.16;
          float underDamp = smoothstep(-0.8, -4.8, vTriLocalPos.y) * 0.16;
          roughnessFactor *= clamp(triRough - upperDamp - underDamp, 0.4, 1.0);
        #endif`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#ifdef USE_NORMALMAP_TANGENTSPACE
          vec3 twN = triWeights(vTriLocalNormal);
          vec2 uvNX = vec2(vTriLocalPos.z * 0.68, vTriLocalPos.y * 1.44) * uTriScale;
          vec2 uvNY = vTriLocalPos.xz * uTriScale * 0.92;
          vec2 uvNZ = vec2(vTriLocalPos.x * 0.68, vTriLocalPos.y * 1.44) * uTriScale;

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

  mat.customProgramCacheKey = () => 'island2-triplanar-basalt-v1';
  return mat;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.06, size / 2, size / 2, size * 0.49);
  g.addColorStop(0.0, 'rgba(8, 10, 12, 0.66)');
  g.addColorStop(0.5, 'rgba(8, 10, 12, 0.32)');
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
  g.addColorStop(0.0, 'rgba(208, 218, 224, 0.36)');
  g.addColorStop(0.45, 'rgba(192, 204, 212, 0.16)');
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
    v.set(v.x * disp * 1.15, v.y * disp * (0.58 + Math.abs(v.y) * 0.24), v.z * disp * 0.94);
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
  const rng = mulberry32(8311);
  let offset = 0;
  for (let b = 0; b < blades; b++) {
    const yaw = (b / blades) * Math.PI * 2 + (rng() - 0.5) * 0.45;
    const h = 0.22 + rng() * 0.28;
    const hw = 0.02 + rng() * 0.012;
    const lean = 0.08 + rng() * 0.18;
    const rad = 0.02 + rng() * 0.07;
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
      const shade = 0.48 + t * 0.55;
      if (s < segments) {
        positions.push(cx - px * w, y, cz - pz * w, cx + px * w, y, cz + pz * w);
        colors.push(shade * 0.96, shade * 0.96, shade * 0.72, shade * 0.98, shade * 0.97, shade * 0.74);
      } else {
        positions.push(cx, y, cz);
        colors.push(shade * 1.06, shade * 1.02, shade * 0.75);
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
 * Builds the bespoke hero Island 2 (`signal_spire`) dedicated to Web Systems & Live Products:
 * - Two-level stepped Deccan basalt mesa (lower deck +0.0m, upper spire shelf +1.1m via 4 worn steps)
 * - 15.5m × 13.5m walkable top, ~9m thick fractured underside at (16, 31, 4), rotation.y = -0.35
 * - Triplanar PBR material (zero stretching on cliffs)
 * - 11 drifting basalt rubble shards, hanging root silhouettes, mist wisps & updraft motes
 * - Instanced olive-ochre grass along flat seams/step edges + weathered basalt scree & boulders
 * - All 4 Sculta landmarks (`signal_relay_tower`, `seenping_beacon`, panning `reddfind_dish`,
 *   and `encrypted_gate` framing Island 3) with exact portfolio `userData` & hover highlights.
 */
export function buildIsland2(
  textures: BasaltTextureSet,
  models: Island2Models,
  isSoftwareGl: boolean,
): Island2BuildResult {
  const island = getIslandById('signal_spire');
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

  // 1. Two-level basalt mesa with triplanar PBR shader
  const islandGeo = buildIsland2Geometry(island);
  const islandMat = createTriplanarIsland2Material(textures);
  disposables.geos.push(islandGeo);
  disposables.mats.push(islandMat);
  const islandMesh = new THREE.Mesh(islandGeo, islandMat);
  islandMesh.name = 'island_mesh_signal_spire';
  islandMesh.castShadow = true;
  islandMesh.receiveShadow = true;
  group.add(islandMesh);

  // 2. Four worn carved basalt steps connecting lower deck (+0.0m) -> upper spire shelf (+1.1m)
  const stepMat = new THREE.MeshStandardMaterial({
    color: '#464849',
    map: stoneAlbedo,
    roughnessMap: stoneRough,
    bumpMap: stoneBump,
    bumpScale: 0.08,
    roughness: 0.89,
    metalness: 0.04,
  });
  const curbMat = new THREE.MeshStandardMaterial({
    color: '#34373a',
    map: stoneAlbedo,
    roughnessMap: stoneRough,
    roughness: 0.92,
    metalness: 0.03,
  });
  disposables.mats.push(stepMat, curbMat);

  const stepsGroup = new THREE.Group();
  stepsGroup.name = 'island2_worn_basalt_steps';
  const stepCount = 4;
  for (let i = 0; i < stepCount; i++) {
    const t = i / (stepCount - 1);
    const sx = -0.52 + t * 1.38;
    const sh = 0.28 + i * 0.275;
    const stepGeo = new THREE.BoxGeometry(0.46, sh + 0.14, 2.35);
    disposables.geos.push(stepGeo);
    const stepMesh = new THREE.Mesh(stepGeo, stepMat);
    stepMesh.position.set(sx, (sh - 0.14) * 0.5, 0.05);
    stepMesh.castShadow = true;
    stepMesh.receiveShadow = true;
    stepsGroup.add(stepMesh);
  }
  // Low carved stone path borders flanking the steps & landing approach
  const curbGeo = new THREE.BoxGeometry(1.95, 0.24, 0.24);
  const pathBorderGeo = new THREE.BoxGeometry(2.6, 0.14, 0.2);
  disposables.geos.push(curbGeo, pathBorderGeo);
  for (const side of [-1, 1]) {
    const curb = new THREE.Mesh(curbGeo, curbMat);
    curb.position.set(0.18, 0.56, side * 1.28);
    curb.rotation.z = 0.56;
    curb.castShadow = true;
    curb.receiveShadow = true;
    stepsGroup.add(curb);

    const lowBorder = new THREE.Mesh(pathBorderGeo, curbMat);
    lowBorder.position.set(-2.3, 0.04, side * 1.15);
    lowBorder.receiveShadow = true;
    stepsGroup.add(lowBorder);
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

  // Track materials per landmark for restrained steel/glass hover sheen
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
    // Step corridor clearance
    { x: 0.15, z: 0.05, r: 1.5 },
    // Single Island 2 arrival arch clearance at lower west deck (-4.1, +1.5)
    { x: -4.1, z: 1.5, r: 1.85 },
  ];
  const boulderAnchors: Array<{ x: number; z: number; minR: number; maxR: number; count: number }> = [
    { x: -4.1, z: -0.2, minR: 0.65, maxR: 1.25, count: 3 },
    { x: -4.1, z: 3.1, minR: 0.65, maxR: 1.25, count: 3 },
  ];

  // 3A. InternSignal (`signal_relay_tower.glb`) — prominent on upper spire shelf (+1.1m)
  let relaySlitMat: THREE.MeshStandardMaterial | null = null;
  if (models.relayTower) {
    const data = PORTFOLIO_DATA.proj_internsignal;
    const lx = 2.75;
    const lz = 1.05;
    const ly = sampleIsland2TopHeight(lx, lz, island.seed) - 0.08;
    const root = cloneAndStyleLandmark(models.relayTower, stoneTextures, '#2c3135', 0.62, 0.56, 0.045);
    root.name = 'landmark_proj_internsignal';
    root.position.set(lx, ly, lz);
    root.rotation.y = 0.28;

    // Restrained warm-amber recessed vertical slit near concrete base (syncing calmly for 15-min live polling)
    const slitGeo = new THREE.BoxGeometry(0.08, 0.54, 1.12);
    relaySlitMat = new THREE.MeshStandardMaterial({
      color: '#4f3318',
      emissive: new THREE.Color('#c97a26'),
      emissiveIntensity: 0.22,
      roughness: 0.24,
      metalness: 0.3,
    });
    disposables.geos.push(slitGeo);
    disposables.mats.push(relaySlitMat);
    const slit = new THREE.Mesh(slitGeo, relaySlitMat);
    slit.position.set(0, 0.98, 0);
    root.add(slit);

    tagLandmark(root, data.id, data.interactRadius);
    registerHighlight(data.id, root);
    group.add(root);
    interactables.push(root);

    addContactShadow(lx, ly + 0.08, lz, 3.25, 3.25, root.rotation.y);
    occupied.push({ x: lx, z: lz, r: 1.9 });
    boulderAnchors.push({ x: lx, z: lz, minR: 1.32, maxR: 2.05, count: 7 });
  }

  // 3B. SeenPing (`seenping_beacon.glb`) — western cliff overlook facing back toward Island 1
  let seenpingGlintMat: THREE.MeshStandardMaterial | null = null;
  if (models.seenpingBeacon) {
    const data = PORTFOLIO_DATA.proj_seenping;
    const lx = -4.35;
    const lz = -2.25;
    const ly = sampleIsland2TopHeight(lx, lz, island.seed) - 0.07;
    const root = cloneAndStyleLandmark(models.seenpingBeacon, stoneTextures, '#34393e', 0.72, 0.22, 0.045);
    root.name = 'landmark_proj_seenping';
    root.position.set(lx, ly, lz);
    // Face back toward Island 1 (-18, 20, 16)
    root.rotation.y = Math.atan2(-18 - island.center[0], 16 - island.center[2]) - island.rotationY;

    // Dark-glass aperture lens ring + ultra-subtle cool-white pinhole glint inside hood
    const lensGeo = new THREE.CylinderGeometry(0.125, 0.125, 0.08, 16);
    const lensMat = new THREE.MeshStandardMaterial({
      color: '#10161c',
      roughness: 0.08,
      metalness: 0.85,
      envMapIntensity: 1.4,
    });
    const glintGeo = new THREE.SphereGeometry(0.028, 10, 8);
    seenpingGlintMat = new THREE.MeshStandardMaterial({
      color: '#d8e8f2',
      emissive: new THREE.Color('#c8e2f4'),
      emissiveIntensity: 0.08, // barely perceptible until hovered/selected!
      roughness: 0.15,
      metalness: 0.2,
    });
    disposables.geos.push(lensGeo, glintGeo);
    disposables.mats.push(lensMat, seenpingGlintMat);
    const lens = new THREE.Mesh(lensGeo, lensMat);
    lens.position.set(0, 1.15, 0);
    const glint = new THREE.Mesh(glintGeo, seenpingGlintMat);
    glint.position.set(0, 1.13, 0.11);
    root.add(lens, glint);

    tagLandmark(root, data.id, data.interactRadius);
    registerHighlight(data.id, root);
    group.add(root);
    interactables.push(root);

    addContactShadow(lx, ly + 0.07, lz, 1.15, 1.15, 0);
    occupied.push({ x: lx, z: lz, r: 0.9 });
    boulderAnchors.push({ x: lx, z: lz, minR: 0.42, maxR: 0.95, count: 4 });
  }

  // 3C. ReddFind (`reddfind_dish.glb`) — eastern rock shoulder with slowly panning 1.8m parabolic dish
  let dishPanGroup: THREE.Group | null = null;
  if (models.reddfindPedestal) {
    const data = PORTFOLIO_DATA.proj_reddfind;
    const lx = 3.9;
    const lz = -2.15;
    const ly = sampleIsland2TopHeight(lx, lz, island.seed) - 0.08;
    const root = cloneAndStyleLandmark(models.reddfindPedestal, stoneTextures, '#2a2f34', 0.56, 0.62, 0.05);
    root.name = 'landmark_proj_reddfind';
    root.position.set(lx, ly, lz);
    root.rotation.y = 1.05; // angled outward across the open valley

    // Articulated 1.8m diameter parabolic listening dish mounted on yoke pivot (y=1.48)
    dishPanGroup = new THREE.Group();
    dishPanGroup.position.set(0, 1.48, 0);

    const dishPts: THREE.Vector2[] = [];
    for (let i = 0; i <= 12; i++) {
      const r = (i / 12) * 0.9; // 1.8m diameter!
      const zDepth = r * r * 0.36;
      dishPts.push(new THREE.Vector2(r, zDepth));
    }
    const dishGeo = new THREE.LatheGeometry(dishPts, 24);
    dishGeo.rotateX(Math.PI / 2);
    const rimGeo = new THREE.TorusGeometry(0.9, 0.032, 8, 28);
    const strutGeo = new THREE.CylinderGeometry(0.012, 0.014, 0.92, 6);
    const feedGeo = new THREE.CylinderGeometry(0.06, 0.045, 0.16, 10);
    feedGeo.rotateX(Math.PI / 2);
    const hubBackGeo = new THREE.CylinderGeometry(0.24, 0.28, 0.22, 12);
    hubBackGeo.rotateX(Math.PI / 2);
    disposables.geos.push(dishGeo, rimGeo, strutGeo, feedGeo, hubBackGeo);

    const dishMat = new THREE.MeshStandardMaterial({
      color: '#52585d',
      map: stoneAlbedo,
      roughnessMap: stoneRough,
      roughness: 0.48,
      metalness: 0.68,
      side: THREE.DoubleSide,
      envMapIntensity: 1.15,
    });
    const darkSteelMat = new THREE.MeshStandardMaterial({
      color: '#22262a',
      roughness: 0.38,
      metalness: 0.85,
    });
    disposables.mats.push(dishMat, darkSteelMat);

    const dishAssembly = new THREE.Group();
    dishAssembly.rotation.x = -0.44; // tilted upward scanning the highland horizon
    const bowl = new THREE.Mesh(dishGeo, dishMat);
    bowl.castShadow = true;
    bowl.receiveShadow = true;
    const rim = new THREE.Mesh(rimGeo, darkSteelMat);
    rim.position.z = 0.9 * 0.9 * 0.36;
    const backHub = new THREE.Mesh(hubBackGeo, darkSteelMat);
    backHub.position.z = -0.1;
    const feed = new THREE.Mesh(feedGeo, darkSteelMat);
    feed.position.z = 0.72;
    dishAssembly.add(bowl, rim, backHub, feed);

    // 3 tripod feedhorn struts
    for (let s = 0; s < 3; s++) {
      const ang = (s * Math.PI * 2) / 3 + Math.PI / 6;
      const st = new THREE.Mesh(strutGeo, darkSteelMat);
      const bx = Math.cos(ang) * 0.62;
      const by = Math.sin(ang) * 0.62;
      const mid = new THREE.Vector3(bx * 0.5, by * 0.5, 0.43);
      st.position.copy(mid);
      st.lookAt(0, 0, 0.72);
      st.rotateX(Math.PI / 2);
      dishAssembly.add(st);
    }

    dishPanGroup.add(dishAssembly);
    root.add(dishPanGroup);

    tagLandmark(root, data.id, data.interactRadius);
    registerHighlight(data.id, root);
    group.add(root);
    interactables.push(root);

    addContactShadow(lx, ly + 0.08, lz, 2.25, 2.25, root.rotation.y);
    occupied.push({ x: lx, z: lz, r: 1.45 });
    boulderAnchors.push({ x: lx, z: lz, minR: 0.85, maxR: 1.55, count: 6 });
  }

  // 3D. NullBoard (`encrypted_gate.glb`) — northern departure vault framing sightline toward Island 3
  if (models.encryptedGate) {
    const data = PORTFOLIO_DATA.proj_nullboard;
    const lx = -1.4;
    const lz = -3.3;
    const ly = sampleIsland2TopHeight(lx, lz, island.seed) - 0.09;
    const root = cloneAndStyleLandmark(models.encryptedGate, stoneTextures, '#24272b', 0.74, 0.34, 0.06);
    root.name = 'landmark_proj_nullboard';
    root.position.set(lx, ly, lz);
    // Orient gate opening cleanly straight toward Island 3 (-14, 42, -12)
    root.rotation.y = Math.atan2(-14 - island.center[0], -12 - island.center[2]) - island.rotationY;

    tagLandmark(root, data.id, data.interactRadius);
    registerHighlight(data.id, root);
    group.add(root);
    interactables.push(root);

    addContactShadow(lx, ly + 0.09, lz, 3.8, 1.9, root.rotation.y);
    occupied.push({ x: lx, z: lz, r: 2.0 });
    boulderAnchors.push({ x: lx - 1.3, z: lz, minR: 0.55, maxR: 1.15, count: 3 });
    boulderAnchors.push({ x: lx + 1.3, z: lz, minR: 0.55, maxR: 1.15, count: 3 });
  }

  // 4. Natural Surface Dressing (InstancedMesh): olive-ochre grass along flat seams & step edges + basalt scree
  const rng = mulberry32(20288);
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
    shader.uniforms.uWindTime = grassTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uWindTime;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float sway = clamp(position.y * 1.9, 0.0, 1.0);
        sway *= sway;
        #ifdef USE_INSTANCING
          vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #else
          vec3 ip = vec3(0.0);
        #endif
        float g = sin(uWindTime * 1.7 + ip.x * 0.4 + ip.z * 0.34)
                + 0.42 * sin(uWindTime * 3.1 + ip.x * 0.85 - ip.z * 0.58);
        transformed.x += g * 0.07 * sway;
        transformed.z += g * 0.03 * sway;`,
      );
  };
  grassMat.customProgramCacheKey = () => 'island2-grass-wind-v1';
  disposables.geos.push(grassGeo);
  disposables.mats.push(grassMat);

  const grassPalette = ['#5e5f39', '#6b663f', '#4e5435', '#746c43', '#535835'];
  const grassRecs: Array<{ x: number; y: number; z: number; ry: number; sx: number; sy: number; sz: number; hex: string }> = [];
  let tries = 0;
  while (grassRecs.length < 230 && tries < 3200) {
    tries++;
    const lx = (rng() - 0.5) * island.width * 0.94;
    const lz = (rng() - 0.5) * island.depth * 0.94;
    const th = Math.atan2(lz / rz, lx / rx);
    if (Math.hypot(lx / (rx * sampleIsland2RimScale(th, island)), lz / (rz * sampleIsland2RimScale(th, island))) > 0.92) continue;
    // Flat top seams & step edges only
    if (sampleIsland2NormalY(lx, lz, island.seed) < 0.85) continue;
    if (occupied.some((o) => Math.hypot(lx - o.x, lz - o.z) < o.r * 0.82)) continue;
    // Keep main central stone walkway mostly clear
    if (Math.abs(lz - 0.05) < 1.15 && lx > -4.2 && lx < 1.6 && rng() > 0.12) continue;
    const ly = sampleIsland2TopHeight(lx, lz, island.seed) - 0.035;
    const sBase = 0.62 + rng() * 0.68;
    grassRecs.push({
      x: lx,
      y: ly,
      z: lz,
      ry: rng() * Math.PI * 2,
      sx: sBase * (0.85 + rng() * 0.35),
      sy: sBase * (0.7 + rng() * 0.7),
      sz: sBase * (0.85 + rng() * 0.35),
      hex: grassPalette[Math.floor(rng() * grassPalette.length)],
    });
  }
  const grassInst = new THREE.InstancedMesh(grassGeo, grassMat, grassRecs.length);
  grassInst.name = 'island2_highland_grass';
  grassInst.receiveShadow = true;
  grassRecs.forEach((g, i) => {
    dummy.position.set(g.x, g.y, g.z);
    dummy.rotation.set(0, g.ry, 0);
    dummy.scale.set(g.sx, g.sy, g.sz);
    dummy.updateMatrix();
    grassInst.setMatrixAt(i, dummy.matrix);
    color.set(g.hex).multiplyScalar(0.86 + (i % 5) * 0.05);
    grassInst.setColorAt(i, color);
  });
  grassInst.instanceMatrix.needsUpdate = true;
  if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
  group.add(grassInst);

  // Scree rocks & damp gravel clustered tightly around steel footings & masonry edges
  const rockGeo = buildAngularRockGeometry(6619);
  const rockMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: textures.albedoDetail,
    roughnessMap: textures.roughnessMap,
    bumpMap: textures.bumpMap,
    bumpScale: 0.15,
    roughness: 0.93,
    metalness: 0.03,
  });
  disposables.geos.push(rockGeo);
  disposables.mats.push(rockMat);

  const rockPalette = ['#262a2e', '#383a3c', '#4b4742', '#1f2326', '#56524b'];
  const rockRecs: Array<{ x: number; y: number; z: number; rx: number; ry: number; rz: number; sx: number; sy: number; sz: number; hex: string }> = [];

  for (const ba of boulderAnchors) {
    for (let i = 0; i < ba.count; i++) {
      const a = rng() * Math.PI * 2;
      const dist = ba.minR + rng() * (ba.maxR - ba.minR);
      const bx = ba.x + Math.cos(a) * dist;
      const bz = ba.z + Math.sin(a) * dist;
      const by = sampleIsland2TopHeight(bx, bz, island.seed) - 0.05;
      const s = 0.09 + rng() * 0.18;
      rockRecs.push({
        x: bx,
        y: by + s * 0.24,
        z: bz,
        rx: (rng() - 0.5) * 0.85,
        ry: rng() * Math.PI * 2,
        rz: (rng() - 0.5) * 0.85,
        sx: s * (1.0 + rng() * 0.55),
        sy: s * (0.55 + rng() * 0.4),
        sz: s * (0.9 + rng() * 0.45),
        hex: rockPalette[Math.floor(rng() * rockPalette.length)],
      });
    }
  }
  for (let i = 0; i < 95; i++) {
    const lx = (rng() - 0.5) * island.width * 0.88;
    const lz = (rng() - 0.5) * island.depth * 0.88;
    const th = Math.atan2(lz / rz, lx / rx);
    if (Math.hypot(lx / (rx * sampleIsland2RimScale(th, island)), lz / (rz * sampleIsland2RimScale(th, island))) > 0.93) continue;
    const by = sampleIsland2TopHeight(lx, lz, island.seed) - 0.015;
    const s = 0.04 + rng() * 0.1;
    rockRecs.push({
      x: lx,
      y: by + s * 0.22,
      z: lz,
      rx: rng() * Math.PI,
      ry: rng() * Math.PI * 2,
      rz: rng() * Math.PI,
      sx: s * (1.0 + rng() * 0.5),
      sy: s * (0.48 + rng() * 0.36),
      sz: s * (0.85 + rng() * 0.45),
      hex: rockPalette[Math.floor(rng() * rockPalette.length)],
    });
  }

  const screeInst = new THREE.InstancedMesh(rockGeo, rockMat, rockRecs.length);
  screeInst.name = 'island2_scree_and_boulders';
  screeInst.castShadow = !isSoftwareGl;
  screeInst.receiveShadow = true;
  rockRecs.forEach((rk, i) => {
    dummy.position.set(rk.x, rk.y, rk.z);
    dummy.rotation.set(rk.rx, rk.ry, rk.rz);
    dummy.scale.set(rk.sx, rk.sy, rk.sz);
    dummy.updateMatrix();
    screeInst.setMatrixAt(i, dummy.matrix);
    color.set(rk.hex).multiplyScalar(0.88 + (i % 4) * 0.05);
    screeInst.setColorAt(i, color);
  });
  screeInst.instanceMatrix.needsUpdate = true;
  if (screeInst.instanceColor) screeInst.instanceColor.needsUpdate = true;
  group.add(screeInst);

  // 5. Eleven displaced dark basalt debris shards drifting beneath (-1.8m to -7.5m below underside)
  const shardCount = 11;
  const shardInst = new THREE.InstancedMesh(rockGeo, rockMat, shardCount);
  shardInst.name = 'island2_underside_shards';
  shardInst.castShadow = false;
  shardInst.receiveShadow = true;
  shardInst.frustumCulled = false;

  const shardAnims = Array.from({ length: shardCount }, (_, i) => {
    const ang = (i / shardCount) * Math.PI * 2 + (rng() - 0.5) * 0.45;
    const radFrac = 0.24 + rng() * 0.64;
    const sxPos = Math.cos(ang) * rx * 0.78 * radFrac;
    const szPos = Math.sin(ang) * rz * 0.78 * radFrac;
    const localBodyY = -island.thickness * (0.48 + (1 - radFrac) * 0.42);
    const syPos = localBodyY - (1.8 + rng() * 5.7);
    const sc = 0.36 + rng() * 0.72;
    color.set(rockPalette[i % rockPalette.length]).multiplyScalar(0.84 + rng() * 0.22);
    shardInst.setColorAt(i, color);
    return {
      x: sxPos,
      y: syPos,
      z: szPos,
      rx: (rng() - 0.5) * 0.9,
      ry: rng() * Math.PI * 2,
      rz: (rng() - 0.5) * 0.9,
      sx: sc * (1.0 + rng() * 0.62),
      sy: sc * (0.46 + rng() * 0.44),
      sz: sc * (0.82 + rng() * 0.5),
      phase: rng() * Math.PI * 2,
      amp: 0.24 + rng() * 0.36,
      spinY: (rng() - 0.5) * 0.08,
    };
  });
  if (shardInst.instanceColor) shardInst.instanceColor.needsUpdate = true;
  group.add(shardInst);

  // 6. Thin dark hanging root silhouettes along outer lip
  const rootMat = new THREE.MeshStandardMaterial({ color: '#2b241c', roughness: 0.95, metalness: 0.0 });
  disposables.mats.push(rootMat);
  for (let i = 0; i < 16; i++) {
    const theta = (i / 16) * Math.PI * 2 + (rng() - 0.5) * 0.22;
    const rim = sampleIsland2RimScale(theta, island);
    const startX = Math.cos(theta) * rx * rim * 0.97;
    const startZ = Math.sin(theta) * rz * rim * 0.97;
    const startY = sampleIsland2TopHeight(startX, startZ, island.seed) - 0.2;
    const len = 1.8 + rng() * 3.4;
    const sway = 0.28 + rng() * 0.34;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(startX, startY, startZ),
      new THREE.Vector3(startX * 1.01 + Math.sin(i) * 0.14, startY - len * 0.4, startZ * 1.01 + Math.cos(i) * 0.14),
      new THREE.Vector3(startX * 0.96 + Math.cos(i * 1.6) * sway, startY - len * 0.72, startZ * 0.96 + Math.sin(i * 1.6) * sway),
      new THREE.Vector3(startX * 0.92 + Math.sin(i * 2.1) * sway * 0.8, startY - len, startZ * 0.92),
    ]);
    const tube = new THREE.TubeGeometry(curve, 8, 0.022 + rng() * 0.022, 5, false);
    disposables.geos.push(tube);
    group.add(new THREE.Mesh(tube, rootMat));
  }

  // 7. Subtle condensation mist wisps & updraft motes beneath keel
  const mistTex = createMistWispTexture();
  disposables.texs.push(mistTex);
  const mistGeo = new THREE.PlaneGeometry(1, 1);
  mistGeo.rotateX(-Math.PI / 2);
  disposables.geos.push(mistGeo);
  const mistMat = new THREE.MeshBasicMaterial({
    map: mistTex,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  disposables.mats.push(mistMat);
  const mistLayers = Array.from({ length: 3 }, (_, m) => {
    const sheet = new THREE.Mesh(mistGeo, mistMat);
    const my = -island.thickness * (0.62 + m * 0.24) - 0.8;
    sheet.position.set(0, my, 0);
    sheet.scale.set(island.width * (1.08 + m * 0.26), 1, island.depth * (1.1 + m * 0.26));
    sheet.rotation.y = m * 1.2 + 0.4;
    group.add(sheet);
    return { mesh: sheet, baseY: my, rot: m * 1.2 + 0.4, phase: m * 2.0 + 1.1 };
  });

  const moteCount = 26;
  const motePos = new Float32Array(moteCount * 3);
  const moteOrig = new Float32Array(moteCount * 3);
  const moteMeta = new Float32Array(moteCount * 2);
  for (let i = 0; i < moteCount; i++) {
    const ang = rng() * Math.PI * 2;
    const rad = Math.sqrt(rng()) * 0.5;
    const ox = Math.cos(ang) * island.width * rad;
    const oz = Math.sin(ang) * island.depth * rad;
    const oy = -island.thickness * 1.15 - rng() * 4.5;
    moteOrig[i * 3] = ox;
    moteOrig[i * 3 + 1] = oy;
    moteOrig[i * 3 + 2] = oz;
    motePos[i * 3] = ox;
    motePos[i * 3 + 1] = oy + (i / moteCount) * 8.0;
    motePos[i * 3 + 2] = oz;
    moteMeta[i * 2] = 0.22 + rng() * 0.3;
    moteMeta[i * 2 + 1] = rng();
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  disposables.geos.push(moteGeo);
  const moteMat = new THREE.PointsMaterial({
    color: '#d4dce0',
    size: 0.22,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.4,
    depthWrite: false,
  });
  disposables.mats.push(moteMat);
  const motes = new THREE.Points(moteGeo, moteMat);
  motes.name = 'island2_updraft_motes';
  group.add(motes);

  // Subtle hover / selection sheen state (zero loud neon outlines)
  let hoveredId: string | null = null;
  let selectedId: string | null = null;
  const hoverTint = new THREE.Color('#70828f');
  const selectTint = new THREE.Color('#9fb3c0');

  const refreshHighlight = () => {
    for (const [id, entries] of landmarkMats.entries()) {
      const isSel = id === selectedId;
      const isHov = id === hoveredId;
      for (const e of entries) {
        if (e.mat === relaySlitMat || e.mat === seenpingGlintMat) continue;
        if (isSel) {
          e.mat.emissive.copy(selectTint);
          e.mat.emissiveIntensity = Math.max(e.baseIntensity, 0.2);
        } else if (isHov) {
          e.mat.emissive.copy(hoverTint);
          e.mat.emissiveIntensity = Math.max(e.baseIntensity, 0.13);
        } else {
          e.mat.emissive.copy(e.baseEmissive);
          e.mat.emissiveIntensity = e.baseIntensity;
        }
      }
    }
    if (seenpingGlintMat) {
      const active = selectedId === 'proj_seenping' || hoveredId === 'proj_seenping';
      seenpingGlintMat.emissiveIntensity = active ? 0.65 : 0.08;
    }
  };

  const getSurfaceHeight = (worldX: number, worldZ: number): number => {
    const { lx, lz } = worldToLocal2XZ(island, worldX, worldZ);
    return island.center[1] + sampleIsland2TopHeight(lx, lz, island.seed);
  };

  const worldToLocal = (worldX: number, worldY: number, worldZ: number): THREE.Vector3 => {
    const { lx, lz } = worldToLocal2XZ(island, worldX, worldZ);
    return new THREE.Vector3(lx, worldY - island.center[1], lz);
  };

  const update = (elapsed: number) => {
    // Asynchronous calm buoyancy heave & micro-roll
    const freq = 0.44;
    const phase = 1.82;
    const wave = Math.sin(elapsed * freq + phase);
    const sec = Math.sin(elapsed * freq * 0.62 + phase * 1.4) * 0.25;
    group.position.y = island.center[1] + (wave + sec) * 0.3;
    group.rotation.x = Math.sin(elapsed * freq * 0.55 + phase) * 0.0055;
    group.rotation.z = Math.cos(elapsed * freq * 0.48 + phase * 0.8) * 0.0065;

    grassTime.value = elapsed;

    // Restrained warm-amber rhythmic heartbeat on InternSignal vertical glass slit (15-min live polling feel)
    if (relaySlitMat) {
      const pulse = Math.pow(0.5 + 0.5 * Math.sin(elapsed * 1.15), 2.2);
      relaySlitMat.emissiveIntensity = 0.14 + pulse * 0.28;
    }

    // Slow, realistic panning sweep on ReddFind 1.8m parabolic listening dish
    if (dishPanGroup) {
      dishPanGroup.rotation.y = Math.sin(elapsed * 0.34) * 0.26 + Math.sin(elapsed * 0.13) * 0.08;
    }

    for (let i = 0; i < shardAnims.length; i++) {
      const sh = shardAnims[i];
      dummy.position.set(sh.x, sh.y + Math.sin(elapsed * 0.82 + sh.phase) * sh.amp, sh.z);
      dummy.rotation.set(
        sh.rx + Math.sin(elapsed * 0.38 + sh.phase) * 0.045,
        sh.ry + elapsed * sh.spinY,
        sh.rz + Math.cos(elapsed * 0.34 + sh.phase) * 0.045,
      );
      dummy.scale.set(sh.sx, sh.sy, sh.sz);
      dummy.updateMatrix();
      shardInst.setMatrixAt(i, dummy.matrix);
    }
    shardInst.instanceMatrix.needsUpdate = true;

    for (const ml of mistLayers) {
      ml.mesh.rotation.y = ml.rot + elapsed * 0.042;
      ml.mesh.position.y = ml.baseY + Math.sin(elapsed * 0.52 + ml.phase) * 0.3;
    }

    const attr = moteGeo.attributes.position as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    for (let i = 0; i < moteCount; i++) {
      const speed = moteMeta[i * 2];
      const ph = moteMeta[i * 2 + 1];
      const cyc = (elapsed * speed * 0.08 + ph) % 1.0;
      arr[i * 3] = moteOrig[i * 3] + Math.sin(elapsed * 0.45 + ph * 9.0) * 0.58;
      arr[i * 3 + 1] = moteOrig[i * 3 + 1] + cyc * 9.2;
      arr[i * 3 + 2] = moteOrig[i * 3 + 2] + Math.cos(elapsed * 0.4 + ph * 7.0) * 0.58;
    }
    attr.needsUpdate = true;
  };

  return {
    group,
    interactables,
    getSurfaceHeight,
    worldToLocal,
    setHoveredLandmark: (id: string | null) => {
      if (hoveredId === id) return;
      hoveredId = id;
      refreshHighlight();
    },
    setSelectedLandmark: (id: string | null) => {
      if (selectedId === id) return;
      selectedId = id;
      refreshHighlight();
    },
    update,
    dispose: () => {
      disposables.geos.forEach((g) => g.dispose());
      disposables.mats.forEach((m) => m.dispose());
      disposables.texs.forEach((t) => t.dispose());
    },
  };
}
