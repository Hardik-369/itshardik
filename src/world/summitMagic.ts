import * as THREE from 'three';
import { mulberry32 } from './noise';

export interface SummitMagicResult {
  group: THREE.Group;
  relicGroup: THREE.Group;
  update: (elapsed: number, cameraWorldPos: THREE.Vector3, summitCenterWorld: THREE.Vector3) => void;
  setActiveState: (hovered: boolean, selected: boolean) => void;
  setRelicBoost: (collectedCount: number) => void;
  setAudioMuted: (muted: boolean) => void;
  unlockAudio: () => void;
  dispose: () => void;
}

function createSoftMoteTexture(): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, 'rgba(255, 240, 212, 0.95)');
  g.addColorStop(0.35, 'rgba(226, 206, 174, 0.45)');
  g.addColorStop(1.0, 'rgba(200, 185, 160, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function createHaloMistTexture(): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const cx = size / 2;
  const g = ctx.createRadialGradient(cx, cx, size * 0.24, cx, cx, size * 0.5);
  g.addColorStop(0.0, 'rgba(195, 208, 218, 0.0)');
  g.addColorStop(0.36, 'rgba(208, 218, 226, 0.26)');
  g.addColorStop(0.62, 'rgba(192, 204, 214, 0.14)');
  g.addColorStop(1.0, 'rgba(184, 194, 200, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Quiet procedural Web Audio highland wind + warm harmonic drone chord (D2 / A2 / E3)
 * that swells gently when inspecting near the Summit dais. Zero external audio files.
 */
function createSummitAudio() {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let muted = false;
  let disposed = false;
  let started = false;

  const start = () => {
    if (disposed || started) return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    try {
      ctx = new AudioCtx();
    } catch {
      return;
    }
    started = true;

    master = ctx.createGain();
    master.gain.value = 0.0;
    master.connect(ctx.destination);

    // Soft filtered pink-ish highland wind bed
    const len = ctx.sampleRate * 4;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + w * 0.029;
      b1 = 0.985 * b1 + w * 0.032;
      b2 = 0.95 * b2 + w * 0.048;
      d[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + w * 0.02) * 0.65));
    }
    const wind = ctx.createBufferSource();
    wind.buffer = buf;
    wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 340;
    windFilter.Q.value = 0.7;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.14;
    wind.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);
    wind.start();

    // Very soft warm harmonic fifth drone (D2 / A2 / E3)
    const freqs = [73.42, 110.0, 164.81];
    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.value = 260;
    const droneGain = ctx.createGain();
    droneGain.gain.value = 0.055;
    droneFilter.connect(droneGain);
    droneGain.connect(master);
    for (const f of freqs) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = f;
      osc.connect(droneFilter);
      osc.start();
    }
  };

  return {
    unlock: () => {
      if (!started) start();
      if (ctx && ctx.state === 'suspended') {
        void ctx.resume().catch(() => {
          /* ignore */
        });
      }
    },
    setMuted: (next: boolean) => {
      muted = next;
      if (muted && master && ctx) {
        master.gain.setTargetAtTime(0.0, ctx.currentTime, 0.18);
      }
    },
    setProximity: (distMeters: number) => {
      if (!ctx || !master || ctx.state !== 'running' || disposed) return;
      if (muted) {
        master.gain.setTargetAtTime(0.0, ctx.currentTime, 0.18);
        return;
      }
      // Quietly audible within ~34m of the summit peak, warming slightly on the dais (< 12m)
      const factor = 1.0 - THREE.MathUtils.smoothstep(distMeters, 8.0, 36.0);
      master.gain.setTargetAtTime(factor * 0.24, ctx.currentTime, 0.45);
    },
    dispose: () => {
      disposed = true;
      if (ctx) {
        void ctx.close().catch(() => {
          /* ignore */
        });
        ctx = null;
      }
    },
  };
}

