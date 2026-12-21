import * as THREE from 'three';
import type { BasaltTextureSet } from './textures';
import type { IslandId, Vec3Tuple } from './worldLayout';

export interface PortalInstance {
  id: 'base' | IslandId;
  /** World-space position of portal center (computed live for moving floating islands). */
  worldCenter: THREE.Vector3;
  /** Local-space center offset inside parentGroup (when attached to a floating island). */
  localCenter?: THREE.Vector3;
  parentGroup?: THREE.Group;
  /** Trigger radius for auto-opening PortalMenu when walking through the arch opening. */
  enterRadius: number;
  /** Prompt radius when `[E] Enter Portal` hint appears. */
  promptRadius: number;
  group: THREE.Group;
}

const PORTAL_VERTEX_SHADER = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Lightweight swirling dark indigo-silver mist with faint warm-amber edge refraction (no post-processing bloom).
const PORTAL_FRAGMENT_SHADER = `
  uniform float uTime;
  uniform float uSeed;
  varying vec2 vUv;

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
      p *= 2.08;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 uv = vUv * 2.0 - 1.0;
    // Rounded monolithic doorway SDF matching the interior opening of origin_arch.glb
    vec2 p = vec2(uv.x * 1.0, uv.y * 0.88 + 0.04);
    float d = length(vec2(p.x, max(p.y, 0.0) * 1.02)) + step(p.y, 0.0) * (abs(p.x) - length(vec2(p.x, 0.0)));
    float rectEdge = max(abs(uv.x), abs(uv.y));
    float archMask = 1.0 - smoothstep(0.84, 1.0, mix(d, rectEdge, smoothstep(0.15, -0.35, uv.y)));
    if (archMask < 0.01) discard;

    float dist = length(uv * vec2(1.0, 0.82));
    float angle = atan(uv.y, uv.x);
    float swirl = angle + dist * 2.8 - uTime * 0.42 + uSeed;
    vec2 swirlUv = vec2(cos(swirl), sin(swirl)) * (dist * 1.65 + 0.25);

    float mistA = fbm(swirlUv * 2.2 + vec2(uTime * 0.14, -uTime * 0.1));
    float mistB = fbm(uv * 3.1 - vec2(-uTime * 0.08, uTime * 0.16) + uSeed);
    float swirlBand = smoothstep(0.28, 0.86, mistA * 0.65 + mistB * 0.35);

    vec3 deepIndigo = vec3(0.06, 0.08, 0.14);
    vec3 slateMist = vec3(0.20, 0.26, 0.36);
    vec3 silverCore = vec3(0.56, 0.64, 0.74);
    vec3 amberEdge = vec3(0.82, 0.44, 0.20);

    vec3 col = mix(deepIndigo, slateMist, swirlBand);
    float coreGlow = smoothstep(0.68, 0.05, dist) * (0.45 + 0.55 * mistA);
    col = mix(col, silverCore, coreGlow * 0.62);

    // Faint warm-amber rim refraction clinging tightly to inner basalt lip
    float rim = smoothstep(0.62, 0.92, mix(d, rectEdge, smoothstep(0.15, -0.35, uv.y)));
    float rimFlicker = 0.78 + 0.22 * sin(uTime * 2.1 + angle * 3.0 + uSeed);
    col = mix(col, amberEdge, rim * rimFlicker * (0.34 + 0.32 * mistB));

    float alpha = archMask * (0.76 + 0.2 * rim);
    gl_FragColor = vec4(col, alpha);
  }
`;

