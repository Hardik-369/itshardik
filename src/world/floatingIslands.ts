import * as THREE from 'three';
import { fbm2D, mulberry32, ridgedFbm2D, terraceSteps, valueNoise3D } from './noise';
import { ISLANDS, type IslandId, type IslandLayout } from './worldLayout';
import type { BasaltTextureSet } from './textures';

export interface FloatingIslandsBuildResult {
  group: THREE.Group;
  islandMeshes: Map<IslandId, THREE.Group>;
  debrisInstancedMeshes: THREE.InstancedMesh[];
  getSurfaceHeight: (islandId: IslandId, worldX: number, worldZ: number) => number;
  worldToIslandLocal: (islandId: IslandId, worldX: number, worldY: number, worldZ: number) => THREE.Vector3;
  update: (elapsed: number) => void;
  dispose: () => void;
}

/**
 * Deterministic top micro-relief (±0.25m) for an island plateau in its local (lx, lz) frame.
 */
function sampleIslandTopNoise(lx: number, lz: number, seed: number): number {
  const n = fbm2D(lx * 0.24 + seed * 0.17, lz * 0.24 - seed * 0.11, 3, 2.05, 0.45, seed);
  return THREE.MathUtils.clamp(n * 0.28, -0.25, 0.25);
}

/**
 * Angular footprint contour radius (unit circle modulated by seeded lobes + rock fracture ridges).
 */
function sampleIslandRimScale(angle: number, island: IslandLayout): number {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const [bx, bz] = island.lobeBias;
  const rockLow = valueNoise3D(c * 1.8 + island.seed * 0.03, s * 1.8, 0.5, island.seed);
  const rockMid = valueNoise3D(c * 3.9 - 2.1, s * 3.9 + island.seed * 0.07, 1.3, island.seed + 31);
  const lobe = bx * Math.cos(angle * 2 + 0.5) + bz * Math.sin(angle * 3 - 0.8);
  const squarish = 1.0 / Math.pow(Math.pow(Math.abs(c), 2.6) + Math.pow(Math.abs(s), 2.6), 0.16);
  return THREE.MathUtils.clamp(squarish * (0.94 + lobe * 0.42 + rockLow * 0.16 + rockMid * 0.075), 0.68, 1.24);
}

