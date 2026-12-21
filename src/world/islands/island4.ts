import * as THREE from 'three';
import { fbm2D, mulberry32, ridgedFbm2D, terraceSteps, valueNoise3D } from '../noise';
import { PORTFOLIO_DATA } from '../portfolioData';
import type { BasaltTextureSet } from '../textures';
import { getIslandById, type IslandLayout } from '../worldLayout';

export interface Island4Models {
  cveObelisk: THREE.Group | null;
  trophyPlinth: THREE.Group | null;
  lensRig: THREE.Group | null;
}

export interface Island4BuildResult {
  group: THREE.Group;
  interactables: THREE.Object3D[];
  getSurfaceHeight: (worldX: number, worldZ: number) => number;
  worldToLocal: (worldX: number, worldY: number, worldZ: number) => THREE.Vector3;
  setHoveredLandmark: (id: string | null) => void;
  setSelectedLandmark: (id: string | null) => void;
  update: (elapsed: number) => void;
  dispose: () => void;
}

/** Exact Three.js Y-rotation local->world helper for Island 4. */
export function localToWorld4XZ(island: IslandLayout, lx: number, lz: number): { wx: number; wz: number } {
  const c = Math.cos(island.rotationY);
  const s = Math.sin(island.rotationY);
  return {
    wx: island.center[0] + lx * c + lz * s,
    wz: island.center[2] - lx * s + lz * c,
  };
}

