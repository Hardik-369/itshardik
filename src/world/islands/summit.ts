import * as THREE from 'three';
import { fbm2D, mulberry32, ridgedFbm2D, terraceSteps, valueNoise3D } from '../noise';
import { PORTFOLIO_DATA } from '../portfolioData';
import { buildSummitMagic, type SummitMagicResult } from '../summitMagic';
import type { BasaltTextureSet } from '../textures';
import { getIslandById, type IslandLayout } from '../worldLayout';

export interface SummitModels {
  monolith: THREE.Group | null;
  resumeRelic: THREE.Group | null;
  certTablet: THREE.Group | null;
  floorRing: THREE.Group | null;
}

export interface SummitBuildResult {
  group: THREE.Group;
  interactables: THREE.Object3D[];
  getSurfaceHeight: (worldX: number, worldZ: number) => number;
  worldToLocal: (worldX: number, worldY: number, worldZ: number) => THREE.Vector3;
  setHoveredLandmark: (id: string | null) => void;
  setSelectedLandmark: (id: string | null) => void;
  setRelicBoost: (collectedCount: number) => void;
  setAudioMuted: (muted: boolean) => void;
  unlockAudio: () => void;
  update: (elapsed: number, cameraWorldPos: THREE.Vector3) => void;
  dispose: () => void;
}

/** Exact Three.js Y-rotation local->world helper for the Summit mesa. */
export function localToWorldSummitXZ(island: IslandLayout, lx: number, lz: number): { wx: number; wz: number } {
  const c = Math.cos(island.rotationY);
  const s = Math.sin(island.rotationY);
  return {
    wx: island.center[0] + lx * c + lz * s,
    wz: island.center[2] - lx * s + lz * c,
  };
}

