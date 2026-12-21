import * as THREE from 'three';
import type { VoxelPlayerController } from '../player/voxelPlayer';
import type { HighlandCloudsResult } from '../world/clouds';
import type { DragonBuildResult } from '../world/dragon';
import type { IslandId } from '../world/worldLayout';

export interface IslandTransformSnapshot {
  id: IslandId;
  group: THREE.Group;
  basePos: THREE.Vector3;
  baseRot: THREE.Euler;
}

export interface SkyUniformRefs {
  uZenith: { value: THREE.Color };
  uMid: { value: THREE.Color };
  uHorizon: { value: THREE.Color };
  uGround: { value: THREE.Color };
}

export interface DragonFinaleOptions {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  fog: THREE.FogExp2;
  hemiLight: THREE.HemisphereLight;
  keyLight: THREE.DirectionalLight;
  skyUniforms: SkyUniformRefs;
  clouds: HighlandCloudsResult;
  dragon: DragonBuildResult;
  player: VoxelPlayerController;
  getIslandSnapshots: () => IslandTransformSnapshot[];
  revealEntireWorld: () => void;
  resetWorldCulling: () => void;
  triggerDragonRoar: () => void;
  onCloseModal: () => void;
  onEmberFlash: (opacity: number) => void;
  onStormFade: (opacity: number) => void;
  onShowEnding: (show: boolean) => void;
}

export interface DragonFinaleController {
  trigger: () => void;
  update: (dt: number, elapsed: number) => boolean;
  reset: () => void;
  isActive: () => boolean;
  getStage: () => number;
  setAudioMuted: (muted: boolean) => void;
  unlockAudio: () => void;
  dispose: () => void;
}

export function triggerResumePdfDownload(): void {
  const link = document.createElement('a');
  link.href = '/Hardik_Kawale_Resume.pdf';
  link.download = 'Hardik_Kawale_Resume.pdf';
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/** Creates rich pink/brown noise buffers for realistic organic earth rumble, thunder, and wind shear. */
function makeColoredNoiseBuffer(ctx: AudioContext, seconds: number, kind: 'pink' | 'brown'): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const out = buf.getChannelData(0);

  if (kind === 'brown') {
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.025 * white) / 1.025;
      out[i] = last * 3.1;
    }
  } else {
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.095;
      b6 = white * 0.115926;
    }
  }
  return buf;
}

/**
 * Multi-layered procedural cinema disaster foley engine:
 * - Canyon stereo delay bus (echo tail across misty basalt cliffs)
 * - Tectonic brown-noise earth creak & low tremor bed
 * - Dual-channel stereo rushing freefall wind shear
 * - Rock-fracture snap & scree avalanche bursts
 * - Ground-slam sub impacts + secondary boulder scatter clatter
 * - Rolling thunder cracks synced directly to lightning strikes
 */