/** Exact inverse Three.js Y-rotation world->local helper for Island 4. */
export function worldToLocal4XZ(island: IslandLayout, wx: number, wz: number): { lx: number; lz: number } {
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
 * Angular contour footprint for Island 4's cantilevered rock shelf (~14.5m x 12.2m),
 * featuring a projecting north-west observation prow angled directly toward the Summit Stone.
 */
export function sampleIsland4RimScale(angle: number, island: IslandLayout): number {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const [bx, bz] = island.lobeBias;
  const rockLow = valueNoise3D(c * 2.0 + island.seed * 0.03, s * 2.0, 0.8, island.seed);
  const rockMid = valueNoise3D(c * 4.4 - 1.5, s * 4.4 + island.seed * 0.06, 1.4, island.seed + 53);
  const lobe = bx * Math.cos(angle * 2 + 0.5) + bz * Math.sin(angle * 3 - 0.35);
  // Subtle dramatic cantilevered observation ledge projecting toward north-west (-X, -Z)
  const nwDot = Math.max(0, -c * 0.72 - s * 0.69);
  const prowLedge = Math.pow(nwDot, 3.0) * 0.16;
  const superEllipse = 1.0 / Math.pow(Math.pow(Math.abs(c), 2.8) + Math.pow(Math.abs(s), 2.8), 0.155);
  return THREE.MathUtils.clamp(
    superEllipse * (0.97 + lobe * 0.22 + rockLow * 0.105 + rockMid * 0.055 + prowLedge),
    0.80,
    1.22,
  );
}

/**
 * Weathered cantilevered basalt shelf height with compacted flat footing pockets
 * and a slightly raised north-west overlook prow framing the Summit Stone sightline.
 */
export function sampleIsland4TopHeight(lx: number, lz: number, seed: number): number {
  // Subtle wind-scoured rise of +0.32m across the north-west observation prow
  const prowRise = THREE.MathUtils.smoothstep(-(lx * 0.65 + lz * 0.75), 1.6, 5.2) * 0.32;

  const n = fbm2D(lx * 0.29 + seed * 0.16, lz * 0.29 - seed * 0.12, 3, 2.05, 0.46, seed);
  const micro = fbm2D(lx * 0.8 + 1.1, lz * 0.8 - 2.3, 2, 2.1, 0.4, seed + 29) * 0.032;
  const rawDisp = THREE.MathUtils.clamp(n * 0.17 + micro, -0.15, 0.15);

  const flatPocket = (px: number, pz: number, rIn: number, rOut: number) =>
    1.0 - THREE.MathUtils.smoothstep(Math.hypot(lx - px, lz - pz), rIn, rOut);

  const flatten = Math.max(
    flatPocket(-2.8, -1.6, 1.1, 2.0) * 0.9, // CVE obelisk
    flatPocket(2.0, 0.4, 1.2, 2.2) * 0.92, // Qhills trophy plinth
    flatPocket(0.6, -3.55, 1.1, 1.9) * 0.9, // Creator lens rig on NW overlook ledge
    flatPocket(-2.2, 2.5, 1.5, 2.5) * 0.88, // Arrival arch
  );

  return prowRise + rawDisp * (1.0 - flatten);
}

function sampleIsland4NormalY(lx: number, lz: number, seed: number): number {
  const eps = 0.25;
  const hL = sampleIsland4TopHeight(lx - eps, lz, seed);
  const hR = sampleIsland4TopHeight(lx + eps, lz, seed);
  const hD = sampleIsland4TopHeight(lx, lz - eps, seed);
  const hU = sampleIsland4TopHeight(lx, lz + eps, seed);
  return (2 * eps) / Math.hypot(hL - hR, 2 * eps, hD - hU);
}

function buildIsland4Geometry(island: IslandLayout): THREE.BufferGeometry {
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

  // Exact Island 4 wind-scoured high-altitude mineral palette
  const colCliff = new THREE.Color('#23272b');
  const colDeepCliff = new THREE.Color('#171a1e');
  const colSoil = new THREE.Color('#38322c');
  const colMoss = new THREE.Color('#4a4e39');
  const colRidgeDust = new THREE.Color('#605b53');
  const colGravel = new THREE.Color('#464543');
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

  positions.push(0, sampleIsland4TopHeight(0, 0, island.seed), 0);
  uvs.push(0.5, 0.5);
  tmpColor.copy(colGravel);
  colors.push(tmpColor.r, tmpColor.g, tmpColor.b);

  const ringStarts: number[] = [];
  const pushRing = (pts: RingPt[]) => {
    ringStarts.push(positions.length / 3);
    for (const p of pts) {
      positions.push(p.x, p.y, p.z);
      uvs.push(p.u, p.v);

      if (p.zone === 'top') {
        const n = fbm2D(p.x * 0.36 + island.seed, p.z * 0.36, 3, 2.0, 0.5, island.seed + 23) * 0.5 + 0.5;
        const gravelMask = Math.max(
          1 - THREE.MathUtils.smoothstep(Math.hypot(p.x - 2.0, p.z - 0.4), 1.0, 2.3),
          1 - THREE.MathUtils.smoothstep(Math.hypot(p.x + 2.8, p.z + 1.6), 0.9, 2.0),
          1 - THREE.MathUtils.smoothstep(Math.hypot(p.x - 0.6, p.z + 3.55), 0.9, 1.9),
        );
        // Sparse alpine moss & damp dark soil with wind-scoured gravel pockets
        tmpColor.copy(colMoss).lerp(colSoil, n * 0.58 + 0.14);
        tmpColor.lerp(colGravel, gravelMask * 0.68);
        // Sun-bleached high-altitude ridge dust around outer windward lip
        tmpColor.lerp(colRidgeDust, THREE.MathUtils.smoothstep(p.edgeFrac, 0.7, 1.0) * 0.72);
      } else if (p.zone === 'rim') {
        const strata = Math.sin(p.y * 5.4 + Math.sin(p.u * 6.283) * 0.55) * 0.5 + 0.5;
        const crack = ridgedFbm2D(p.x * 0.4, p.y * 0.92 + p.z * 0.4, 3, 2.05, 0.5, island.seed + 73);
        tmpColor.copy(colCliff).lerp(colRidgeDust, (1 - p.vFrac) * 0.38 * (0.4 + strata * 0.6));
        tmpColor.lerp(colSoil, Math.max(0, 0.25 - p.vFrac) * 0.3);
        tmpColor.multiplyScalar(0.84 + strata * 0.24 - crack * 0.16);
      } else {
        const strata = Math.sin(p.y * 3.1 + p.u * 3.5) * 0.5 + 0.5;
        const crag = ridgedFbm2D(p.x * 0.24 + 1.7, p.y * 0.54 + p.z * 0.24, 3, 2.05, 0.5, island.seed + 119);
        tmpColor.copy(colCliff).lerp(colDeepCliff, THREE.MathUtils.smoothstep(p.vFrac, 0.14, 0.95) * 0.84);
        tmpColor.lerp(colRidgeDust, Math.max(0, (1 - p.vFrac * 2.4) * strata * 0.22));
        tmpColor.multiplyScalar(0.82 + strata * 0.2 + crag * 0.17);
      }
      colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
    }
  };

  // 1. Cantilevered shelf walkable top surface
  for (let r = 1; r <= topRings; r++) {
    const f = r / topRings;
    const pts: RingPt[] = [];
    for (let s = 0; s <= radialSegs; s++) {
      const theta = (s / radialSegs) * Math.PI * 2;
      const rimScale = sampleIsland4RimScale(theta, island);
      const x = Math.cos(theta) * rx * rimScale * f;
      const z = Math.sin(theta) * rz * rimScale * f;
      const edgeDrop = f === 1 ? -0.15 : f >= 0.9 ? -0.04 : 0;
      const y = sampleIsland4TopHeight(x, z, island.seed) + edgeDrop;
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

  // 2. Steep horizontally banded Deccan trap cliff rim
  for (let w = 1; w <= rimWallRings; w++) {
    const wt = w / rimWallRings;
    const shelfLedge = Math.sin(wt * Math.PI * 3.6) * 0.038 + (w === 2 || w === 5 ? 0.036 : -0.015);
    const pts: RingPt[] = [];
    for (let s = 0; s <= radialSegs; s++) {
      const theta = (s / radialSegs) * Math.PI * 2;
      const rimScale = sampleIsland4RimScale(theta, island);
      const xRim = Math.cos(theta) * rx * rimScale;
      const zRim = Math.sin(theta) * rz * rimScale;
      const lipY = sampleIsland4TopHeight(xRim, zRim, island.seed) - 0.15;
      const vertFracture = valueNoise3D(Math.cos(theta) * 5.4, wt * 3.8, Math.sin(theta) * 5.4, island.seed + 43);
      // Slight inward undercut beneath the projecting NW ledge for genuine cantilever silhouette
      const nwUndercut = Math.max(0, -Math.cos(theta) * 0.72 - Math.sin(theta) * 0.69) * wt * 0.08;
      const bandScale = rimScale * (1.0 - wt * 0.08 - nwUndercut + shelfLedge + vertFracture * 0.048);
      const x = Math.cos(theta) * rx * bandScale;
      const z = Math.sin(theta) * rz * bandScale;
      const y = THREE.MathUtils.lerp(lipY, -1.95, wt) + vertFracture * 0.1;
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

  // 3. Asymmetric cantilevered fractured underside (~8m total depth, leaning SE beneath the NW shelf)
  const startDepth = 1.95;
  const remDepth = depth - startDepth;
  for (let k = 1; k <= undersideRings; k++) {
    const t = k / undersideRings;
    const baseTaper = Math.pow(Math.max(0, 1 - Math.pow(t, 1.26)), 0.88);
    const strataShelf = terraceSteps(baseTaper, 0.2, 0.34) * 0.76 + baseTaper * 0.24;
    const overhang = Math.sin(t * Math.PI * 6.4 + 0.35) * 0.09 * (1 - t);
    const shiftX = t * 1.35; // Asymmetric mass counterweighting the NW cantilever
    const shiftZ = t * 0.95;
    const pts: RingPt[] = [];
    for (let s = 0; s <= radialSegs; s++) {
      const theta = (s / radialSegs) * Math.PI * 2;
      const rimScale = sampleIsland4RimScale(theta, island);
      const fracA = valueNoise3D(Math.cos(theta) * 3.1, t * 5.2, Math.sin(theta) * 3.1, island.seed + 83);
      const fracB = valueNoise3D(Math.cos(theta) * 6.6 + 1.5, t * 9.8, Math.sin(theta) * 6.6 - 1.2, island.seed + 167);
      const scale =
        k === undersideRings
          ? 0.05 * rimScale
          : Math.max(0.06, (strataShelf * 0.94 + overhang + fracA * 0.19 * (1 - t * 0.32) + fracB * 0.065) * rimScale);
      const x = Math.cos(theta) * rx * scale + shiftX;
      const z = Math.sin(theta) * rz * scale + shiftZ;
      const yCrag = Math.sin(theta * 3 + island.seed * 0.18) * 0.36 * t + fracA * 0.7 * t;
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
  positions.push(1.45, -depth * 1.07, 1.05);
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
 * preventing strata stretching across vertical cliff walls and the cantilevered overhang.
 */
function createTriplanarIsland4Material(textures: BasaltTextureSet): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: textures.albedoDetail,
    roughnessMap: textures.roughnessMap,
    normalMap: textures.normalMap,
    normalScale: new THREE.Vector2(1.1, 1.1),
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
          vec2 uvX = vec2(vTriLocalPos.z * 0.68, vTriLocalPos.y * 1.48) * uTriScale;
          vec2 uvY = vTriLocalPos.xz * uTriScale * 0.94;
          vec2 uvZ = vec2(vTriLocalPos.x * 0.68, vTriLocalPos.y * 1.48) * uTriScale;
          vec4 tx = texture2D(map, uvX);
          vec4 ty = texture2D(map, uvY);
          vec4 tz = texture2D(map, uvZ);
          vec4 sampledDiffuseColor = tx * tw.x + ty * tw.y + tz * tw.z;
          float cliffMask = 1.0 - smoothstep(0.62, 0.88, abs(vTriLocalNormal.y));
          float band = sin(vTriLocalPos.y * 5.2 + cos(vTriLocalPos.x * 0.45) * 0.6) * 0.5 + 0.5;
          sampledDiffuseColor.rgb *= mix(1.0, 0.83 + band * 0.25, cliffMask);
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
          float underDamp = smoothstep(-0.8, -4.6, vTriLocalPos.y) * 0.16;
          roughnessFactor *= clamp(triRough - underDamp, 0.42, 1.0);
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

  mat.customProgramCacheKey = () => 'island4-triplanar-foundry-v1';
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
    v.set(v.x * disp * 1.15, v.y * disp * (0.55 + Math.abs(v.y) * 0.24), v.z * disp * 0.94);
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
  const rng = mulberry32(4177);
  let offset = 0;
  for (let b = 0; b < blades; b++) {
    const yaw = (b / blades) * Math.PI * 2 + (rng() - 0.5) * 0.45;
    const h = 0.21 + rng() * 0.25;
    const hw = 0.02 + rng() * 0.011;
    const lean = 0.09 + rng() * 0.18;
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
        colors.push(shade * 0.96, shade * 0.95, shade * 0.72, shade * 0.97, shade * 0.96, shade * 0.74);
      } else {
        positions.push(cx, y, cz);
        colors.push(shade * 1.04, shade * 1.0, shade * 0.74);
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
        envMapIntensity: metalness > 0.35 ? 1.18 : 0.72,
      });
    }
  });
  return clone;
}

/**
 * Builds the bespoke hero Island 4 (`foundry_shelf`) dedicated to Open Source, Hackathons & Technical Content Creation:
 * - Rugged cantilevered Deccan basalt shelf at (11, 54, -22), rotation.y = -0.52, ~14.5m x 12.2m x 8m
 * - Dramatic projecting NW observation ledge aimed straight up at the Summit Floating Stone (0, 68, -32)
 * - Triplanar PBR shader (zero stretching across cliff rim or cantilevered undercut)
 * - 10 drifting basalt shards, hanging root silhouettes, mist wisps & updraft motes
 * - Instanced olive-ochre grass tufts in outer cracks + angular basalt scree & lichen patches
 * - All 3 Sculta landmarks (`cve_shield_obelisk`, `qhills_trophy_plinth`, `creator_lens_rig`)
 */
export function buildIsland4(
  textures: BasaltTextureSet,
  models: Island4Models,
  isSoftwareGl: boolean,
): Island4BuildResult {
  const island = getIslandById('foundry_shelf');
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

  // 1. Cantilevered basalt shelf with triplanar PBR shader
  const islandGeo = buildIsland4Geometry(island);
  const islandMat = createTriplanarIsland4Material(textures);
  disposables.geos.push(islandGeo);
  disposables.mats.push(islandMat);
  const islandMesh = new THREE.Mesh(islandGeo, islandMat);
  islandMesh.name = 'island_mesh_foundry_shelf';
  islandMesh.castShadow = true;
  islandMesh.receiveShadow = true;
  group.add(islandMesh);

  // Contact shadow decals
  const contactTex = createContactShadowTexture();
  disposables.texs.push(contactTex);
  const contactGeo = new THREE.PlaneGeometry(1, 1);
  contactGeo.rotateX(-Math.PI / 2);
  disposables.geos.push(contactGeo);
  const contactMat = new THREE.MeshBasicMaterial({
    map: contactTex,
    transparent: true,
    opacity: 0.74,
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

  // Track materials per landmark for restrained steel/basalt hover rim sheen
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
    { x: -2.2, z: 2.5, r: 1.95 }, // Arrival arch clearance
  ];
  const boulderAnchors: Array<{ x: number; z: number; minR: number; maxR: number; count: number }> = [
    { x: -3.5, z: 2.6, minR: 0.55, maxR: 1.1, count: 3 },
    { x: -0.9, z: 2.4, minR: 0.55, maxR: 1.1, count: 3 },
  ];

  // 2A. Open Source Contributions (`cve_shield_obelisk.glb`) — dominant western anchor
  let cveSlitMat: THREE.MeshStandardMaterial | null = null;
  if (models.cveObelisk) {
    const data = PORTFOLIO_DATA.oss_nuclei_cerebral;
    const lx = -2.8;
    const lz = -1.6;
    const ly = sampleIsland4TopHeight(lx, lz, island.seed) - 0.09;
    const root = cloneAndStyleLandmark(models.cveObelisk, stoneTextures, '#262a2e', 0.64, 0.42, 0.05);
    root.name = 'landmark_oss_nuclei_cerebral';
    root.position.set(lx, ly, lz);
    root.rotation.y = Math.PI + 0.35; // face visitors crossing from arrival arch

    // Extremely subtle recessed muted-amber slit inside upper CVE inspection slot (never neon)
    const slitGeo = new THREE.BoxGeometry(0.68, 0.045, 0.05);
    cveSlitMat = new THREE.MeshStandardMaterial({
      color: '#4e351a',
      emissive: new THREE.Color('#c27b2b'),
      emissiveIntensity: 0.16,
      roughness: 0.28,
      metalness: 0.3,
    });
    disposables.geos.push(slitGeo);
    disposables.mats.push(cveSlitMat);
    const slit = new THREE.Mesh(slitGeo, cveSlitMat);
    slit.position.set(0, 2.28, -0.35);
    root.add(slit);

    tagLandmark(root, data.id, data.interactRadius);
    registerHighlight(data.id, root);
    group.add(root);
    interactables.push(root);

    addContactShadow(lx, ly + 0.09, lz, 2.25, 1.8, root.rotation.y);
    occupied.push({ x: lx, z: lz, r: 1.5 });
    boulderAnchors.push({ x: lx, z: lz, minR: 0.92, maxR: 1.55, count: 6 });
  }

  // 2B. Hackathon Milestones (`qhills_trophy_plinth.glb`) — sheltered central pocket
  if (models.trophyPlinth) {
    const data = PORTFOLIO_DATA.hack_milestones;
    const lx = 2.0;
    const lz = 0.4;
    const ly = sampleIsland4TopHeight(lx, lz, island.seed) - 0.08;
    const root = cloneAndStyleLandmark(models.trophyPlinth, stoneTextures, '#2f2d2a', 0.56, 0.38, 0.045);
    root.name = 'landmark_hack_milestones';
    root.position.set(lx, ly, lz);
    root.rotation.y = Math.PI - 0.42;

    // Subtle brushed-bronze crest accent band catching raking mountain light
    const accentGeo = new THREE.BoxGeometry(0.46, 0.28, 0.025);
    const accentMat = new THREE.MeshStandardMaterial({
      color: '#7a6240',
      roughness: 0.34,
      metalness: 0.78,
      envMapIntensity: 1.25,
    });
    disposables.geos.push(accentGeo);
    disposables.mats.push(accentMat);
    const plaque = new THREE.Mesh(accentGeo, accentMat);
    plaque.position.set(0, 0.7, -0.345);
    root.add(plaque);

    tagLandmark(root, data.id, data.interactRadius);
    registerHighlight(data.id, root);
    group.add(root);
    interactables.push(root);

    addContactShadow(lx, ly + 0.08, lz, 2.15, 2.15, root.rotation.y);
    occupied.push({ x: lx, z: lz, r: 1.45 });
    boulderAnchors.push({ x: lx, z: lz, minR: 0.85, maxR: 1.45, count: 6 });
  }

  // 2C. @technohardik Creator Lens Rig (`creator_lens_rig.glb`) — cantilevered NW overlook ledge
  if (models.lensRig) {
    const data = PORTFOLIO_DATA.creator_technohardik;
    const lx = 0.6;
    const lz = -3.55;
    const ly = sampleIsland4TopHeight(lx, lz, island.seed) - 0.08;
    const root = cloneAndStyleLandmark(models.lensRig, stoneTextures, '#1f2225', 0.5, 0.68, 0.04);
    root.name = 'landmark_creator_technohardik';
    root.position.set(lx, ly, lz);
    // Point cinema barrel (-Z local) toward the floating Summit Stone (0, 68, -32)
    root.rotation.y = Math.atan2(0 - island.center[0], -32 - island.center[2]) - island.rotationY + Math.PI;

    // Circular dark-glass optical lens recess catching sky reflection
    const lensGeo = new THREE.CylinderGeometry(0.086, 0.086, 0.03, 20);
    lensGeo.rotateX(Math.PI / 2);
    const lensMat = new THREE.MeshStandardMaterial({
      color: '#0e141a',
      roughness: 0.06,
      metalness: 0.9,
      envMapIntensity: 1.65,
    });
    disposables.geos.push(lensGeo);
    disposables.mats.push(lensMat);
    const lens = new THREE.Mesh(lensGeo, lensMat);
    lens.position.set(0, 1.72, -0.43);
    root.add(lens);

    tagLandmark(root, data.id, data.interactRadius);
    registerHighlight(data.id, root);
    group.add(root);
    interactables.push(root);

    addContactShadow(lx, ly + 0.08, lz, 1.9, 1.85, root.rotation.y);
    occupied.push({ x: lx, z: lz, r: 1.35 });
    boulderAnchors.push({ x: lx, z: lz, minR: 0.72, maxR: 1.35, count: 5 });
  }

  // 3. Natural Surface Dressing (InstancedMesh): olive-ochre grass strictly in outer rock cracks + angular basalt scree
  const rng = mulberry32(41407);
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
        float hMask = clamp(position.y / 0.42, 0.0, 1.0);
        vec4 instW = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          instW = instanceMatrix * instW;
        #endif
        float gust = sin(uTime * 1.65 + instW.x * 0.56 + instW.z * 0.48) * 0.075
                   + sin(uTime * 2.8 + instW.x * 1.2) * 0.025;
        transformed.x += gust * hMask * hMask;
        transformed.z += gust * 0.48 * hMask * hMask;`,
      );
  };
  grassMat.customProgramCacheKey = () => 'island4-grass-wind-v1';
  disposables.geos.push(grassGeo);
  disposables.mats.push(grassMat);

  const grassCount = isSoftwareGl ? 140 : 260;
  const grassSamples: Array<{ x: number; y: number; z: number; yaw: number; sx: number; sy: number; sz: number }> = [];
  for (let i = 0; i < grassCount * 6 && grassSamples.length < grassCount; i++) {
    const theta = rng() * Math.PI * 2;
    const rim = sampleIsland4RimScale(theta, island);
    const rFrac = 0.56 + Math.pow(rng(), 0.6) * 0.38;
    const lx = Math.cos(theta) * rx * rim * rFrac;
    const lz = Math.sin(theta) * rz * rim * rFrac;
    if (sampleIsland4NormalY(lx, lz, island.seed) <= 0.85) continue;
    if (occupied.some((o) => Math.hypot(lx - o.x, lz - o.z) < o.r * 0.72)) continue;
    const ly = sampleIsland4TopHeight(lx, lz, island.seed);
    grassSamples.push({
      x: lx,
      y: ly - 0.03,
      z: lz,
      yaw: rng() * Math.PI * 2,
      sx: 0.7 + rng() * 0.65,
      sy: 0.66 + rng() * 0.68,
      sz: 0.7 + rng() * 0.65,
    });
  }
  const grassMesh = new THREE.InstancedMesh(grassGeo, grassMat, grassSamples.length);
  grassMesh.name = 'island4_grass_tufts';
  grassMesh.receiveShadow = true;
  const grassColors = ['#4a4e39', '#5a5638', '#685c3a', '#3f4531'];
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

  // Scree pebbles, angular rock chips & ochre lichen patches around landmark bases
  const screeGeo = buildAngularRockGeometry(431);
  const screeMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: stoneAlbedo,
    roughnessMap: stoneRough,
    roughness: 0.92,
    metalness: 0.04,
  });
  disposables.geos.push(screeGeo);
  disposables.mats.push(screeMat);

  const rockData: Array<{ x: number; y: number; z: number; rx: number; ry: number; rz: number; sx: number; sy: number; sz: number; isLichen?: boolean }> = [];
  for (const anchor of boulderAnchors) {
    for (let k = 0; k < anchor.count; k++) {
      const ang = rng() * Math.PI * 2;
      const dist = anchor.minR + rng() * (anchor.maxR - anchor.minR);
      const lx = anchor.x + Math.cos(ang) * dist;
      const lz = anchor.z + Math.sin(ang) * dist;
      const nx = lx / rx;
      const nz = lz / rz;
      if (Math.hypot(nx, nz) / sampleIsland4RimScale(Math.atan2(nz, nx), island) > 0.91) continue;
      const ly = sampleIsland4TopHeight(lx, lz, island.seed);
      const sc = 0.08 + rng() * 0.2;
      rockData.push({
        x: lx,
        y: ly - sc * 0.28,
        z: lz,
        rx: (rng() - 0.5) * 0.65,
        ry: rng() * Math.PI * 2,
        rz: (rng() - 0.5) * 0.65,
        sx: sc * (0.95 + rng() * 0.55),
        sy: sc * (0.5 + rng() * 0.55),
        sz: sc * (0.85 + rng() * 0.55),
        isLichen: rng() < 0.22,
      });
    }
  }
  const scatteredRocks = isSoftwareGl ? 65 : 115;
  for (let i = 0; i < scatteredRocks; i++) {
    const theta = rng() * Math.PI * 2;
    const rim = sampleIsland4RimScale(theta, island);
    const f = 0.28 + Math.pow(rng(), 0.7) * 0.66;
    const lx = Math.cos(theta) * rx * rim * f;
    const lz = Math.sin(theta) * rz * rim * f;
    if (occupied.some((o) => Math.hypot(lx - o.x, lz - o.z) < o.r * 0.68)) continue;
    const ly = sampleIsland4TopHeight(lx, lz, island.seed);
    const sc = 0.06 + rng() * 0.13;
    rockData.push({
      x: lx,
      y: ly - sc * 0.25,
      z: lz,
      rx: rng() * 1.4,
      ry: rng() * Math.PI * 2,
      rz: rng() * 1.4,
      sx: sc * (0.85 + rng() * 0.72),
      sy: sc * (0.45 + rng() * 0.45),
      sz: sc * (0.85 + rng() * 0.62),
      isLichen: rng() < 0.18,
    });
  }
  const screeMesh = new THREE.InstancedMesh(screeGeo, screeMat, rockData.length);
  screeMesh.name = 'island4_scree_and_boulders';
  screeMesh.castShadow = false;
  screeMesh.receiveShadow = true;
  const rockShades = ['#282c30', '#35383c', '#45433f', '#313538'];
  rockData.forEach((rk, idx) => {
    dummy.position.set(rk.x, rk.y, rk.z);
    dummy.rotation.set(rk.rx, rk.ry, rk.rz);
    dummy.scale.set(rk.sx, rk.sy, rk.sz);
    dummy.updateMatrix();
    screeMesh.setMatrixAt(idx, dummy.matrix);
    color.set(rk.isLichen ? '#5a5338' : rockShades[idx % rockShades.length]);
    screeMesh.setColorAt(idx, color);
  });
  screeMesh.instanceMatrix.needsUpdate = true;
  if (screeMesh.instanceColor) screeMesh.instanceColor.needsUpdate = true;
  group.add(screeMesh);

  // 4. 10 Drifting basalt debris shards beneath (-1.8m to -7.2m below underside)
  const shardGeo = buildAngularRockGeometry(463);
  const shardMat = new THREE.MeshStandardMaterial({
    color: '#23272b',
    map: stoneAlbedo,
    roughnessMap: stoneRough,
    roughness: 0.91,
    metalness: 0.05,
  });
  disposables.geos.push(shardGeo);
  disposables.mats.push(shardMat);
  const shardCount = 10;
  const shardInfos: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number; phase: number; amp: number }> = [];
  const shardMesh = new THREE.InstancedMesh(shardGeo, shardMat, shardCount);
  shardMesh.name = 'island4_drifting_shards';
  for (let i = 0; i < shardCount; i++) {
    const ang = (i / shardCount) * Math.PI * 2 + (rng() - 0.5) * 0.45;
    const rad = 0.25 + rng() * 0.72;
    const sx = 0.38 + rng() * 0.8;
    const sy = 0.32 + rng() * 0.92;
    const sz = 0.36 + rng() * 0.72;
    const sh = {
      x: Math.cos(ang) * rx * rad,
      y: -island.thickness - 1.8 - rng() * 5.4,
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

  // 5. Thin dark hanging root silhouettes along outer rim cracks
  const rootMat = new THREE.MeshStandardMaterial({
    color: '#2b241c',
    roughness: 0.95,
    metalness: 0.02,
  });
  disposables.mats.push(rootMat);
  const rootGroup = new THREE.Group();
  rootGroup.name = 'island4_hanging_roots';
  for (let i = 0; i < 14; i++) {
    const theta = rng() * Math.PI * 2;
    const rim = sampleIsland4RimScale(theta, island);
    const lx = Math.cos(theta) * rx * rim * 0.96;
    const lz = Math.sin(theta) * rz * rim * 0.96;
    const startY = sampleIsland4TopHeight(lx, lz, island.seed) - 0.18;
    const len = 1.4 + rng() * 2.9;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(lx, startY, lz),
      new THREE.Vector3(lx * 1.02 + (rng() - 0.5) * 0.35, startY - len * 0.4, lz * 1.02 + (rng() - 0.5) * 0.35),
      new THREE.Vector3(lx * 0.98 + (rng() - 0.5) * 0.48, startY - len * 0.72, lz * 0.98 + (rng() - 0.5) * 0.48),
      new THREE.Vector3(lx * 0.96 + (rng() - 0.5) * 0.52, startY - len, lz * 0.96 + (rng() - 0.5) * 0.52),
    ]);
    const tubeGeo = new THREE.TubeGeometry(curve, 10, 0.025 + rng() * 0.017, 5, false);
    disposables.geos.push(tubeGeo);
    rootGroup.add(new THREE.Mesh(tubeGeo, rootMat));
  }
  group.add(rootGroup);

  // 6. Mist wisps & updraft motes reinforcing high-altitude buoyancy
  const mistTex = createMistWispTexture();
  disposables.texs.push(mistTex);
  const mistGeo = new THREE.PlaneGeometry(1, 1);
  mistGeo.rotateX(-Math.PI / 2);
  disposables.geos.push(mistGeo);
  for (let m = 0; m < 3; m++) {
    const mat = new THREE.MeshBasicMaterial({
      map: mistTex,
      transparent: true,
      opacity: 0.23 - m * 0.05,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    disposables.mats.push(mat);
    const sheet = new THREE.Mesh(mistGeo, mat);
    sheet.position.set(0.4, -island.thickness * (0.48 + m * 0.28), 0.3);
    sheet.scale.set(island.width * (1.1 + m * 0.25), 1, island.depth * (1.12 + m * 0.25));
    sheet.rotation.y = m * 1.15;
    sheet.renderOrder = 0;
    group.add(sheet);
  }

  const moteCount = isSoftwareGl ? 14 : 24;
  const motePos = new Float32Array(moteCount * 3);
  const moteBaseY = new Float32Array(moteCount);
  const moteSpeed = new Float32Array(moteCount);
  for (let i = 0; i < moteCount; i++) {
    const theta = rng() * Math.PI * 2;
    const rad = rx * (0.72 + rng() * 0.48);
    motePos[i * 3] = Math.cos(theta) * rad;
    const y0 = -island.thickness + rng() * (island.thickness + 3.8);
    motePos[i * 3 + 1] = y0;
    moteBaseY[i] = y0;
    motePos[i * 3 + 2] = Math.sin(theta) * (rz * (0.72 + rng() * 0.48));
    moteSpeed[i] = 0.24 + rng() * 0.34;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = new THREE.PointsMaterial({
    color: '#cbd6dc',
    size: 0.11,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
  });
  disposables.geos.push(moteGeo);
  disposables.mats.push(moteMat);
  const motes = new THREE.Points(moteGeo, moteMat);
  motes.name = 'island4_updraft_motes';
  group.add(motes);

  // Subtle hover / selection rim sheen controller (never loud glow)
  let hoveredId: string | null = null;
  let selectedId: string | null = null;
  const applyHighlight = (elapsed: number) => {
    for (const [id, list] of landmarkMats.entries()) {
      const isSelected = id === selectedId;
      const isHovered = id === hoveredId;
      const active = isSelected || isHovered;
      for (const entry of list) {
        if (entry.mat === cveSlitMat) {
          const basePulse = 0.15 + Math.sin(elapsed * 0.9) * 0.04;
          entry.mat.emissiveIntensity = isSelected ? 0.4 : isHovered ? 0.28 : basePulse;
          continue;
        }
        if (active) {
          entry.mat.emissive.set('#6e7f8e');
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
      const { lx, lz } = worldToLocal4XZ(island, worldX, worldZ);
      return group.position.y + sampleIsland4TopHeight(lx, lz, island.seed);
    },
    worldToLocal: (worldX: number, worldY: number, worldZ: number) => {
      const { lx, lz } = worldToLocal4XZ(island, worldX, worldZ);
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

      // Subtle buoyancy heave matching Islands 1–3
      group.position.y = island.center[1] + Math.sin(elapsed * 0.42 + 3.8) * 0.17;

      for (let i = 0; i < shardInfos.length; i++) {
        const sh = shardInfos[i];
        dummy.position.set(sh.x, sh.y + Math.sin(elapsed * 0.8 + sh.phase) * sh.amp, sh.z);
        dummy.rotation.set(
          Math.sin(elapsed * 0.22 + sh.phase) * 0.08,
          sh.ry + elapsed * 0.042 * (i % 2 === 0 ? 1 : -1),
          Math.cos(elapsed * 0.18 + sh.phase) * 0.06,
        );
        dummy.scale.set(sh.sx, sh.sy, sh.sz);
        dummy.updateMatrix();
        shardMesh.setMatrixAt(i, dummy.matrix);
      }
      shardMesh.instanceMatrix.needsUpdate = true;

      const attr = moteGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < moteCount; i++) {
        const range = island.thickness + 3.8;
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
