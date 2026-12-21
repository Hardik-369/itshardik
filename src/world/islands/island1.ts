import * as THREE from 'three';
import { fbm2D, mulberry32, ridgedFbm2D, terraceSteps, valueNoise3D } from '../noise';
import { ISLAND1_PORTFOLIO_DATA } from '../portfolioData';
import type { BasaltTextureSet } from '../textures';
import { getIslandById, type IslandLayout } from '../worldLayout';

export interface Island1Models {
  campusStone: THREE.Group | null;
  clientPillar: THREE.Group | null;
  taxiwaySlab: THREE.Group | null;
  windVane: THREE.Group | null;
}

export interface Island1BuildResult {
  group: THREE.Group;
  interactables: THREE.Object3D[];
  getSurfaceHeight: (worldX: number, worldZ: number) => number;
  worldToLocal: (worldX: number, worldY: number, worldZ: number) => THREE.Vector3;
  setHoveredLandmark: (id: string | null) => void;
  setSelectedLandmark: (id: string | null) => void;
  update: (elapsed: number) => void;
  dispose: () => void;
}

/** Exact Three.js Y-rotation local->world helper for Island 1. */
function localToWorldXZ(island: IslandLayout, lx: number, lz: number): { wx: number; wz: number } {
  const c = Math.cos(island.rotationY);
  const s = Math.sin(island.rotationY);
  return {
    wx: island.center[0] + lx * c + lz * s,
    wz: island.center[2] - lx * s + lz * c,
  };
}

