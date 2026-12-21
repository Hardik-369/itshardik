import * as THREE from 'three';
import { FIRE_SITES, type FireSiteLayout } from './worldLayout';
import type { BasaltTextureSet } from './textures';

export interface ArchOrbAnchor {
  id: string;
  x: number;
  baseY: number;
  z: number;
  rotationY: number;
  scaleX: number;
  scaleY: number;
  parentGroup?: THREE.Group;
}

export interface FireBraziersResult {
  group: THREE.Group;
  update: (elapsed: number) => void;
  dispose: () => void;
}

export interface ArchFireOrbsResult {
  group: THREE.Group;
  update: (elapsed: number) => void;
  dispose: () => void;
}

/**
 * Generates realistic multi-part basalt fire braziers and stone campfire hearth
 * flanking the starting Origin Arch clearing, with GLSL flames, rising sparks,
 * and warm flickering bounce lights.
 */
export function buildStartingFires(
  getTerrainHeight: (x: number, z: number) => number,
  textures: BasaltTextureSet,
  isSoftwareGl: boolean,
): FireBraziersResult {
  const group = new THREE.Group();
  group.name = 'starting_fire_braziers';

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const stoneMat = new THREE.MeshStandardMaterial({
    color: '#343638',
    map: textures.albedoDetail,
    roughnessMap: textures.roughnessMap,
    bumpMap: textures.bumpMap,
    bumpScale: 0.08,
    roughness: 0.92,
    metalness: 0.03,
  });

  const ironMat = new THREE.MeshStandardMaterial({
    color: '#222426',
    roughness: 0.44,
    metalness: 0.85,
  });

  const charMat = new THREE.MeshStandardMaterial({
    color: '#1b1816',
    roughness: 0.96,
    metalness: 0.0,
    emissive: new THREE.Color('#ff5514'),
    emissiveIntensity: 0.75,
  });

  mats.push(stoneMat, ironMat, charMat);

  const timeUniform = { value: 0 };
  const flameMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: timeUniform,
    },
    vertexShader: `
      varying vec2 vUv;
      uniform float uTime;
      void main() {
        vUv = uv;
        vec3 p = position;
        float h = clamp(uv.y, 0.0, 1.0);
        float wobble = sin(uTime * 7.2 + position.x * 5.0 + h * 4.5) * 0.055 * h * h
                     + cos(uTime * 11.3 + position.z * 6.0 + h * 6.0) * 0.03 * h;
        p.x += wobble + 0.045 * h * h;
        p.z += cos(uTime * 6.1 + h * 4.2) * 0.035 * h * h;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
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
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.1;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec2 uv = vUv;
        float x = (uv.x - 0.5) * 2.0;
        float y = uv.y;

        float width = mix(0.95, 0.06, pow(y, 0.72));
        float n = fbm(vec2(x * 2.1, y * 2.8 - uTime * 3.1));
        float flameEdge = 1.0 - smoothstep(width * 0.35, width * 1.05, abs(x) + (n - 0.5) * 0.48 * (0.35 + y));
        float verticalFade = smoothstep(0.0, 0.14, y) * (1.0 - smoothstep(0.45, 0.98, y + (n - 0.5) * 0.38));
        float shape = flameEdge * verticalFade;
        if (shape < 0.02) discard;

        vec3 outer = vec3(0.92, 0.22, 0.03);
        vec3 mid = vec3(1.0, 0.56, 0.12);
        vec3 core = vec3(1.0, 0.92, 0.64);
        float coreMask = smoothstep(0.28, 0.85, shape * (1.0 - y * 0.42));
        vec3 col = mix(outer, mid, smoothstep(0.12, 0.6, shape));
        col = mix(col, core, coreMask);

        gl_FragColor = vec4(col * 1.45, shape * 0.92);
      }
    `,
  });
  mats.push(flameMat);

  const plinthGeo = new THREE.CylinderGeometry(0.42, 0.52, 0.26, 8);
  const stemGeo = new THREE.CylinderGeometry(0.26, 0.36, 0.68, 8);
  const bowlGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.26, 0.02),
      new THREE.Vector2(0.48, 0.18),
      new THREE.Vector2(0.56, 0.36),
      new THREE.Vector2(0.48, 0.40),
      new THREE.Vector2(0.36, 0.18),
      new THREE.Vector2(0.0, 0.16),
    ],
    10,
  );
  const ironBandGeo = new THREE.TorusGeometry(0.51, 0.032, 6, 12);
  ironBandGeo.rotateX(Math.PI / 2);
  const emberBedGeo = new THREE.CylinderGeometry(0.38, 0.22, 0.16, 8);
  const logGeo = new THREE.CylinderGeometry(0.06, 0.075, 0.58, 6);
  const ringStoneGeo = new THREE.DodecahedronGeometry(0.22, 0);
  const flameSheetGeo = new THREE.PlaneGeometry(0.86, 1.38, 4, 8);
  flameSheetGeo.translate(0, 0.62, 0);
  const glowHaloGeo = new THREE.CircleGeometry(0.65, 16);
  glowHaloGeo.rotateX(-Math.PI / 2);
  geos.push(plinthGeo, stemGeo, bowlGeo, ironBandGeo, emberBedGeo, logGeo, ringStoneGeo, flameSheetGeo, glowHaloGeo);

  const glowHaloMat = new THREE.MeshBasicMaterial({
    color: '#ff6e1f',
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  mats.push(glowHaloMat);

  interface FlickerLight {
    light: THREE.PointLight;
    baseIntensity: number;
    phase: number;
  }
  const flickerLights: FlickerLight[] = [];

  const sparksPerSite = 14;
  const totalSparks = FIRE_SITES.length * sparksPerSite;
  const sparkPos = new Float32Array(totalSparks * 3);
  const sparkOrigin = new Float32Array(totalSparks * 3);
  const sparkMeta = new Float32Array(totalSparks * 3);
  let sparkCursor = 0;

  const addFlameCluster = (parent: THREE.Group, yBase: number, scale: number) => {
    const flameGroup = new THREE.Group();
    flameGroup.position.y = yBase;
    flameGroup.scale.setScalar(scale);

    for (let i = 0; i < 3; i++) {
      const sheet = new THREE.Mesh(flameSheetGeo, flameMat);
      sheet.rotation.y = (i / 3) * Math.PI + 0.22;
      sheet.scale.set(0.86 + (i % 2) * 0.22, 0.88 + (i % 2) * 0.26, 1);
      flameGroup.add(sheet);
    }

    const innerSheet = new THREE.Mesh(flameSheetGeo, flameMat);
    innerSheet.rotation.y = Math.PI * 0.15;
    innerSheet.scale.set(0.58, 1.18, 0.58);
    flameGroup.add(innerSheet);

    parent.add(flameGroup);
  };

  FIRE_SITES.forEach((site: FireSiteLayout, idx: number) => {
    const root = new THREE.Group();
    root.name = site.id;
    const groundY = getTerrainHeight(site.x, site.z) - 0.05;
    root.position.set(site.x, groundY, site.z);
    root.scale.setScalar(site.scale);

    let flameHeightOffset = 0.4;

    if (site.kind === 'brazier') {
      const plinth = new THREE.Mesh(plinthGeo, stoneMat);
      plinth.position.y = 0.13;
      plinth.castShadow = true;
      plinth.receiveShadow = true;
      root.add(plinth);

      const stem = new THREE.Mesh(stemGeo, stoneMat);
      stem.position.y = 0.6;
      stem.castShadow = true;
      stem.receiveShadow = true;
      root.add(stem);

      const bowl = new THREE.Mesh(bowlGeo, stoneMat);
      bowl.position.y = 0.9;
      bowl.castShadow = true;
      bowl.receiveShadow = true;
      root.add(bowl);

      const band = new THREE.Mesh(ironBandGeo, ironMat);
      band.position.y = 1.2;
      root.add(band);

      const embers = new THREE.Mesh(emberBedGeo, charMat);
      embers.position.y = 1.12;
      root.add(embers);

      for (let l = 0; l < 3; l++) {
        const log = new THREE.Mesh(logGeo, charMat);
        log.position.set(0, 1.18, 0);
        log.rotation.set(0.85, (l * Math.PI * 2) / 3 + 0.3, 0.18);
        root.add(log);
      }

      flameHeightOffset = 1.12;
      addFlameCluster(root, flameHeightOffset, 0.92);
    } else {
      const stoneCount = 10;
      for (let s = 0; s < stoneCount; s++) {
        const ang = (s / stoneCount) * Math.PI * 2;
        const stone = new THREE.Mesh(ringStoneGeo, stoneMat);
        stone.position.set(Math.cos(ang) * 0.72, 0.08, Math.sin(ang) * 0.72);
        stone.rotation.set(s * 0.7, ang, s * 0.4);
        stone.scale.set(1.15, 0.72, 0.95);
        stone.castShadow = true;
        stone.receiveShadow = true;
        root.add(stone);
      }

      const embers = new THREE.Mesh(emberBedGeo, charMat);
      embers.scale.set(1.48, 0.78, 1.48);
      embers.position.y = 0.09;
      root.add(embers);

      for (let l = 0; l < 4; l++) {
        const log = new THREE.Mesh(logGeo, charMat);
        log.scale.set(1.05, 1.32, 1.05);
        log.position.set(0, 0.24, 0);
        log.rotation.set(0.95, (l * Math.PI) / 2 + 0.25, 0.2);
        root.add(log);
      }

      const halo = new THREE.Mesh(glowHaloGeo, glowHaloMat);
      halo.position.y = 0.08;
      halo.scale.setScalar(1.85);
      root.add(halo);

      flameHeightOffset = 0.14;
      addFlameCluster(root, flameHeightOffset, 1.18);
    }

    const light = new THREE.PointLight('#ff9a3d', site.lightIntensity, 16, 1.7);
    light.position.set(0, flameHeightOffset + 0.95, 0);
    light.castShadow = false;
    root.add(light);
    flickerLights.push({ light, baseIntensity: site.lightIntensity, phase: idx * 1.9 + 0.4 });

    group.add(root);

    const worldFlameY = groundY + (flameHeightOffset + 0.25) * site.scale;
    for (let k = 0; k < sparksPerSite; k++) {
      const a = k * 2.399 + idx * 1.1;
      const rad = 0.06 + ((k * 0.17) % 0.28) * site.scale;
      sparkOrigin[sparkCursor * 3] = site.x + Math.cos(a) * rad;
      sparkOrigin[sparkCursor * 3 + 1] = worldFlameY;
      sparkOrigin[sparkCursor * 3 + 2] = site.z + Math.sin(a) * rad;

      sparkPos[sparkCursor * 3] = sparkOrigin[sparkCursor * 3];
      sparkPos[sparkCursor * 3 + 1] = worldFlameY + (k / sparksPerSite) * 2.4;
      sparkPos[sparkCursor * 3 + 2] = sparkOrigin[sparkCursor * 3 + 2];

      sparkMeta[sparkCursor * 3] = 0.55 + ((k * 37) % 100) / 115;
      sparkMeta[sparkCursor * 3 + 1] = k / sparksPerSite + idx * 0.27;
      sparkMeta[sparkCursor * 3 + 2] = 0.08 + ((k * 13) % 10) * 0.016;
      sparkCursor++;
    }
  });

  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  geos.push(sparkGeo);

  const sparkMat = new THREE.PointsMaterial({
    color: '#ffba59',
    size: isSoftwareGl ? 0.11 : 0.095,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  mats.push(sparkMat);

  const sparks = new THREE.Points(sparkGeo, sparkMat);
  sparks.name = 'fire_rising_embers';
  group.add(sparks);

  const update = (elapsed: number) => {
    timeUniform.value = elapsed;
    charMat.emissiveIntensity = 0.68 + Math.sin(elapsed * 8.4) * 0.14 + Math.cos(elapsed * 13.7) * 0.08;

    for (const fl of flickerLights) {
      const f =
        Math.sin(elapsed * 7.6 + fl.phase) * 0.13 +
        Math.sin(elapsed * 14.3 + fl.phase * 1.7) * 0.08 +
        Math.cos(elapsed * 21.1 + fl.phase * 0.6) * 0.04;
      fl.light.intensity = fl.baseIntensity * (1.0 + f);
    }

    const posAttr = sparkGeo.attributes.position as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    for (let i = 0; i < totalSparks; i++) {
      const speed = sparkMeta[i * 3];
      const phase = sparkMeta[i * 3 + 1];
      const drift = sparkMeta[i * 3 + 2];
      const cycle = (elapsed * speed * 0.42 + phase) % 1.0;

      arr[i * 3] = sparkOrigin[i * 3] + Math.sin(elapsed * 2.1 + phase * 8.0) * drift * cycle + cycle * 0.22;
      arr[i * 3 + 1] = sparkOrigin[i * 3 + 1] + cycle * 2.65;
      arr[i * 3 + 2] = sparkOrigin[i * 3 + 2] + Math.cos(elapsed * 1.8 + phase * 6.0) * drift * cycle;
    }
    posAttr.needsUpdate = true;
  };

  return {
    group,
    update,
    dispose: () => {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
    },
  };
}

/**
 * Places two small floating fire balls symmetrically flanking EVERY arch in the world
 * (base Origin Arch + the single gateway arch on each of the 5 floating stones).
 * Each orb has a hot amber core, animated GLSL fire corona, soft outer glow halo,
 * drifting embers, and a warm flickering point light that illuminates the basalt piers.
 */
export function buildArchFireOrbs(
  arches: ArchOrbAnchor[],
  isSoftwareGl: boolean,
): ArchFireOrbsResult {
  const group = new THREE.Group();
  group.name = 'arch_floating_fire_orbs';

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const timeUniform = { value: 0 };

  const coreGeo = new THREE.SphereGeometry(0.19, 18, 14);
  const coronaGeo = new THREE.SphereGeometry(0.32, 20, 16);
  const haloGeo = new THREE.SphereGeometry(0.56, 16, 12);
  geos.push(coreGeo, coronaGeo, haloGeo);

  // Inner molten amber heart
  const coreMat = new THREE.MeshBasicMaterial({
    color: '#ffe399',
  });

  // Animated turbulent fire corona shell around each floating orb
  const coronaMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: timeUniform,
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      uniform float uTime;
      void main() {
        vLocalPos = position;
        // Subtle animated liquid-fire surface ripple
        float ripple = sin(position.x * 12.0 + uTime * 6.5) * 0.032
                     + cos(position.y * 10.0 - uTime * 7.8) * 0.038
                     + sin(position.z * 11.0 + uTime * 5.4) * 0.028;
        vec3 displaced = position + normal * ripple;
        vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;

      float hash(vec3 p) {
        return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453);
      }
      float noise3(vec3 p) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float n000 = hash(i);
        float n100 = hash(i + vec3(1.0, 0.0, 0.0));
        float n010 = hash(i + vec3(0.0, 1.0, 0.0));
        float n110 = hash(i + vec3(1.0, 1.0, 0.0));
        float n001 = hash(i + vec3(0.0, 0.0, 1.0));
        float n101 = hash(i + vec3(1.0, 0.0, 1.0));
        float n011 = hash(i + vec3(0.0, 1.0, 1.0));
        float n111 = hash(i + vec3(1.0, 1.0, 1.0));
        return mix(
          mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
          mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
          f.z
        );
      }

      void main() {
        float ndotv = clamp(dot(normalize(vNormal), normalize(vViewDir)), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, 1.6);
        float n = noise3(vLocalPos * 9.5 + vec3(0.0, -uTime * 3.8, uTime * 0.9));
        float n2 = noise3(vLocalPos * 16.0 + vec3(uTime * 1.4, -uTime * 5.2, 0.0));
        float flame = smoothstep(0.18, 0.88, n * 0.65 + n2 * 0.35 + (1.0 - fresnel) * 0.32);

        vec3 ember = vec3(0.95, 0.24, 0.04);
        vec3 amber = vec3(1.0, 0.58, 0.14);
        vec3 gold = vec3(1.0, 0.92, 0.58);
        vec3 col = mix(ember, amber, flame);
        col = mix(col, gold, smoothstep(0.68, 0.95, flame));

        float alpha = flame * (0.62 + ndotv * 0.38);
        gl_FragColor = vec4(col * 1.5, alpha);
      }
    `,
  });

  // Soft outer warm glow halo
  const haloMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
    uniforms: {},
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float rim = clamp(dot(normalize(-vNormal), normalize(vViewDir)), 0.0, 1.0);
        float glow = pow(rim, 2.8) * 0.42;
        gl_FragColor = vec4(1.0, 0.46, 0.12, glow);
      }
    `,
  });

  mats.push(coreMat, coronaMat, haloMat);

  interface OrbEntry {
    meshGroup: THREE.Group;
    basePos: THREE.Vector3;
    phase: number;
    light: THREE.PointLight;
    baseLight: number;
    sparksAttr: THREE.BufferAttribute;
    sparkPhases: Float32Array;
  }
  const orbs: OrbEntry[] = [];

  const sparkMat = new THREE.PointsMaterial({
    color: '#ffc66b',
    size: isSoftwareGl ? 0.085 : 0.072,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  mats.push(sparkMat);

  const sparksPerOrb = 6;

  arches.forEach((arch, aIdx) => {
    const parent = arch.parentGroup ?? group;
    const sideOffset = 3.22 * arch.scaleX;
    const hoverHeight = arch.baseY + 3.65 * arch.scaleY;
    const cosR = Math.cos(arch.rotationY);
    const sinR = Math.sin(arch.rotationY);
    const orbScale = Math.max(0.76, arch.scaleX * 1.05);

    const sides = [-1, 1];
    for (const s of sides) {
      const ox = arch.x + cosR * sideOffset * s;
      const oz = arch.z - sinR * sideOffset * s;

      const orbGroup = new THREE.Group();
      orbGroup.name = `${arch.id}_fireball_${s < 0 ? 'left' : 'right'}`;
      orbGroup.position.set(ox, hoverHeight, oz);
      orbGroup.scale.setScalar(orbScale);

      const core = new THREE.Mesh(coreGeo, coreMat);
      const corona = new THREE.Mesh(coronaGeo, coronaMat);
      const halo = new THREE.Mesh(haloGeo, haloMat);
      orbGroup.add(core, corona, halo);

      const lightIntensity = 15 * orbScale;
      const light = new THREE.PointLight('#ff8f33', lightIntensity, 12, 1.65);
      light.castShadow = false;
      orbGroup.add(light);

      // Local rising ember motes inside each orb so they move rigidly with any floating island
      const localPos = new Float32Array(sparksPerOrb * 3);
      const localPhases = new Float32Array(sparksPerOrb);
      const phase = aIdx * 1.65 + (s > 0 ? 2.1 : 0.3);
      for (let k = 0; k < sparksPerOrb; k++) {
        localPhases[k] = phase + k / sparksPerOrb;
      }
      const localGeo = new THREE.BufferGeometry();
      const sparksAttr = new THREE.BufferAttribute(localPos, 3);
      localGeo.setAttribute('position', sparksAttr);
      geos.push(localGeo);
      const localSparks = new THREE.Points(localGeo, sparkMat);
      orbGroup.add(localSparks);

      parent.add(orbGroup);
      orbs.push({
        meshGroup: orbGroup,
        basePos: new THREE.Vector3(ox, hoverHeight, oz),
        phase,
        light,
        baseLight: lightIntensity,
        sparksAttr,
        sparkPhases: localPhases,
      });
    }
  });

  const update = (elapsed: number) => {
    timeUniform.value = elapsed;

    for (const orb of orbs) {
      const bobY = Math.sin(elapsed * 2.1 + orb.phase) * 0.24;
      const swayX = Math.cos(elapsed * 1.35 + orb.phase) * 0.08;
      const swayZ = Math.sin(elapsed * 1.15 + orb.phase * 0.7) * 0.08;
      orb.meshGroup.position.set(orb.basePos.x + swayX, orb.basePos.y + bobY, orb.basePos.z + swayZ);

      const pulse = 0.94 + Math.sin(elapsed * 8.1 + orb.phase) * 0.06 + Math.cos(elapsed * 13.4 + orb.phase) * 0.04;
      orb.light.intensity = orb.baseLight * (0.9 + Math.sin(elapsed * 6.8 + orb.phase) * 0.16);
      orb.meshGroup.children[1].scale.setScalar(pulse);

      const arr = orb.sparksAttr.array as Float32Array;
      for (let k = 0; k < orb.sparkPhases.length; k++) {
        const p = orb.sparkPhases[k];
        const cycle = (elapsed * 0.55 + p) % 1.0;
        arr[k * 3] = Math.sin(elapsed * 3.0 + p * 12.0) * (0.14 + cycle * 0.24);
        arr[k * 3 + 1] = cycle * 1.35 - 0.12;
        arr[k * 3 + 2] = Math.cos(elapsed * 2.6 + p * 10.0) * (0.14 + cycle * 0.24);
      }
      orb.sparksAttr.needsUpdate = true;
    }
  };

  return {
    group,
    update,
    dispose: () => {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
    },
  };
}