function buildIslandGeometry(island: IslandLayout): THREE.BufferGeometry {
  const radialSegs = 56;
  const topRings = 5;
  const undersideRings = 16;

  const rx = island.width * 0.5;
  const rz = island.depth * 0.5;
  const depth = island.thickness;

  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const colMoss = new THREE.Color('#4c5238');
  const colScree = new THREE.Color('#5a544c');
  const colBasalt = new THREE.Color('#2c2e31');
  const colDarkBasalt = new THREE.Color('#1f2124');
  const colDamp = new THREE.Color('#3a332b');
  const tmpColor = new THREE.Color();

  interface RingPoint {
    x: number;
    y: number;
    z: number;
    u: number;
    v: number;
    isTop: boolean;
    vFrac: number;
  }

  const centerY = sampleIslandTopNoise(0, 0, island.seed);
  positions.push(0, centerY, 0);
  uvs.push(0.5, 0.5);
  tmpColor.copy(colMoss).lerp(colScree, 0.18);
  colors.push(tmpColor.r, tmpColor.g, tmpColor.b);

  const ringStarts: number[] = [];

  const addRing = (pts: RingPoint[]) => {
    const startIdx = positions.length / 3;
    ringStarts.push(startIdx);
    for (const p of pts) {
      positions.push(p.x, p.y, p.z);
      uvs.push(p.u, p.v);

      if (p.isTop) {
        const edgeFrac = Math.hypot(p.x / rx, p.z / rz);
        const n = fbm2D(p.x * 0.25 + island.seed, p.z * 0.25, 2, 2.0, 0.5, island.seed + 7) * 0.5 + 0.5;
        tmpColor.copy(colMoss).lerp(colScree, THREE.MathUtils.smoothstep(edgeFrac, 0.55, 1.0) * 0.8 + n * 0.16);
        tmpColor.lerp(colDamp, (1 - edgeFrac) * 0.16 * n);
      } else {
        const strata = Math.sin(p.y * 2.55 + p.u * 3.1) * 0.5 + 0.5;
        const crag = ridgedFbm2D(p.x * 0.22 + island.seed * 0.1, p.y * 0.42 + p.z * 0.22, 3, 2.0, 0.5, island.seed + 91);
        tmpColor.copy(colBasalt).lerp(colDarkBasalt, THREE.MathUtils.smoothstep(p.vFrac, 0.25, 0.98) * 0.72);
        tmpColor.lerp(colScree, Math.max(0, (1 - p.vFrac * 2.2) * strata * 0.35));
        tmpColor.multiplyScalar(0.82 + strata * 0.22 + crag * 0.18);
      }
      colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
    }
  };

  for (let r = 1; r <= topRings; r++) {
    const f = r / topRings;
    const pts: RingPoint[] = [];
    for (let s = 0; s <= radialSegs; s++) {
      const theta = (s / radialSegs) * Math.PI * 2;
      const rimScale = sampleIslandRimScale(theta, island);
      const x = Math.cos(theta) * rx * rimScale * f;
      const z = Math.sin(theta) * rz * rimScale * f;
      const edgeLip = f === 1 ? -0.18 : 0;
      const y = sampleIslandTopNoise(x, z, island.seed) + edgeLip;
      pts.push({
        x,
        y,
        z,
        u: 0.5 + x / (island.width * 1.15),
        v: 0.5 + z / (island.depth * 1.15),
        isTop: true,
        vFrac: 0,
      });
    }
    addRing(pts);
  }

  for (let k = 1; k <= undersideRings; k++) {
    const t = k / undersideRings;
    const pts: RingPoint[] = [];
    const baseTaper = Math.pow(Math.max(0, 1 - Math.pow(t, 1.38)), 0.85);
    const strataShelf =
      terraceSteps(baseTaper * 1.0, 0.24, 0.35) * island.stepProfile +
      baseTaper * (1 - island.stepProfile);
    const blendedTaper = t === 1 ? 0.04 : THREE.MathUtils.clamp(strataShelf * 0.62 + baseTaper * 0.38, 0.05, 1.08);
    const shelfLip = Math.sin(t * Math.PI * 5.0 + island.seed * 0.1) * 0.075 * (1 - t);

    for (let s = 0; s <= radialSegs; s++) {
      const theta = (s / radialSegs) * Math.PI * 2;
      const rimScale = sampleIslandRimScale(theta, island);
      const radialFracture = valueNoise3D(Math.cos(theta) * 2.9, t * 4.4, Math.sin(theta) * 2.9, island.seed + 53);
      const shelfNoise = valueNoise3D(Math.cos(theta) * 6.2 + 1.4, t * 8.1, Math.sin(theta) * 6.2 - 1.2, island.seed + 137);
      const scale = Math.max(
        0.04,
        (blendedTaper + shelfLip + radialFracture * 0.18 * (1 - t * 0.45) + shelfNoise * 0.06 * (1 - t)) * rimScale,
      );
      const x = Math.cos(theta) * rx * scale;
      const z = Math.sin(theta) * rz * scale;
      const yOffset = Math.sin(theta * 3 + island.seed) * 0.32 * t + radialFracture * 0.55 * t;
      const rawY = -0.22 - t * depth + yOffset;
      const y = k === undersideRings ? -depth * (0.94 + Math.abs(radialFracture) * 0.18) : rawY;

      pts.push({
        x,
        y,
        z,
        u: (s / radialSegs) * 2.4,
        v: t * 2.0,
        isTop: false,
        vFrac: t,
      });
    }
    addRing(pts);
  }

  const keelIdx = positions.length / 3;
  positions.push(0, -depth * 1.04, 0);
  uvs.push(0.5, 1.0);
  colors.push(colDarkBasalt.r, colDarkBasalt.g, colDarkBasalt.b);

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

function buildRockShardGeometry(seed: number): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1.0, 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n1 = valueNoise3D(v.x * 1.45, v.y * 1.85, v.z * 1.45, seed);
    const n2 = valueNoise3D(v.x * 3.1 + 4.0, v.y * 2.6 - 2.0, v.z * 3.1, seed + 29);
    const flatten = 0.68 + Math.abs(v.y) * 0.22;
    const disp = 0.78 + n1 * 0.28 + n2 * 0.1;
    v.set(v.x * disp * 1.16, v.y * disp * flatten, v.z * disp * 0.94);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a soft radial overcast cloud-mist texture for underside buoyancy wisps.
 */
function createMistWispTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.48);
  grad.addColorStop(0.0, 'rgba(210, 219, 224, 0.34)');
  grad.addColorStop(0.42, 'rgba(195, 206, 214, 0.18)');
  grad.addColorStop(0.75, 'rgba(184, 194, 200, 0.05)');
  grad.addColorStop(1.0, 'rgba(184, 194, 200, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds all 5 floating basalt islands with realistic asynchronous buoyancy levitation,
 * drifting fractured rubble shards, subtle overcast mist wisps hugging each keel,
 * and fine rising gravel/dust updraft motes.
 */
export function buildFloatingIslands(textures: BasaltTextureSet): FloatingIslandsBuildResult {
  const group = new THREE.Group();
  group.name = 'floating_basalt_islands';

  const islandMeshes = new Map<IslandId, THREE.Group>();
  const geometriesToDispose: THREE.BufferGeometry[] = [];
  const materialsToDispose: THREE.Material[] = [];
  const debrisInstancedMeshes: THREE.InstancedMesh[] = [];

  const islandMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: textures.albedoDetail,
    roughnessMap: textures.roughnessMap,
    bumpMap: textures.bumpMap,
    bumpScale: 0.26,
    roughness: 0.93,
    metalness: 0.02,
  });
  materialsToDispose.push(islandMat);

  const shardGeo = buildRockShardGeometry(8801);
  geometriesToDispose.push(shardGeo);

  const shardMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: textures.albedoDetail,
    roughnessMap: textures.roughnessMap,
    bumpMap: textures.bumpMap,
    bumpScale: 0.2,
    roughness: 0.94,
    metalness: 0.02,
  });
  materialsToDispose.push(shardMat);

  const mistTex = createMistWispTexture();
  const mistGeo = new THREE.PlaneGeometry(1, 1);
  mistGeo.rotateX(-Math.PI / 2);
  geometriesToDispose.push(mistGeo);
  const mistMat = new THREE.MeshBasicMaterial({
    map: mistTex,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  materialsToDispose.push(mistMat);

  interface IslandAnimState {
    group: THREE.Group;
    baseY: number;
    baseRotY: number;
    phase: number;
    amp: number;
    freq: number;
    mistSheets: Array<{ mesh: THREE.Mesh; baseY: number; phase: number; baseRotY: number }>;
  }
  const islandAnims: IslandAnimState[] = [];

  interface ShardAnimState {
    baseX: number;
    baseY: number;
    baseZ: number;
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
  const shardAnims: ShardAnimState[] = [];

  const genericIslands = ISLANDS.filter(
    (isl) =>
      isl.id !== 'research_runway' &&
      isl.id !== 'signal_spire' &&
      isl.id !== 'archive_terrace' &&
      isl.id !== 'foundry_shelf' &&
      isl.id !== 'summit_stone',
  );
  const totalShards = genericIslands.reduce((sum, isl) => sum + isl.shardCount, 0);
  const shardMesh =
    totalShards > 0 ? new THREE.InstancedMesh(shardGeo, shardMat, totalShards) : null;
  if (shardMesh) {
    shardMesh.name = 'floating_island_debris_shards';
    shardMesh.castShadow = true;
    shardMesh.receiveShadow = true;
    shardMesh.frustumCulled = false;
  }

  const dummy = new THREE.Object3D();
  const shardColor = new THREE.Color();
  const palette = ['#2c2e31', '#383836', '#4a4640', '#232528'];
  let shardIndex = 0;

  // Fine upward-drifting basalt dust/condensation motes beneath every floating island
  const motesPerIsland = 26;
  const totalMotes = genericIslands.length * motesPerIsland;
  const motePos = new Float32Array(Math.max(3, totalMotes * 3));
  const moteOrigin = new Float32Array(Math.max(3, totalMotes * 3));
  const moteMeta = new Float32Array(Math.max(3, totalMotes * 3)); // speed, phase, drift
  let moteCursor = 0;

  genericIslands.forEach((island, idx) => {
    const islandGroup = new THREE.Group();
    islandGroup.name = `island_${island.id}`;
    islandGroup.position.set(island.center[0], island.center[1], island.center[2]);
    islandGroup.rotation.y = island.rotationY;

    const geo = buildIslandGeometry(island);
    geometriesToDispose.push(geo);

    const mesh = new THREE.Mesh(geo, islandMat);
    mesh.name = `island_mesh_${island.id}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    islandGroup.add(mesh);

    // Subtle soft condensation mist wisps floating right underneath each fractured keel
    const mistSheets: IslandAnimState['mistSheets'] = [];
    for (let m = 0; m < 3; m++) {
      const sheet = new THREE.Mesh(mistGeo, mistMat);
      const scaleW = island.width * (1.15 + m * 0.28);
      const scaleD = island.depth * (1.15 + m * 0.28);
      const my = -island.thickness * (0.58 + m * 0.24) - 0.8;
      const mRotY = m * 1.15 + idx * 0.7;
      sheet.position.set(0, my, 0);
      sheet.scale.set(scaleW, 1, scaleD);
      sheet.rotation.y = mRotY;
      islandGroup.add(sheet);
      mistSheets.push({ mesh: sheet, baseY: my, phase: idx * 1.3 + m * 2.1, baseRotY: mRotY });
    }

    islandAnims.push({
      group: islandGroup,
      baseY: island.center[1],
      baseRotY: island.rotationY,
      phase: idx * 1.47 + 0.35,
      amp: 0.28 + (idx % 3) * 0.08,
      freq: 0.38 + (idx % 2) * 0.09,
      mistSheets,
    });

    // Loose fractured basalt rubble drifting independently below the keel
    const rng = mulberry32(island.seed * 733 + 17);
    for (let i = 0; i < island.shardCount; i++) {
      const ang = (i / island.shardCount) * Math.PI * 2 + (rng() - 0.5) * 0.55;
      const distFrac = 0.26 + rng() * 0.66;
      const sxPos = island.center[0] + Math.cos(ang) * island.width * 0.44 * distFrac;
      const szPos = island.center[2] + Math.sin(ang) * island.depth * 0.44 * distFrac;
      const drop = island.thickness * (0.72 + rng() * 0.56) + 1.1 + rng() * 4.2;
      const syPos = island.center[1] - drop;

      const scaleBase = 0.35 + rng() * 0.74;
      const sState: ShardAnimState = {
        baseX: sxPos,
        baseY: syPos,
        baseZ: szPos,
        rx: (rng() - 0.5) * 0.9,
        ry: rng() * Math.PI * 2,
        rz: (rng() - 0.5) * 0.9,
        sx: scaleBase * (0.9 + rng() * 0.65),
        sy: scaleBase * (0.48 + rng() * 0.45),
        sz: scaleBase * (0.85 + rng() * 0.55),
        phase: rng() * Math.PI * 2,
        amp: 0.22 + rng() * 0.38,
        spinY: (rng() - 0.5) * 0.09,
      };
      shardAnims.push(sState);

      dummy.position.set(sState.baseX, sState.baseY, sState.baseZ);
      dummy.rotation.set(sState.rx, sState.ry, sState.rz);
      dummy.scale.set(sState.sx, sState.sy, sState.sz);
      dummy.updateMatrix();
      if (shardMesh) {
        shardMesh.setMatrixAt(shardIndex, dummy.matrix);

        shardColor.set(palette[Math.floor(rng() * palette.length)]);
        shardColor.multiplyScalar(0.86 + rng() * 0.26);
        shardMesh.setColorAt(shardIndex, shardColor);
      }
      shardIndex++;
    }

    // Rising fine basalt dust & highland mist motes beneath the floating mass
    for (let k = 0; k < motesPerIsland; k++) {
      const ang = rng() * Math.PI * 2;
      const rad = Math.sqrt(rng()) * 0.52;
      const ox = island.center[0] + Math.cos(ang) * island.width * rad;
      const oz = island.center[2] + Math.sin(ang) * island.depth * rad;
      const oy = island.center[1] - island.thickness * 1.15 - rng() * 4.5;
      moteOrigin[moteCursor * 3] = ox;
      moteOrigin[moteCursor * 3 + 1] = oy;
      moteOrigin[moteCursor * 3 + 2] = oz;
      motePos[moteCursor * 3] = ox;
      motePos[moteCursor * 3 + 1] = oy + (k / motesPerIsland) * 8.0;
      motePos[moteCursor * 3 + 2] = oz;
      moteMeta[moteCursor * 3] = 0.22 + rng() * 0.32;
      moteMeta[moteCursor * 3 + 1] = rng();
      moteMeta[moteCursor * 3 + 2] = 0.35 + rng() * 0.65;
      moteCursor++;
    }

    islandMeshes.set(island.id, islandGroup);
    group.add(islandGroup);
  });

  if (shardMesh) {
    shardMesh.instanceMatrix.needsUpdate = true;
    if (shardMesh.instanceColor) shardMesh.instanceColor.needsUpdate = true;
    shardMesh.computeBoundingSphere();
    debrisInstancedMeshes.push(shardMesh);
    group.add(shardMesh);
  }

  let moteGeo: THREE.BufferGeometry | null = null;
  if (totalMotes > 0) {
    moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    geometriesToDispose.push(moteGeo);

    const moteMat = new THREE.PointsMaterial({
      color: '#d4dce0',
      size: 0.24,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    materialsToDispose.push(moteMat);

    const updraftMotes = new THREE.Points(moteGeo, moteMat);
    updraftMotes.name = 'floating_island_updraft_motes';
    group.add(updraftMotes);
  }

  const getSurfaceHeight = (islandId: IslandId, worldX: number, worldZ: number): number => {
    const isl = ISLANDS.find((item) => item.id === islandId);
    if (!isl) return 0;
    const dx = worldX - isl.center[0];
    const dz = worldZ - isl.center[2];
    const c = Math.cos(-isl.rotationY);
    const s = Math.sin(-isl.rotationY);
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    return isl.center[1] + sampleIslandTopNoise(lx, lz, isl.seed);
  };

  const worldToIslandLocal = (islandId: IslandId, worldX: number, worldY: number, worldZ: number): THREE.Vector3 => {
    const isl = ISLANDS.find((item) => item.id === islandId);
    if (!isl) return new THREE.Vector3(worldX, worldY, worldZ);
    const dx = worldX - isl.center[0];
    const dz = worldZ - isl.center[2];
    const c = Math.cos(-isl.rotationY);
    const s = Math.sin(-isl.rotationY);
    return new THREE.Vector3(dx * c - dz * s, worldY - isl.center[1], dx * s + dz * c);
  };

  const update = (elapsed: number) => {
    // Slow, heavy geological buoyancy heave & calm micro-roll on every floating island
    for (const st of islandAnims) {
      const wave = Math.sin(elapsed * st.freq + st.phase);
      const secondary = Math.sin(elapsed * st.freq * 0.62 + st.phase * 1.4) * 0.25;
      st.group.position.y = st.baseY + (wave + secondary) * st.amp;
      st.group.rotation.x = Math.sin(elapsed * st.freq * 0.55 + st.phase) * 0.006;
      st.group.rotation.z = Math.cos(elapsed * st.freq * 0.48 + st.phase * 0.8) * 0.007;

      // Mist layers gently turn and breathe beneath each keel
      for (const ms of st.mistSheets) {
        ms.mesh.rotation.y = ms.baseRotY + elapsed * 0.045;
        ms.mesh.position.y = ms.baseY + Math.sin(elapsed * 0.55 + ms.phase) * 0.32;
      }
    }

    // Asynchronous hovering & subtle lazy rotation on loose debris rubble underneath
    if (shardMesh && shardAnims.length > 0) {
      for (let i = 0; i < shardAnims.length; i++) {
        const sh = shardAnims[i];
        dummy.position.set(
          sh.baseX,
          sh.baseY + Math.sin(elapsed * 0.85 + sh.phase) * sh.amp,
          sh.baseZ,
        );
        dummy.rotation.set(
          sh.rx + Math.sin(elapsed * 0.42 + sh.phase) * 0.05,
          sh.ry + elapsed * sh.spinY,
          sh.rz + Math.cos(elapsed * 0.38 + sh.phase) * 0.05,
        );
        dummy.scale.set(sh.sx, sh.sy, sh.sz);
        dummy.updateMatrix();
        shardMesh.setMatrixAt(i, dummy.matrix);
      }
      shardMesh.instanceMatrix.needsUpdate = true;
    }

    // Gentle upward air-current dust/mist motes
    if (moteGeo && totalMotes > 0) {
      const posAttr = moteGeo.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      for (let i = 0; i < totalMotes; i++) {
        const speed = moteMeta[i * 3];
        const phase = moteMeta[i * 3 + 1];
        const drift = moteMeta[i * 3 + 2];
        const cycle = (elapsed * speed * 0.08 + phase) % 1.0;
        arr[i * 3] = moteOrigin[i * 3] + Math.sin(elapsed * 0.45 + phase * 10.0) * drift;
        arr[i * 3 + 1] = moteOrigin[i * 3 + 1] + cycle * 9.5;
        arr[i * 3 + 2] = moteOrigin[i * 3 + 2] + Math.cos(elapsed * 0.4 + phase * 8.0) * drift;
      }
      posAttr.needsUpdate = true;
    }
  };

  return {
    group,
    islandMeshes,
    debrisInstancedMeshes,
    getSurfaceHeight,
    worldToIslandLocal,
    update,
    dispose: () => {
      for (const g of geometriesToDispose) g.dispose();
      for (const m of materialsToDispose) m.dispose();
      mistTex.dispose();
    },
  };
}
