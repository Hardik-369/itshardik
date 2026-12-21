import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  GROUND_PATH_NODES,
  ISLAND_ARCHES,
  ISLANDS,
  ORIGIN_ARCH_LAYOUT,
  SPAWN_CONFIG,
  getIslandById,
  type IslandId,
  type Vec3Tuple,
} from './worldLayout';
import { createBasaltTextures } from './textures';
import { buildBaseTerrain } from './terrain';
import {
  buildIsland1,
  sampleIsland1RimScale,
  sampleIsland1TopNoise,
  worldToLocalXZ,
  type Island1BuildResult,
} from './islands/island1';
import {
  buildIsland2,
  sampleIsland2RimScale,
  sampleIsland2TopHeight,
  worldToLocal2XZ,
  type Island2BuildResult,
} from './islands/island2';
import {
  buildIsland3,
  sampleIsland3RimScale,
  sampleIsland3TopHeight,
  worldToLocal3XZ,
  type Island3BuildResult,
} from './islands/island3';
import {
  buildIsland4,
  sampleIsland4RimScale,
  sampleIsland4TopHeight,
  worldToLocal4XZ,
  type Island4BuildResult,
} from './islands/island4';
import {
  buildSummit,
  sampleSummitRimScale,
  sampleSummitTopHeight,
  worldToLocalSummitXZ,
  type SummitBuildResult,
} from './islands/summit';
import { getPortfolioLandmark, type PortfolioLandmarkData } from './portfolioData';
import { buildHighlandGrass } from './vegetation';
import { buildWinglessDragon } from './dragon';
import { createDragonAudio } from './dragonAudio';
import { buildHighlandClouds } from './clouds';
import { WORLD_MODELS_BUNDLE_URL, WORLD_MODELS_MANIFEST } from './modelsManifest';
import {
  buildArchFireOrbs,
  buildStartingFires,
  type ArchOrbAnchor,
  type ArchFireOrbsResult,
} from './fireBraziers';
import { buildVoxelPlayer, type SurfaceSupport } from '../player/voxelPlayer';
import { buildRelicCollectibles, type CollectiblesController } from './collectibles';
import { createPortalMaterialFactory, type PortalInstance } from './portals';
import type { PortalDestination } from '../components/PortalMenu';
import {
  createDragonFinale,
  triggerResumePdfDownload,
  type DragonFinaleController,
  type IslandTransformSnapshot,
} from '../finale/dragonFinale';

export interface SceneStats {
  fps: number;
  triangles: number;
  drawCalls: number;
  activeLocation: PortalDestination;
}

export interface WorldSceneCallbacks {
  onLoadProgress?: (loaded: number, total: number, current: string, fraction: number) => void;
  onReady?: (stats: SceneStats) => void;
  onStats?: (stats: SceneStats) => void;
  onError?: (message: string) => void;
  onSelectLandmark?: (landmark: PortfolioLandmarkData | null) => void;
  onCollectRelics?: (collectedIds: string[], latestName: string) => void;
  onRespawnFade?: (opacity: number) => void;
  onPortalFade?: (opacity: number) => void;
  onPortalPrompt?: (visible: boolean) => void;
  onPortalMenuToggle?: (open: boolean) => void;
  onActiveLocationChange?: (loc: PortalDestination) => void;
  onEmberFlash?: (opacity: number) => void;
  onStormFade?: (opacity: number) => void;
  onFinaleEnding?: (show: boolean) => void;
  onCloseModal?: () => void;
}

export interface WorldSceneController {
  enterWorld: () => void;
  teleportToLocation: (dest: PortalDestination) => void;
  setPortalMenuOpen: (open: boolean) => void;
  clearSelectedLandmark: () => void;
  setModalOpen: (open: boolean) => void;
  setAudioMuted: (muted: boolean) => void;
  triggerResumeFinale: () => void;
  replayClimb: () => void;
  downloadResumePdf: () => void;
  dispose: () => void;
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function createOvercastSkyDome(): {
  mesh: THREE.Mesh;
  uniforms: {
    uZenith: { value: THREE.Color };
    uMid: { value: THREE.Color };
    uHorizon: { value: THREE.Color };
    uGround: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
  };
  dispose: () => void;
} {
  const geo = new THREE.SphereGeometry(460, 32, 20);
  const uniforms = {
    uZenith: { value: new THREE.Color('#6f808d') },
    uMid: { value: new THREE.Color('#9aa7b0') },
    uHorizon: { value: new THREE.Color('#b8c2c8') },
    uGround: { value: new THREE.Color('#646b6c') },
    uSunDir: { value: new THREE.Vector3(-0.45, 0.56, 0.69).normalize() },
  };
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms,
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uZenith;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform vec3 uSunDir;
      varying vec3 vWorldDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 3; i++) {
          v += a * noise(p);
          p *= 2.04;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vWorldDir);
        float h = d.y;
        vec3 col = h >= 0.0
          ? mix(mix(uHorizon, uMid, smoothstep(0.0, 0.28, h)), uZenith, smoothstep(0.22, 0.92, h))
          : mix(uHorizon, uGround, smoothstep(0.0, -0.35, h));

        if (h > 0.01) {
          vec2 cloudUv = d.xz / (h + 0.22) * 1.15;
          float c = fbm(cloudUv + vec2(1.4, -0.7));
          float cloudMask = smoothstep(0.02, 0.22, h) * smoothstep(0.42, 0.84, c);
          col = mix(col, mix(vec3(0.84, 0.87, 0.89), vec3(0.56, 0.62, 0.66), smoothstep(0.55, 0.9, c)), cloudMask * 0.42);
        }

        float sunGlow = pow(max(dot(d, uSunDir), 0.0), 14.0);
        col += vec3(0.95, 0.93, 0.88) * sunGlow * 0.14;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'overcast_sky_dome';
  return {
    mesh,
    uniforms,
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

function prepareGlbMesh(
  root: THREE.Object3D,
  textures: ReturnType<typeof createBasaltTextures>,
  roughnessFloor: number,
  metalnessCap: number,
  alignTopToZero = false,
): { height: number; bottomOffset: number } {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const shiftY = alignTopToZero ? -box.max.y : -box.min.y;
  root.position.set(-center.x, shiftY, -center.z);
  root.updateMatrixWorld(true);

  root.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (mat && mat.isMeshStandardMaterial) {
        const hasVertexColor = Boolean(mesh.geometry.attributes.color);
        const cloned = mat.clone();
        cloned.vertexColors = hasVertexColor;
        cloned.color = hasVertexColor ? new THREE.Color('#c8cbc9') : new THREE.Color('#424547');
        cloned.map = textures.albedoDetail;
        cloned.roughnessMap = textures.roughnessMap;
        cloned.bumpMap = textures.bumpMap;
        cloned.bumpScale = 0.045;
        cloned.roughness = Math.max(roughnessFloor, cloned.roughness ?? 0.9);
        cloned.metalness = Math.min(metalnessCap, cloned.metalness ?? 0.03);
        cloned.envMapIntensity = 0.85;
        cloned.flatShading = false;
        cloned.needsUpdate = true;
        mesh.material = cloned;
      }
    }
  });

  return { height: size.y, bottomOffset: shiftY };
}

