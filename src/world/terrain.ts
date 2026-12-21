import * as THREE from 'three';
import { fbm2D, ridgedFbm2D, terraceSteps } from './noise';
import { BASE_TERRAIN_CONFIG } from './worldLayout';
import type { BasaltTextureSet } from './textures';

export interface TerrainBuildResult {
  group: THREE.Group;
  terrainMesh: THREE.Mesh;
  waterMesh: THREE.Mesh;
  horizonSkirt: THREE.Mesh;
  getHeightAt: (x: number, z: number) => number;
  dispose: () => void;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Deterministic elevation field for the 140m x 140m Deccan basalt massif.
 * Used identically for vertex displacement, water bed carving, landmark seating,
 * and spawn height checks so nothing floats or sinks.
 */
export function sampleTerrainHeight(x: number, z: number): number {
  const { size, spawnClearing, waterBasin, maxElevation } = BASE_TERRAIN_CONFIG;
  const half = size * 0.5;

  // Macro highland shape: rises toward North (-Z) and flanks (East/West) to form a natural Sahyadri amphitheater
  const macroRidge = ridgedFbm2D(x * 0.0145 + 3.2, z * 0.0145 - 1.8, 5, 2.08, 0.49, 4201);
  const macroRoll = fbm2D(x * 0.022 - 4.7, z * 0.022 + 2.3, 4, 2.02, 0.46, 1807);
  const fineDetail = fbm2D(x * 0.085 + 9.1, z * 0.085 - 6.4, 3, 2.1, 0.45, 7311);

  // Subtle amphitheater bowl lifting the far cliffs behind the floating islands
  const northLift = smoothstep(32, -56, z) * 6.8;
  const flankLift = smoothstep(22, 62, Math.abs(x)) * 5.2;
  // Drop softly at extreme outer corners for natural escarpment runoff
  const edgeDist = Math.max(Math.abs(x) / half, Math.abs(z) / half);
  const outerDrop = smoothstep(0.84, 1.0, edgeDist) * 4.5;

  let h = 1.6 + macroRidge * 11.4 + macroRoll * 3.1 + northLift + flankLift - outerDrop;

  // Apply Deccan basalt horizontal strata terracing so cliffs break in stepped shelves
  const stepped = terraceSteps(h, 2.35, 0.28);
  h = h * 0.34 + stepped * 0.66;

  // Add subtle micro-roughness without ruining stepped shelves
  h += fineDetail * 0.28;

  // 1. Carve natural spawn clearing around (0, 0, 42) including flat footing for the Origin Arch (0, z=36.2)
  const dxS = x - spawnClearing.x;
  const dzS = (z - (spawnClearing.z - 2.2)) * 0.88; // slight elongation North toward the arch
  const distS = Math.hypot(dxS, dzS);
  const clearingBlend = 1 - smoothstep(spawnClearing.radius * 0.52, spawnClearing.radius * 1.45, distS);
  const gentleClearing = spawnClearing.targetElevation + fineDetail * 0.07;
  h = h * (1 - clearingBlend) + gentleClearing * clearingBlend;

  // Subtle low berm trailhead at (-6.5, 29.0) where stepping stones begin ascending
  const distTrail = Math.hypot(x - -6.5, z - 29.0);
  const trailBlend = 1 - smoothstep(2.0, 6.2, distTrail);
  h = h * (1 - trailBlend) + (4.1 + fineDetail * 0.06) * trailBlend;

  // 2. Carve shallow dark rainwater basin around (12, 1.2, 26)
  const bx = (x - waterBasin.x) / waterBasin.radiusX;
  const bz = (z - waterBasin.z) / waterBasin.radiusZ;
  const bWarp = fbm2D(x * 0.14 + 2.5, z * 0.14 - 4.1, 2, 2.0, 0.5, 5503) * 0.18;
  const bDist = Math.hypot(bx, bz) + bWarp;
  const basinMask = 1 - smoothstep(0.45, 1.18, bDist);
  const basinBed = waterBasin.y - waterBasin.bedDepth * (1 - smoothstep(0.0, 0.88, bDist));
  h = h * (1 - basinMask) + Math.min(h, basinBed) * basinMask;

  return Math.max(0.0, Math.min(maxElevation, h));
}

/**
 * Builds the 140m x 140m terraced Deccan basalt base landmass, shallow sky-reflecting
 * water basin, and a muted distant atmospheric skirt fading into horizon fog.
 */
export function buildBaseTerrain(textures: BasaltTextureSet): TerrainBuildResult {
  const { size, segments, waterBasin } = BASE_TERRAIN_CONFIG;
  const group = new THREE.Group();
  group.name = 'deccan_base_terrain';

  const geo = new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, sampleTerrainHeight(x, z));
  }
  geo.computeVertexNormals();

  // Slope-and-elevation vertex colors matching exact Satara basalt palette
  const colSoil = new THREE.Color('#3a332b'); // Low valleys / damp soil
  const colMoss = new THREE.Color('#4c5238'); // Gentle plateau moss / dry grass
  const colCliff = new THREE.Color('#2c2e31'); // Exposed steep basalt cliff faces
  const colScree = new THREE.Color('#5a544c'); // Weathered scree / gravel edges
  const tmpColor = new THREE.Color();

  const normals = geo.attributes.normal as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ny = Math.max(0, Math.min(1, normals.getY(i)));
    const slope = 1 - ny; // 0 = flat plateau, 1 = vertical cliff

    const patchNoise = fbm2D(x * 0.065 + 4.3, z * 0.065 - 1.9, 3, 2.0, 0.5, 9127) * 0.5 + 0.5;
    const strataBand = Math.sin(y * 2.65 + patchNoise * 1.4) * 0.5 + 0.5;

    // Base valley-to-plateau blend
    const dampWeight = 1 - smoothstep(0.9, 4.4, y);
    tmpColor.copy(colMoss).lerp(colSoil, dampWeight * 0.85);

    // Subtle elevation drying / scree flecks on flat upper terraces
    const screeEdge = smoothstep(0.08, 0.24, slope) * (1 - smoothstep(0.28, 0.44, slope));
    const upperDry = smoothstep(9.0, 16.5, y) * patchNoise * 0.45;
    tmpColor.lerp(colScree, Math.min(0.85, screeEdge * 0.9 + upperDry));

    // Exposed steep basalt rock walls with horizontal dark strata banding
    const cliffWeight = smoothstep(0.14, 0.34, slope);
    tmpColor.lerp(colCliff, cliffWeight);
    // Darken vertical fissures and damp basin rim slightly
    const basinDist = Math.hypot((x - waterBasin.x) / waterBasin.radiusX, (z - waterBasin.z) / waterBasin.radiusZ);
    const wetRim = (1 - smoothstep(0.75, 1.12, basinDist)) * (1 - smoothstep(waterBasin.y - 0.1, waterBasin.y + 0.65, y));
    if (wetRim > 0.01) {
      tmpColor.lerp(colSoil, wetRim * 0.72);
      tmpColor.multiplyScalar(1 - wetRim * 0.28);
    }

    // Subtle horizontal basalt strata contrast
    tmpColor.multiplyScalar(0.9 + strataBand * 0.16);
    // Gentle micro variation so plateaus never read uniform
    tmpColor.multiplyScalar(0.92 + patchNoise * 0.15);

    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: textures.albedoDetail,
    roughnessMap: textures.roughnessMap,
    bumpMap: textures.bumpMap,
    bumpScale: 0.22,
    roughness: 0.94,
    metalness: 0.02,
  });

  const terrainMesh = new THREE.Mesh(geo, terrainMat);
  terrainMesh.name = 'base_terrain_mesh';
  terrainMesh.castShadow = true;
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // Extended distant Sahyadri escarpment ring fading into horizon fog (#b8c2c8) so terrain never ends abruptly
  const skirtSize = 520;
  const skirtGeo = new THREE.PlaneGeometry(skirtSize, skirtSize, 96, 96);
  skirtGeo.rotateX(-Math.PI / 2);
  const sPos = skirtGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < sPos.count; i++) {
    const x = sPos.getX(i);
    const z = sPos.getZ(i);
    const distInner = Math.max(Math.abs(x), Math.abs(z));
    if (distInner < size * 0.48) {
      sPos.setY(i, -1.8);
    } else {
      const fadeOut = smoothstep(size * 0.48, size * 0.72, distInner);
      const ridge = ridgedFbm2D(x * 0.0065 + 1.4, z * 0.0065 - 2.1, 4, 2.0, 0.5, 3301);
      const mesa = terraceSteps(ridge * 34.0, 6.5, 0.3);
      const h = (mesa - 4.0) * fadeOut - (1 - fadeOut) * 1.4;
      sPos.setY(i, h);
    }
  }
  skirtGeo.computeVertexNormals();
  const skirtMat = new THREE.MeshStandardMaterial({
    color: '#464a49',
    roughness: 0.96,
    metalness: 0.0,
  });
  const horizonSkirt = new THREE.Mesh(skirtGeo, skirtMat);
  horizonSkirt.name = 'distant_escarpment_skirt';
  horizonSkirt.position.y = -0.35;
  horizonSkirt.receiveShadow = false;
  horizonSkirt.castShadow = false;
  group.add(horizonSkirt);

  // Shallow dark rainwater basin catching sky reflections
  const waterGeo = new THREE.CircleGeometry(1, 56);
  waterGeo.rotateX(-Math.PI / 2);
  waterGeo.scale(waterBasin.radiusX * 1.02, 1, waterBasin.radiusZ * 1.02);

  const waterMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#222a2d'),
    roughness: 0.08,
    metalness: 0.14,
    reflectivity: 0.92,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    normalMap: textures.waterNormal,
    normalScale: new THREE.Vector2(0.14, 0.14),
    transparent: true,
    opacity: 0.88,
    envMapIntensity: 1.55,
  });

  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.name = 'basalt_water_basin';
  waterMesh.position.set(waterBasin.x, waterBasin.y, waterBasin.z);
  waterMesh.receiveShadow = true;
  waterMesh.castShadow = false;
  group.add(waterMesh);

  return {
    group,
    terrainMesh,
    waterMesh,
    horizonSkirt,
    getHeightAt: sampleTerrainHeight,
    dispose: () => {
      geo.dispose();
      terrainMat.dispose();
      skirtGeo.dispose();
      skirtMat.dispose();
      waterGeo.dispose();
      waterMat.dispose();
    },
  };
}