/** Exact inverse Three.js Y-rotation world->local helper for the Summit mesa. */
export function worldToLocalSummitXZ(island: IslandLayout, wx: number, wz: number): { lx: number; lz: number } {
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
 * Broad circular/polygonal flat basalt mesa contour (~22m x 22m walkable top).
 */
export function sampleSummitRimScale(angle: number, island: IslandLayout): number {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const rockLow = valueNoise3D(c * 2.1 + island.seed * 0.03, s * 2.1, 0.5, island.seed);
  const rockMid = valueNoise3D(c * 4.5 - 1.2, s * 4.5 + island.seed * 0.04, 1.1, island.seed + 61);
  // Subtle 12-faceted geological polygonal mesa feel
  const facet = Math.cos(angle * 12) * 0.015;
  return THREE.MathUtils.clamp(0.99 + rockLow * 0.075 + rockMid * 0.035 + facet, 0.88, 1.12);
}

/**
 * Broad flat summit plateau height with a stepped central ceremonial dais
 * (radius 5.5m raised +0.85m by 3 wide radial stone steps).
 */
export function sampleSummitTopHeight(lx: number, lz: number, seed: number): number {
  const r = Math.hypot(lx, lz);
  // Central dais plateau: flat +0.85m inside radius 4.15m, stepping down smoothly to 0.0m by radius 5.75m
  const daisMask = 1.0 - THREE.MathUtils.smoothstep(r, 4.05, 5.65);
  const daisY = daisMask * 0.85;

  const n = fbm2D(lx * 0.22 + seed * 0.11, lz * 0.22 - seed * 0.09, 3, 2.05, 0.44, seed);
  const micro = fbm2D(lx * 0.65 + 1.0, lz * 0.65 - 1.6, 2, 2.1, 0.36, seed + 19) * 0.025;
  const rawDisp = THREE.MathUtils.clamp(n * 0.12 + micro, -0.11, 0.11);

  // Keep the entire ceremonial court (r < 7.2m) clean and nearly level
  const flatten = 1.0 - THREE.MathUtils.smoothstep(r, 5.8, 8.2);
  return daisY + rawDisp * (1.0 - flatten * 0.92);
}

function buildSummitGeometry(island: IslandLayout): THREE.BufferGeometry {
  const radialSegs = 48;
  const topRings = 7;
  const rimWallRings = 4;
  const undersideRings = 11;

  const rx = island.width * 0.5;
  const rz = island.depth * 0.5;
  const depth = island.thickness;

  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  // Exact storm-washed Summit Deccan basalt palette
  const colStormBasalt = new THREE.Color('#22262b');
  const colDeepSpire = new THREE.Color('#14171b');
  const colDressedSlate = new THREE.Color('#34383d');
  const colMossSeam = new THREE.Color('#464c38');
  const colPaleDust = new THREE.Color('#5d5b56');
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

  positions.push(0, sampleSummitTopHeight(0, 0, island.seed), 0);
  uvs.push(0.5, 0.5);
  tmpColor.copy(colDressedSlate);
  colors.push(tmpColor.r, tmpColor.g, tmpColor.b);

  const ringStarts: number[] = [];
  const pushRing = (pts: RingPt[]) => {
    ringStarts.push(positions.length / 3);
    for (const p of pts) {
      positions.push(p.x, p.y, p.z);
      uvs.push(p.u, p.v);

      if (p.zone === 'top') {
        const rad = Math.hypot(p.x, p.z);
        const n = fbm2D(p.x * 0.3 + island.seed, p.z * 0.3, 3, 2.0, 0.5, island.seed + 13) * 0.5 + 0.5;
        const concentricRing = Math.abs(Math.sin(rad * 1.45)) < 0.08 ? 0.14 : 0.0;
        const outerMoss = THREE.MathUtils.smoothstep(rad, 7.2, 10.2);

        tmpColor.copy(colDressedSlate).lerp(colStormBasalt, n * 0.32 + concentricRing);
        tmpColor.lerp(colMossSeam, outerMoss * (0.38 + n * 0.35));
        tmpColor.lerp(colPaleDust, THREE.MathUtils.smoothstep(p.edgeFrac, 0.84, 1.0) * 0.55);
      } else if (p.zone === 'rim') {
        const strata = Math.sin(p.y * 4.6 + Math.sin(p.u * 6.283) * 0.5) * 0.5 + 0.5;
        const crack = ridgedFbm2D(p.x * 0.34, p.y * 0.82 + p.z * 0.34, 3, 2.05, 0.5, island.seed + 77);
        tmpColor.copy(colStormBasalt).lerp(colPaleDust, (1 - p.vFrac) * 0.28 * (0.4 + strata * 0.6));
        tmpColor.multiplyScalar(0.84 + strata * 0.24 - crack * 0.16);
      } else {
        const strata = Math.sin(p.y * 2.5 + p.u * 3.0) * 0.5 + 0.5;
        const crag = ridgedFbm2D(p.x * 0.2, p.y * 0.48 + p.z * 0.2, 3, 2.05, 0.5, island.seed + 127);
        tmpColor.copy(colStormBasalt).lerp(colDeepSpire, THREE.MathUtils.smoothstep(p.vFrac, 0.12, 0.96) * 0.88);
        tmpColor.lerp(colPaleDust, Math.max(0, (1 - p.vFrac * 2.6) * strata * 0.18));
        tmpColor.multiplyScalar(0.82 + strata * 0.22 + crag * 0.16);
      }
      colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
    }
  };

  // 1. Broad 22m x 22m plateau top
  for (let r = 1; r <= topRings; r++) {
    const f = r / topRings;
    const pts: RingPt[] = [];
    for (let s = 0; s <= radialSegs; s++) {
      const theta = (s / radialSegs) * Math.PI * 2;
      const rimScale = sampleSummitRimScale(theta, island);
      const x = Math.cos(theta) * rx * rimScale * f;
      const z = Math.sin(theta) * rz * rimScale * f;
      const edgeDrop = f === 1 ? -0.18 : f >= 0.93 ? -0.05 : 0;
      const y = sampleSummitTopHeight(x, z, island.seed) + edgeDrop;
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

  // 2. Massive steep horizontally banded cliff walls
  for (let w = 1; w <= rimWallRings; w++) {
    const wt = w / rimWallRings;
    const shelfLedge = Math.sin(wt * Math.PI * 4.0) * 0.038 + (w === 3 || w === 6 ? 0.036 : -0.015);
    const pts: RingPt[] = [];
    for (let s = 0; s <= radialSegs; s++) {
      const theta = (s / radialSegs) * Math.PI * 2;
      const rimScale = sampleSummitRimScale(theta, island);
      const xRim = Math.cos(theta) * rx * rimScale;
      const zRim = Math.sin(theta) * rz * rimScale;
      const lipY = sampleSummitTopHeight(xRim, zRim, island.seed) - 0.18;
      const vertFracture = valueNoise3D(Math.cos(theta) * 5.6, wt * 3.8, Math.sin(theta) * 5.6, island.seed + 47);
      const bandScale = rimScale * (1.0 - wt * 0.08 + shelfLedge + vertFracture * 0.044);
      const x = Math.cos(theta) * rx * bandScale;
      const z = Math.sin(theta) * rz * bandScale;
      const y = THREE.MathUtils.lerp(lipY, -2.6, wt) + vertFracture * 0.12;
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

  // 3. Colossal fractured inverted basalt spire underside (~13m thick)
  const startDepth = 2.6;
  const remDepth = depth - startDepth;
  for (let k = 1; k <= undersideRings; k++) {
    const t = k / undersideRings;
    const baseTaper = Math.pow(Math.max(0, 1 - Math.pow(t, 1.36)), 0.88);
    const strataShelf = terraceSteps(baseTaper, 0.17, 0.34) * 0.76 + baseTaper * 0.24;
    const overhang = Math.sin(t * Math.PI * 7.2 + 0.3) * 0.08 * (1 - t);
    const pts: RingPt[] = [];
    for (let s = 0; s <= radialSegs; s++) {
      const theta = (s / radialSegs) * Math.PI * 2;
      const rimScale = sampleSummitRimScale(theta, island);
      const fracA = valueNoise3D(Math.cos(theta) * 3.2, t * 5.6, Math.sin(theta) * 3.2, island.seed + 97);
      const fracB = valueNoise3D(Math.cos(theta) * 7.0 + 1.8, t * 10.2, Math.sin(theta) * 7.0 - 1.4, island.seed + 181);
      const scale =
        k === undersideRings
          ? 0.04 * rimScale
          : Math.max(0.05, (strataShelf * 0.94 + overhang + fracA * 0.18 * (1 - t * 0.28) + fracB * 0.06) * rimScale);
      const x = Math.cos(theta) * rx * scale;
      const z = Math.sin(theta) * rz * scale;
      const yCrag = Math.sin(theta * 4 + island.seed * 0.14) * 0.44 * t + fracA * 0.85 * t;
      const y = -startDepth - t * remDepth + yCrag;
      pts.push({
        x,
        y,
        z,
        u: (s / radialSegs) * 4.0,
        v: 0.72 + t * 2.8,
        zone: 'under',
        vFrac: t,
        edgeFrac: 1,
      });
    }
    pushRing(pts);
  }

  const keelIdx = positions.length / 3;
  positions.push(0.25, -depth * 1.08, -0.15);
  uvs.push(0.5, 1.0);
  colors.push(colDeepSpire.r, colDeepSpire.g, colDeepSpire.b);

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

/** Triplanar PBR shader (WebGL2 vertex normalMatrix basis varyings — zero undeclared identifiers). */
function createTriplanarSummitMaterial(textures: BasaltTextureSet): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: textures.albedoDetail,
    roughnessMap: textures.roughnessMap,
    normalMap: textures.normalMap,
    normalScale: new THREE.Vector2(1.08, 1.08),
    roughness: 0.88,
    metalness: 0.05,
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
          vec2 uvX = vec2(vTriLocalPos.z * 0.65, vTriLocalPos.y * 1.48) * uTriScale;
          vec2 uvY = vTriLocalPos.xz * uTriScale * 0.9;
          vec2 uvZ = vec2(vTriLocalPos.x * 0.65, vTriLocalPos.y * 1.48) * uTriScale;
          vec4 tx = texture2D(map, uvX);
          vec4 ty = texture2D(map, uvY);
          vec4 tz = texture2D(map, uvZ);
          vec4 sampledDiffuseColor = tx * tw.x + ty * tw.y + tz * tw.z;
          float cliffMask = 1.0 - smoothstep(0.62, 0.88, abs(vTriLocalNormal.y));
          float band = sin(vTriLocalPos.y * 4.9 + cos(vTriLocalPos.x * 0.4) * 0.55) * 0.5 + 0.5;
          sampledDiffuseColor.rgb *= mix(1.0, 0.83 + band * 0.25, cliffMask);
          diffuseColor *= sampledDiffuseColor;
        #endif`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `float roughnessFactor = roughness;
        #ifdef USE_ROUGHNESSMAP
          vec3 twR = triWeights(vTriLocalNormal);
          vec2 uvRX = vec2(vTriLocalPos.z * 0.65, vTriLocalPos.y * 1.48) * uTriScale;
          vec2 uvRY = vTriLocalPos.xz * uTriScale * 0.9;
          vec2 uvRZ = vec2(vTriLocalPos.x * 0.65, vTriLocalPos.y * 1.48) * uTriScale;
          float triRough = texture2D(roughnessMap, uvRX).g * twR.x
                         + texture2D(roughnessMap, uvRY).g * twR.y
                         + texture2D(roughnessMap, uvRZ).g * twR.z;
          float daisSmooth = smoothstep(5.8, 3.8, length(vTriLocalPos.xz)) * smoothstep(0.84, 0.98, vTriLocalNormal.y) * 0.16;
          float underDamp = smoothstep(-1.0, -6.5, vTriLocalPos.y) * 0.16;
          roughnessFactor *= clamp(triRough - daisSmooth - underDamp, 0.42, 1.0);
        #endif`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#ifdef USE_NORMALMAP_TANGENTSPACE
          vec3 twN = triWeights(vTriLocalNormal);
          vec2 uvNX = vec2(vTriLocalPos.z * 0.65, vTriLocalPos.y * 1.48) * uTriScale;
          vec2 uvNY = vTriLocalPos.xz * uTriScale * 0.9;
          vec2 uvNZ = vec2(vTriLocalPos.x * 0.65, vTriLocalPos.y * 1.48) * uTriScale;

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

  mat.customProgramCacheKey = () => 'summit-triplanar-mesa-v1';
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

function buildAngularRockGeometry(seed: number): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1.0, 1);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n1 = valueNoise3D(v.x * 1.65, v.y * 1.9, v.z * 1.65, seed);
    const n2 = valueNoise3D(v.x * 3.1 + 2.1, v.y * 2.7 - 1.2, v.z * 3.1, seed + 51);
    const disp = 0.74 + n1 * 0.34 + n2 * 0.1;
    v.set(v.x * disp * 1.16, v.y * disp * (0.58 + Math.abs(v.y) * 0.24), v.z * disp * 0.94);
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
  const rng = mulberry32(5521);
  let offset = 0;
  for (let b = 0; b < blades; b++) {
    const yaw = (b / blades) * Math.PI * 2 + (rng() - 0.5) * 0.45;
    const h = 0.2 + rng() * 0.26;
    const hw = 0.02 + rng() * 0.012;
    const lean = 0.08 + rng() * 0.16;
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
      const shade = 0.46 + t * 0.54;
      if (s < segments) {
        positions.push(cx - px * w, y, cz - pz * w, cx + px * w, y, cz + pz * w);
        colors.push(shade * 0.94, shade * 0.95, shade * 0.72, shade * 0.96, shade * 0.96, shade * 0.74);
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
        color: hasVC ? '#d6d8d6' : baseColorHex,
        map: textures.albedoDetail,
        roughnessMap: textures.roughnessMap,
        bumpMap: textures.bumpMap,
        bumpScale,
        roughness,
        metalness,
        envMapIntensity: metalness > 0.35 ? 1.2 : 0.72,
      });
    }
  });
  return clone;
}

const CERT_TABLET_IDS = [
  'cert_gcp',
  'cert_anthropic_fluency',
  'cert_columbia_openai',
  'cert_linux_ethics',
  'cert_anthropic_claude_code',
] as const;

/**
 * Builds the monumental grand-finale Summit Floating Stone (`summit_stone`):
 * - 22m x 22m flat basalt mesa with 3 wide radial steps leading to a central ceremonial dais (+0.85m, R=5.5m)
 * - ~13m jagged spire underside flanked by 16 orbiting/drifting basalt boulders (-2.5m to -11m)
 * - Central octagonal basalt altar (`summit_monolith.glb`) + flush concentric ring (`summit_floor_ring.glb`)
 * - Levitating `resume_relic.glb` with counter-rotating bronze/iron gimbals, conduit pulse, motes & halo
 * - 5 floating certification monolith tablets (`cert_tablet.glb`) in a R=6.2m ceremonial semi-circle
 */
export function buildSummit(
  textures: BasaltTextureSet,
  models: SummitModels,
  isSoftwareGl: boolean,
): SummitBuildResult {
  const island = getIslandById('summit_stone');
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
    t.repeat.set(2.4, 2.4);
    t.needsUpdate = true;
    disposables.texs.push(t);
  }
  const stoneTextures: BasaltTextureSet = {
    ...textures,
    albedoDetail: stoneAlbedo,
    roughnessMap: stoneRough,
    bumpMap: stoneBump,
  };

  // 1. Monumental 22m x 22m Summit Mesa with triplanar PBR shader
  const islandGeo = buildSummitGeometry(island);
  const islandMat = createTriplanarSummitMaterial(textures);
  disposables.geos.push(islandGeo);
  disposables.mats.push(islandMat);
  const islandMesh = new THREE.Mesh(islandGeo, islandMat);
  islandMesh.name = 'island_mesh_summit_stone';
  islandMesh.castShadow = true;
  islandMesh.receiveShadow = true;
  group.add(islandMesh);

  // 2. Three wide radial dressed-slate ceremonial dais steps (R = 5.5m -> 4.3m, height +0.85m)
  const stepMat = new THREE.MeshStandardMaterial({
    color: '#34383d',
    map: stoneAlbedo,
    roughnessMap: stoneRough,
    bumpMap: stoneBump,
    bumpScale: 0.06,
    roughness: 0.8,
    metalness: 0.08,
  });
  disposables.mats.push(stepMat);
  const stepSpecs = [
    { r: 5.55, h: 0.28, y: 0.14 },
    { r: 5.05, h: 0.28, y: 0.42 },
    { r: 4.55, h: 0.3, y: 0.7 },
  ];
  for (const sp of stepSpecs) {
    const sGeo = new THREE.CylinderGeometry(sp.r, sp.r + 0.08, sp.h, 36);
    disposables.geos.push(sGeo);
    const sMesh = new THREE.Mesh(sGeo, stepMat);
    sMesh.position.y = sp.y;
    sMesh.castShadow = true;
    sMesh.receiveShadow = true;
    group.add(sMesh);
  }

  // Subtle pale inlaid concentric slab divider ring at R = 7.4m encircling the dais court
  const outerInlayGeo = new THREE.RingGeometry(7.32, 7.48, 48);
  outerInlayGeo.rotateX(-Math.PI / 2);
  const outerInlayMat = new THREE.MeshStandardMaterial({
    color: '#5a5853',
    roughness: 0.86,
    metalness: 0.08,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  disposables.geos.push(outerInlayGeo);
  disposables.mats.push(outerInlayMat);
  const outerInlay = new THREE.Mesh(outerInlayGeo, outerInlayMat);
  outerInlay.position.y = 0.06;
  outerInlay.receiveShadow = true;
  group.add(outerInlay);

  // Flush-inlaid Sculta concentric stone-and-bronze floor ring (R=4.6m) around dais steps
  if (models.floorRing) {
    const ring = cloneAndStyleLandmark(models.floorRing, stoneTextures, '#2e3134', 0.62, 0.38, 0.035);
    ring.name = 'summit_floor_ring_instance';
    ring.position.set(0, -0.02, 0);
    group.add(ring);
  }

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
  const addContactShadow = (lx: number, ly: number, lz: number, sx: number, sz: number) => {
    const d = new THREE.Mesh(contactGeo, contactMat);
    d.position.set(lx, ly + 0.025, lz);
    d.scale.set(sx, 1, sz);
    d.renderOrder = 1;
    group.add(d);
  };

  // Track materials per landmark for restrained rim sheen on hover/selection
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

  // 3. Central Octagonal Basalt Altar (`summit_monolith.glb`) on raised dais at (0, +0.85, 0)
  const resumeData = PORTFOLIO_DATA.summit_resume;
  if (models.monolith) {
    const altar = cloneAndStyleLandmark(models.monolith, stoneTextures, '#24272b', 0.72, 0.16, 0.05);
    altar.name = 'landmark_summit_monolith';
    altar.position.set(0, 0.85, 0);
    // Recessed brushed dark-bronze inner cradle accent ring inside altar crown
    const cradleGeo = new THREE.RingGeometry(0.42, 0.56, 24);
    cradleGeo.rotateX(-Math.PI / 2);
    const cradleMat = new THREE.MeshStandardMaterial({
      color: '#765c3a',
      roughness: 0.34,
      metalness: 0.82,
      envMapIntensity: 1.25,
    });
    disposables.geos.push(cradleGeo);
    disposables.mats.push(cradleMat);
    const cradle = new THREE.Mesh(cradleGeo, cradleMat);
    cradle.position.y = 1.27;
    altar.add(cradle);

    tagLandmark(altar, resumeData.id, resumeData.interactRadius);
    registerHighlight(resumeData.id, altar);
    group.add(altar);
    interactables.push(altar);
    addContactShadow(0, 0.85, 0, 3.2, 3.2);
  }

  // 4. Grounded Cinematic Magic System + Levitating Resume Relic Core
  const magic: SummitMagicResult = buildSummitMagic(models.resumeRelic, isSoftwareGl);
  tagLandmark(magic.relicGroup, resumeData.id, resumeData.interactRadius);
  group.add(magic.group);
  interactables.push(magic.relicGroup);

  // 5. Five Floating Certification Tablets (`cert_tablet.glb`) in wide ceremonial semi-circle (R=6.2m)
  // Arc sweeping behind the altar (North, NW, W, NE, E) facing South toward the visitor & Origin Arch
  const socketGeo = new THREE.CylinderGeometry(0.58, 0.72, 0.24, 8);
  const socketMat = new THREE.MeshStandardMaterial({
    color: '#2f3337',
    map: stoneAlbedo,
    roughnessMap: stoneRough,
    roughness: 0.88,
    metalness: 0.08,
  });
  disposables.geos.push(socketGeo);
  disposables.mats.push(socketMat);

  const floatingTablets: Array<{ obj: THREE.Object3D; baseY: number; phase: number }> = [];
  const arcAngles = [
    Math.PI * 1.16, // WNW
    Math.PI * 1.33, // NW
    Math.PI * 1.5, // Due North (directly behind altar!)
    Math.PI * 1.67, // NE
    Math.PI * 1.84, // ENE
  ];
  const certRadius = 6.2;
  const certTabletSrc = models.certTablet;
  if (certTabletSrc) {
    CERT_TABLET_IDS.forEach((certId, idx) => {
      const data = PORTFOLIO_DATA[certId];
      const ang = arcAngles[idx];
      const lx = Math.cos(ang) * certRadius;
      const lz = Math.sin(ang) * certRadius;
      const groundY = sampleSummitTopHeight(lx, lz, island.seed);

      // Tiny matching stone plinth socket grounded firmly on the plateau
      const socket = new THREE.Mesh(socketGeo, socketMat);
      socket.position.set(lx, groundY + 0.04, lz);
      socket.castShadow = true;
      socket.receiveShadow = true;
      group.add(socket);
      addContactShadow(lx, groundY, lz, 1.55, 1.55);

      // Hovering monolithic tablet suspended 0.25m above its plinth socket
      const tab = cloneAndStyleLandmark(certTabletSrc, stoneTextures, '#262a2e', 0.72, 0.2, 0.045);
      tab.name = `landmark_${certId}`;
      const hoverBaseY = groundY + 0.16 + 0.25;
      tab.position.set(lx, hoverBaseY, lz);
      // Face cleanly inward toward the altar & arriving South view
      tab.rotation.y = Math.atan2(-lx, -lz) + Math.PI;

      // Subtle bronze recessed inscription panel catching raking sunlight
      const plateGeo = new THREE.BoxGeometry(0.6, 1.06, 0.02);
      const plateMat = new THREE.MeshStandardMaterial({
        color: '#202428',
        roughness: 0.42,
        metalness: 0.52,
      });
      disposables.geos.push(plateGeo);
      disposables.mats.push(plateMat);
      const plate = new THREE.Mesh(plateGeo, plateMat);
      plate.position.set(0, 0.96, -0.13);
      tab.add(plate);

      tagLandmark(tab, data.id, data.interactRadius);
      registerHighlight(data.id, tab);
      group.add(tab);
      interactables.push(tab);
      floatingTablets.push({ obj: tab, baseY: hoverBaseY, phase: idx * 1.25 });
    });
  }

  // 6. Outer Alpine Grass Tufts (strictly outside ceremonial court r > 7.6m) & weathered rim scree
  const rng = mulberry32(68329);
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
        float gust = sin(uTime * 1.7 + instW.x * 0.48 + instW.z * 0.44) * 0.078
                   + sin(uTime * 2.9 + instW.x * 1.1) * 0.025;
        transformed.x += gust * hMask * hMask;
        transformed.z += gust * 0.45 * hMask * hMask;`,
      );
  };
  grassMat.customProgramCacheKey = () => 'summit-grass-wind-v1';
  disposables.geos.push(grassGeo);
  disposables.mats.push(grassMat);

  const grassCount = isSoftwareGl ? 170 : 320;
  const grassSamples: Array<{ x: number; y: number; z: number; yaw: number; sx: number; sy: number; sz: number }> = [];
  for (let i = 0; i < grassCount * 6 && grassSamples.length < grassCount; i++) {
    const theta = rng() * Math.PI * 2;
    const rim = sampleSummitRimScale(theta, island);
    const rFrac = 0.72 + Math.pow(rng(), 0.7) * 0.24;
    const lx = Math.cos(theta) * rx * rim * rFrac;
    const lz = Math.sin(theta) * rz * rim * rFrac;
    if (Math.hypot(lx, lz) < 7.55) continue;
    const ly = sampleSummitTopHeight(lx, lz, island.seed);
    grassSamples.push({
      x: lx,
      y: ly - 0.03,
      z: lz,
      yaw: rng() * Math.PI * 2,
      sx: 0.72 + rng() * 0.7,
      sy: 0.68 + rng() * 0.72,
      sz: 0.72 + rng() * 0.7,
    });
  }
  const grassMesh = new THREE.InstancedMesh(grassGeo, grassMat, grassSamples.length);
  grassMesh.name = 'summit_grass_tufts';
  grassMesh.receiveShadow = true;
  const grassColors = ['#464c38', '#545538', '#625b3b', '#3d4331'];
  grassSamples.forEach((g, idx) => {
    dummy.position.set(g.x, g.y, g.z);
    dummy.rotation.set(0, g.yaw, 0);
    dummy.scale.set(g.sx, g.sy, g.sz);
    dummy.updateMatrix();
    grassMesh.setMatrixAt(idx, dummy.matrix);
    color.set(grassColors[idx % grassColors.length]).offsetHSL((rng() - 0.5) * 0.025, 0, (rng() - 0.5) * 0.04);
    grassMesh.setColorAt(idx, color);
  });
  grassMesh.instanceMatrix.needsUpdate = true;
  if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
  group.add(grassMesh);

  // Rim scree boulders near outer cliff lip (leaving court open)
  const screeGeo = buildAngularRockGeometry(563);
  const screeMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: stoneAlbedo,
    roughnessMap: stoneRough,
    roughness: 0.92,
    metalness: 0.04,
  });
  disposables.geos.push(screeGeo);
  disposables.mats.push(screeMat);
  const screeCount = isSoftwareGl ? 70 : 120;
  const screeMesh = new THREE.InstancedMesh(screeGeo, screeMat, screeCount);
  screeMesh.name = 'summit_rim_scree';
  screeMesh.castShadow = false;
  screeMesh.receiveShadow = true;
  const rockShades = ['#262a2f', '#34383d', '#434340', '#2d3136'];
  for (let i = 0; i < screeCount; i++) {
    const theta = rng() * Math.PI * 2;
    const rim = sampleSummitRimScale(theta, island);
    const rFrac = 0.74 + rng() * 0.22;
    const lx = Math.cos(theta) * rx * rim * rFrac;
    const lz = Math.sin(theta) * rz * rim * rFrac;
    const ly = sampleSummitTopHeight(lx, lz, island.seed);
    const sc = 0.08 + rng() * 0.22;
    dummy.position.set(lx, ly - sc * 0.26, lz);
    dummy.rotation.set(rng() * 1.2, rng() * Math.PI * 2, rng() * 1.2);
    dummy.scale.set(sc * (0.9 + rng() * 0.65), sc * (0.48 + rng() * 0.5), sc * (0.85 + rng() * 0.6));
    dummy.updateMatrix();
    screeMesh.setMatrixAt(i, dummy.matrix);
    color.set(rockShades[i % rockShades.length]);
    screeMesh.setColorAt(i, color);
  }
  screeMesh.instanceMatrix.needsUpdate = true;
  if (screeMesh.instanceColor) screeMesh.instanceColor.needsUpdate = true;
  group.add(screeMesh);

  // 7. 16 Drifting orbiting basalt boulders & rubble shards beneath (-2.5m to -11m below underside)
  const shardGeo = buildAngularRockGeometry(607);
  const shardMat = new THREE.MeshStandardMaterial({
    color: '#202429',
    map: stoneAlbedo,
    roughnessMap: stoneRough,
    roughness: 0.9,
    metalness: 0.06,
  });
  disposables.geos.push(shardGeo);
  disposables.mats.push(shardMat);
  const shardCount = 16;
  const shardInfos: Array<{
    angle: number;
    orbitR: number;
    y: number;
    sx: number;
    sy: number;
    sz: number;
    rotSpeed: number;
    orbitSpeed: number;
    phase: number;
    amp: number;
  }> = [];
  const shardMesh = new THREE.InstancedMesh(shardGeo, shardMat, shardCount);
  shardMesh.name = 'summit_orbiting_boulders';
  for (let i = 0; i < shardCount; i++) {
    const sh = {
      angle: (i / shardCount) * Math.PI * 2 + (rng() - 0.5) * 0.3,
      orbitR: rx * (0.35 + rng() * 0.72),
      y: -island.thickness - 2.5 - rng() * 8.5,
      sx: 0.52 + rng() * 1.15,
      sy: 0.42 + rng() * 1.35,
      sz: 0.48 + rng() * 0.98,
      rotSpeed: (rng() - 0.5) * 0.14,
      orbitSpeed: (i % 2 === 0 ? 1 : -1) * (0.015 + rng() * 0.025),
      phase: rng() * Math.PI * 2,
      amp: 0.22 + rng() * 0.35,
    };
    shardInfos.push(sh);
    dummy.position.set(Math.cos(sh.angle) * sh.orbitR, sh.y, Math.sin(sh.angle) * sh.orbitR);
    dummy.scale.set(sh.sx, sh.sy, sh.sz);
    dummy.updateMatrix();
    shardMesh.setMatrixAt(i, dummy.matrix);
  }
  shardMesh.instanceMatrix.needsUpdate = true;
  group.add(shardMesh);

  // Subtle hover / selection rim sheen controller
  let hoveredId: string | null = null;
  let selectedId: string | null = null;
  const applyHighlight = () => {
    magic.setActiveState(hoveredId === 'summit_resume', selectedId === 'summit_resume');
    for (const [id, list] of landmarkMats.entries()) {
      const active = id === selectedId || id === hoveredId;
      for (const entry of list) {
        if (active) {
          entry.mat.emissive.set(id === 'summit_resume' ? '#8c724c' : '#6c7e8d');
          entry.mat.emissiveIntensity = id === selectedId ? 0.22 : 0.12;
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
      const { lx, lz } = worldToLocalSummitXZ(island, worldX, worldZ);
      return group.position.y + sampleSummitTopHeight(lx, lz, island.seed);
    },
    worldToLocal: (worldX: number, worldY: number, worldZ: number) => {
      const { lx, lz } = worldToLocalSummitXZ(island, worldX, worldZ);
      return new THREE.Vector3(lx, worldY - group.position.y, lz);
    },
    setHoveredLandmark: (id: string | null) => {
      hoveredId = id;
    },
    setSelectedLandmark: (id: string | null) => {
      selectedId = id;
    },
    setRelicBoost: (collectedCount: number) => magic.setRelicBoost(collectedCount),
    setAudioMuted: (muted: boolean) => magic.setAudioMuted(muted),
    unlockAudio: () => magic.unlockAudio(),
    update: (elapsed: number, cameraWorldPos: THREE.Vector3) => {
      grassTime.value = elapsed;

      // Majestic slow peak buoyancy heave
      group.position.y = island.center[1] + Math.sin(elapsed * 0.34 + 0.9) * 0.14;

      // Orbiting subterranean basalt boulders
      for (let i = 0; i < shardInfos.length; i++) {
        const sh = shardInfos[i];
        const a = sh.angle + elapsed * sh.orbitSpeed;
        dummy.position.set(
          Math.cos(a) * sh.orbitR,
          sh.y + Math.sin(elapsed * 0.62 + sh.phase) * sh.amp,
          Math.sin(a) * sh.orbitR,
        );
        dummy.rotation.set(
          Math.sin(elapsed * 0.18 + sh.phase) * 0.12,
          elapsed * sh.rotSpeed + sh.phase,
          Math.cos(elapsed * 0.16 + sh.phase) * 0.1,
        );
        dummy.scale.set(sh.sx, sh.sy, sh.sz);
        dummy.updateMatrix();
        shardMesh.setMatrixAt(i, dummy.matrix);
      }
      shardMesh.instanceMatrix.needsUpdate = true;

      // Gently hovering certification tablets (±0.08m staggered sine ease)
      for (const tab of floatingTablets) {
        tab.obj.position.y = tab.baseY + Math.sin(elapsed * 0.72 + tab.phase) * 0.08;
      }

      magic.update(elapsed, cameraWorldPos, group.position);
      applyHighlight();
    },
    dispose: () => {
      magic.dispose();
      for (const g of disposables.geos) g.dispose();
      for (const m of disposables.mats) m.dispose();
      for (const t of disposables.texs) t.dispose();
    },
  };
}