function freezeStaticTransforms(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj !== root) {
      obj.updateMatrix();
      obj.matrixAutoUpdate = false;
    }
  });
}

function yawFacingTarget(fromX: number, fromZ: number, toX: number, toZ: number): number {
  return Math.atan2(-(toX - fromX), -(toZ - fromZ));
}

interface IslandSpawnDef {
  localSpawn: [number, number];
  localLookAt: [number, number];
  seed: number;
}

const ISLAND_SPAWN_DEFS: Record<IslandId, IslandSpawnDef> = {
  research_runway: {
    localSpawn: [2.8, 0.2],
    localLookAt: [-3.5, -0.4],
    seed: 1.7,
  },
  signal_spire: {
    localSpawn: [-1.8, 0.6],
    localLookAt: [2.4, -1.6],
    seed: 2.9,
  },
  archive_terrace: {
    localSpawn: [2.1, 0.8],
    localLookAt: [-2.8, -1.2],
    seed: 4.1,
  },
  foundry_shelf: {
    localSpawn: [-1.4, -0.2],
    localLookAt: [1.8, -1.8],
    seed: 5.3,
  },
  summit_stone: {
    localSpawn: [0.0, 4.8],
    localLookAt: [0.0, -2.6],
    seed: 6.8,
  },
};

const ALL_ISLAND_IDS: IslandId[] = [
  'research_runway',
  'signal_spire',
  'archive_terrace',
  'foundry_shelf',
  'summit_stone',
];