/** Exact inverse Three.js Y-rotation world->local helper for Island 1. */
function worldToLocalXZ(island: IslandLayout, wx: number, wz: number): { lx: number; lz: number } {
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
 * Angular contour footprint for Island 1's elongated Deccan plateau.
 * Slightly squared ends mimic an eroded highland basalt mesa/runway.
 */
export function sampleIsland1RimScale(angle: number, island: IslandLayout): number {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const [bx, bz] = island.lobeBias;
  const rockLow = valueNoise3D(c * 1.9 + island.seed * 0.03, s * 1.9, 0.4, island.seed);
  const rockMid = valueNoise3D(c * 4.2 - 1.7, s * 4.2 + island.seed * 0.07, 1.1, island.seed + 37);
  const lobe = bx * Math.cos(angle * 2 + 0.35) + bz * Math.sin(angle * 3 - 0.65);
  const superEllipse = 1.0 / Math.pow(Math.pow(Math.abs(c), 3.2) + Math.pow(Math.abs(s), 3.2), 0.145);
  return THREE.MathUtils.clamp(superEllipse * (0.96 + lobe * 0.24 + rockLow * 0.095 + rockMid * 0.05), 0.78, 1.14);
}

/**
 * Flat, worn plateau top micro-displacement (±0.18m) with a compacted central runway spine
 * smoothed along `lz = 0` so taxiway slabs and walking path seat naturally.
 */
export function sampleIsland1TopNoise(lx: number, lz: number, seed: number): number {
  const n = fbm2D(lx * 0.26 + seed * 0.17, lz * 0.26 - seed * 0.11, 3, 2.05, 0.45, seed);
  const micro = fbm2D(lx * 0.72 - 3.1, lz * 0.72 + 2.4, 2, 2.1, 0.4, seed + 19) * 0.04;
  const raw = THREE.MathUtils.clamp(n * 0.21 + micro, -0.18, 0.18);
  // Subtle compacted gravel/stone spine flattened near lz = 0 for airstrip silhouette
  const spineMask = 1.0 - THREE.MathUtils.smoothstep(Math.abs(lz), 0.85, 2.35);
  return raw * (1.0 - spineMask * 0.68) - spineMask * 0.03;
}

function sampleIsland1NormalY(lx: number, lz: number, seed: number): number {
  const eps = 0.28;
  const hL = sampleIsland1TopNoise(lx - eps, lz, seed);
  const hR = sampleIsland1TopNoise(lx + eps, lz, seed);
  const hD = sampleIsland1TopNoise(lx, lz - eps, seed);
  const hU = sampleIsland1TopNoise(lx, lz + eps, seed);
  return (2 * eps) / Math.hypot(hL - hR, 2 * eps, hD - hU);
}

function buildIsland1Geometry(island: IslandLayout): THREE.BufferGeometry {
  const radialSegs = 40;
  const topRings = 5;
  const rimWallRings = 4;
  const undersideRings = 8;

  const rx = island.width * 0.5;
  const rz = island.depth * 0.5;
  const depth = island.thickness;

  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  // Exact requested Deccan basalt Island 1 palette
  const colSoil = new THREE.Color('#38312a');
  const colMoss = new THREE.Color('#4b5037');
  const colBasalt = new THREE.Color('#26292d');
  const colDeepBasalt = new THREE.Color('#1c1f22');
  const colLipDust = new THREE.Color('#625c54');
  const colSpineGravel = new THREE.Color('#534f49');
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

  positions.push(0, sampleIsland1TopNoise(0, 0, island.seed), 0);
  uvs.push(0.5, 0.5);
  tmpColor.copy(colSpineGravel);
  colors.push(tmpColor.r, tmpColor.g, tmpColor.b);

  const ringStarts: number[] = [];

  const pushRing = (pts: RingPt[]) => {
    ringStarts.push(positions.length / 3);
    for (const p of pts) {
      positions.push(p.x, p.y, p.z);
      uvs.push(p.u, p.v);

      if (p.zone === 'top') {
        const n = fbm2D(p.x * 0.31 + island.seed, p.z * 0.31, 3, 2.0, 0.5, island.seed + 13) * 0.5 + 0.5;
        const spineBand =
          (1.0 - THREE.MathUtils.smoothstep(Math.abs(p.z), 0.72, 1.95)) *
          (1.0 - THREE.MathUtils.smoothstep(Math.abs(p.x), 5.6, 8.6));

        // Base plateau moss/grass transitioning to sun-bleached dust at the top lip
        tmpColor.copy(colMoss).lerp(colSoil, n * 0.42);
        // Subtle ochre lichen tint in dry outer patches
        const lichen = Math.max(0, n - 0.55) * 0.65;
        tmpColor.lerp(colLipDust, lichen * 0.45);
        // Compacted gravel/stone central research spine
        tmpColor.lerp(colSpineGravel, spineBand * 0.88);
        // Damp dark soil seam bordering the gravel spine
        const seam =
          Math.exp(-Math.pow((Math.abs(p.z) - 1.55) / 0.55, 2)) *
          (1.0 - THREE.MathUtils.smoothstep(Math.abs(p.x), 5.8, 8.8));
        tmpColor.lerp(colSoil, seam * 0.55);
        // Sun-bleached top lip dust framing the cliff edge
        tmpColor.lerp(colLipDust, THREE.MathUtils.smoothstep(p.edgeFrac, 0.74, 1.0) * 0.78);
      } else if (p.zone === 'rim') {
        const strata = Math.sin(p.y * 5.2 + Math.sin(p.u * 6.283) * 0.45) * 0.5 + 0.5;
        const crack = ridgedFbm2D(p.x * 0.38, p.y * 0.9 + p.z * 0.38, 3, 2.05, 0.5, island.seed + 71);
        tmpColor.copy(colBasalt).lerp(colLipDust, (1 - p.vFrac) * 0.42 * (0.5 + strata * 0.5));
        tmpColor.lerp(colSoil, Math.max(0, 0.35 - p.vFrac) * 0.45);
        tmpColor.multiplyScalar(0.84 + strata * 0.24 - crack * 0.14);
      } else {
        const strata = Math.sin(p.y * 3.1 + p.u * 3.4) * 0.5 + 0.5;
        const crag = ridgedFbm2D(p.x * 0.26 + 1.2, p.y * 0.55 + p.z * 0.26, 3, 2.05, 0.5, island.seed + 97);
        tmpColor.copy(colBasalt).lerp(colDeepBasalt, THREE.MathUtils.smoothstep(p.vFrac, 0.18, 0.95) * 0.78);
        tmpColor.lerp(colLipDust, Math.max(0, (1 - p.vFrac * 2.5) * strata * 0.24));
        tmpColor.multiplyScalar(0.82 + strata * 0.2 + crag * 0.16);
      }
      colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
    }
  };

  // 1. Flat worn plateau top rings
  for (let r = 1; r <= topRings; r++) {
    const f = r / topRings;
    const pts: RingPt[] = [];
    for (let s = 0; s <= radialSegs; s++) {
      const theta = (s / radialSegs) * Math.PI * 2;
      const rimScale = sampleIsland1RimScale(theta, island);
      const x = Math.cos(theta) * rx * rimScale * f;
      const z = Math.sin(theta) * rz * rimScale * f;
      const bevelDrop = f === 1 ? -0.14 : f >= 0.88 ? -0.04 : 0;
      const y = sampleIsland1TopNoise(x, z, island.seed) + bevelDrop;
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

  // 2. Steep horizontally banded Deccan trap cliff rim (y = -0.14 -> -1.95m)
  for (let w = 1; w <= rimWallRings; w++) {
    const wt = w / rimWallRings;
    const shelfLedge = Math.sin(wt * Math.PI * 3.0) * 0.032 + (w === 2 || w === 4 ? 0.028 : -0.012);
    const pts: RingPt[] = [];
    for (let s = 0; s <= radialSegs; s++) {
      const theta = (s / radialSegs) * Math.PI * 2;
      const rimScale = sampleIsland1RimScale(theta, island);
      const vertFracture = valueNoise3D(Math.cos(theta) * 5.2, wt * 3.4, Math.sin(theta) * 5.2, island.seed + 41);
      const bandScale = rimScale * (1.0 - wt * 0.075 + shelfLedge + vertFracture * 0.042);
      const x = Math.cos(theta) * rx * bandScale;
      const z = Math.sin(theta) * rz * bandScale;
      const y = -0.14 - wt * 1.85 + vertFracture * 0.09;
      pts.push({
        x,
        y,
        z,
        u: (s / radialSegs) * 4.0,
        v: wt * 0.65,
        zone: 'rim',
        vFrac: wt,
        edgeFrac: 1,
      });
    }
    pushRing(pts);
  }

  // 3. Jagged, fractured, terraced inverted basalt underside (never a smooth cone!)
  const startDepth = 1.99;
  const remDepth = depth - startDepth;
  for (let k = 1; k <= undersideRings; k++) {
    const t = k / undersideRings;
    const baseTaper = Math.pow(Math.max(0, 1 - Math.pow(t, 1.24)), 0.88);
    // Strong horizontal basalt trap steps
    const strataShelf = terraceSteps(baseTaper, 0.22, 0.34) * 0.72 + baseTaper * 0.28;
    const ledgeJut = Math.sin(t * Math.PI * 6.0 + 0.6) * 0.068 * (1 - t);
    const pts: RingPt[] = [];
    for (let s = 0; s <= radialSegs; s++) {
      const theta = (s / radialSegs) * Math.PI * 2;
      const rimScale = sampleIsland1RimScale(theta, island);
      const fracA = valueNoise3D(Math.cos(theta) * 3.1, t * 5.0, Math.sin(theta) * 3.1, island.seed + 61);
      const fracB = valueNoise3D(Math.cos(theta) * 6.8 + 1.1, t * 9.5, Math.sin(theta) * 6.8 - 1.3, island.seed + 149);
      // Slight keel elongation along the runway X axis so underside feels like a sheared basalt slab
      const slabBias = 0.92 + Math.abs(Math.cos(theta)) * 0.22 * (1 - t * 0.5);
      const scale =
        k === undersideRings
          ? 0.06 * rimScale
          : Math.max(
              0.08,
              (strataShelf * 0.92 + ledgeJut + fracA * 0.16 * (1 - t * 0.35) + fracB * 0.055) * rimScale * slabBias,
            );
      const x = Math.cos(theta) * rx * scale;
      const z = Math.sin(theta) * rz * scale;
      const yCrag = Math.sin(theta * 4 + island.seed * 0.2) * 0.28 * t + fracA * 0.62 * t;
      const y = -startDepth - t * remDepth + yCrag;
      pts.push({
        x,
        y,
        z,
        u: (s / radialSegs) * 4.0,
        v: 0.65 + t * 2.2,
        zone: 'under',
        vFrac: t,
        edgeFrac: 1,
      });
    }
    pushRing(pts);
  }

  const keelIdx = positions.length / 3;
  positions.push(-0.6, -depth * 1.06, 0.2);
  uvs.push(0.5, 1.0);
  colors.push(colDeepBasalt.r, colDeepBasalt.g, colDeepBasalt.b);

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
 * Triplanar PBR basalt material via onBeforeCompile on MeshStandardMaterial:
 * - Zero stretching on steep vertical cliff rims & fractured undersides
 * - Samples procedural albedo, roughness, and Sobel normalMap across XY/XZ/ZY planes
 * - Subtle recessed dampness/roughness variation where stone meets grass
 */
function createTriplanarIslandMaterial(textures: BasaltTextureSet): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: textures.albedoDetail,
    roughnessMap: textures.roughnessMap,
    normalMap: textures.normalMap,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughness: 0.92,
    metalness: 0.03,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTriScale = { value: 0.24 };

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
          vec2 uvX = vTriLocalPos.zy * uTriScale;
          vec2 uvY = vTriLocalPos.xz * uTriScale * 0.9;
          vec2 uvZ = vTriLocalPos.xy * uTriScale;
          // Stretch strata horizontally on vertical rock walls
          uvX.x *= 0.68;
          uvX.y *= 1.42;
          uvZ.x *= 0.68;
          uvZ.y *= 1.42;
          vec4 tx = texture2D(map, uvX);
          vec4 ty = texture2D(map, uvY);
          vec4 tz = texture2D(map, uvZ);
          vec4 sampledDiffuseColor = tx * tw.x + ty * tw.y + tz * tw.z;
          // Subtle horizontal trap-rock band modulation on vertical cliffs
          float cliffMask = 1.0 - smoothstep(0.62, 0.88, abs(vTriLocalNormal.y));
          float band = sin(vTriLocalPos.y * 4.6 + sin(vTriLocalPos.x * 0.55) * 0.7) * 0.5 + 0.5;
          sampledDiffuseColor.rgb *= mix(1.0, 0.86 + band * 0.24, cliffMask);
          diffuseColor *= sampledDiffuseColor;
        #endif`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `float roughnessFactor = roughness;
        #ifdef USE_ROUGHNESSMAP
          vec3 twR = triWeights(vTriLocalNormal);
          vec2 uvRX = vec2(vTriLocalPos.z * 0.68, vTriLocalPos.y * 1.42) * uTriScale;
          vec2 uvRY = vTriLocalPos.xz * uTriScale * 0.9;
          vec2 uvRZ = vec2(vTriLocalPos.x * 0.68, vTriLocalPos.y * 1.42) * uTriScale;
          float rX = texture2D(roughnessMap, uvRX).g;
          float rY = texture2D(roughnessMap, uvRY).g;
          float rZ = texture2D(roughnessMap, uvRZ).g;
          float triRough = rX * twR.x + rY * twR.y + rZ * twR.z;
          // Dampness / specular shift where stone spine meets flanking soil & grass
          float seamDamp = exp(-pow((abs(vTriLocalPos.z) - 1.55) / 0.65, 2.0))
                         * smoothstep(0.75, 0.96, vTriLocalNormal.y)
                         * (1.0 - smoothstep(5.5, 8.6, abs(vTriLocalPos.x)));
          // Slightly wetter dark underside crevice sheen catching sky bounce
          float underDamp = smoothstep(-0.8, -4.5, vTriLocalPos.y) * 0.14;
          roughnessFactor *= clamp(triRough - seamDamp * 0.24 - underDamp, 0.42, 1.0);
        #endif`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#ifdef USE_NORMALMAP_TANGENTSPACE
          vec3 twN = triWeights(vTriLocalNormal);
          vec2 uvNX = vec2(vTriLocalPos.z * 0.68, vTriLocalPos.y * 1.42) * uTriScale;
          vec2 uvNY = vTriLocalPos.xz * uTriScale * 0.9;
          vec2 uvNZ = vec2(vTriLocalPos.x * 0.68, vTriLocalPos.y * 1.42) * uTriScale;

          vec3 tNX = texture2D(normalMap, uvNX).xyz * 2.0 - 1.0;
          vec3 tNY = texture2D(normalMap, uvNY).xyz * 2.0 - 1.0;
          vec3 tNZ = texture2D(normalMap, uvNZ).xyz * 2.0 - 1.0;
          tNX.xy *= normalScale;
          tNY.xy *= normalScale;
          tNZ.xy *= normalScale;

          // Whiteout triplanar normal blend in object space, transformed via vertex normalMatrix basis
          vec3 nObj = vTriLocalNormal;
          vec3 nX = vec3(0.0, tNX.y, tNX.x) + vec3(nObj.x, 0.0, 0.0);
          vec3 nY = vec3(tNY.x, 0.0, tNY.y) + vec3(0.0, nObj.y, 0.0);
          vec3 nZ = vec3(tNZ.x, tNZ.y, 0.0) + vec3(0.0, 0.0, nObj.z);
          vec3 blendedObjN = normalize(nX * twN.x + nY * twN.y + nZ * twN.z);
          normal = normalize(vTriAxisX * blendedObjN.x + vTriAxisY * blendedObjN.y + vTriAxisZ * blendedObjN.z);
        #endif`,
      );
  };

  mat.customProgramCacheKey = () => 'island1-triplanar-basalt-v2';
  return mat;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.06, size / 2, size / 2, size * 0.49);
  grad.addColorStop(0.0, 'rgba(10, 12, 14, 0.62)');
  grad.addColorStop(0.5, 'rgba(10, 12, 14, 0.30)');
  grad.addColorStop(0.82, 'rgba(10, 12, 14, 0.08)');
  grad.addColorStop(1.0, 'rgba(10, 12, 14, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createMistWispTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.48);
  grad.addColorStop(0.0, 'rgba(210, 219, 224, 0.34)');
  grad.addColorStop(0.45, 'rgba(195, 206, 214, 0.16)');
  grad.addColorStop(1.0, 'rgba(184, 194, 200, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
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
    const n2 = valueNoise3D(v.x * 3.2 + 2.4, v.y * 2.8 - 1.5, v.z * 3.2, seed + 43);
    const disp = 0.74 + n1 * 0.32 + n2 * 0.1;
    v.set(v.x * disp * 1.18, v.y * disp * (0.6 + Math.abs(v.y) * 0.22), v.z * disp * 0.96);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

function createAlpineGrassTuftGeometry(): THREE.BufferGeometry {
  const blades = 6;
  const segments = 3;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const rng = mulberry32(7103);
  let offset = 0;

  for (let b = 0; b < blades; b++) {
    const yaw = (b / blades) * Math.PI * 2 + (rng() - 0.5) * 0.45;
    const h = 0.24 + rng() * 0.30;
    const hw = 0.02 + rng() * 0.013;
    const lean = 0.09 + rng() * 0.2;
    const rad = 0.02 + rng() * 0.075;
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
      const shade = 0.50 + t * 0.56;
      if (s < segments) {
        positions.push(cx - px * w, y, cz - pz * w, cx + px * w, y, cz + pz * w);
        colors.push(shade * 0.98, shade * 0.96, shade * 0.72, shade * 1.0, shade * 0.97, shade * 0.74);
      } else {
        positions.push(cx, y, cz);
        colors.push(shade * 1.08, shade * 1.02, shade * 0.75);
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

/**
 * Generates weathered bronze/slate engraved plaque face textures with crisp typographic
 * mark lines (no loud floating billboards — subtle museum-grade stone plaque detail).
 */
function createPlaqueTexture(title: string, yearText: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 384;
  const ctx = canvas.getContext('2d')!;

  // Oxidized dark slate/bronze base
  const grad = ctx.createLinearGradient(0, 0, 256, 384);
  grad.addColorStop(0, '#2a2d2e');
  grad.addColorStop(0.5, '#222426');
  grad.addColorStop(1, '#1b1d1e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 384);

  // Subtle oxidized border frame
  ctx.strokeStyle = 'rgba(138, 122, 92, 0.55)';
  ctx.lineWidth = 4;
  ctx.strokeRect(16, 16, 224, 352);
  ctx.strokeStyle = 'rgba(138, 122, 92, 0.25)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(24, 24, 208, 336);

  // Engraved geometric crest line
  ctx.fillStyle = 'rgba(166, 146, 108, 0.72)';
  ctx.fillRect(92, 76, 72, 2);
  ctx.beginPath();
  ctx.arc(128, 77, 5, 0, Math.PI * 2);
  ctx.fill();

  // Short engraved host label (subtle weathered brass tone)
  const shortLabel = title.split('.')[0].toUpperCase().slice(0, 14);
  ctx.fillStyle = 'rgba(194, 178, 142, 0.78)';
  ctx.font = '600 20px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(shortLabel, 128, 178);

  ctx.fillStyle = 'rgba(154, 142, 118, 0.58)';
  ctx.font = '500 13px monospace';
  ctx.fillText(yearText, 128, 212);

  // Subtle weathered hairline rules
  ctx.fillStyle = 'rgba(138, 122, 92, 0.32)';
  ctx.fillRect(62, 248, 132, 1.5);
  ctx.fillRect(78, 268, 100, 1.5);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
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
      const mat = new THREE.MeshStandardMaterial({
        vertexColors: hasVC,
        color: hasVC ? '#d4d6d4' : baseColorHex,
        map: textures.albedoDetail,
        roughnessMap: textures.roughnessMap,
        bumpMap: textures.bumpMap,
        bumpScale,
        roughness,
        metalness,
        envMapIntensity: metalness > 0.4 ? 1.15 : 0.72,
      });
      m.material = mat;
    }
  });
  return clone;
}

/**
 * Builds the bespoke, hero-grade Island 1 (`research_runway` / `foundation_runway`):
 * - 20m × 11m × 7m elongated Deccan basalt mesa at (-18, 20, 16), rotation.y = 0.28
 * - Triplanar PBR material (zero stretching on vertical cliff strata)
 * - 10 drifting basalt shards, hanging root/vine silhouettes, mist wisps & updraft motes
 * - Instanced olive-ochre highland grass (flat top edges/cracks only) + scree & boulders
 * - All 4 Sculta landmarks (`campus_stone`, 4× `client_pillar`, 6× `taxiway_marker_slab`,
 *   animated `aviation_wind_vane`) with contact shadows, plaque inlays, amber pips, and
 *   exact portfolio `userData` for hover highlight & click-inspection.
 */
export function buildIsland1(
  textures: BasaltTextureSet,
  models: Island1Models,
  isSoftwareGl: boolean,
): Island1BuildResult {
  const island = getIslandById('research_runway');
  const group = new THREE.Group();
  group.name = `island_${island.id}`;
  group.position.set(island.center[0], island.center[1], island.center[2]);
  group.rotation.y = island.rotationY;

  const disposables: { geos: THREE.BufferGeometry[]; mats: THREE.Material[]; texs: THREE.Texture[] } = {
    geos: [],
    mats: [],
    texs: [],
  };

  // Stone textures tiled for landmark detail
  const stoneAlbedo = textures.albedoDetail.clone();
  const stoneRough = textures.roughnessMap.clone();
  const stoneBump = textures.bumpMap.clone();
  const stoneNorm = textures.normalMap.clone();
  for (const t of [stoneAlbedo, stoneRough, stoneBump, stoneNorm]) {
    t.repeat.set(2.2, 2.2);
    t.needsUpdate = true;
    disposables.texs.push(t);
  }
  const stoneTextures: BasaltTextureSet = {
    ...textures,
    albedoDetail: stoneAlbedo,
    roughnessMap: stoneRough,
    bumpMap: stoneBump,
    normalMap: stoneNorm,
  };

  // 1. Hero basalt mesa mesh with triplanar PBR shader
  const islandGeo = buildIsland1Geometry(island);
  const islandMat = createTriplanarIslandMaterial(textures);
  disposables.geos.push(islandGeo);
  disposables.mats.push(islandMat);

  const islandMesh = new THREE.Mesh(islandGeo, islandMat);
  islandMesh.name = 'island_mesh_research_runway';
  islandMesh.castShadow = true;
  islandMesh.receiveShadow = true;
  group.add(islandMesh);

  // 2. Contact shadow decal shared geometry & texture
  const contactShadowTex = createContactShadowTexture();
  disposables.texs.push(contactShadowTex);
  const contactShadowGeo = new THREE.PlaneGeometry(1, 1);
  contactShadowGeo.rotateX(-Math.PI / 2);
  disposables.geos.push(contactShadowGeo);
  const contactShadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  disposables.mats.push(contactShadowMat);

  const addContactShadow = (lx: number, ly: number, lz: number, sx: number, sz: number, rotY = 0) => {
    const decal = new THREE.Mesh(contactShadowGeo, contactShadowMat);
    decal.position.set(lx, ly + 0.025, lz);
    decal.scale.set(sx, 1, sz);
    decal.rotation.y = rotY;
    decal.renderOrder = 1;
    group.add(decal);
  };

  // Track materials per landmarkId for subtle hover/selection rim brightening
  const landmarkMaterials = new Map<string, Array<{ mat: THREE.MeshStandardMaterial; baseEmissive: THREE.Color; baseIntensity: number }>>();
  const registerHighlightMats = (landmarkId: string, root: THREE.Object3D) => {
    const list = landmarkMaterials.get(landmarkId) ?? [];
    root.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mat = (child as THREE.Mesh).material;
        if (mat instanceof THREE.MeshStandardMaterial) {
          list.push({
            mat,
            baseEmissive: mat.emissive.clone(),
            baseIntensity: mat.emissiveIntensity,
          });
        }
      }
    });
    landmarkMaterials.set(landmarkId, list);
  };

  const interactables: THREE.Object3D[] = [];
  const occupiedFootprints: Array<{ x: number; z: number; r: number }> = [
    // Arch pier clearance zone at east arrival end (arch sits at lx=5.8, lz=0, facing along X)
    { x: 5.8, z: -2.0, r: 1.5 },
    { x: 5.8, z: 2.0, r: 1.5 },
    { x: 5.8, z: 0.0, r: 1.8 },
  ];

  // Helper to record boulder anchor sites around landmarks
  const boulderAnchors: Array<{ x: number; z: number; minR: number; maxR: number; count: number }> = [
    { x: 5.8, z: -2.0, minR: 0.7, maxR: 1.45, count: 4 },
    { x: 5.8, z: 2.0, minR: 0.7, maxR: 1.45, count: 4 },
  ];

  // 3A. Campus Stone (Yashoda Technical Campus) — arrival end inside gateway arch
  if (models.campusStone) {
    const data = ISLAND1_PORTFOLIO_DATA.edu_ytc;
    const lx = 3.0;
    const lz = 2.75;
    const ly = sampleIsland1TopNoise(lx, lz, island.seed) - 0.05;
    const root = cloneAndStyleLandmark(models.campusStone, stoneTextures, '#36393c', 0.87, 0.04, 0.06);
    root.name = 'landmark_edu_ytc';
    root.position.set(lx, ly, lz);
    root.rotation.y = Math.PI + 0.14; // faces inward across the runway

    // Subtle dark slate inscription recess inlay on front facing inward
    const panelGeo = new THREE.BoxGeometry(1.46, 0.24, 0.03);
    const panelMat = new THREE.MeshStandardMaterial({
      color: '#202427',
      roughness: 0.56,
      metalness: 0.32,
      map: createPlaqueTexture('YTC SATARA', 'B.TECH AI & DS'),
    });
    disposables.geos.push(panelGeo);
    disposables.mats.push(panelMat);
    if (panelMat.map) disposables.texs.push(panelMat.map);
    const panel = new THREE.Mesh(panelGeo, panelMat);
    panel.position.set(0, 0.52, 0.285);
    root.add(panel);

    tagLandmark(root, data.id, data.interactRadius);
    registerHighlightMats(data.id, root);
    group.add(root);
    interactables.push(root);

    addContactShadow(lx, ly + 0.05, lz, 3.05, 1.35, root.rotation.y);
    occupiedFootprints.push({ x: lx, z: lz, r: 1.7 });
    boulderAnchors.push({ x: lx, z: lz, minR: 1.15, maxR: 1.9, count: 5 });
  }

  // 3B. Four Client Pillars along right ridge (-Z side when walking down runway toward -X), spaced 2.6m apart in a gentle arc
  const clientPlacements = [
    { id: 'client_sunshine', lx: 2.8, lz: -3.05, rotY: -0.22, tiltX: 0.022, tiltZ: -0.016, sink: 0.08, scaleY: 1.0, year: '2026' },
    { id: 'client_chaitanya', lx: 0.2, lz: -3.55, rotY: -0.06, tiltX: -0.015, tiltZ: 0.024, sink: 0.085, scaleY: 0.96, year: '2026' },
    { id: 'client_osm', lx: -2.4, lz: -3.55, rotY: 0.09, tiltX: 0.019, tiltZ: 0.018, sink: 0.08, scaleY: 1.04, year: '2026' },
    { id: 'client_polymathist', lx: -5.0, lz: -3.0, rotY: 0.24, tiltX: -0.024, tiltZ: -0.014, sink: 0.085, scaleY: 0.98, year: '2026' },
  ];

  if (models.clientPillar) {
    const plaqueGeo = new THREE.BoxGeometry(0.34, 0.50, 0.026);
    const frameGeo = new THREE.BoxGeometry(0.38, 0.54, 0.012);
    const frameMat = new THREE.MeshStandardMaterial({
      color: '#4e4638',
      roughness: 0.48,
      metalness: 0.72,
    });
    disposables.geos.push(plaqueGeo, frameGeo);
    disposables.mats.push(frameMat);

    for (const cp of clientPlacements) {
      const data = ISLAND1_PORTFOLIO_DATA[cp.id];
      const ly = sampleIsland1TopNoise(cp.lx, cp.lz, island.seed) - cp.sink;
      const root = cloneAndStyleLandmark(models.clientPillar, stoneTextures, '#34373a', 0.88, 0.05, 0.055);
      root.name = `landmark_${cp.id}`;
      root.position.set(cp.lx, ly, cp.lz);
      root.rotation.set(cp.tiltX, cp.rotY, cp.tiltZ);
      root.scale.set(1, cp.scaleY, 1);

      // Oxidized bronze/slate plaque face seated flush inside the carved +Z recess slot (z=0.17..0.22)
      const plaqueTex = createPlaqueTexture(data.title, cp.year);
      disposables.texs.push(plaqueTex);
      const plaqueMat = new THREE.MeshStandardMaterial({
        map: plaqueTex,
        color: '#d2cfc8',
        roughness: 0.54,
        metalness: 0.45,
        envMapIntensity: 0.9,
      });
      disposables.mats.push(plaqueMat);

      const frame = new THREE.Mesh(frameGeo, frameMat);
      frame.position.set(0, 1.48, 0.174);
      root.add(frame);

      const plaque = new THREE.Mesh(plaqueGeo, plaqueMat);
      plaque.position.set(0, 1.48, 0.186);
      plaque.castShadow = false;
      plaque.receiveShadow = true;
      root.add(plaque);

      tagLandmark(root, data.id, data.interactRadius);
      registerHighlightMats(data.id, root);
      group.add(root);
      interactables.push(root);

      addContactShadow(cp.lx, ly + cp.sink, cp.lz, 1.25, 1.25, cp.rotY);
      occupiedFootprints.push({ x: cp.lx, z: cp.lz, r: 0.95 });
      boulderAnchors.push({ x: cp.lx, z: cp.lz, minR: 0.45, maxR: 1.05, count: 4 });
    }
  }

  // 3C. Six Taxiway Marker Slabs down central research spine with ultra-subtle amber edge pips
  const slabXs = [3.7, 1.8, -0.1, -2.0, -3.9, -5.8];
  const amberPipMat = new THREE.MeshStandardMaterial({
    color: '#9c6228',
    emissive: new THREE.Color('#c87624'),
    emissiveIntensity: 0.30, // restrained weathered runway amber — never neon
    roughness: 0.35,
    metalness: 0.25,
  });
  const pipGeo = new THREE.BoxGeometry(0.11, 0.022, 0.036);
  disposables.geos.push(pipGeo);
  disposables.mats.push(amberPipMat);

  if (models.taxiwaySlab) {
    const taxiwayModel = models.taxiwaySlab;
    const data = ISLAND1_PORTFOLIO_DATA.research_aviation;
    slabXs.forEach((sx, idx) => {
      const sz = Math.sin(idx * 1.1) * 0.04;
      const ly = sampleIsland1TopNoise(sx, sz, island.seed) - 0.06;
      const root = cloneAndStyleLandmark(taxiwayModel, stoneTextures, '#444647', 0.86, 0.06, 0.04);
      root.name = `taxiway_marker_slab_${idx + 1}`;
      root.position.set(sx, ly, sz);
      root.scale.set(0.76, 0.92, 0.95);
      root.rotation.y = (idx % 2 === 0 ? 1 : -1) * 0.015;

      // Subtle recessed warm amber edge pips in both longitudinal channels
      const pipL = new THREE.Mesh(pipGeo, amberPipMat);
      pipL.position.set(-0.46, 0.215, -0.22);
      const pipR = new THREE.Mesh(pipGeo, amberPipMat);
      pipR.position.set(-0.46, 0.215, 0.22);
      const pipL2 = new THREE.Mesh(pipGeo, amberPipMat);
      pipL2.position.set(0.46, 0.215, -0.22);
      const pipR2 = new THREE.Mesh(pipGeo, amberPipMat);
      pipR2.position.set(0.46, 0.215, 0.22);
      root.add(pipL, pipR, pipL2, pipR2);

      tagLandmark(root, data.id, data.interactRadius);
      registerHighlightMats(data.id, root);
      group.add(root);
      interactables.push(root);

      addContactShadow(sx, ly + 0.06, sz, 1.85, 1.05, root.rotation.y);
      occupiedFootprints.push({ x: sx, z: sz, r: 0.98 });
    });
  }

  // 3D. Aviation Wind Vane Mast at the far north-west tip overlooking valley + animated airfoil & anemometer cups
  let vanePivot: THREE.Group | null = null;
  let anemRotor: THREE.Group | null = null;
  if (models.windVane) {
    const data = ISLAND1_PORTFOLIO_DATA.research_aviation;
    const lx = -7.8;
    const lz = -0.1;
    const ly = sampleIsland1TopNoise(lx, lz, island.seed) - 0.06;

    const root = cloneAndStyleLandmark(models.windVane, stoneTextures, '#25292d', 0.44, 0.78, 0.03);
    root.name = 'landmark_research_aviation_mast';
    root.position.set(lx, ly, lz);
    root.rotation.y = 0.42;

    const steelMat = new THREE.MeshStandardMaterial({
      color: '#2c3238',
      roughness: 0.36,
      metalness: 0.86,
      envMapIntensity: 1.25,
    });
    const finMat = new THREE.MeshStandardMaterial({
      color: '#5a5043', // weathered ochre-bronze painted aluminum tip for grounded visibility
      roughness: 0.52,
      metalness: 0.58,
    });
    disposables.mats.push(steelMat, finMat);

    // Animated airfoil wind vane mounted cleanly on top spindle (y = 3.63m)
    vanePivot = new THREE.Group();
    vanePivot.position.set(0, 3.63, 0);

    const boomGeo = new THREE.CylinderGeometry(0.014, 0.016, 0.98, 8);
    boomGeo.rotateZ(Math.PI / 2);
    const noseGeo = new THREE.ConeGeometry(0.042, 0.22, 10);
    noseGeo.rotateZ(-Math.PI / 2);
    const hubGeo = new THREE.CylinderGeometry(0.034, 0.038, 0.075, 12);
    const finShape = new THREE.Shape();
    finShape.moveTo(0, -0.09);
    finShape.lineTo(-0.34, -0.18);
    finShape.lineTo(-0.42, -0.02);
    finShape.lineTo(-0.32, 0.19);
    finShape.lineTo(0, 0.08);
    finShape.closePath();
    const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.016, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 1 });
    finGeo.translate(0, 0, -0.008);
    disposables.geos.push(boomGeo, noseGeo, hubGeo, finGeo);

    const boom = new THREE.Mesh(boomGeo, steelMat);
    boom.position.set(-0.08, 0, 0);
    const nose = new THREE.Mesh(noseGeo, steelMat);
    nose.position.set(0.46, 0, 0);
    const hub = new THREE.Mesh(hubGeo, steelMat);
    const fin = new THREE.Mesh(finGeo, finMat);
    fin.position.set(-0.38, 0.01, 0);
    fin.castShadow = true;
    vanePivot.add(boom, nose, hub, fin);
    root.add(vanePivot);

    // Animated 3-cup anemometer rotor mounted on cross-arm spindle (+0.44, 3.31, 0)
    anemRotor = new THREE.Group();
    anemRotor.position.set(0.44, 3.31, 0);
    const aHubGeo = new THREE.CylinderGeometry(0.026, 0.03, 0.055, 10);
    const aArmGeo = new THREE.CylinderGeometry(0.007, 0.007, 0.24, 6);
    aArmGeo.rotateZ(Math.PI / 2);
    const cupGeo = new THREE.SphereGeometry(0.048, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.56);
    cupGeo.rotateX(Math.PI / 2);
    disposables.geos.push(aHubGeo, aArmGeo, cupGeo);

    anemRotor.add(new THREE.Mesh(aHubGeo, steelMat));
    for (let c = 0; c < 3; c++) {
      const armGrp = new THREE.Group();
      armGrp.rotation.y = (c * Math.PI * 2) / 3;
      const arm = new THREE.Mesh(aArmGeo, steelMat);
      arm.position.set(0.12, 0, 0);
      const cup = new THREE.Mesh(cupGeo, finMat);
      cup.position.set(0.24, 0, 0.0);
      cup.rotation.y = Math.PI * 0.5;
      armGrp.add(arm, cup);
      anemRotor.add(armGrp);
    }
    root.add(anemRotor);

    tagLandmark(root, data.id, data.interactRadius);
    registerHighlightMats(data.id, root);
    group.add(root);
    interactables.push(root);

    addContactShadow(lx, ly + 0.06, lz, 2.05, 2.05, root.rotation.y);
    occupiedFootprints.push({ x: lx, z: lz, r: 1.25 });
    boulderAnchors.push({ x: lx, z: lz, minR: 0.72, maxR: 1.38, count: 6 });
  }

  // 4. Natural Surface Dressing (InstancedMesh): olive-ochre grass tufts, scree pebbles & angular boulders
  const rng = mulberry32(10177);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  // 4A. Dry olive-ochre alpine grass tufts strictly along flat top edges & rock cracks (normal.y > 0.85), bare central spine
  const grassGeo = createAlpineGrassTuftGeometry();
  const grassWindTime = { value: 0 };
  const grassMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.9,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  grassMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = grassWindTime;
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
        float g = sin(uWindTime * 1.85 + ip.x * 0.42 + ip.z * 0.35)
                + 0.45 * sin(uWindTime * 3.4 + ip.x * 0.88 - ip.z * 0.62);
        transformed.x += g * 0.072 * sway;
        transformed.z += g * 0.032 * sway;`,
      );
  };
  grassMat.customProgramCacheKey = () => 'island1-grass-wind-v1';
  disposables.geos.push(grassGeo);
  disposables.mats.push(grassMat);

  const grassRecords: Array<{ x: number; y: number; z: number; ry: number; sx: number; sy: number; sz: number; hex: string }> = [];
  const grassPalette = ['#616039', '#6e683e', '#4f5534', '#786e44', '#565935'];
  const rx = island.width * 0.5;
  const rz = island.depth * 0.5;

  let attempts = 0;
  while (grassRecords.length < 280 && attempts < 3600) {
    attempts++;
    const lx = (rng() - 0.5) * island.width * 0.94;
    const lz = (rng() - 0.5) * island.depth * 0.94;
    const theta = Math.atan2(lz / rz, lx / rx);
    const rim = sampleIsland1RimScale(theta, island);
    const edgeFrac = Math.hypot(lx / (rx * rim), lz / (rz * rim));
    if (edgeFrac > 0.94) continue;
    // Leave compacted central research spine mostly bare!
    if (Math.abs(lz) < 1.38 && lx > -6.6 && lx < 5.2 && rng() > 0.04) continue;
    // Strictly flat top surfaces & cracks
    if (sampleIsland1NormalY(lx, lz, island.seed) < 0.85) continue;
    // Clear around landmarks & arch piers
    if (occupiedFootprints.some((fp) => Math.hypot(lx - fp.x, lz - fp.z) < fp.r * 0.82)) continue;
    // Natural outer edge clustering preference
    if (edgeFrac < 0.5 && rng() > 0.42) continue;

    const ly = sampleIsland1TopNoise(lx, lz, island.seed) - 0.035;
    const sBase = 0.65 + rng() * 0.72;
    grassRecords.push({
      x: lx,
      y: ly,
      z: lz,
      ry: rng() * Math.PI * 2,
      sx: sBase * (0.85 + rng() * 0.35),
      sy: sBase * (0.72 + rng() * 0.75),
      sz: sBase * (0.85 + rng() * 0.35),
      hex: grassPalette[Math.floor(rng() * grassPalette.length)],
    });
  }

  const grassInst = new THREE.InstancedMesh(grassGeo, grassMat, grassRecords.length);
  grassInst.name = 'island1_alpine_grass';
  grassInst.receiveShadow = true;
  grassRecords.forEach((g, i) => {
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

  // 4B. Scree pebbles & small angular boulders clustered around landmark bases + lip
  const rockGeo = buildAngularRockGeometry(4109);
  const rockMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: textures.albedoDetail,
    roughnessMap: textures.roughnessMap,
    bumpMap: textures.bumpMap,
    bumpScale: 0.14,
    roughness: 0.94,
    metalness: 0.02,
  });
  disposables.geos.push(rockGeo);
  disposables.mats.push(rockMat);

  interface RockRec {
    x: number;
    y: number;
    z: number;
    rx: number;
    ry: number;
    rz: number;
    sx: number;
    sy: number;
    sz: number;
    hex: string;
  }
  const rockRecords: RockRec[] = [];
  const rockPalette = ['#2c2f33', '#3b3c3a', '#4f4a44', '#24272a', '#5a544c'];

  // Boulders tightly hugging landmark bases so nothing looks artificially pasted
  for (const ba of boulderAnchors) {
    for (let i = 0; i < ba.count; i++) {
      const a = rng() * Math.PI * 2;
      const dist = ba.minR + rng() * (ba.maxR - ba.minR);
      const bx = ba.x + Math.cos(a) * dist;
      const bz = ba.z + Math.sin(a) * dist;
      const by = sampleIsland1TopNoise(bx, bz, island.seed) - 0.05;
      const s = 0.09 + rng() * 0.17;
      rockRecords.push({
        x: bx,
        y: by + s * 0.25,
        z: bz,
        rx: (rng() - 0.5) * 0.8,
        ry: rng() * Math.PI * 2,
        rz: (rng() - 0.5) * 0.8,
        sx: s * (1.0 + rng() * 0.55),
        sy: s * (0.55 + rng() * 0.4),
        sz: s * (0.9 + rng() * 0.45),
        hex: rockPalette[Math.floor(rng() * rockPalette.length)],
      });
    }
  }

  // Scattered scree pebbles along runway edges and outer cliff lip
  for (let i = 0; i < 110; i++) {
    const alongSpine = i < 65;
    const lx = alongSpine ? (rng() - 0.5) * 14.5 : (rng() - 0.5) * island.width * 0.88;
    const lz = alongSpine
      ? (rng() > 0.5 ? 1 : -1) * (0.85 + rng() * 1.45)
      : (rng() - 0.5) * island.depth * 0.88;
    const theta = Math.atan2(lz / rz, lx / rx);
    if (Math.hypot(lx / (rx * sampleIsland1RimScale(theta, island)), lz / (rz * sampleIsland1RimScale(theta, island))) > 0.94) continue;
    const by = sampleIsland1TopNoise(lx, lz, island.seed) - 0.015;
    const s = 0.04 + rng() * 0.095;
    rockRecords.push({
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

  const screeInst = new THREE.InstancedMesh(rockGeo, rockMat, rockRecords.length);
  screeInst.name = 'island1_scree_and_boulders';
  screeInst.castShadow = !isSoftwareGl;
  screeInst.receiveShadow = true;
  rockRecords.forEach((rk, i) => {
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

  // 5. Ten displaced dark basalt rubble shards drifting beneath (-1.5m to -6.5m below underside)
  const shardCount = 10;
  const shardInst = new THREE.InstancedMesh(rockGeo, rockMat, shardCount);
  shardInst.name = 'island1_underside_shards';
  shardInst.castShadow = false;
  shardInst.receiveShadow = true;
  shardInst.frustumCulled = false;

  interface ShardAnim {
    x: number;
    y: number;
    z: number;
    rx: number;
    ry: number;
    rz: number;
    sx: number;
    sy: number;
    sz: number;
    phase: number;
    amp: number;
    spinY: number;
  }
  const shardAnims: ShardAnim[] = [];
  for (let i = 0; i < shardCount; i++) {
    const ang = (i / shardCount) * Math.PI * 2 + (rng() - 0.5) * 0.45;
    const radFrac = 0.25 + rng() * 0.62;
    const sxPos = Math.cos(ang) * rx * 0.78 * radFrac;
    const szPos = Math.sin(ang) * rz * 0.78 * radFrac;
    // -1.5m to -6.5m below the local underside thickness profile
    const localBodyY = -island.thickness * (0.48 + (1 - radFrac) * 0.42);
    const syPos = localBodyY - (1.5 + rng() * 5.0);
    const sc = 0.34 + rng() * 0.66;
    shardAnims.push({
      x: sxPos,
      y: syPos,
      z: szPos,
      rx: (rng() - 0.5) * 0.9,
      ry: rng() * Math.PI * 2,
      rz: (rng() - 0.5) * 0.9,
      sx: sc * (1.0 + rng() * 0.65),
      sy: sc * (0.45 + rng() * 0.42),
      sz: sc * (0.8 + rng() * 0.5),
      phase: rng() * Math.PI * 2,
      amp: 0.22 + rng() * 0.34,
      spinY: (rng() - 0.5) * 0.08,
    });
    color.set(rockPalette[i % rockPalette.length]).multiplyScalar(0.84 + rng() * 0.22);
    shardInst.setColorAt(i, color);
  }
  if (shardInst.instanceColor) shardInst.instanceColor.needsUpdate = true;
  group.add(shardInst);

  // 6. Thin, dark hanging root / vine silhouettes along the outer lip
  const rootMat = new THREE.MeshStandardMaterial({
    color: '#2c251d',
    roughness: 0.95,
    metalness: 0.0,
  });
  disposables.mats.push(rootMat);
  const rootGroup = new THREE.Group();
  rootGroup.name = 'island1_hanging_roots';
  const rootCount = 16;
  for (let i = 0; i < rootCount; i++) {
    const theta = (i / rootCount) * Math.PI * 2 + (rng() - 0.5) * 0.22;
    const rim = sampleIsland1RimScale(theta, island);
    const startX = Math.cos(theta) * rx * rim * 0.97;
    const startZ = Math.sin(theta) * rz * rim * 0.97;
    const len = 1.6 + rng() * 3.1;
    const sway = 0.28 + rng() * 0.35;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(startX, -0.18, startZ),
      new THREE.Vector3(startX * 1.01 + Math.sin(i) * 0.14, -len * 0.38, startZ * 1.01 + Math.cos(i) * 0.14),
      new THREE.Vector3(startX * 0.96 + Math.cos(i * 1.7) * sway, -len * 0.72, startZ * 0.96 + Math.sin(i * 1.7) * sway),
      new THREE.Vector3(startX * 0.92 + Math.sin(i * 2.1) * sway * 0.85, -len, startZ * 0.92),
    ]);
    const tube = new THREE.TubeGeometry(curve, 8, 0.022 + rng() * 0.022, 5, false);
    disposables.geos.push(tube);
    const rMesh = new THREE.Mesh(tube, rootMat);
    rootGroup.add(rMesh);
  }
  group.add(rootGroup);

  // 7. Subtle condensation mist wisps & fine updraft dust motes beneath Island 1 keel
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
  const mistLayers: Array<{ mesh: THREE.Mesh; baseY: number; rot: number; phase: number }> = [];
  for (let m = 0; m < 3; m++) {
    const sheet = new THREE.Mesh(mistGeo, mistMat);
    const my = -island.thickness * (0.62 + m * 0.24) - 0.7;
    sheet.position.set(0, my, 0);
    sheet.scale.set(island.width * (1.05 + m * 0.25), 1, island.depth * (1.12 + m * 0.26));
    sheet.rotation.y = m * 1.1;
    group.add(sheet);
    mistLayers.push({ mesh: sheet, baseY: my, rot: m * 1.1, phase: m * 2.1 + 0.5 });
  }

  const moteCount = 28;
  const motePos = new Float32Array(moteCount * 3);
  const moteOrig = new Float32Array(moteCount * 3);
  const moteMeta = new Float32Array(moteCount * 2);
  for (let i = 0; i < moteCount; i++) {
    const ang = rng() * Math.PI * 2;
    const rad = Math.sqrt(rng()) * 0.5;
    const ox = Math.cos(ang) * island.width * rad;
    const oz = Math.sin(ang) * island.depth * rad;
    const oy = -island.thickness * 1.12 - rng() * 4.2;
    moteOrig[i * 3] = ox;
    moteOrig[i * 3 + 1] = oy;
    moteOrig[i * 3 + 2] = oz;
    motePos[i * 3] = ox;
    motePos[i * 3 + 1] = oy + (i / moteCount) * 7.5;
    motePos[i * 3 + 2] = oz;
    moteMeta[i * 2] = 0.24 + rng() * 0.3;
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
  motes.name = 'island1_updraft_motes';
  group.add(motes);

  // Subtle hover / selection state handler (restrained rim brighten — no loud glow)
  let hoveredId: string | null = null;
  let selectedId: string | null = null;
  const hoverTint = new THREE.Color('#6b7b86');
  const selectTint = new THREE.Color('#9ea98a');

  const refreshHighlight = () => {
    for (const [id, entries] of landmarkMaterials.entries()) {
      const isSel = id === selectedId;
      const isHov = id === hoveredId;
      for (const e of entries) {
        if (isSel) {
          e.mat.emissive.copy(selectTint);
          e.mat.emissiveIntensity = Math.max(e.baseIntensity, 0.22);
        } else if (isHov) {
          e.mat.emissive.copy(hoverTint);
          e.mat.emissiveIntensity = Math.max(e.baseIntensity, 0.14);
        } else {
          e.mat.emissive.copy(e.baseEmissive);
          e.mat.emissiveIntensity = e.baseIntensity;
        }
      }
    }
  };

  const getSurfaceHeight = (worldX: number, worldZ: number): number => {
    const { lx, lz } = worldToLocalXZ(island, worldX, worldZ);
    return island.center[1] + sampleIsland1TopNoise(lx, lz, island.seed);
  };

  const worldToLocal = (worldX: number, worldY: number, worldZ: number): THREE.Vector3 => {
    const { lx, lz } = worldToLocalXZ(island, worldX, worldZ);
    return new THREE.Vector3(lx, worldY - island.center[1], lz);
  };

  const update = (elapsed: number) => {
    // Match calm heavy buoyancy heave & micro-roll across floating islands
    const freq = 0.38;
    const phase = 0.35;
    const wave = Math.sin(elapsed * freq + phase);
    const sec = Math.sin(elapsed * freq * 0.62 + phase * 1.4) * 0.25;
    group.position.y = island.center[1] + (wave + sec) * 0.26;
    group.rotation.x = Math.sin(elapsed * freq * 0.55 + phase) * 0.0055;
    group.rotation.z = Math.cos(elapsed * freq * 0.48 + phase * 0.8) * 0.006;

    grassWindTime.value = elapsed;

    // Gentle amber taxiway marker breathing (very subtle warm airfield presence)
    amberPipMat.emissiveIntensity = 0.28 + Math.sin(elapsed * 1.4) * 0.05;

    // Wind vane airfoil reacts organically to shifting Sahyadri highland wind gusts
    if (vanePivot) {
      vanePivot.rotation.y =
        0.55 + Math.sin(elapsed * 0.48) * 0.42 + Math.sin(elapsed * 1.25 + 0.8) * 0.14 + Math.cos(elapsed * 2.1) * 0.04;
    }
    // Anemometer 3-cup rotor spins with variable wind velocity
    if (anemRotor) {
      anemRotor.rotation.y = elapsed * 2.6 + Math.sin(elapsed * 0.55) * 1.1;
    }

    // Drifting rubble shards underneath
    for (let i = 0; i < shardAnims.length; i++) {
      const sh = shardAnims[i];
      dummy.position.set(sh.x, sh.y + Math.sin(elapsed * 0.85 + sh.phase) * sh.amp, sh.z);
      dummy.rotation.set(
        sh.rx + Math.sin(elapsed * 0.4 + sh.phase) * 0.045,
        sh.ry + elapsed * sh.spinY,
        sh.rz + Math.cos(elapsed * 0.36 + sh.phase) * 0.045,
      );
      dummy.scale.set(sh.sx, sh.sy, sh.sz);
      dummy.updateMatrix();
      shardInst.setMatrixAt(i, dummy.matrix);
    }
    shardInst.instanceMatrix.needsUpdate = true;

    // Mist layers breathing underneath keel
    for (const ml of mistLayers) {
      ml.mesh.rotation.y = ml.rot + elapsed * 0.04;
      ml.mesh.position.y = ml.baseY + Math.sin(elapsed * 0.52 + ml.phase) * 0.28;
    }

    // Rising updraft motes
    const attr = moteGeo.attributes.position as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    for (let i = 0; i < moteCount; i++) {
      const speed = moteMeta[i * 2];
      const ph = moteMeta[i * 2 + 1];
      const cyc = (elapsed * speed * 0.08 + ph) % 1.0;
      arr[i * 3] = moteOrig[i * 3] + Math.sin(elapsed * 0.45 + ph * 9.0) * 0.55;
      arr[i * 3 + 1] = moteOrig[i * 3 + 1] + cyc * 8.6;
      arr[i * 3 + 2] = moteOrig[i * 3 + 2] + Math.cos(elapsed * 0.4 + ph * 7.0) * 0.55;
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

export { localToWorldXZ, worldToLocalXZ };
