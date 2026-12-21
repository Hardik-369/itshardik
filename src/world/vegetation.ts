import * as THREE from 'three';
import { mulberry32, fbm2D } from './noise';
import {
  BASE_TERRAIN_CONFIG,
  FIRE_SITES,
  GROUND_PATH_NODES,
  ISLAND_ARCHES,
  ISLANDS,
  ORIGIN_ARCH_LAYOUT,
  SUMMIT_MONOLITH_LAYOUT,
  type IslandId,
} from './worldLayout';

export interface GrassBuildResult {
  group: THREE.Group;
  islandGrassMeshes: Map<IslandId, THREE.InstancedMesh>;
  update: (elapsed: number) => void;
  dispose: () => void;
}

function createGrassTuftGeometry(): THREE.BufferGeometry {
  const blades = 6;
  const segments = 3;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const rng = mulberry32(4409);
  let vertOffset = 0;

  for (let b = 0; b < blades; b++) {
    const yaw = (b / blades) * Math.PI * 2 + (rng() - 0.5) * 0.48;
    const height = 0.28 + rng() * 0.34;
    const halfWidth = 0.022 + rng() * 0.015;
    const lean = 0.1 + rng() * 0.22;
    const radialOffset = 0.02 + rng() * 0.08;

    const dx = Math.cos(yaw);
    const dz = Math.sin(yaw);
    const px = -dz;
    const pz = dx;

    for (let s = 0; s <= segments; s++) {
      const t = s / segments;
      const bend = t * t * lean;
      const cx = dx * (radialOffset + bend);
      const cz = dz * (radialOffset + bend);
      const y = t * height;
      const w = halfWidth * (1 - t * 0.88);
      const shade = 0.48 + t * 0.62;

      if (s < segments) {
        positions.push(cx - px * w, y, cz - pz * w);
        colors.push(shade * 0.92, shade * 0.96, shade * 0.78);
        positions.push(cx + px * w, y, cz + pz * w);
        colors.push(shade * 0.95, shade * 0.98, shade * 0.8);
      } else {
        positions.push(cx, y, cz);
        colors.push(shade * 1.04, shade * 1.02, shade * 0.82);
      }
    }

    for (let s = 0; s < segments - 1; s++) {
      const a = vertOffset + s * 2;
      indices.push(a, a + 1, a + 2);
      indices.push(a + 1, a + 3, a + 2);
    }
    const lastPair = vertOffset + (segments - 1) * 2;
    const tip = lastPair + 2;
    indices.push(lastPair, lastPair + 1, tip);

    vertOffset += segments * 2 + 1;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function sampleSlopeNormalY(getHeightAt: (x: number, z: number) => number, x: number, z: number): number {
  const eps = 0.6;
  const hL = getHeightAt(x - eps, z);
  const hR = getHeightAt(x + eps, z);
  const hD = getHeightAt(x, z - eps);
  const hU = getHeightAt(x, z + eps);
  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  return ny / Math.hypot(nx, ny, nz);
}

/**
 * Populates wind-swaying Sahyadri highland grass tufts on base terrain (in `group`)
 * and returns a per-island local-space InstancedMesh map so grass floats seamlessly
 * attached to each moving basalt island plateau.
 */
export function buildHighlandGrass(
  getTerrainHeight: (x: number, z: number) => number,
  getIslandSurfaceHeight: (islandId: IslandId, worldX: number, worldZ: number) => number,
): GrassBuildResult {
  const group = new THREE.Group();
  group.name = 'highland_grass_system';
  const islandGrassMeshes = new Map<IslandId, THREE.InstancedMesh>();

  const geo = createGrassTuftGeometry();
  const timeUniform = { value: 0 };

  const mat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.9,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = timeUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWindTime;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float swayWeight = clamp(position.y * 1.65, 0.0, 1.0);
        swayWeight *= swayWeight;
        #ifdef USE_INSTANCING
          vec3 instPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #else
          vec3 instPos = vec3(0.0);
        #endif
        float gust = sin(uWindTime * 1.55 + instPos.x * 0.28 + instPos.z * 0.21)
                   + 0.45 * sin(uWindTime * 2.9 + instPos.x * 0.63 - instPos.z * 0.47);
        transformed.x += gust * 0.075 * swayWeight;
        transformed.z += gust * 0.035 * swayWeight;`,
      );
  };

  interface TuftRecord {
    x: number;
    y: number;
    z: number;
    ry: number;
    sx: number;
    sy: number;
    sz: number;
    hex: string;
  }

  const baseTransforms: TuftRecord[] = [];
  const rng = mulberry32(90210);
  const { waterBasin } = BASE_TERRAIN_CONFIG;

  const paletteDry = ['#5c6139', '#67643f', '#4e5833', '#706a44'];
  const paletteLush = ['#3d4a2a', '#485531', '#525d36', '#374225'];

  const isTooCloseToClearingObstacles = (x: number, z: number): boolean => {
    if (Math.abs(x - ORIGIN_ARCH_LAYOUT.x) < 3.4 && Math.abs(z - ORIGIN_ARCH_LAYOUT.z) < 1.5) return true;
    if (Math.abs(x) < 1.65 && z > 32.5 && z < 41.5) return true;
    for (const f of FIRE_SITES) {
      if (Math.hypot(x - f.x, z - f.z) < 1.35) return true;
    }
    for (const g of GROUND_PATH_NODES) {
      if (Math.hypot(x - g.x, z - g.z) < 1.15) return true;
    }
    return false;
  };

  // 1. Base terrain grass scatter
  let attempts = 0;
  const targetBaseCount = 2200;
  while (baseTransforms.length < targetBaseCount && attempts < 14000) {
    attempts++;
    const r = Math.pow(rng(), 0.72) * 58;
    const ang = rng() * Math.PI * 2;
    const x = Math.cos(ang) * r;
    const z = Math.sin(ang) * r + 14;
    if (Math.abs(x) > 64 || Math.abs(z) > 64) continue;
    const y = getTerrainHeight(x, z);
    if (y < waterBasin.y + 0.08) continue;
    const ny = sampleSlopeNormalY(getTerrainHeight, x, z);
    if (ny < 0.8) continue;
    const patch = fbm2D(x * 0.14 + 3.2, z * 0.14 - 5.1, 2, 2.0, 0.5, 515);
    if (patch < -0.22 && rng() > 0.25) continue;
    if (isTooCloseToClearingObstacles(x, z)) continue;

    const basinDist = Math.hypot((x - waterBasin.x) / waterBasin.radiusX, (z - waterBasin.z) / waterBasin.radiusZ);
    const nearWater = basinDist < 1.48;
    const palette = nearWater ? paletteLush : patch > 0.15 ? paletteLush : paletteDry;
    const scaleBase = nearWater ? 0.9 + rng() * 0.95 : 0.65 + rng() * 0.85;

    baseTransforms.push({
      x,
      y: y - 0.04,
      z,
      ry: rng() * Math.PI * 2,
      sx: scaleBase * (0.85 + rng() * 0.4),
      sy: scaleBase * (0.78 + rng() * 0.75),
      sz: scaleBase * (0.85 + rng() * 0.4),
      hex: palette[Math.floor(rng() * palette.length)],
    });
  }

  for (let i = 0; i < 120; i++) {
    const ang = rng() * Math.PI * 2;
    const isShore = i < 75;
    const x = isShore
      ? waterBasin.x + Math.cos(ang) * (waterBasin.radiusX * (0.98 + rng() * 0.22))
      : ORIGIN_ARCH_LAYOUT.x + (rng() - 0.5) * 14.0;
    const z = isShore
      ? waterBasin.z + Math.sin(ang) * (waterBasin.radiusZ * (0.98 + rng() * 0.22))
      : ORIGIN_ARCH_LAYOUT.z + (rng() - 0.5) * 12.0;

    const y = getTerrainHeight(x, z);
    if (y < waterBasin.y + 0.05) continue;
    if (!isShore && isTooCloseToClearingObstacles(x, z)) continue;

    const scaleBase = isShore ? 1.05 + rng() * 0.9 : 0.7 + rng() * 0.65;
    const palette = isShore ? paletteLush : paletteDry;
    baseTransforms.push({
      x,
      y: y - 0.04,
      z,
      ry: rng() * Math.PI * 2,
      sx: scaleBase * (0.9 + rng() * 0.35),
      sy: scaleBase * (0.85 + rng() * 0.68),
      sz: scaleBase * (0.9 + rng() * 0.35),
      hex: palette[Math.floor(rng() * palette.length)],
    });
  }

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  const buildMeshFromRecords = (records: TuftRecord[], name: string): THREE.InstancedMesh => {
    const mesh = new THREE.InstancedMesh(geo, mat, records.length);
    mesh.name = name;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    for (let i = 0; i < records.length; i++) {
      const t = records[i];
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(0, t.ry, 0);
      dummy.scale.set(t.sx, t.sy, t.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      color.set(t.hex);
      color.multiplyScalar(0.88 + (i % 5) * 0.045);
      mesh.setColorAt(i, color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    return mesh;
  };

  group.add(buildMeshFromRecords(baseTransforms, 'highland_grass_base'));

  // 2. Per-island local-space grass meshes so grass levitates rigidly with each floating stone
  for (const island of ISLANDS) {
    if (
      island.id === 'research_runway' ||
      island.id === 'signal_spire' ||
      island.id === 'archive_terrace' ||
      island.id === 'foundry_shelf' ||
      island.id === 'summit_stone'
    )
      continue; // Owned by bespoke island builders
    const records: TuftRecord[] = [];
    const islandTufts = Math.round(island.width * island.depth * 0.72);
    let tries = 0;
    const c = Math.cos(island.rotationY);
    const s = Math.sin(island.rotationY);

    while (records.length < islandTufts && tries < islandTufts * 6) {
      tries++;
      const lx = (rng() - 0.5) * island.width * 0.82;
      const lz = (rng() - 0.5) * island.depth * 0.82;
      if (Math.hypot(lx / (island.width * 0.43), lz / (island.depth * 0.43)) > 0.9) continue;

      const wx = island.center[0] + lx * c - lz * s;
      const wz = island.center[2] + lx * s + lz * c;

      if (island.id === SUMMIT_MONOLITH_LAYOUT.islandId) {
        const mx = island.center[0] + SUMMIT_MONOLITH_LAYOUT.offsetX;
        const mz = island.center[2] + SUMMIT_MONOLITH_LAYOUT.offsetZ;
        if (Math.hypot(wx - mx, wz - mz) < 1.65) continue;
      }

      let blockedByArch = false;
      for (const a of ISLAND_ARCHES) {
        if (a.islandId === island.id && Math.hypot(wx - a.x, wz - a.z) < 2.2) {
          blockedByArch = true;
          break;
        }
      }
      if (blockedByArch) continue;

      const wy = getIslandSurfaceHeight(island.id, wx, wz);
      const scaleBase = 0.72 + rng() * 0.68;
      const palette = rng() > 0.45 ? paletteDry : paletteLush;
      records.push({
        x: lx,
        y: wy - island.center[1] - 0.04,
        z: lz,
        ry: rng() * Math.PI * 2,
        sx: scaleBase * (0.85 + rng() * 0.35),
        sy: scaleBase * (0.72 + rng() * 0.7),
        sz: scaleBase * (0.85 + rng() * 0.35),
        hex: palette[Math.floor(rng() * palette.length)],
      });
    }

    islandGrassMeshes.set(island.id, buildMeshFromRecords(records, `grass_${island.id}`));
  }

  return {
    group,
    islandGrassMeshes,
    update: (elapsed: number) => {
      timeUniform.value = elapsed;
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}