export function initWorldScene(
  container: HTMLElement,
  callbacks: WorldSceneCallbacks = {},
): WorldSceneController {
  const isSoftwareGl = detectSoftwareWebGL();
  const width = Math.max(1, container.clientWidth);
  const height = Math.max(1, container.clientHeight);

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(width, height);
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const fogColor = new THREE.Color('#b8c2c8');
  const fog = new THREE.FogExp2(0xb8c2c8, 0.0033);
  scene.background = fogColor;
  scene.fog = fog;

  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envScene = new RoomEnvironment();
  const envTex = pmremGenerator.fromScene(envScene, 0.05).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.55;
  pmremGenerator.dispose();

  const camera = new THREE.PerspectiveCamera(46, width / height, 0.25, 780);

  const hemiLight = new THREE.HemisphereLight('#c4d0da', '#424038', 0.98);
  hemiLight.position.set(0, 120, 0);
  scene.add(hemiLight);

  // Tight ±28m directional shadow frustum moved onto the active island/base only (1024x1024 PCFShadowMap)
  const keyLight = new THREE.DirectionalLight('#eaeef0', 1.68);
  keyLight.castShadow = !isSoftwareGl;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 6;
  keyLight.shadow.camera.far = 140;
  keyLight.shadow.camera.left = -28;
  keyLight.shadow.camera.right = 28;
  keyLight.shadow.camera.top = 28;
  keyLight.shadow.camera.bottom = -28;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.04;
  scene.add(keyLight);
  scene.add(keyLight.target);

  const centerShadowOn = (x: number, y: number, z: number, halfSpan = 28) => {
    keyLight.target.position.set(x, y, z);
    keyLight.position.set(x - 30, y + 48, z + 38);
    keyLight.shadow.camera.left = -halfSpan;
    keyLight.shadow.camera.right = halfSpan;
    keyLight.shadow.camera.top = halfSpan;
    keyLight.shadow.camera.bottom = -halfSpan;
    keyLight.shadow.camera.updateProjectionMatrix();
  };
  centerShadowOn(0, 3.2, 36.2, 28);

  const rimLight = new THREE.DirectionalLight('#aec0cf', 0.44);
  rimLight.position.set(48, 38, -58);
  rimLight.castShadow = false;
  scene.add(rimLight);

  const sky = createOvercastSkyDome();
  scene.add(sky.mesh);

  const clouds = buildHighlandClouds(isSoftwareGl);
  scene.add(clouds.group);

  const dragonAudio = createDragonAudio();
  const dragon = buildWinglessDragon(() => {
    dragonAudio.triggerRoar(1.0);
  });
  // Keep the sky dragon visible across the archipelago from Base and every island
  dragon.group.visible = true;
  scene.add(dragon.group);

  // Shared 512x512 procedural Deccan basalt PBR textures generated ONCE at startup
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const textures = createBasaltTextures(maxAniso);
  const stoneTextures = {
    ...textures,
    albedoDetail: textures.albedoDetail.clone(),
    roughnessMap: textures.roughnessMap.clone(),
    bumpMap: textures.bumpMap.clone(),
  };
  stoneTextures.albedoDetail.repeat.set(2.2, 2.2);
  stoneTextures.albedoDetail.needsUpdate = true;
  stoneTextures.roughnessMap.repeat.set(2.2, 2.2);
  stoneTextures.roughnessMap.needsUpdate = true;
  stoneTextures.bumpMap.repeat.set(2.2, 2.2);
  stoneTextures.bumpMap.needsUpdate = true;

  // Base clearing group (toggled cleanly when visiting floating islands)
  const baseGroup = new THREE.Group();
  baseGroup.name = 'base_clearing_group';
  scene.add(baseGroup);

  const terrain = buildBaseTerrain(textures);
  baseGroup.add(terrain.group);

  // Base highland grass only (no floating island placeholder duplicates)
  const grass = buildHighlandGrass(terrain.getHeightAt, () => 0);
  baseGroup.add(grass.group);

  // Starting-area lit fire braziers and campfire hearth framing the Origin Arch clearing
  const fires = buildStartingFires(terrain.getHeightAt, stoneTextures, isSoftwareGl);
  baseGroup.add(fires.group);

  // Lightweight custom portal shader factory
  const portalFactory = createPortalMaterialFactory();
  const basePortalY = Math.min(
    terrain.getHeightAt(ORIGIN_ARCH_LAYOUT.x - 2.35, ORIGIN_ARCH_LAYOUT.z),
    terrain.getHeightAt(ORIGIN_ARCH_LAYOUT.x + 2.35, ORIGIN_ARCH_LAYOUT.z),
    terrain.getHeightAt(ORIGIN_ARCH_LAYOUT.x, ORIGIN_ARCH_LAYOUT.z),
  ) - 0.14;
  const basePortal = portalFactory.buildEmbeddedArchPortal(
    'base',
    new THREE.Vector3(ORIGIN_ARCH_LAYOUT.x, basePortalY, ORIGIN_ARCH_LAYOUT.z),
    ORIGIN_ARCH_LAYOUT.rotationY,
    ORIGIN_ARCH_LAYOUT.scale,
    stoneTextures,
    0.4,
  );
  baseGroup.add(basePortal.group);

  const archFireOrbsMap = new Map<PortalDestination, ArchFireOrbsResult>();
  const islandPortals = new Map<IslandId, PortalInstance>();
  let island1: Island1BuildResult | null = null;
  let island2: Island2BuildResult | null = null;
  let island3: Island3BuildResult | null = null;
  let island4: Island4BuildResult | null = null;
  let summit: SummitBuildResult | null = null;

  const builtIslands = new Set<IslandId>();
  const islandGroupsMap = new Map<IslandId, THREE.Group>();
  const islandWorldPosMap = new Map<IslandId, THREE.Vector3>();
  const islandSnapshots: IslandTransformSnapshot[] = [];

  // Parsed GLB model prototypes stored once from the single bundle fetch for instant lazy construction
  const models = new Map<string, THREE.Group | null>();
  const glbMaterials = new Set<THREE.Material>();
  const glbGeometries = new Set<THREE.BufferGeometry>();
  const loadedAssets: string[] = [];
  const failedAssets: string[] = [];

  let archPrepared = false;
  let archProto: THREE.Group | null = null;

  let activeLocation: PortalDestination = 'base';
  let worldEntered = false;
  let modalOpen = false;
  let portalMenuOpen = false;
  let audioMuted = false;
  let finaleModeRevealAll = false;

  // Portal proximity & mist fade teleport state
  let portalPromptVisible = false;
  let portalReentryBlocked = false;
  let portalCooldown = 0;
  let teleportInProgress = false;
  let teleportPhase: 'idle' | 'out' | 'in' = 'idle';
  let teleportTimer = 0;
  let teleportTarget: PortalDestination = 'base';

  const trackResources = (obj: THREE.Object3D) => {
    obj.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const m = child as THREE.Mesh;
        glbGeometries.add(m.geometry);
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) glbMaterials.add(mat);
      }
    });
  };

  const sampleIslandContourY = (
    islandId: IslandId,
    wx: number,
    wz: number,
    useContourCheck: boolean,
  ): number | null => {
    const isl = getIslandById(islandId);
    const rx = isl.width * 0.5;
    const rz = isl.depth * 0.5;
    const grp = islandGroupsMap.get(islandId);
    const liveY = grp ? grp.position.y : isl.center[1];

    let lx = 0;
    let lz = 0;
    let rim = 1;
    let localTop = 0;

    if (islandId === 'research_runway') {
      ({ lx, lz } = worldToLocalXZ(isl, wx, wz));
      rim = sampleIsland1RimScale(Math.atan2(lz, lx), isl);
      localTop = sampleIsland1TopNoise(lx, lz, isl.seed);
    } else if (islandId === 'signal_spire') {
      ({ lx, lz } = worldToLocal2XZ(isl, wx, wz));
      rim = sampleIsland2RimScale(Math.atan2(lz, lx), isl);
      localTop = sampleIsland2TopHeight(lx, lz, isl.seed);
    } else if (islandId === 'archive_terrace') {
      ({ lx, lz } = worldToLocal3XZ(isl, wx, wz));
      rim = sampleIsland3RimScale(Math.atan2(lz, lx), isl);
      localTop = sampleIsland3TopHeight(lx, lz, isl.seed);
    } else if (islandId === 'foundry_shelf') {
      ({ lx, lz } = worldToLocal4XZ(isl, wx, wz));
      rim = sampleIsland4RimScale(Math.atan2(lz, lx), isl);
      localTop = sampleIsland4TopHeight(lx, lz, isl.seed);
    } else {
      ({ lx, lz } = worldToLocalSummitXZ(isl, wx, wz));
      rim = sampleSummitRimScale(Math.atan2(lz, lx), isl);
      localTop = sampleSummitTopHeight(lx, lz, isl.seed);
    }

    if (useContourCheck) {
      const normDist = Math.hypot(lx / Math.max(0.5, rx * rim), lz / Math.max(0.5, rz * rim));
      if (normDist > 1.04) return null;
    }
    return liveY + localTop;
  };

  const getIslandLocalToWorldXZ = (islandId: IslandId, lx: number, lz: number): [number, number] => {
    const isl = getIslandById(islandId);
    const c = Math.cos(isl.rotationY);
    const s = Math.sin(isl.rotationY);
    // Match Three.js Y-axis rotation: x' = x*cos + z*sin, z' = -x*sin + z*cos
    return [isl.center[0] + lx * c + lz * s, isl.center[2] - lx * s + lz * c];
  };

  const attachIslandArchAndOrbs = (
    islandId: IslandId,
    islGroup: THREE.Group,
    sampleH: (wx: number, wz: number) => number,
    worldToLocal: (wx: number, wy: number, wz: number) => THREE.Vector3,
  ) => {
    if (!archProto) return;
    const isl = getIslandById(islandId);
    const a = ISLAND_ARCHES.find((entry) => entry.islandId === islandId);
    if (!a) return;

    const clone = archProto.clone(true);
    clone.name = a.id;
    const cosR = Math.cos(a.rotationY);
    const sinR = Math.sin(a.rotationY);
    const halfSpan = 2.95 * a.scale[0];
    const halfDepth = 0.85 * a.scale[2];

    const hCenter = sampleH(a.x, a.z);
    const hLF = sampleH(a.x - cosR * halfSpan - sinR * halfDepth, a.z + sinR * halfSpan - cosR * halfDepth);
    const hRF = sampleH(a.x + cosR * halfSpan - sinR * halfDepth, a.z - sinR * halfSpan - cosR * halfDepth);
    const hLB = sampleH(a.x - cosR * halfSpan + sinR * halfDepth, a.z + sinR * halfSpan + cosR * halfDepth);
    const hRB = sampleH(a.x + cosR * halfSpan + sinR * halfDepth, a.z - sinR * halfSpan + cosR * halfDepth);
    const baseWorldY = Math.min(hCenter, hLF, hRF, hLB, hRB) - (a.sink ?? 0.14);

    const localPos = worldToLocal(a.x, baseWorldY, a.z);
    const localRotY = a.rotationY - isl.rotationY;
    clone.position.copy(localPos);
    clone.rotation.y = localRotY;
    clone.scale.set(...a.scale);
    clone.updateMatrix();
    clone.matrixAutoUpdate = false;
    islGroup.add(clone);

    const orbAnchor: ArchOrbAnchor = {
      id: a.id,
      x: localPos.x,
      baseY: localPos.y,
      z: localPos.z,
      rotationY: localRotY,
      scaleX: a.scale[0],
      scaleY: a.scale[1],
      parentGroup: islGroup,
    };
    const orbs = buildArchFireOrbs([orbAnchor], isSoftwareGl);
    islGroup.add(orbs.group);
    archFireOrbsMap.set(islandId, orbs);

    // Embed the shimmering mist portal FLUSH INSIDE this island's SAME existing arch (zero extra arches!)
    const embeddedPortal = portalFactory.buildEmbeddedArchPortal(
      islandId,
      localPos,
      localRotY,
      a.scale,
      stoneTextures,
      ISLAND_SPAWN_DEFS[islandId].seed,
      islGroup,
    );
    islGroup.add(embeddedPortal.group);
    islandPortals.set(islandId, embeddedPortal);
  };

  /** Lazily instantiates a floating island, its arch, fire orbs, and return Waystone mini-portal ONLY when needed. */
  const ensureIslandBuilt = (islandId: IslandId) => {
    if (builtIslands.has(islandId)) return;
    builtIslands.add(islandId);

    let grp: THREE.Group | null = null;
    let sampleH: ((wx: number, wz: number) => number) | null = null;
    let worldToLocal: ((wx: number, wy: number, wz: number) => THREE.Vector3) | null = null;

    if (islandId === 'research_runway') {
      island1 = buildIsland1(
        textures,
        {
          campusStone: models.get('campus_stone') ?? null,
          clientPillar: models.get('client_pillar') ?? null,
          taxiwaySlab: models.get('taxiway_marker_slab') ?? null,
          windVane: models.get('aviation_wind_vane') ?? null,
        },
        isSoftwareGl,
      );
      grp = island1.group;
      sampleH = island1.getSurfaceHeight;
      worldToLocal = island1.worldToLocal;
    } else if (islandId === 'signal_spire') {
      island2 = buildIsland2(
        textures,
        {
          relayTower: models.get('signal_relay_tower') ?? null,
          seenpingBeacon: models.get('seenping_beacon') ?? null,
          reddfindPedestal: models.get('reddfind_dish') ?? null,
          encryptedGate: models.get('encrypted_gate') ?? null,
        },
        isSoftwareGl,
      );
      grp = island2.group;
      sampleH = island2.getSurfaceHeight;
      worldToLocal = island2.worldToLocal;
    } else if (islandId === 'archive_terrace') {
      island3 = buildIsland3(
        textures,
        {
          brailleStele: models.get('braille_tactile_stele') ?? null,
          memoryLattice: models.get('memory_lattice_frame') ?? null,
          churnxPrism: models.get('churnx_prism') ?? null,
          sqlBridge: models.get('sql_bridge_span') ?? null,
        },
        isSoftwareGl,
      );
      grp = island3.group;
      sampleH = island3.getSurfaceHeight;
      worldToLocal = island3.worldToLocal;
    } else if (islandId === 'foundry_shelf') {
      island4 = buildIsland4(
        textures,
        {
          cveObelisk: models.get('cve_shield_obelisk') ?? null,
          trophyPlinth: models.get('qhills_trophy_plinth') ?? null,
          lensRig: models.get('creator_lens_rig') ?? null,
        },
        isSoftwareGl,
      );
      grp = island4.group;
      sampleH = island4.getSurfaceHeight;
      worldToLocal = island4.worldToLocal;
    } else {
      summit = buildSummit(
        textures,
        {
          monolith: models.get('summit_monolith') ?? null,
          resumeRelic: models.get('resume_relic') ?? null,
          certTablet: models.get('cert_tablet') ?? null,
          floorRing: models.get('summit_floor_ring') ?? null,
        },
        isSoftwareGl,
      );
      grp = summit.group;
      sampleH = summit.getSurfaceHeight;
      worldToLocal = summit.worldToLocal;
      // Sync any relics already collected before reaching the Summit
      if (collectibles) {
        summit.setRelicBoost(collectibles.getCollectedCount());
      }
      summit.setAudioMuted(audioMuted);
    }

    if (!grp || !sampleH || !worldToLocal) return;

    attachIslandArchAndOrbs(islandId, grp, sampleH, worldToLocal);

    grp.visible = true;
    scene.add(grp);
    islandGroupsMap.set(islandId, grp);
    islandWorldPosMap.set(islandId, grp.position);
    islandSnapshots.push({
      id: islandId,
      group: grp,
      basePos: grp.position.clone(),
      baseRot: grp.rotation.clone(),
    });
  };

  /** Updates active location while keeping Base Clearing, ALL floating islands, and Dragon visible together. */
  const applyLocationVisibility = (dest: PortalDestination) => {
    activeLocation = dest;
    finaleModeRevealAll = false;
    baseGroup.visible = true;

    for (const id of ALL_ISLAND_IDS) {
      const grp = islandGroupsMap.get(id);
      if (grp) grp.visible = true;
    }

    dragon.group.visible = true;
    callbacks.onActiveLocationChange?.(dest);
  };

  /** Builds any remaining unloaded islands and reveals the entire sky archipelago for the Dragon Finale. */
  const revealEntireWorldForFinale = () => {
    finaleModeRevealAll = true;
    for (const id of ALL_ISLAND_IDS) {
      ensureIslandBuilt(id);
      const grp = islandGroupsMap.get(id);
      if (grp) grp.visible = true;
    }
    baseGroup.visible = true;
    dragon.group.visible = true;
    centerShadowOn(0, 68, -32, 42);
  };

  const resetWorldVisibilityAfterFinale = () => {
    applyLocationVisibility('base');
    centerShadowOn(0, 3.2, 36.2, 28);
  };

  // Accurate top-surface support check strictly scoped to the active location (plus all islands during finale)
  const samplePlayerSupport = (x: number, y: number, z: number): SurfaceSupport | null => {
    let best: SurfaceSupport | null = null;
    const consider = (candY: number, islandId: IslandId | 'base') => {
      if (candY <= y + 1.45 && (!best || candY > best.y)) {
        best = { y: candY, islandId };
      }
    };

    if (activeLocation === 'base' || finaleModeRevealAll) {
      if (Math.hypot(x, z) < 68) {
        consider(terrain.getHeightAt(x, z), 'base');
      }
    }

    if (activeLocation !== 'base') {
      const iy = sampleIslandContourY(activeLocation, x, z, true);
      if (iy !== null) consider(iy, activeLocation);
    } else if (finaleModeRevealAll) {
      for (const id of ALL_ISLAND_IDS) {
        const iy = sampleIslandContourY(id, x, z, true);
        if (iy !== null) consider(iy, id);
      }
    }

    return best;
  };

  const resolvePlayerObstacles = (x: number, y: number, z: number, radius: number) => {
    if (activeLocation === 'summit_stone' || finaleModeRevealAll) {
      const summitIsl = getIslandById('summit_stone');
      if (y > summitIsl.center[1] - 1 && y < summitIsl.center[1] + 5) {
        const dx = x - summitIsl.center[0];
        const dz = z - summitIsl.center[2];
        const dist = Math.hypot(dx, dz);
        const minDist = 1.2 + radius;
        if (dist < minDist && dist > 0.001) {
          return {
            x: summitIsl.center[0] + (dx / dist) * minDist,
            z: summitIsl.center[2] + (dz / dist) * minDist,
          };
        }
      }
    }
    return { x, z };
  };

  // RESTORE & KEEP the articulated Minecraft-style Voxel Player
  const player = buildVoxelPlayer(renderer.domElement, {
    sampleSupport: samplePlayerSupport,
    resolveHorizontalObstacles: resolvePlayerObstacles,
    onRespawnFade: (opacity) => callbacks.onRespawnFade?.(opacity),
  });
  scene.add(player.root);

  let collectibles: CollectiblesController | null = null;
  let finale: DragonFinaleController | null = null;

  const torsoTmp = new THREE.Vector3();
  const clock = new THREE.Clock();
  let frameId = 0;
  let disposed = false;
  let fpsAccum = 0;
  let fpsFrames = 0;
  let currentFps = 60;
  let lastStatsEmit = 0;
  let lastTime = performance.now();

  const collectStats = (): SceneStats => ({
    fps: Math.round(currentFps),
    triangles: renderer.info.render.triangles,
    drawCalls: renderer.info.render.calls,
    activeLocation,
  });

  const syncPlayerControls = () => {
    const canMove =
      worldEntered &&
      !modalOpen &&
      !portalMenuOpen &&
      !teleportInProgress &&
      !(finale?.isActive() ?? false);
    player.setControlsEnabled(canMove);
  };

  const getSpawnForLocation = (dest: PortalDestination): { pos: Vec3Tuple; yaw: number } => {
    if (dest === 'base') {
      return { pos: [...SPAWN_CONFIG.position] as Vec3Tuple, yaw: 0 };
    }
    const def = ISLAND_SPAWN_DEFS[dest];
    const [sx, sz] = getIslandLocalToWorldXZ(dest, def.localSpawn[0], def.localSpawn[1]);
    const [lx, lz] = getIslandLocalToWorldXZ(dest, def.localLookAt[0], def.localLookAt[1]);
    const sy = (sampleIslandContourY(dest, sx, sz, false) ?? getIslandById(dest).center[1]) + 0.08;
    const facingYaw = yawFacingTarget(sx, sz, lx, lz);
    return { pos: [sx, sy, sz], yaw: facingYaw };
  };

  const setPortalPromptState = (vis: boolean) => {
    if (vis !== portalPromptVisible) {
      portalPromptVisible = vis;
      callbacks.onPortalPrompt?.(vis);
    }
  };

  const openPortalMenu = (open: boolean) => {
    if (finale?.isActive() || teleportInProgress) return;
    portalMenuOpen = open;
    if (!open) {
      portalCooldown = 1.4;
      portalReentryBlocked = true;
    } else {
      setPortalPromptState(false);
    }
    syncPlayerControls();
    callbacks.onPortalMenuToggle?.(open);
  };

  const performImmediateLocationSwitch = (dest: PortalDestination) => {
    if (dest !== 'base') {
      ensureIslandBuilt(dest);
    }
    applyLocationVisibility(dest);

    // Re-center tight ±28m shadow frustum directly onto the active island/base
    if (dest === 'base') {
      centerShadowOn(0, 3.2, 36.2, 28);
    } else {
      const isl = getIslandById(dest);
      centerShadowOn(isl.center[0], isl.center[1], isl.center[2], 26);
    }

    const { pos, yaw } = getSpawnForLocation(dest);
    player.teleportTo(pos, yaw, dest);
    player.update(0.016, clock.getElapsedTime(), camera, {
      driveCamera: true,
      finaleOverride: false,
      snapCamera: true,
    });
    portalCooldown = 1.6;
    portalReentryBlocked = true;
    setPortalPromptState(false);

    // Pre-clear hover/selection state across islands
    island1?.setHoveredLandmark(null);
    island2?.setHoveredLandmark(null);
    island3?.setHoveredLandmark(null);
    island4?.setHoveredLandmark(null);
    summit?.setHoveredLandmark(null);
    island1?.setSelectedLandmark(null);
    island2?.setSelectedLandmark(null);
    island3?.setSelectedLandmark(null);
    island4?.setSelectedLandmark(null);
    summit?.setSelectedLandmark(null);
  };

  /** Smooth 0.4s mist fade teleport between Base and any floating island. */
  const teleportToLocation = (dest: PortalDestination) => {
    if (finale?.isActive() || teleportInProgress) return;
    portalMenuOpen = false;
    callbacks.onPortalMenuToggle?.(false);
    modalOpen = false;
    callbacks.onCloseModal?.();
    setPortalPromptState(false);

    teleportInProgress = true;
    teleportTarget = dest;
    teleportPhase = 'out';
    teleportTimer = 0;
    syncPlayerControls();
  };

  const getActivePortal = (): PortalInstance | null => {
    if (activeLocation === 'base') return basePortal;
    return islandPortals.get(activeLocation) ?? null;
  };

  // Load single packed GLB bundle (1 HTTP request), build Base Origin Arch immediately, lazily keep rest cached!
  const loader = new GLTFLoader();
  const modelFiles = [
    { key: 'origin_arch', url: '/models/origin_arch.glb' },
    { key: 'stepping_slab', url: '/models/stepping_slab.glb' },
    { key: 'summit_monolith', url: '/models/summit_monolith.glb' },
    { key: 'campus_stone', url: '/models/campus_stone.glb' },
    { key: 'client_pillar', url: '/models/client_pillar.glb' },
    { key: 'taxiway_marker_slab', url: '/models/taxiway_marker_slab.glb' },
    { key: 'aviation_wind_vane', url: '/models/aviation_wind_vane.glb' },
    { key: 'signal_relay_tower', url: '/models/signal_relay_tower.glb' },
    { key: 'seenping_beacon', url: '/models/seenping_beacon.glb' },
    { key: 'reddfind_dish', url: '/models/reddfind_dish.glb' },
    { key: 'encrypted_gate', url: '/models/encrypted_gate.glb' },
    { key: 'braille_tactile_stele', url: '/models/braille_tactile_stele.glb' },
    { key: 'memory_lattice_frame', url: '/models/memory_lattice_frame.glb' },
    { key: 'churnx_prism', url: '/models/churnx_prism.glb' },
    { key: 'sql_bridge_span', url: '/models/sql_bridge_span.glb' },
    { key: 'cve_shield_obelisk', url: '/models/cve_shield_obelisk.glb' },
    { key: 'qhills_trophy_plinth', url: '/models/qhills_trophy_plinth.glb' },
    { key: 'creator_lens_rig', url: '/models/creator_lens_rig.glb' },
    { key: 'resume_relic', url: '/models/resume_relic.glb' },
    { key: 'cert_tablet', url: '/models/cert_tablet.glb' },
    { key: 'summit_floor_ring', url: '/models/summit_floor_ring.glb' },
  ];

  const delay = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

  const fetchGlbWithRetry = async (url: string, maxAttempts = 5): Promise<ArrayBuffer> => {
    let lastError: unknown = null;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      if (disposed) throw new Error('Scene disposed');
      try {
        const res = await fetch(url);
        if (res.ok) return await res.arrayBuffer();
        const isRetryable = res.status === 429 || res.status === 502 || res.status === 503 || res.status === 504;
        if (!isRetryable || attempt === maxAttempts - 1) {
          throw new Error(`HTTP ${res.status} loading ${url}`);
        }
        await delay(Math.min(4500, 450 * Math.pow(1.85, attempt) + Math.random() * 250));
      } catch (err) {
        lastError = err;
        if (attempt === maxAttempts - 1 || disposed) break;
        await delay(Math.min(4000, 400 * Math.pow(1.8, attempt) + Math.random() * 200));
      }
    }
    throw lastError ?? new Error(`Failed to fetch ${url}`);
  };

  let completedCount = 0;

  const parseGlbBuffer = async (buffer: ArrayBuffer, key: string): Promise<THREE.Group | null> => {
    try {
      if (disposed) return null;
      const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
        loader.parse(buffer, '', resolve, reject);
      });
      completedCount++;
      loadedAssets.push(`${key}.glb`);
      callbacks.onLoadProgress?.(completedCount, modelFiles.length, `${key}.glb`, completedCount / (modelFiles.length + 1));
      return gltf.scene;
    } catch (err) {
      completedCount++;
      failedAssets.push(`${key}.glb`);
      if (!disposed) {
        console.error(`[world] Failed to parse ${key}.glb:`, err);
        callbacks.onLoadProgress?.(completedCount, modelFiles.length, `${key}.glb`, completedCount / (modelFiles.length + 1));
      }
      return null;
    }
  };

  const bootWorld = async () => {
    callbacks.onLoadProgress?.(0, modelFiles.length, 'Waking basalt ridge...', 0.05);
    let bundleBuffer: ArrayBuffer | null = null;
    try {
      bundleBuffer = await fetchGlbWithRetry(WORLD_MODELS_BUNDLE_URL, 6);
    } catch (err) {
      console.warn('[world] Bundle fetch failed, falling back to sequential individual GLBs:', err);
    }

    if (disposed) return;

    if (bundleBuffer) {
      for (let i = 0; i < modelFiles.length; i++) {
        if (disposed) return;
        const key = modelFiles[i].key;
        const entry = WORLD_MODELS_MANIFEST[key];
        if (!entry) {
          completedCount++;
          failedAssets.push(`${key}.glb`);
          models.set(key, null);
          continue;
        }
        const slice = bundleBuffer.slice(entry.offset, entry.offset + entry.length);
        const parsed = await parseGlbBuffer(slice, key);
        models.set(key, parsed);
        if (parsed) trackResources(parsed);
      }
    } else {
      for (let i = 0; i < modelFiles.length; i++) {
        if (disposed) return;
        const { url, key } = modelFiles[i];
        try {
          const buffer = await fetchGlbWithRetry(url, 4);
          const parsed = await parseGlbBuffer(buffer, key);
          models.set(key, parsed);
          if (parsed) trackResources(parsed);
        } catch (err) {
          completedCount++;
          failedAssets.push(`${key}.glb`);
          models.set(key, null);
          if (!disposed) console.error(`[world] Failed to load ${url}:`, err);
        }
        await delay(80);
      }
    }

    if (disposed) return;

    // 1. Place Origin Arch + its two flame orbs framing the Base Portal
    const archScene = models.get('origin_arch') ?? null;
    if (archScene && !archPrepared) {
      archPrepared = true;
      prepareGlbMesh(archScene, stoneTextures, 0.88, 0.04, false);
      trackResources(archScene);
      archProto = archScene;

      const originWrapper = archScene.clone(true);
      originWrapper.name = 'origin_arch_instance';
      originWrapper.position.set(ORIGIN_ARCH_LAYOUT.x, basePortalY, ORIGIN_ARCH_LAYOUT.z);
      originWrapper.rotation.y = ORIGIN_ARCH_LAYOUT.rotationY;
      originWrapper.scale.set(...ORIGIN_ARCH_LAYOUT.scale);
      freezeStaticTransforms(originWrapper);
      originWrapper.updateMatrix();
      originWrapper.matrixAutoUpdate = false;
      baseGroup.add(originWrapper);

      const baseOrbs = buildArchFireOrbs(
        [
          {
            id: 'origin_arch',
            x: ORIGIN_ARCH_LAYOUT.x,
            baseY: basePortalY,
            z: ORIGIN_ARCH_LAYOUT.z,
            rotationY: ORIGIN_ARCH_LAYOUT.rotationY,
            scaleX: ORIGIN_ARCH_LAYOUT.scale[0],
            scaleY: ORIGIN_ARCH_LAYOUT.scale[1],
            parentGroup: baseGroup,
          },
        ],
        isSoftwareGl,
      );
      baseGroup.add(baseOrbs.group);
      archFireOrbsMap.set('base', baseOrbs);
    }

    // 2. Place only the 2 bare approach stones leading from Spawn directly into the Base Portal
    const slabScene = models.get('stepping_slab') ?? null;
    if (slabScene) {
      prepareGlbMesh(slabScene, stoneTextures, 0.89, 0.03, true);
      const slabPivot = new THREE.Group();
      slabPivot.add(slabScene);
      for (const g of GROUND_PATH_NODES) {
        if (g.id !== 'ground_c1' && g.id !== 'ground_c2') continue;
        const clone = slabPivot.clone(true);
        clone.name = g.id;
        const hy = terrain.getHeightAt(g.x, g.z);
        clone.position.set(g.x, hy + 0.14, g.z);
        clone.rotation.y = g.rotationY;
        clone.scale.set(0.98, 0.72, 0.94);
        freezeStaticTransforms(clone);
        clone.updateMatrix();
        clone.matrixAutoUpdate = false;
        baseGroup.add(clone);
      }
    }

    // 3. Build all 5 floating islands (each with its portal embedded inside its existing arch) so the whole archipelago is visible from any vantage point
    for (const id of ALL_ISLAND_IDS) {
      ensureIslandBuilt(id);
    }

    // 4. Build lightweight 5 Relic Stones controller (visible across the sky islands)
    collectibles = buildRelicCollectibles(
      (islandId, wx, wz) =>
        sampleIslandContourY(islandId, wx, wz, false) ?? getIslandById(islandId).center[1],
      (collectedIds, latest) => {
        summit?.setRelicBoost(collectedIds.length);
        callbacks.onCollectRelics?.(collectedIds, latest.name);
      },
    );
    collectibles.setAudioMuted(audioMuted);
    scene.add(collectibles.group);

    // 5. Bind Summit Dragon Finale to the EXISTING wingless dragon
    finale = createDragonFinale({
      scene,
      camera,
      renderer,
      fog,
      hemiLight,
      keyLight,
      skyUniforms: sky.uniforms,
      clouds,
      dragon,
      player,
      getIslandSnapshots: () => islandSnapshots,
      revealEntireWorld: () => revealEntireWorldForFinale(),
      resetWorldCulling: () => resetWorldVisibilityAfterFinale(),
      triggerDragonRoar: () => {
        dragonAudio.unlock();
        dragonAudio.triggerRoar(1.0);
      },
      onCloseModal: () => {
        modalOpen = false;
        callbacks.onCloseModal?.();
      },
      onEmberFlash: (op) => callbacks.onEmberFlash?.(op),
      onStormFade: (op) => callbacks.onStormFade?.(op),
      onShowEnding: (show) => callbacks.onFinaleEnding?.(show),
    });
    finale.setAudioMuted(audioMuted);

    // Seat voxel player at Base Spawn facing straight through Origin Arch & Base Portal toward the visible sky islands
    player.resetToSpawn();
    player.update(0.016, 0, camera, { driveCamera: true, finaleOverride: false, snapCamera: true });

    applyLocationVisibility('base');

    callbacks.onLoadProgress?.(modelFiles.length, modelFiles.length, 'Warming archipelago', 0.96);
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    renderer.render(scene, camera);
    callbacks.onLoadProgress?.(modelFiles.length, modelFiles.length, 'Ready', 1.0);
    if (failedAssets.length > 0) {
      callbacks.onError?.(`Failed to load model(s): ${failedAssets.join(', ')}`);
    }
    callbacks.onReady?.(collectStats());
  };

  void bootWorld();

  function afterDraw(cb: () => void) {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync !== 'function') {
      frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        frameId = window.setTimeout(cb, 80);
      }
    };
    frameId = window.setTimeout(poll, 5);
  }

  function animate() {
    if (disposed) return;

    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    const elapsed = clock.getElapsedTime();

    const finaleRunning = finale?.isActive() ?? false;

    // 0.4s mist fade teleport transition (200ms fade out -> switch -> 200ms fade in)
    if (teleportInProgress) {
      teleportTimer += dt;
      if (teleportPhase === 'out') {
        const p = Math.min(1, teleportTimer / 0.2);
        callbacks.onPortalFade?.(p);
        if (p >= 1) {
          performImmediateLocationSwitch(teleportTarget);
          teleportPhase = 'in';
          teleportTimer = 0;
        }
      } else if (teleportPhase === 'in') {
        const p = Math.min(1, teleportTimer / 0.2);
        callbacks.onPortalFade?.(1 - p);
        if (p >= 1) {
          callbacks.onPortalFade?.(0);
          teleportInProgress = false;
          teleportPhase = 'idle';
          syncPlayerControls();
        }
      }
    }

    // Update voxel player physics & third-person chase camera
    player.update(dt, elapsed, camera, {
      driveCamera: !finaleRunning,
      finaleOverride: finaleRunning,
    });

    // Portal proximity check against the active location's embedded arch portal (live worldCenter for bobbing islands)
    if (!finaleRunning && !teleportInProgress && worldEntered && !modalOpen && !portalMenuOpen) {
      if (portalCooldown > 0) portalCooldown = Math.max(0, portalCooldown - dt);
      const portal = getActivePortal();
      if (portal) {
        if (portal.parentGroup && portal.localCenter) {
          portal.worldCenter.copy(portal.localCenter);
          portal.parentGroup.localToWorld(portal.worldCenter);
        }
        const dist = Math.hypot(
          player.position.x - portal.worldCenter.x,
          player.position.z - portal.worldCenter.z,
        );
        const yDiff = Math.abs(player.position.y + 0.9 - portal.worldCenter.y);
        const near = dist <= portal.promptRadius && yDiff < 3.0;
        const inside = dist <= portal.enterRadius && yDiff < 2.4;

        setPortalPromptState(near);
        if (dist > portal.enterRadius + 0.75) {
          portalReentryBlocked = false;
        }
        if (inside && portalCooldown <= 0 && !portalReentryBlocked) {
          openPortalMenu(true);
        }
      } else {
        setPortalPromptState(false);
      }
    } else {
      setPortalPromptState(false);
    }

    // Keep the entire visible sky archipelago alive while keeping shadows tightly centered on the active location
    portalFactory.update(elapsed);
    clouds.update(elapsed);
    textures.waterNormal.offset.x = (elapsed * 0.012) % 1;
    textures.waterNormal.offset.y = (elapsed * 0.008) % 1;
    grass.update(elapsed);
    fires.update(elapsed);
    archFireOrbsMap.forEach((orbs) => orbs.update(elapsed));

    if (!finaleRunning) {
      island1?.update(elapsed);
      island2?.update(elapsed);
      island3?.update(elapsed);
      island4?.update(elapsed);
      summit?.update(elapsed, camera.position);
      dragon.update(elapsed);
    } else {
      summit?.setSelectedLandmark(null);
      finale?.update(dt, elapsed);
    }

    // Keep all Relic Stones visible across the archipelago
    if (collectibles && !finaleRunning) {
      player.getTorsoWorldPosition(torsoTmp);
      collectibles.update(
        dt,
        elapsed,
        torsoTmp,
        islandWorldPosMap,
        () => true,
      );
    }

    renderer.render(scene, camera);

    fpsAccum += dt;
    fpsFrames++;
    if (now - lastStatsEmit > 600) {
      if (fpsAccum > 0) currentFps = fpsFrames / fpsAccum;
      fpsAccum = 0;
      fpsFrames = 0;
      lastStatsEmit = now;
      callbacks.onStats?.(collectStats());
    }

    if (isSoftwareGl) {
      afterDraw(animate);
    } else {
      frameId = requestAnimationFrame(animate);
    }
  }

  const handleResize = () => {
    if (disposed) return;
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
  };
  window.addEventListener('resize', handleResize);

  const handleContextLost = (e: Event) => {
    e.preventDefault();
    callbacks.onError?.('WebGL context was lost. Reload or switch browser tab to restore rendering.');
  };
  renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

  // Active-island-only landmark raycasting (zero raycasts on base or hidden islands!)
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  let lastHoverCheck = 0;
  let downX = 0;
  let downY = 0;

  const getActiveInteractables = (): THREE.Object3D[] => {
    if (activeLocation === 'research_runway' && island1) return island1.interactables;
    if (activeLocation === 'signal_spire' && island2) return island2.interactables;
    if (activeLocation === 'archive_terrace' && island3) return island3.interactables;
    if (activeLocation === 'foundry_shelf' && island4) return island4.interactables;
    if (activeLocation === 'summit_stone' && summit) return summit.interactables;
    return [];
  };

  const pickLandmarkId = (clientX: number, clientY: number): string | null => {
    const targets = getActiveInteractables();
    if (targets.length === 0) return null;
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects(targets, true);
    for (const h of hits) {
      const id = h.object.userData?.landmarkId as string | undefined;
      if (id && getPortfolioLandmark(id)) return id;
    }
    return null;
  };

  const setActiveIslandHover = (id: string | null) => {
    if (activeLocation === 'research_runway') island1?.setHoveredLandmark(id);
    else if (activeLocation === 'signal_spire') island2?.setHoveredLandmark(id);
    else if (activeLocation === 'archive_terrace') island3?.setHoveredLandmark(id);
    else if (activeLocation === 'foundry_shelf') island4?.setHoveredLandmark(id);
    else if (activeLocation === 'summit_stone') summit?.setHoveredLandmark(id);
  };

  const setActiveIslandSelected = (id: string | null) => {
    if (activeLocation === 'research_runway') island1?.setSelectedLandmark(id);
    else if (activeLocation === 'signal_spire') island2?.setSelectedLandmark(id);
    else if (activeLocation === 'archive_terrace') island3?.setSelectedLandmark(id);
    else if (activeLocation === 'foundry_shelf') island4?.setSelectedLandmark(id);
    else if (activeLocation === 'summit_stone') summit?.setSelectedLandmark(id);
  };

  const handlePointerMove = (e: PointerEvent) => {
    if (portalMenuOpen || modalOpen || activeLocation === 'base') {
      renderer.domElement.style.cursor = 'grab';
      return;
    }
    const now = performance.now();
    if (now - lastHoverCheck < 65) return;
    lastHoverCheck = now;
    const id = pickLandmarkId(e.clientX, e.clientY);
    setActiveIslandHover(id);
    renderer.domElement.style.cursor = id ? 'pointer' : 'grab';
  };

  const unlockAllAudio = () => {
    dragonAudio.unlock();
    summit?.unlockAudio();
    player.unlockAudio();
    collectibles?.unlockAudio();
    finale?.unlockAudio();
  };

  const handlePointerDown = (e: PointerEvent) => {
    unlockAllAudio();
    downX = e.clientX;
    downY = e.clientY;
  };

  const handlePointerUp = (e: PointerEvent) => {
    if (e.button !== 0 || portalMenuOpen || (finale?.isActive() ?? false)) return;
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) return;
    const id = pickLandmarkId(e.clientX, e.clientY);
    if (id) {
      const data = getPortfolioLandmark(id) ?? null;
      setActiveIslandSelected(id);
      callbacks.onSelectLandmark?.(data);
    }
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    unlockAllAudio();
    if (!worldEntered || (finale?.isActive() ?? false)) return;

    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    if (e.code === 'KeyM' || e.code === 'Tab') {
      e.preventDefault();
      if (!modalOpen) {
        openPortalMenu(!portalMenuOpen);
      }
      return;
    }

    if (e.code === 'KeyE' && !modalOpen && !portalMenuOpen && portalPromptVisible) {
      e.preventDefault();
      openPortalMenu(true);
    }
  };

  window.addEventListener('keydown', handleKeyDown);
  renderer.domElement.style.cursor = 'grab';
  renderer.domElement.addEventListener('pointermove', handlePointerMove);
  renderer.domElement.addEventListener('pointerdown', handlePointerDown);
  renderer.domElement.addEventListener('pointerup', handlePointerUp);

  animate();

  return {
    enterWorld: () => {
      worldEntered = true;
      syncPlayerControls();
      unlockAllAudio();
    },
    teleportToLocation,
    setPortalMenuOpen: (open: boolean) => openPortalMenu(open),
    clearSelectedLandmark: () => {
      island1?.setSelectedLandmark(null);
      island2?.setSelectedLandmark(null);
      island3?.setSelectedLandmark(null);
      island4?.setSelectedLandmark(null);
      summit?.setSelectedLandmark(null);
    },
    setModalOpen: (open: boolean) => {
      modalOpen = open;
      syncPlayerControls();
    },
    setAudioMuted: (muted: boolean) => {
      audioMuted = muted;
      dragonAudio.setMuted(muted);
      summit?.setAudioMuted(muted);
      player.setAudioMuted(muted);
      collectibles?.setAudioMuted(muted);
      finale?.setAudioMuted(muted);
    },
    triggerResumeFinale: () => {
      portalMenuOpen = false;
      callbacks.onPortalMenuToggle?.(false);
      finale?.trigger();
    },
    replayClimb: () => {
      modalOpen = false;
      portalMenuOpen = false;
      callbacks.onPortalMenuToggle?.(false);
      collectibles?.reset();
      summit?.setRelicBoost(0);
      finale?.reset();
      worldEntered = true;
      syncPlayerControls();
    },
    downloadResumePdf: () => {
      triggerResumePdfDownload();
    },
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('keydown', handleKeyDown);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      player.dispose();
      collectibles?.dispose();
      finale?.dispose();
      sky.dispose();
      clouds.dispose();
      dragon.dispose();
      dragonAudio.dispose();
      terrain.dispose();
      island1?.dispose();
      island2?.dispose();
      island3?.dispose();
      island4?.dispose();
      summit?.dispose();
      grass.dispose();
      fires.dispose();
      archFireOrbsMap.forEach((o) => o.dispose());
      portalFactory.dispose();
      stoneTextures.albedoDetail.dispose();
      stoneTextures.roughnessMap.dispose();
      stoneTextures.bumpMap.dispose();
      textures.dispose();
      envTex.dispose();
      glbGeometries.forEach((g) => g.dispose());
      glbMaterials.forEach((m) => m.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