/**
 * Grounded, restrained cinematic magic system for the Summit Floating Stone:
 * - Levitating resume relic + counter-rotating bronze/iron gimbal frames
 * - Short-range warm rim fill light casting soft glow onto the basalt altar below
 * - Shader-driven floor conduit pulse ring nestled inside `summit_floor_ring.glb`
 * - 140 spiraling ascending atmospheric motes (low opacity AdditiveBlending)
 * - Slow-turning circular cloud/mist halo ring beneath the mesa rim (`Y=64m`)
 * - Optional resonant highland wind + harmonic drone audio (Web Audio API)
 */
export function buildSummitMagic(
  relicModel: THREE.Group | null,
  isSoftwareGl: boolean,
): SummitMagicResult {
  const group = new THREE.Group();
  group.name = 'summit_magic_system';

  const disposables: { geos: THREE.BufferGeometry[]; mats: THREE.Material[]; texs: THREE.Texture[] } = {
    geos: [],
    mats: [],
    texs: [],
  };

  // Base hover elevation: dais (+0.85m) + altar (1.35m) + air gap (~1.7m) = 3.90m (relic bottom at 3.42m, center at 3.90m)
  const relicBaseY = 3.92;
  const relicGroup = new THREE.Group();
  relicGroup.name = 'summit_levitating_relic';
  relicGroup.position.set(0, relicBaseY, 0);

  const innerCorePivot = new THREE.Group();
  if (relicModel) {
    const core = relicModel.clone(true);
    // Center the 0.95m Sculta relic vertically around 0 inside its gimbal cradle
    core.position.y = -0.475;
    core.traverse((ch) => {
      if ((ch as THREE.Mesh).isMesh) {
        const m = ch as THREE.Mesh;
        m.castShadow = true;
        m.receiveShadow = true;
        const hasVC = Boolean(m.geometry.attributes.color);
        m.material = new THREE.MeshStandardMaterial({
          vertexColors: hasVC,
          color: hasVC ? '#e2ded6' : '#32363c',
          roughness: 0.34,
          metalness: 0.64,
          emissive: new THREE.Color('#685234'),
          emissiveIntensity: 0.14,
          envMapIntensity: 1.35,
        });
        disposables.mats.push(m.material as THREE.Material);
      }
    });
    innerCorePivot.add(core);
  }
  relicGroup.add(innerCorePivot);

  // Two thin chamfered anodized bronze / dark-iron independent counter-rotating gimbal rings
  const gimbalBronzeMat = new THREE.MeshStandardMaterial({
    color: '#8e7149',
    roughness: 0.32,
    metalness: 0.84,
    emissive: new THREE.Color('#9a733e'),
    emissiveIntensity: 0.12,
    envMapIntensity: 1.35,
  });
  const gimbalIronMat = new THREE.MeshStandardMaterial({
    color: '#343a40',
    roughness: 0.36,
    metalness: 0.86,
    emissive: new THREE.Color('#4a5c6c'),
    emissiveIntensity: 0.08,
    envMapIntensity: 1.3,
  });
  const gimbalOuterGeo = new THREE.TorusGeometry(0.66, 0.022, 10, 48);
  const gimbalInnerGeo = new THREE.TorusGeometry(0.52, 0.018, 10, 40);
  disposables.geos.push(gimbalOuterGeo, gimbalInnerGeo);
  disposables.mats.push(gimbalBronzeMat, gimbalIronMat);

  const gimbalOuter = new THREE.Mesh(gimbalOuterGeo, gimbalBronzeMat);
  gimbalOuter.castShadow = true;
  const gimbalInner = new THREE.Mesh(gimbalInnerGeo, gimbalIronMat);
  gimbalInner.rotation.x = Math.PI * 0.38;
  gimbalInner.castShadow = true;
  relicGroup.add(gimbalOuter, gimbalInner);

  // Subtle warm rim fill light nestled gently beneath the relic casting believable soft light onto the altar
  const relicLight = new THREE.PointLight('#d6a86a', 2.4, 7.2, 2);
  relicLight.position.set(0, -0.58, 0);
  relicGroup.add(relicLight);

  group.add(relicGroup);

  // Shader-driven radial floor conduit pulse ring embedded flush inside `summit_floor_ring.glb`
  const conduitGeo = new THREE.RingGeometry(3.9, 4.08, 64);
  conduitGeo.rotateX(-Math.PI / 2);
  const conduitUniforms = {
    uTime: { value: 0 },
    uActive: { value: 0 },
  };
  const conduitMat = new THREE.ShaderMaterial({
    uniforms: conduitUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vPos;
      void main() {
        vUv = uv;
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uActive;
      varying vec2 vUv;
      varying vec3 vPos;
      void main() {
        float ang = atan(vPos.z, vPos.x);
        float wave = 0.55 + 0.45 * sin(uTime * 1.15 - ang * 2.0);
        float breathe = 0.65 + 0.35 * sin(uTime * 0.65);
        float radial = 1.0 - abs(length(vPos.xz) - 3.99) / 0.095;
        radial = clamp(radial, 0.0, 1.0);
        vec3 amber = vec3(0.84, 0.68, 0.44);
        vec3 silver = vec3(0.68, 0.78, 0.88);
        vec3 col = mix(amber, silver, 0.25 + 0.15 * sin(uTime * 0.32));
        float alpha = radial * radial * (0.14 + uActive * 0.18) * wave * breathe;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  disposables.geos.push(conduitGeo);
  disposables.mats.push(conduitMat);
  const conduitMesh = new THREE.Mesh(conduitGeo, conduitMat);
  conduitMesh.position.y = 0.06;
  conduitMesh.name = 'summit_floor_conduit_pulse';
  conduitMesh.renderOrder = 2;
  group.add(conduitMesh);

  // 140 tiny soft-alpha atmospheric dust/ember motes spiraling gently upward around the relic
  const rng = mulberry32(77113);
  const moteCount = isSoftwareGl ? 90 : 140;
  const motePositions = new Float32Array(moteCount * 3);
  const moteRadius = new Float32Array(moteCount);
  const moteAngle = new Float32Array(moteCount);
  const moteBaseY = new Float32Array(moteCount);
  const moteSpeed = new Float32Array(moteCount);
  for (let i = 0; i < moteCount; i++) {
    const r = 0.55 + Math.pow(rng(), 0.75) * 4.2;
    const a = rng() * Math.PI * 2;
    const y = rng() * 6.8;
    moteRadius[i] = r;
    moteAngle[i] = a;
    moteBaseY[i] = y;
    moteSpeed[i] = 0.22 + rng() * 0.42;
    motePositions[i * 3] = Math.cos(a) * r;
    motePositions[i * 3 + 1] = 0.85 + y;
    motePositions[i * 3 + 2] = Math.sin(a) * r;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  const moteTex = createSoftMoteTexture();
  const moteMat = new THREE.PointsMaterial({
    map: moteTex,
    color: '#eedcb8',
    size: 0.14,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  disposables.geos.push(moteGeo);
  disposables.mats.push(moteMat);
  disposables.texs.push(moteTex);
  const motes = new THREE.Points(moteGeo, moteMat);
  motes.name = 'summit_ascending_motes';
  group.add(motes);

  // Subtle slow-turning circular cloud/mist halo drifting just below the mesa rim (Y=64m world -> y=-4m local)
  const haloTex = createHaloMistTexture();
  const haloGeo = new THREE.PlaneGeometry(46, 46);
  haloGeo.rotateX(-Math.PI / 2);
  const haloMat = new THREE.MeshBasicMaterial({
    map: haloTex,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  disposables.geos.push(haloGeo);
  disposables.mats.push(haloMat);
  disposables.texs.push(haloTex);
  const halo = new THREE.Mesh(haloGeo, haloMat);
  halo.position.y = -4.0;
  halo.name = 'summit_altitude_halo';
  group.add(halo);

  // Resonant optional Web Audio drone & highland wind
  const audio = createSummitAudio();

  let isHovered = false;
  let isSelected = false;
  let activeSmooth = 0;
  let relicBoostCount = 0;

  return {
    group,
    relicGroup,
    setActiveState: (hovered: boolean, selected: boolean) => {
      isHovered = hovered;
      isSelected = selected;
    },
    setRelicBoost: (collectedCount: number) => {
      relicBoostCount = THREE.MathUtils.clamp(collectedCount, 0, 5);
    },
    setAudioMuted: (muted: boolean) => audio.setMuted(muted),
    unlockAudio: () => audio.unlock(),
    update: (elapsed: number, cameraWorldPos: THREE.Vector3, summitCenterWorld: THREE.Vector3) => {
      const targetActive = isSelected ? 1.0 : isHovered ? 0.65 : 0.0;
      activeSmooth += (targetActive - activeSmooth) * 0.08;
      const relicFrac = relicBoostCount / 5;
      const allRelicsBonus = relicBoostCount >= 5 ? 0.65 : 0.0;

      const dist = cameraWorldPos.distanceTo(summitCenterWorld);
      const nearBoost = 1.0 - THREE.MathUtils.smoothstep(dist, 4.5, 14.0);
      const speedMult = 1.0 + activeSmooth * 0.85 + nearBoost * 0.35 + relicFrac * 0.45;

      // Majestic levitation heave (±0.18m) & counter-rotation
      relicGroup.position.y = relicBaseY + Math.sin(elapsed * 0.85) * 0.18;
      innerCorePivot.rotation.y += 0.0045 * speedMult;
      innerCorePivot.rotation.z = Math.sin(elapsed * 0.42) * 0.08;
      gimbalOuter.rotation.y -= 0.0038 * speedMult;
      gimbalOuter.rotation.x = Math.sin(elapsed * 0.28) * 0.34;
      gimbalInner.rotation.z += 0.0052 * speedMult;
      gimbalInner.rotation.x = Math.PI * 0.38 + Math.cos(elapsed * 0.36) * 0.26;

      // Warm sheen boost on hover/select/close approach + collected Relic Stones
      gimbalBronzeMat.emissiveIntensity = 0.12 + activeSmooth * 0.32 + nearBoost * 0.08 + relicFrac * 0.36;
      gimbalIronMat.emissiveIntensity = 0.08 + activeSmooth * 0.24 + relicFrac * 0.18;
      relicLight.intensity = 2.4 + activeSmooth * 1.4 + relicFrac * 1.65 + allRelicsBonus + Math.sin(elapsed * 1.4) * 0.28;
      moteMat.opacity = 0.34 + relicFrac * 0.22;

      // Conduit pulse adapts subtly to proximity/selection + all 5 Relic Stones collected
      conduitUniforms.uTime.value = elapsed;
      conduitUniforms.uActive.value = Math.max(activeSmooth, nearBoost * 0.7) + relicFrac * 0.55 + allRelicsBonus;

      // Spiraling upward atmospheric motes
      const attr = moteGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < moteCount; i++) {
        const y = (moteBaseY[i] + elapsed * moteSpeed[i]) % 6.8;
        const a = moteAngle[i] + elapsed * (0.14 + (i % 5) * 0.025);
        const r = moteRadius[i] * (0.94 + Math.sin(y * 0.8) * 0.08);
        attr.setXYZ(i, Math.cos(a) * r, 0.85 + y, Math.sin(a) * r);
      }
      attr.needsUpdate = true;

      // Slow-drifting altitude halo ring beneath mesa rim
      halo.rotation.y = elapsed * 0.018;

      // Update resonant ambient summit audio based on camera proximity
      audio.setProximity(dist);
    },
    dispose: () => {
      audio.dispose();
      for (const g of disposables.geos) g.dispose();
      for (const m of disposables.mats) m.dispose();
      for (const t of disposables.texs) t.dispose();
    },
  };
}