function createDisasterAudio() {
  let ctx: AudioContext | null = null;
  let muted = false;
  let brownBuf: AudioBuffer | null = null;
  let pinkBuf: AudioBuffer | null = null;

  let masterBus: GainNode | null = null;
  let rumbleSrc: AudioBufferSourceNode | null = null;
  let rumbleFilter: BiquadFilterNode | null = null;
  let rumbleGain: GainNode | null = null;
  let windSrcL: AudioBufferSourceNode | null = null;
  let windSrcR: AudioBufferSourceNode | null = null;
  let windFilterL: BiquadFilterNode | null = null;
  let windFilterR: BiquadFilterNode | null = null;
  let windGain: GainNode | null = null;

  const ensure = () => {
    if (!ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      try {
        ctx = new AC();
        brownBuf = makeColoredNoiseBuffer(ctx, 4.0, 'brown');
        pinkBuf = makeColoredNoiseBuffer(ctx, 3.5, 'pink');

        // Master output + soft limiter/compressor + canyon echo tail
        masterBus = ctx.createGain();
        masterBus.gain.value = 1.0;

        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -10;
        comp.knee.value = 12;
        comp.ratio.value = 4.5;
        comp.attack.value = 0.008;
        comp.release.value = 0.18;

        const delayL = ctx.createDelay(1.2);
        delayL.delayTime.value = 0.31;
        const delayR = ctx.createDelay(1.2);
        delayR.delayTime.value = 0.47;
        const echoLp = ctx.createBiquadFilter();
        echoLp.type = 'lowpass';
        echoLp.frequency.value = 620;
        const fbL = ctx.createGain();
        fbL.gain.value = 0.28;
        const fbR = ctx.createGain();
        fbR.gain.value = 0.24;
        const wetGain = ctx.createGain();
        wetGain.gain.value = 0.24;

        masterBus.connect(comp);
        comp.connect(ctx.destination);

        masterBus.connect(delayL);
        delayL.connect(echoLp);
        echoLp.connect(fbL);
        fbL.connect(delayR);
        delayR.connect(fbR);
        fbR.connect(delayL);
        echoLp.connect(wetGain);
        wetGain.connect(comp);
      } catch {
        return null;
      }
    }
    return ctx;
  };

  const stopBeds = () => {
    try {
      rumbleSrc?.stop();
      windSrcL?.stop();
      windSrcR?.stop();
    } catch {
      /* already stopped */
    }
    rumbleSrc = null;
    rumbleFilter = null;
    rumbleGain = null;
    windSrcL = null;
    windSrcR = null;
    windFilterL = null;
    windFilterR = null;
    windGain = null;
  };

  return {
    unlock: () => {
      const c = ensure();
      if (c && c.state === 'suspended') {
        void c.resume().catch(() => {
          /* ignore */
        });
      }
    },
    setMuted: (m: boolean) => {
      muted = m;
      if (muted && ctx) {
        if (rumbleGain) rumbleGain.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
        if (windGain) windGain.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
      }
    },
    startBeds: () => {
      const c = ensure();
      if (!c || c.state !== 'running' || !brownBuf || !pinkBuf || !masterBus) return;
      stopBeds();

      // 1. Deep tectonic earth rumble (filtered brown noise — rich, gritty, cinematic)
      const rSrc = c.createBufferSource();
      rSrc.buffer = brownBuf;
      rSrc.loop = true;
      const rLp = c.createBiquadFilter();
      rLp.type = 'lowpass';
      rLp.frequency.value = 88;
      rLp.Q.value = 1.4;
      const rGain = c.createGain();
      rGain.gain.value = 0.001;
      rSrc.connect(rLp);
      rLp.connect(rGain);
      rGain.connect(masterBus);
      rSrc.start();

      rumbleSrc = rSrc;
      rumbleFilter = rLp;
      rumbleGain = rGain;

      // 2. Dual stereo wind-shear streams sweeping during plunge
      const wGain = c.createGain();
      wGain.gain.value = 0.001;
      wGain.connect(masterBus);

      const makeWindChannel = (panVal: number, freq: number) => {
        const src = c.createBufferSource();
        src.buffer = pinkBuf!;
        src.loop = true;
        src.playbackRate.value = panVal < 0 ? 0.96 : 1.04;
        const bp = c.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = freq;
        bp.Q.value = 0.72;
        if (typeof c.createStereoPanner === 'function') {
          const pan = c.createStereoPanner();
          pan.pan.value = panVal;
          src.connect(bp);
          bp.connect(pan);
          pan.connect(wGain);
        } else {
          src.connect(bp);
          bp.connect(wGain);
        }
        src.start();
        return { src, bp };
      };

      const chL = makeWindChannel(-0.62, 240);
      const chR = makeWindChannel(0.62, 310);
      windSrcL = chL.src;
      windFilterL = chL.bp;
      windSrcR = chR.src;
      windFilterR = chR.bp;
      windGain = wGain;
    },
    setLevels: (rumbleLevel: number, windLevel: number, windFreq = 320, rumbleCutoff = 115) => {
      if (!ctx || ctx.state !== 'running') return;
      const now = ctx.currentTime;
      if (rumbleGain) rumbleGain.gain.setTargetAtTime(muted ? 0 : rumbleLevel * 0.56, now, 0.08);
      if (rumbleFilter) rumbleFilter.frequency.setTargetAtTime(rumbleCutoff, now, 0.12);
      if (windGain) windGain.gain.setTargetAtTime(muted ? 0 : windLevel * 0.42, now, 0.09);
      if (windFilterL) windFilterL.frequency.setTargetAtTime(windFreq * 0.88, now, 0.1);
      if (windFilterR) windFilterR.frequency.setTargetAtTime(windFreq * 1.18, now, 0.1);
    },
    playThunderCrack: (intensity = 0.85) => {
      if (muted) return;
      const c = ensure();
      if (!c || c.state !== 'running' || !brownBuf || !pinkBuf || !masterBus) return;
      const now = c.currentTime;

      // Sharp initial lightning snap
      const snap = c.createBufferSource();
      snap.buffer = pinkBuf;
      const hp = c.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(1650, now);
      hp.frequency.exponentialRampToValueAtTime(320, now + 0.32);
      hp.Q.value = 0.6;
      const sg = c.createGain();
      sg.gain.setValueAtTime(0.45 * intensity, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
      snap.connect(hp);
      hp.connect(sg);
      sg.connect(masterBus);
      snap.start(now, Math.random() * 1.2, 0.4);

      // Long booming rolling thunder decay
      const roll = c.createBufferSource();
      roll.buffer = brownBuf;
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(280, now + 0.05);
      lp.frequency.exponentialRampToValueAtTime(64, now + 2.5);
      const rg = c.createGain();
      rg.gain.setValueAtTime(0.001, now);
      rg.gain.linearRampToValueAtTime(0.75 * intensity, now + 0.09);
      rg.gain.exponentialRampToValueAtTime(0.001, now + 2.65);
      roll.connect(lp);
      lp.connect(rg);
      rg.connect(masterBus);
      roll.start(now, Math.random() * 0.8, 2.7);
    },
    playRockFracture: (scale = 1.0) => {
      if (muted) return;
      const c = ensure();
      if (!c || c.state !== 'running' || !pinkBuf || !masterBus) return;
      const now = c.currentTime;

      // Deep basalt shear crack
      const src = c.createBufferSource();
      src.buffer = pinkBuf;
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(520 + Math.random() * 240, now);
      bp.frequency.exponentialRampToValueAtTime(140, now + 0.42);
      bp.Q.value = 1.1;
      const g = c.createGain();
      g.gain.setValueAtTime(0.36 * scale, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
      src.connect(bp);
      bp.connect(g);
      g.connect(masterBus);
      src.start(now, Math.random() * 1.4, 0.5);

      // High sharp stone-chip ticks
      for (let i = 0; i < 4; i++) {
        const delay = 0.03 + i * (0.045 + Math.random() * 0.06);
        const tick = c.createBufferSource();
        tick.buffer = pinkBuf;
        const hp = c.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 1200 + Math.random() * 1400;
        const tg = c.createGain();
        tg.gain.setValueAtTime(0.14 * scale, now + delay);
        tg.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.09);
        tick.connect(hp);
        hp.connect(tg);
        tg.connect(masterBus);
        tick.start(now + delay, Math.random() * 2.0, 0.12);
      }
    },
    playIslandGroundSlam: (mass = 1.0, panVal = 0) => {
      if (muted) return;
      const c = ensure();
      if (!c || c.state !== 'running' || !brownBuf || !pinkBuf || !masterBus) return;
      const now = c.currentTime;

      const dest: AudioNode =
        typeof c.createStereoPanner === 'function'
          ? (() => {
              const p = c.createStereoPanner();
              p.pan.value = THREE.MathUtils.clamp(panVal, -0.85, 0.85);
              p.connect(masterBus!);
              return p;
            })()
          : masterBus;

      // 1. Massive sub-bass seismic drop
      const sub = c.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(88 + mass * 16, now);
      sub.frequency.exponentialRampToValueAtTime(19, now + 0.95);
      const subG = c.createGain();
      subG.gain.setValueAtTime(Math.min(0.85, 0.58 * mass), now);
      subG.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
      sub.connect(subG);
      subG.connect(dest);
      sub.start(now);
      sub.stop(now + 1.1);

      // 2. Heavy basalt slam crunch (brown noise lowpassed burst)
      const slam = c.createBufferSource();
      slam.buffer = brownBuf;
      const slp = c.createBiquadFilter();
      slp.type = 'lowpass';
      slp.frequency.setValueAtTime(760, now);
      slp.frequency.exponentialRampToValueAtTime(95, now + 1.35);
      const slg = c.createGain();
      slg.gain.setValueAtTime(Math.min(0.95, 0.72 * mass), now);
      slg.gain.exponentialRampToValueAtTime(0.001, now + 1.48);
      slam.connect(slp);
      slp.connect(slg);
      slg.connect(dest);
      slam.start(now, Math.random() * 0.8, 1.55);

      // 3. Secondary avalanche rock clatter echoing outward
      for (let i = 0; i < 6; i++) {
        const dt = 0.08 + i * 0.09 + Math.random() * 0.08;
        const deb = c.createBufferSource();
        deb.buffer = pinkBuf;
        const dbp = c.createBiquadFilter();
        dbp.type = 'bandpass';
        dbp.frequency.value = 340 + Math.random() * 980;
        dbp.Q.value = 1.2;
        const dg = c.createGain();
        dg.gain.setValueAtTime(0.16 * mass * (1 - i * 0.11), now + dt);
        dg.gain.exponentialRampToValueAtTime(0.001, now + dt + 0.16);
        deb.connect(dbp);
        dbp.connect(dg);
        dg.connect(dest);
        deb.start(now + dt, Math.random() * 2.0, 0.2);
      }
    },
    stop: () => stopBeds(),
    dispose: () => {
      stopBeds();
      if (ctx) {
        void ctx.close().catch(() => {
          /* ignore */
        });
        ctx = null;
      }
      brownBuf = null;
      pinkBuf = null;
      masterBus = null;
    },
  };
}

interface DebrisChunk {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
  maxLife: number;
  kind: 'rock' | 'slab' | 'dust' | 'ember';
  hasBounced: boolean;
}

interface ShockwaveRing {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  maxScale: number;
}

interface IslandCollapseState {
  velY: number;
  velX: number;
  velZ: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  delay: number;
  mass: number;
  impactY: number;
  shedDone: boolean;
  impactDone: boolean;
}

/**
 * Multi-stage cinematic Summit Dragon Finale orchestrator.
 * Reuses the EXISTING wingless dragon — NEVER spawns a duplicate dragon.
 * Shatters and slams ALL 5 floating islands into the Base terrain below with shockwave dust rings,
 * billowing ash plumes, tumbling basalt slabs, thunder cracks, and multi-layered disaster foley.
 */
export function createDragonFinale(opts: DragonFinaleOptions): DragonFinaleController {
  const {
    scene,
    camera,
    renderer,
    fog,
    hemiLight,
    keyLight,
    skyUniforms,
    clouds,
    dragon,
    player,
    getIslandSnapshots,
    revealEntireWorld,
    resetWorldCulling,
    triggerDragonRoar,
    onCloseModal,
    onEmberFlash,
    onStormFade,
    onShowEnding,
  } = opts;

  const audio = createDisasterAudio();

  // Save baseline atmosphere values for exact restoration on Restore Islands / Replay
  const baseFogColor = fog.color.clone();
  const baseFogDensity = fog.density;
  const baseBgColor = scene.background instanceof THREE.Color ? scene.background.clone() : baseFogColor.clone();
  const baseHemiSky = hemiLight.color.clone();
  const baseHemiGround = hemiLight.groundColor.clone();
  const baseHemiInt = hemiLight.intensity;
  const baseKeyColor = keyLight.color.clone();
  const baseKeyInt = keyLight.intensity;
  const baseExposure = renderer.toneMappingExposure;

  const baseZenith = skyUniforms.uZenith.value.clone();
  const baseMid = skyUniforms.uMid.value.clone();
  const baseHorizon = skyUniforms.uHorizon.value.clone();
  const baseGround = skyUniforms.uGround.value.clone();

  // Storm twilight & ash palette
  const stormZenith = new THREE.Color('#090d12');
  const stormMid = new THREE.Color('#141b24');
  const stormHorizon = new THREE.Color('#272b32');
  const stormGround = new THREE.Color('#090b0f');
  const stormFogColor = new THREE.Color('#1b2028');
  const stormHemiSky = new THREE.Color('#3b4958');
  const stormHemiGround = new THREE.Color('#1d1714');
  const stormKeyColor = new THREE.Color('#74869a');
  const lightningColor = new THREE.Color('#e2ecf7');

  const fxGroup = new THREE.Group();
  fxGroup.name = 'finale_collapse_fx';
  scene.add(fxGroup);

  // Shared geometries & materials for realistic multi-scale fracture debris
  const rockGeo = new THREE.DodecahedronGeometry(0.55, 0);
  const slabGeo = new THREE.BoxGeometry(1.9, 0.52, 1.4);
  const dustGeo = new THREE.PlaneGeometry(3.8, 3.8);
  const emberGeo = new THREE.OctahedronGeometry(0.14, 0);
  const ringGeo = new THREE.RingGeometry(1.6, 3.2, 28);
  ringGeo.rotateX(-Math.PI / 2);

  const rockMat = new THREE.MeshStandardMaterial({
    color: '#26292d',
    roughness: 0.94,
    metalness: 0.06,
  });
  const slabMat = new THREE.MeshStandardMaterial({
    color: '#34363a',
    roughness: 0.92,
    metalness: 0.05,
  });
  const dustMat = new THREE.MeshBasicMaterial({
    color: '#4a4e54',
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const emberMat = new THREE.MeshBasicMaterial({
    color: '#f26a2e',
  });
  const ringMatTemplate = new THREE.MeshBasicMaterial({
    color: '#6b6d70',
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const debris: DebrisChunk[] = [];
  const rings: ShockwaveRing[] = [];
  const ringMats: THREE.MeshBasicMaterial[] = [];

  const spawnDebrisBurst = (
    origin: THREE.Vector3,
    count: number,
    spreadR: number,
    speedMin: number,
    speedMax: number,
    upBias: number,
    scaleMax: number,
    kind: DebrisChunk['kind'],
  ) => {
    const geo =
      kind === 'dust' ? dustGeo : kind === 'slab' ? slabGeo : kind === 'ember' ? emberGeo : rockGeo;
    const mat =
      kind === 'dust' ? dustMat : kind === 'slab' ? slabMat : kind === 'ember' ? emberMat : rockMat;

    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(geo, mat);
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * spreadR;
      mesh.position.set(origin.x + Math.cos(a) * r, origin.y + Math.random() * 1.8, origin.z + Math.sin(a) * r);
      const sc = kind === 'dust' ? 1.1 + Math.random() * 2.8 : 0.45 + Math.random() * scaleMax;
      if (kind === 'slab') {
        mesh.scale.set(sc * (0.8 + Math.random() * 0.9), sc * (0.65 + Math.random() * 0.55), sc * (0.75 + Math.random() * 0.85));
      } else {
        mesh.scale.setScalar(sc);
      }
      mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      fxGroup.add(mesh);

      const spd = speedMin + Math.random() * (speedMax - speedMin);
      const vel = new THREE.Vector3(
        Math.cos(a) * spd * (0.5 + Math.random() * 0.7),
        upBias + Math.random() * spd * 0.82,
        Math.sin(a) * spd * (0.5 + Math.random() * 0.7),
      );
      const rotVel = new THREE.Vector3(
        (Math.random() - 0.5) * 4.8,
        (Math.random() - 0.5) * 4.8,
        (Math.random() - 0.5) * 4.8,
      );
      debris.push({
        mesh,
        vel,
        rotVel,
        life: 0,
        maxLife: kind === 'dust' ? 2.4 + Math.random() * 2.2 : kind === 'ember' ? 2.6 + Math.random() * 2.0 : 6.0 + Math.random() * 3.5,
        kind,
        hasBounced: false,
      });
    }
  };

  const spawnShockwaveRing = (origin: THREE.Vector3, maxScale: number) => {
    const mat = ringMatTemplate.clone();
    ringMats.push(mat);
    const mesh = new THREE.Mesh(ringGeo, mat);
    mesh.position.set(origin.x, origin.y, origin.z);
    mesh.scale.setScalar(0.8);
    fxGroup.add(mesh);
    rings.push({ mesh, life: 0, maxLife: 1.85, maxScale });
  };

  const clearFx = () => {
    for (const d of debris) fxGroup.remove(d.mesh);
    debris.length = 0;
    for (const r of rings) fxGroup.remove(r.mesh);
    rings.length = 0;
    for (const m of ringMats) m.dispose();
    ringMats.length = 0;
  };

  const daisWorld = new THREE.Vector3(0, 69.85, -32);
  const diveSpline = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(-28, 102, -88),
      new THREE.Vector3(-12, 86, -68),
      new THREE.Vector3(-3, 75.5, -49),
      new THREE.Vector3(0, 71.1, -33.2),
      new THREE.Vector3(4.5, 72.2, -16),
      new THREE.Vector3(18, 79, 2),
      new THREE.Vector3(24, 92, 16),
    ],
    false,
    'catmullrom',
    0.55,
  );

  const orbitSpline = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(26, 62, 6),
      new THREE.Vector3(38, 48, -22),
      new THREE.Vector3(18, 38, -54),
      new THREE.Vector3(-22, 34, -52),
      new THREE.Vector3(-38, 42, -22),
      new THREE.Vector3(-18, 52, 8),
    ],
    true,
    'catmullrom',
    0.5,
  );

  let active = false;
  let stage = 0;
  let t = 0;
  let hitStopTimer = 0;
  let impactShakeBoost = 0;
  let modalClosed = false;
  let roarFired = false;
  let secondRoarFired = false;
  let impactFired = false;
  let endingShown = false;
  let lightning1Fired = false;
  let lightning2Fired = false;
  let lightning3Fired = false;
  let tremorDustAccum = 0;
  let fallShardAccum = 0;

  const collapseMap = new Map<IslandId, IslandCollapseState>();
  const tmpLook = new THREE.Vector3();
  const tmpCamTarget = new THREE.Vector3();
  const tmpShake = new THREE.Vector3();
  const tmpColor = new THREE.Color();
  const tmpImpactPt = new THREE.Vector3();

  const applyAtmosphere = (stormFactor: number, lightningBoost = 0) => {
    const f = THREE.MathUtils.clamp(stormFactor, 0, 1);
    skyUniforms.uZenith.value.copy(baseZenith).lerp(stormZenith, f);
    skyUniforms.uMid.value.copy(baseMid).lerp(stormMid, f);
    skyUniforms.uHorizon.value.copy(baseHorizon).lerp(stormHorizon, f);
    skyUniforms.uGround.value.copy(baseGround).lerp(stormGround, f);

    tmpColor.copy(baseFogColor).lerp(stormFogColor, f);
    fog.color.copy(tmpColor);
    if (scene.background instanceof THREE.Color) {
      scene.background.copy(tmpColor);
    }
    fog.density = THREE.MathUtils.lerp(baseFogDensity, 0.0046, f);

    hemiLight.color.copy(baseHemiSky).lerp(stormHemiSky, f).lerp(lightningColor, lightningBoost * 0.72);
    hemiLight.groundColor.copy(baseHemiGround).lerp(stormHemiGround, f);
    hemiLight.intensity = THREE.MathUtils.lerp(baseHemiInt, 0.45, f) + lightningBoost * 2.4;

    keyLight.color.copy(baseKeyColor).lerp(stormKeyColor, f).lerp(lightningColor, lightningBoost * 0.85);
    keyLight.intensity = THREE.MathUtils.lerp(baseKeyInt, 0.56, f) + lightningBoost * 3.1;

    clouds.setStormFactor(f);
  };

  const restoreIslands = () => {
    for (const snap of getIslandSnapshots()) {
      snap.group.position.copy(snap.basePos);
      snap.group.rotation.copy(snap.baseRot);
    }
    collapseMap.clear();
  };

  const trigger = () => {
    if (active) return;
    active = true;
    stage = 0;
    t = 0;
    hitStopTimer = 0;
    impactShakeBoost = 0;
    modalClosed = false;
    roarFired = false;
    secondRoarFired = false;
    impactFired = false;
    endingShown = false;
    lightning1Fired = false;
    lightning2Fired = false;
    lightning3Fired = false;
    tremorDustAccum = 0;
    fallShardAccum = 0;

    player.setControlsEnabled(false);
    player.teleportTo([0, 68.92, -28.6], 0, 'summit_stone');
    revealEntireWorld();
    audio.unlock();
    audio.startBeds();
    onEmberFlash(0);
    onStormFade(0);
    onShowEnding(false);

    // Every floating island detaches, cracks, falls under real gravity, and slams onto the ground below!
    collapseMap.clear();
    collapseMap.set('summit_stone', {
      velY: 0,
      velX: -0.6,
      velZ: 1.4,
      rotX: 0.24,
      rotY: 0.08,
      rotZ: -0.18,
      delay: 0.0,
      mass: 1.35,
      impactY: 5.5,
      shedDone: false,
      impactDone: false,
    });
    collapseMap.set('foundry_shelf', {
      velY: 0,
      velX: 1.2,
      velZ: 0.8,
      rotX: 0.32,
      rotY: -0.12,
      rotZ: 0.22,
      delay: 0.35,
      mass: 0.92,
      impactY: 4.5,
      shedDone: false,
      impactDone: false,
    });
    collapseMap.set('archive_terrace', {
      velY: 0,
      velX: -1.4,
      velZ: 1.0,
      rotX: -0.26,
      rotY: 0.14,
      rotZ: -0.24,
      delay: 0.72,
      mass: 1.05,
      impactY: 4.8,
      shedDone: false,
      impactDone: false,
    });
    collapseMap.set('signal_spire', {
      velY: 0,
      velX: 1.1,
      velZ: -0.7,
      rotX: 0.28,
      rotY: 0.09,
      rotZ: 0.26,
      delay: 1.1,
      mass: 0.95,
      impactY: 4.2,
      shedDone: false,
      impactDone: false,
    });
    collapseMap.set('research_runway', {
      velY: 0,
      velX: -0.9,
      velZ: 1.3,
      rotX: -0.22,
      rotY: -0.11,
      rotZ: 0.19,
      delay: 1.48,
      mass: 1.0,
      impactY: 4.2,
      shedDone: false,
      impactDone: false,
    });
  };

  const updateFx = (dt: number) => {
    const GROUND_Y = 3.2;

    for (let i = debris.length - 1; i >= 0; i--) {
      const d = debris[i];
      d.life += dt;
      if (d.kind === 'dust') {
        d.vel.y += 1.2 * dt;
        d.vel.multiplyScalar(0.985);
        d.mesh.position.addScaledVector(d.vel, dt);
        d.mesh.lookAt(camera.position);
        d.mesh.scale.addScalar(dt * 1.9);
      } else if (d.kind === 'ember') {
        d.vel.y += 0.9 * dt;
        d.mesh.position.addScaledVector(d.vel, dt);
        d.mesh.rotation.x += d.rotVel.x * dt;
      } else {
        // Real gravity acceleration + ground bounce scatter
        d.vel.y -= 18.8 * dt;
        d.mesh.position.addScaledVector(d.vel, dt);
        if (d.mesh.position.y < GROUND_Y && !d.hasBounced) {
          d.hasBounced = true;
          d.mesh.position.y = GROUND_Y;
          d.vel.y = Math.abs(d.vel.y) * 0.26;
          d.vel.x *= 0.62;
          d.vel.z *= 0.62;
          d.rotVel.multiplyScalar(0.5);
        }
        d.mesh.rotation.x += d.rotVel.x * dt;
        d.mesh.rotation.y += d.rotVel.y * dt;
        d.mesh.rotation.z += d.rotVel.z * dt;
      }
      if (d.life >= d.maxLife) {
        fxGroup.remove(d.mesh);
        debris.splice(i, 1);
      }
    }

    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.life += dt;
      const p = Math.min(1, r.life / r.maxLife);
      const easeOut = 1 - Math.pow(1 - p, 2.4);
      r.mesh.scale.setScalar(1 + easeOut * r.maxScale);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = 0.56 * (1 - p);
      if (r.life >= r.maxLife) {
        fxGroup.remove(r.mesh);
        (r.mesh.material as THREE.Material).dispose();
        rings.splice(i, 1);
      }
    }
  };

  const update = (dt: number, elapsed: number): boolean => {
    if (!active) return false;

    if (hitStopTimer > 0) {
      hitStopTimer -= dt;
      return true;
    }

    t += dt;
    impactShakeBoost = Math.max(0, impactShakeBoost - dt * 1.45);
    updateFx(dt);

    // Stage 0: Close modal cleanly while native PDF download triggers undisturbed
    if (!modalClosed && t >= 0.3) {
      modalClosed = true;
      onCloseModal();
    }

    const snaps = getIslandSnapshots();

    // STAGE 1 (0.3s - 2.9s): Storm builds, thunder cracks, ALL 5 floating islands tremble & crack apart
    if (t < 2.9) {
      stage = t < 0.3 ? 0 : 1;
      const p = THREE.MathUtils.clamp((t - 0.3) / 2.6, 0, 1);

      let lightning = 0;
      if (t > 1.15 && t < 1.28) {
        lightning = 0.9;
        if (!lightning1Fired) {
          lightning1Fired = true;
          audio.playThunderCrack(0.8);
          audio.playRockFracture(0.9);
        }
      } else if (t > 2.15 && t < 2.27) {
        lightning = 1.0;
        if (!lightning2Fired) {
          lightning2Fired = true;
          audio.playThunderCrack(1.0);
        }
      }

      applyAtmosphere(p, lightning);
      audio.setLevels(0.28 + p * 0.82, 0.14 + p * 0.32, 200 + p * 180, 78 + p * 68);

      const shakeAmp = THREE.MathUtils.lerp(0.05, 0.32, p * p) + impactShakeBoost * 0.4;
      tmpShake.set(
        (Math.random() - 0.5) * 2 * shakeAmp,
        (Math.random() - 0.5) * 2 * shakeAmp,
        (Math.random() - 0.5) * 2 * shakeAmp,
      );

      // Dramatic pull-back framing Summit + surrounding fracturing archipelago
      tmpCamTarget.set(1.8 + p * 1.8, 70.6 + p * 0.9, -22.2 + p * 3.0);
      camera.position.lerp(tmpCamTarget, Math.min(1, dt * 3.6)).add(tmpShake);
      tmpLook.set(0, 68.5, -33.5);
      camera.lookAt(tmpLook);

      // Tremble ALL 5 floating islands and shed rock chunks from every rim!
      for (const snap of snaps) {
        const phase = snap.id.length * 1.7;
        snap.group.position.x = snap.basePos.x + Math.sin(t * 42 + phase) * 0.2 * p;
        snap.group.position.z = snap.basePos.z + Math.cos(t * 36 + phase) * 0.18 * p;
        snap.group.rotation.z = snap.baseRot.z + Math.sin(t * 14 + phase) * 0.025 * p;
      }

      tremorDustAccum += dt;
      if (tremorDustAccum > 0.14) {
        tremorDustAccum = 0;
        const pick = snaps[Math.floor(Math.random() * snaps.length)];
        if (pick) {
          const rimA = Math.random() * Math.PI * 2;
          const pt = new THREE.Vector3(
            pick.basePos.x + Math.cos(rimA) * 7.5,
            pick.basePos.y - 1.2,
            pick.basePos.z + Math.sin(rimA) * 7.5,
          );
          spawnDebrisBurst(pt, 4, 2.2, 2.0, 5.2, -1.5, 1.15, 'rock');
          spawnDebrisBurst(pt, 2, 1.6, 1.2, 2.8, 0.8, 1.6, 'dust');
        }
      }

      return true;
    }

    // STAGE 2 (2.9s - 6.1s): Existing wingless dragon dives through storm clouds with real MP3 roar
    if (t < 6.1) {
      stage = 2;
      const p = THREE.MathUtils.clamp((t - 2.9) / 3.2, 0, 1);
      let lightning = 0;
      if (t > 4.2 && t < 4.33) {
        lightning = 1.0;
        if (!lightning3Fired) {
          lightning3Fired = true;
          audio.playThunderCrack(0.95);
        }
      }
      applyAtmosphere(1.0, lightning);

      if (!roarFired) {
        roarFired = true;
        triggerDragonRoar();
      }

      const easedDive = THREE.MathUtils.smoothstep(p, 0, 1) * 0.52 + p * 0.06;
      dragon.setFinaleSpline(diveSpline, Math.min(0.6, easedDive), elapsed * 1.45);
      audio.setLevels(0.95, 0.35 + p * 0.72, 280 + p * 560, 138);

      const shakeAmp = THREE.MathUtils.lerp(0.22, 0.38, p) + impactShakeBoost * 0.45;
      tmpShake.set(
        (Math.random() - 0.5) * 2 * shakeAmp,
        (Math.random() - 0.5) * 2 * shakeAmp,
        (Math.random() - 0.5) * 2 * shakeAmp,
      );
      tmpCamTarget.set(2.8 - p * 0.9, 70.2, -21.8 + p * 2.0);
      camera.position.lerp(tmpCamTarget, Math.min(1, dt * 4.2)).add(tmpShake);

      const dragonLook = diveSpline.getPointAt(Math.min(0.58, easedDive));
      tmpLook.set(0, 70.4, -32).lerp(dragonLook, 0.42);
      camera.lookAt(tmpLook);

      return true;
    }

    // STAGE 3 (6.1s - 6.9s): Close-pass strike rips the dais apart & launches the player off the lip
    if (t < 6.9) {
      stage = 3;
      const p = THREE.MathUtils.clamp((t - 6.1) / 0.8, 0, 1);

      if (!impactFired) {
        impactFired = true;
        hitStopTimer = 0.09;
        impactShakeBoost = 1.0;
        audio.playIslandGroundSlam(1.25, 0);
        audio.playRockFracture(1.3);
        onEmberFlash(0.84);

        // Explosive shattering blast ripping slabs, boulders, dust, and embers across Summit
        spawnDebrisBurst(daisWorld, 26, 4.5, 6.0, 18.0, 7.0, 1.9, 'rock');
        spawnDebrisBurst(daisWorld, 14, 4.2, 5.0, 14.0, 5.5, 1.3, 'slab');
        spawnDebrisBurst(daisWorld, 16, 4.0, 3.0, 9.0, 4.2, 2.8, 'dust');
        spawnDebrisBurst(daisWorld, 18, 3.5, 4.5, 12.0, 6.0, 1.0, 'ember');
        spawnShockwaveRing(daisWorld, 14);

        player.launchForFinale(new THREE.Vector3(-1.4, 7.2, 16.5));
      } else {
        onEmberFlash(Math.max(0, 0.84 * (1 - p * 2.4)));
      }

      const diveU = THREE.MathUtils.lerp(0.58, 0.96, p);
      dragon.setFinaleSpline(diveSpline, diveU, elapsed * 1.85);
      audio.setLevels(1.0, 0.95, 580, 160);

      const shakeAmp = 0.56 * (1 - p * 0.45);
      tmpShake.set(
        (Math.random() - 0.5) * 2 * shakeAmp,
        (Math.random() - 0.5) * 2 * shakeAmp,
        (Math.random() - 0.5) * 2 * shakeAmp,
      );
      tmpCamTarget.set(player.position.x + 5.5, player.position.y + 3.0, player.position.z + 10.5);
      camera.position.lerp(tmpCamTarget, Math.min(1, dt * 7.5)).add(tmpShake);
      tmpLook.set(0, 68.5, -31.0);
      camera.lookAt(tmpLook);

      return true;
    }

    // STAGE 4 (6.9s - 14.2s): THE WHOLE WORLD BREAKS APART & SLAMS ONTO THE GROUND BELOW
    if (t < 14.2) {
      stage = 4;
      const fallT = t - 6.9;
      const fallP = THREE.MathUtils.clamp(fallT / 7.3, 0, 1);

      onEmberFlash(0);
      dragon.setFinaleSpline(orbitSpline, (fallT * 0.13) % 1.0, elapsed * 1.25);

      if (!secondRoarFired && fallT > 2.4) {
        secondRoarFired = true;
        triggerDragonRoar();
      }

      audio.setLevels(
        0.72 + Math.sin(fallT * 2.2) * 0.12,
        0.82 + Math.min(0.25, fallP * 0.3),
        380 + Math.min(540, fallP * 580),
        125 + fallP * 40,
      );

      // Every single floating island fractures, falls with real gravity, and crashes on the ground!
      for (const snap of snaps) {
        const cfg = collapseMap.get(snap.id);
        if (!cfg) continue;

        const localT = fallT - cfg.delay;
        if (localT < 0) {
          snap.group.position.x = snap.basePos.x + Math.sin(t * 38) * 0.28;
          snap.group.position.z = snap.basePos.z + Math.cos(t * 33) * 0.28;
          continue;
        }

        if (!cfg.shedDone) {
          cfg.shedDone = true;
          audio.playRockFracture(cfg.mass);
          spawnDebrisBurst(snap.basePos, 14, 6.2, 3.8, 10.5, 2.8, 1.5, 'rock');
          spawnDebrisBurst(snap.basePos, 8, 5.5, 2.5, 7.2, 1.5, 1.35, 'slab');
          spawnDebrisBurst(snap.basePos, 10, 5.2, 2.0, 5.5, 2.5, 2.6, 'dust');
        }

        if (!cfg.impactDone) {
          // Real accelerating gravitational fall + lateral drift + violent tumbling torque
          cfg.velY -= 19.6 * dt;
          snap.group.position.x += cfg.velX * dt;
          snap.group.position.y += cfg.velY * dt;
          snap.group.position.z += cfg.velZ * dt;
          snap.group.rotation.x += cfg.rotX * dt * 1.15;
          snap.group.rotation.y += cfg.rotY * dt * 0.9;
          snap.group.rotation.z += cfg.rotZ * dt * 1.15;

          // GROUND SLAM IMPACT!
          if (snap.group.position.y <= cfg.impactY) {
            cfg.impactDone = true;
            snap.group.position.y = cfg.impactY;
            impactShakeBoost = Math.min(1.5, impactShakeBoost + 0.95 * cfg.mass);
            const pan = THREE.MathUtils.clamp(snap.group.position.x / 24, -0.8, 0.8);
            audio.playIslandGroundSlam(cfg.mass, pan);

            tmpImpactPt.set(snap.group.position.x, 3.8, snap.group.position.z);
            spawnShockwaveRing(tmpImpactPt, 24 * cfg.mass);
            spawnDebrisBurst(tmpImpactPt, 24, 9.0, 7.5, 19.5, 11.0, 2.2, 'rock');
            spawnDebrisBurst(tmpImpactPt, 12, 8.2, 6.0, 14.5, 9.0, 1.75, 'slab');
            spawnDebrisBurst(tmpImpactPt, 22, 10.5, 4.5, 12.0, 6.5, 4.2, 'dust');
            spawnDebrisBurst(tmpImpactPt, 12, 7.5, 5.5, 13.0, 8.0, 1.1, 'ember');
          }
        } else {
          // Slight residual tectonic settling on the fractured ground bed
          snap.group.position.y -= dt * 0.35;
        }
      }

      // Falling mid-air rock slabs rushing past camera
      fallShardAccum += dt;
      if (fallShardAccum > 0.16) {
        fallShardAccum = 0;
        const pPos = player.position;
        spawnDebrisBurst(
          new THREE.Vector3(pPos.x + (Math.random() - 0.5) * 28, pPos.y + 8 + Math.random() * 14, pPos.z - 12 - Math.random() * 18),
          4,
          10,
          2.0,
          6.0,
          1.2,
          1.35,
          Math.random() > 0.45 ? 'slab' : 'rock',
        );
      }

      // Sweeping wide plunging camera that frames BOTH the falling voxel player AND the crashing islands hitting the terrain!
      const camOffsetAngle = 0.55 + fallP * 0.85;
      const camDist = THREE.MathUtils.lerp(13.5, 29.0, fallP);
      tmpCamTarget.set(
        player.position.x + Math.sin(camOffsetAngle) * camDist,
        Math.max(18.0, player.position.y + THREE.MathUtils.lerp(4.0, 9.5, fallP)),
        player.position.z + Math.cos(camOffsetAngle) * camDist + 10.0,
      );
      const shakeAmt = 0.18 + impactShakeBoost * 0.65;
      tmpShake.set(
        (Math.random() - 0.5) * 2 * shakeAmt,
        (Math.random() - 0.5) * 2 * shakeAmt,
        (Math.random() - 0.5) * 2 * shakeAmt,
      );
      camera.position.lerp(tmpCamTarget, Math.min(1, dt * 3.8)).add(tmpShake);

      // Look down at the shattering ground zone while keeping tumbling player centered in the drama
      tmpLook.set(0, THREE.MathUtils.lerp(42, 8.5, Math.min(1, fallP * 1.15)), -12);
      camera.lookAt(tmpLook);

      // Fade storm ash smoothly into matte obsidian as impacts settle
      const darkFade = THREE.MathUtils.smoothstep(fallP, 0.72, 0.99);
      renderer.toneMappingExposure = THREE.MathUtils.lerp(baseExposure, 0.24, darkFade);
      onStormFade(darkFade);

      return true;
    }

    // STAGE 5 (14.2s+): Present the editorial FinaleOverlay ending screen
    stage = 5;
    onStormFade(1.0);
    onEmberFlash(0);
    audio.setLevels(0, 0, 180, 70);
    if (!endingShown) {
      endingShown = true;
      onShowEnding(true);
    }
    return true;
  };

  const reset = () => {
    active = false;
    stage = 0;
    t = 0;
    hitStopTimer = 0;
    impactShakeBoost = 0;
    modalClosed = false;
    roarFired = false;
    secondRoarFired = false;
    impactFired = false;
    endingShown = false;
    lightning1Fired = false;
    lightning2Fired = false;
    lightning3Fired = false;
    audio.stop();
    clearFx();
    restoreIslands();
    applyAtmosphere(0, 0);
    renderer.toneMappingExposure = baseExposure;
    dragon.clearFinaleOverride();
    resetWorldCulling();
    onEmberFlash(0);
    onStormFade(0);
    onShowEnding(false);
    player.resetToSpawn();
    player.setControlsEnabled(true);
  };

  return {
    trigger,
    update,
    reset,
    isActive: () => active,
    getStage: () => stage,
    setAudioMuted: (muted: boolean) => audio.setMuted(muted),
    unlockAudio: () => audio.unlock(),
    dispose: () => {
      audio.dispose();
      clearFx();
      rockGeo.dispose();
      slabGeo.dispose();
      dustGeo.dispose();
      emberGeo.dispose();
      ringGeo.dispose();
      rockMat.dispose();
      slabMat.dispose();
      dustMat.dispose();
      emberMat.dispose();
      ringMatTemplate.dispose();
      scene.remove(fxGroup);
    },
  };
}