export function createPortalMaterialFactory() {
  const sharedMats: THREE.ShaderMaterial[] = [];
  const sharedGeos: THREE.BufferGeometry[] = [];
  const sharedStoneMats: THREE.MeshStandardMaterial[] = [];

  const getStoneMat = (textures: BasaltTextureSet): THREE.MeshStandardMaterial => {
    if (sharedStoneMats.length === 0) {
      sharedStoneMats.push(
        new THREE.MeshStandardMaterial({
          color: '#2e3236',
          map: textures.albedoDetail,
          roughnessMap: textures.roughnessMap,
          bumpMap: textures.bumpMap,
          bumpScale: 0.08,
          roughness: 0.9,
          metalness: 0.06,
        }),
      );
    }
    return sharedStoneMats[0];
  };

  const getDarkSteelMat = (): THREE.MeshStandardMaterial => {
    if (sharedStoneMats.length < 2) {
      sharedStoneMats.push(
        new THREE.MeshStandardMaterial({
          color: '#23262a',
          roughness: 0.42,
          metalness: 0.82,
        }),
      );
    }
    return sharedStoneMats[1];
  };

  const makeShaderMat = (seed: number): THREE.ShaderMaterial => {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSeed: { value: seed },
      },
      vertexShader: PORTAL_VERTEX_SHADER,
      fragmentShader: PORTAL_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    sharedMats.push(mat);
    return mat;
  };

  /**
   * Builds a swirling mist portal fitted FLUSH INSIDE an existing `origin_arch.glb` instance
   * (zero extra stone pillars or duplicate arches). Uses the arch's exact transform & scale.
   */
  const buildEmbeddedArchPortal = (
    id: 'base' | IslandId,
    pos: THREE.Vector3,
    rotationY: number,
    archScale: Vec3Tuple,
    textures: BasaltTextureSet,
    seed: number,
    parentGroup?: THREE.Group,
  ): PortalInstance => {
    const group = new THREE.Group();
    group.name = `embedded_arch_portal_${id}`;
    group.position.copy(pos);
    group.rotation.y = rotationY;
    group.scale.set(archScale[0], archScale[1], archScale[2]);

    const stoneMat = getStoneMat(textures);
    const steelMat = getDarkSteelMat();
    const portalMat = makeShaderMat(seed);

    // Unscaled origin_arch.glb opening dimensions (scaled automatically via group.scale)
    const openW = 3.2;
    const openH = 4.0;

    // Low threshold sill flush inside the arch floor
    const plinthGeo = new THREE.BoxGeometry(openW + 0.9, 0.36, 1.15);
    const plinth = new THREE.Mesh(plinthGeo, stoneMat);
    plinth.position.y = 0.08;
    plinth.receiveShadow = true;
    plinth.castShadow = false;
    group.add(plinth);
    sharedGeos.push(plinthGeo);

    // Slim recessed oxidized dark-steel jamb strips nested inside the existing stone piers
    const jambGeo = new THREE.BoxGeometry(0.16, openH + 0.08, 0.34);
    const leftJamb = new THREE.Mesh(jambGeo, steelMat);
    leftJamb.position.set(-openW * 0.5 - 0.04, openH * 0.5 + 0.22, 0);
    leftJamb.castShadow = false;
    leftJamb.receiveShadow = true;
    const rightJamb = new THREE.Mesh(jambGeo, steelMat);
    rightJamb.position.set(openW * 0.5 + 0.04, openH * 0.5 + 0.22, 0);
    rightJamb.castShadow = false;
    rightJamb.receiveShadow = true;
    group.add(leftJamb, rightJamb);
    sharedGeos.push(jambGeo);

    // Swirling indigo-silver + warm-amber mist curtain filling the existing arch opening
    const planeGeo = new THREE.PlaneGeometry(openW, openH, 1, 1);
    const veil = new THREE.Mesh(planeGeo, portalMat);
    veil.position.set(0, openH * 0.5 + 0.22, 0);
    veil.castShadow = false;
    veil.receiveShadow = false;
    group.add(veil);
    sharedGeos.push(planeGeo);

    // Soft warm-amber rim bounce light (no shadow map)
    const light = new THREE.PointLight('#c9874e', id === 'base' ? 2.4 : 1.75, id === 'base' ? 7.5 : 5.6, 2);
    light.position.set(0, 1.5, 0.85);
    light.castShadow = false;
    group.add(light);

    group.updateMatrix();
    group.matrixAutoUpdate = false;

    const sx = Math.max(0.54, archScale[0]);
    const localCenter = new THREE.Vector3(pos.x, pos.y + 1.2 * archScale[1], pos.z);
    const worldCenter = localCenter.clone();
    if (parentGroup) {
      parentGroup.updateMatrixWorld(true);
      parentGroup.localToWorld(worldCenter);
    }

    return {
      id,
      worldCenter,
      localCenter: parentGroup ? localCenter : undefined,
      parentGroup,
      enterRadius: Math.max(1.25, 1.8 * sx),
      promptRadius: Math.max(2.75, 3.85 * sx),
      group,
    };
  };

  return {
    buildEmbeddedArchPortal,
    update: (elapsed: number) => {
      for (const m of sharedMats) {
        m.uniforms.uTime.value = elapsed;
      }
    },
    dispose: () => {
      sharedMats.forEach((m) => m.dispose());
      sharedGeos.forEach((g) => g.dispose());
      sharedStoneMats.forEach((m) => m.dispose());
    },
  };
}
